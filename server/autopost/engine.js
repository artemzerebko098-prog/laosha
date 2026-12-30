import fs from 'node:fs';
import {
  CHANNELS,
  envFlag,
  fingerprintText,
  isRetryableSendError,
  mskParts,
  resolveAutopostDir,
  slotInstantMs,
} from './util.js';
import { contentHash, createStore, emptyDelivery, postPublished } from './store.js';
import { validateBatch, validatePost } from './validate.js';
import { createTelegramClient } from './telegram-client.js';
import { createMaxClient } from './max-client.js';

const BACKOFF_MS = [30_000, 60_000, 120_000, 300_000, 600_000, 900_000];
const MAX_ATTEMPTS = 8;
const CLEANUP_AFTER_MS = 14 * 24 * 60 * 60 * 1000;

function secretsOf(config) {
  return [config.telegramToken, config.maxToken, config.adminToken].filter(Boolean);
}

export function createAutopostEngine(options = {}) {
  const config = {
    dataDir: resolveAutopostDir(options),
    adminToken: options.adminToken ?? process.env.AUTOPOST_ADMIN_TOKEN ?? '',
    telegramToken: options.telegramToken ?? process.env.TELEGRAM_BOT_TOKEN ?? '',
    maxToken: options.maxToken ?? process.env.MAX_BOT_TOKEN ?? '',
    telegramChatId: options.telegramChatId ?? process.env.TELEGRAM_CHAT_ID ?? '-1005802599331',
    maxChatId: Number(options.maxChatId ?? process.env.MAX_CHAT_ID ?? '-82677652718851'),
    telegramApiBase: options.telegramApiBase ?? process.env.TELEGRAM_API_BASE ?? 'https://api.telegram.org',
    maxApiBase: options.maxApiBase ?? process.env.MAX_API_BASE ?? 'https://platform-api2.max.ru',
    envEnabled: options.envEnabled ?? envFlag(process.env.AUTOPOST_ENABLED),
    lateWindowMs: Number(options.lateWindowMs ?? process.env.AUTOPOST_LATE_WINDOW_MS ?? 2 * 60 * 60 * 1000),
    tickMs: Number(options.tickMs ?? 15_000),
    now: options.now || Date.now,
    logger: options.logger || console,
    fetchImpl: options.fetchImpl || fetch,
    telegramClient: options.telegramClient,
    maxClient: options.maxClient,
    imagePauseMs: options.imagePauseMs,
    videoPauseMs: options.videoPauseMs,
    retryDelays: options.retryDelays,
  };

  let store;
  try {
    store = createStore(config.dataDir);
  } catch (error) {
    config.logger.error?.('[autopost] storage init failed: ' + (error?.message || error));
    store = null;
  }

  const telegram = config.telegramClient || createTelegramClient({
    token: config.telegramToken,
    apiBase: config.telegramApiBase,
    chatId: config.telegramChatId,
    fetchImpl: config.fetchImpl,
  });
  const max = config.maxClient || createMaxClient({
    token: config.maxToken,
    apiBase: config.maxApiBase,
    chatId: config.maxChatId,
    imagePauseMs: config.imagePauseMs ?? 2000,
    videoPauseMs: config.videoPauseMs ?? 5000,
    retryDelays: config.retryDelays,
  });

  let timer = null;
  let ticking = false;
  let stopped = false;

  function log(level, message) {
    const line = '[autopost] ' + message;
    if (level === 'error') config.logger.error?.(line);
    else if (level === 'warn') config.logger.warn?.(line);
    else config.logger.log?.(line);
  }

  function sendingEnabled() {
    if (!store) return false;
    const state = store.getState();
    return (config.envEnabled || state.enabled) && !state.paused;
  }

  function mediaPathFor(post) {
    return post.media ? store.mediaPath(post.media) : null;
  }

  function refreshPostStatus(record) {
    const statuses = CHANNELS.map((name) => record.channels[name].status);
    if (statuses.every((status) => status === 'sent')) record.status = 'published';
    else if (statuses.every((status) => status === 'cancelled')) record.status = 'cancelled';
    else if (statuses.every((status) => status === 'missed' || status === 'cancelled')) record.status = 'missed';
    else if (statuses.includes('review')) record.status = 'review';
    else if (statuses.includes('sent')) record.status = 'partial';
    else record.status = 'queued';
    record.updatedAt = new Date(config.now()).toISOString();
    return record;
  }

  async function recoverAmbiguous(record, channelName) {
    const channel = record.channels[channelName];
    if (channel.status !== 'sending') return;
    if (channelName === 'max') {
      try {
        const found = await max.reconcile(record, channel.sendingAt);
        if (found?.mid) {
          channel.status = 'sent';
          channel.mid = found.mid;
          channel.url = found.url;
          channel.error = null;
          store.log({ postId: record.id, channel: 'max', event: 'reconciled', mid: found.mid, url: found.url });
          return;
        }
      } catch (error) {
        log('warn', 'MAX reconcile failed for ' + record.id + ': ' + max.describeError(error));
      }
    }
    channel.status = 'review';
    channel.error = 'Ambiguous send after timeout or restart; not retried automatically';
    store.log({ postId: record.id, channel: channelName, event: 'review', error: channel.error });
  }

  async function recoverAll() {
    if (!store) return;
    for (const record of store.listPosts()) {
      let changed = false;
      for (const channelName of CHANNELS) {
        if (record.channels[channelName].status === 'sending') {
          await recoverAmbiguous(record, channelName);
          changed = true;
        }
      }
      if (changed) store.savePost(refreshPostStatus(record));
    }
  }

  function markMissed(record, now) {
    let changed = false;
    for (const channelName of CHANNELS) {
      const channel = record.channels[channelName];
      if (channel.status === 'pending' || channel.status === 'failed') {
        channel.status = 'missed';
        channel.error = 'Missed slot: outside the late-publish window';
        store.log({ postId: record.id, channel: channelName, event: 'missed' });
        changed = true;
      }
    }
    if (changed) store.savePost(refreshPostStatus(record));
  }

  async function sendChannel(record, channelName) {
    const channel = record.channels[channelName];
    const now = config.now();
    channel.status = 'sending';
    channel.sendingAt = now;
    channel.attempts += 1;
    channel.fingerprint = fingerprintText(record.kind === 'quiz' ? record.text_max : (record.text_max || record.text));
    store.savePost(record);

    try {
      if (channelName === 'telegram') {
        if (!config.telegramToken && !config.telegramClient) {
          throw Object.assign(new Error('TELEGRAM_BOT_TOKEN is not set'), { certainNotSent: true });
        }
        const result = await telegram.publish(record, mediaPathFor(record));
        channel.status = 'sent';
        channel.messageId = result.messageId ?? null;
        channel.pollId = result.pollId ?? null;
        channel.url = result.url ?? null;
        channel.error = null;
        store.log({
          postId: record.id,
          channel: 'telegram',
          event: 'sent',
          messageId: channel.messageId,
          url: channel.url,
        });
      } else {
        if (!config.maxToken && !config.maxClient) {
          throw Object.assign(new Error('MAX_BOT_TOKEN is not set'), { certainNotSent: true });
        }
        const result = await max.publish(record, mediaPathFor(record));
        channel.status = 'sent';
        channel.mid = result.mid ?? null;
        channel.url = result.url ?? null;
        channel.error = null;
        store.log({
          postId: record.id,
          channel: 'max',
          event: 'sent',
          mid: channel.mid,
          url: channel.url,
        });
      }
    } catch (error) {
      const describe = channelName === 'telegram' ? telegram.describeError : max.describeError;
      const message = describe ? describe(error) : String(error?.message || error);
      if (!isRetryableSendError(error)) {
        if (channelName === 'max') {
          try {
            const found = await max.reconcile(record, channel.sendingAt);
            if (found?.mid) {
              channel.status = 'sent';
              channel.mid = found.mid;
              channel.url = found.url;
              channel.error = null;
              store.log({ postId: record.id, channel: 'max', event: 'reconciled', mid: found.mid, url: found.url });
              store.savePost(refreshPostStatus(record));
              return;
            }
          } catch (reconcileError) {
            log('warn', 'MAX reconcile after timeout failed: ' + max.describeError(reconcileError));
          }
        }
        channel.status = 'review';
        channel.error = 'Ambiguous outcome: ' + message;
        store.log({ postId: record.id, channel: channelName, event: 'review', error: channel.error });
      } else {
        channel.status = 'failed';
        channel.error = message;
        const delay = BACKOFF_MS[Math.min(channel.attempts - 1, BACKOFF_MS.length - 1)];
        channel.nextRetryAt = now + delay;
        if (channel.attempts >= MAX_ATTEMPTS) {
          channel.error = message + ' (retry limit reached)';
        }
        store.log({ postId: record.id, channel: channelName, event: 'failed', error: channel.error, attempts: channel.attempts });
      }
    }
    store.savePost(refreshPostStatus(record));
  }

  async function tick() {
    if (!store || ticking || stopped) return { ok: false, skipped: true };
    ticking = true;
    try {
      await recoverAll();
      const now = config.now();
      if (!sendingEnabled()) return { ok: true, enabled: false };

      for (const snapshot of store.listPosts()) {
        const record = store.getPost(snapshot.id);
        if (!record || record.status === 'cancelled' || record.status === 'published') continue;
        const due = slotInstantMs(record.date, record.slot);
        if (!Number.isFinite(due) || now < due) continue;
        if (now > due + config.lateWindowMs) {
          markMissed(record, now);
          continue;
        }
        for (const channelName of CHANNELS) {
          const channel = record.channels[channelName];
          if (channel.status === 'sent' || channel.status === 'cancelled' || channel.status === 'missed' || channel.status === 'review' || channel.status === 'sending') {
            continue;
          }
          if (channel.status === 'failed' && channel.attempts >= MAX_ATTEMPTS) continue;
          if (channel.status === 'failed' && channel.nextRetryAt && now < channel.nextRetryAt) continue;
          await sendChannel(record, channelName);
        }
      }
      cleanupMedia();
      return { ok: true, enabled: true };
    } catch (error) {
      log('error', 'tick failed: ' + (error?.message || error));
      return { ok: false, error: 'tick failed' };
    } finally {
      ticking = false;
    }
  }

  function cleanupMedia() {
    if (!store) return;
    const now = config.now();
    const used = new Set();
    for (const record of store.listPosts()) {
      if (record.media && !postPublished(record)) used.add(record.media);
      if (record.media && postPublished(record)) {
        const publishedAt = Date.parse(record.updatedAt || 0);
        if (!publishedAt || now - publishedAt < CLEANUP_AFTER_MS) used.add(record.media);
      }
    }
    let files = [];
    try { files = fs.readdirSync(store.mediaDir); } catch { return; }
    for (const name of files) {
      if (used.has(name)) continue;
      try { fs.unlinkSync(store.mediaPath(name)); } catch { /* ignore */ }
    }
  }

  function slotOccupant(date, slot, ignoreId) {
    return store.listPosts().find((record) => (
      record.id !== ignoreId
      && record.date === date
      && record.slot === slot
      && record.status !== 'cancelled'
    )) || null;
  }

  function slotConflicts(posts) {
    const errors = [];
    const seen = new Map();
    for (const post of posts) {
      const key = post.date + ' ' + post.slot;
      if (seen.has(key) && seen.get(key) !== post.id) {
        errors.push({ id: post.id, error: 'duplicate active slot ' + key + ' in batch (already used by ' + seen.get(key) + ')' });
      } else {
        seen.set(key, post.id);
      }
      const occupant = slotOccupant(post.date, post.slot, post.id);
      if (occupant) {
        errors.push({
          id: post.id,
          error: 'slot ' + key + ' already has active post ' + occupant.id,
        });
      }
    }
    return errors;
  }

  function upsertPosts(posts) {
    const accepted = [];
    const skipped = [];
    for (const post of posts) {
      const existing = store.getPost(post.id);
      const hash = contentHash(post);
      if (existing) {
        const anySent = CHANNELS.some((name) => existing.channels[name].status === 'sent' || existing.channels[name].status === 'sending' || existing.channels[name].status === 'review');
        if (anySent || existing.status === 'published' || existing.status === 'partial') {
          skipped.push({ id: post.id, reason: 'already delivered or in flight; not republished' });
          continue;
        }
        if (existing.contentHash === hash && existing.status !== 'cancelled') {
          skipped.push({ id: post.id, reason: 'identical batch entry' });
          continue;
        }
      }
      const record = {
        ...post,
        contentHash: hash,
        status: 'queued',
        createdAt: existing?.createdAt || new Date(config.now()).toISOString(),
        updatedAt: new Date(config.now()).toISOString(),
        channels: existing && existing.status !== 'cancelled' ? existing.channels : emptyDelivery(),
      };
      if (existing?.status === 'cancelled' || existing?.status === 'missed') {
        record.channels = emptyDelivery();
      }
      store.savePost(refreshPostStatus(record));
      store.log({ postId: post.id, event: existing ? 'replaced' : 'queued' });
      accepted.push(post.id);
    }
    return { accepted, skipped };
  }

  function stock() {
    const now = config.now();
    const future = store.listPosts().filter((record) => {
      if (record.status === 'cancelled' || record.status === 'published' || record.status === 'missed') return false;
      const due = slotInstantMs(record.date, record.slot);
      return Number.isFinite(due) && due + config.lateWindowMs >= now;
    });
    return {
      queuedPosts: future.length,
      stockDays: Math.round((future.length / 4) * 10) / 10,
      slotsPerDay: 4,
    };
  }

  return {
    config,
    store,
    mediaDir: store?.mediaDir,
    apiEnabled() {
      return Boolean(String(config.adminToken || '').trim());
    },
    sendingEnabled,
    async start() {
      if (!store || timer) return;
      stopped = false;
      try { await recoverAll(); } catch (error) { log('error', 'recover failed: ' + (error?.message || error)); }
      timer = setInterval(() => {
        tick().catch((error) => log('error', 'interval tick failed: ' + (error?.message || error)));
      }, config.tickMs);
      timer.unref?.();
    },
    stop() {
      stopped = true;
      if (timer) clearInterval(timer);
      timer = null;
    },
    tick,
    recoverAll,
    status() {
      if (!store) return { ok: false, error: 'autopost storage unavailable' };
      const state = store.getState();
      return {
        ok: true,
        api: true,
        envEnabled: config.envEnabled,
        enabled: Boolean(config.envEnabled || state.enabled),
        paused: Boolean(state.paused),
        sending: sendingEnabled(),
        nowMsk: mskParts(config.now()).iso,
        lateWindowMs: config.lateWindowMs,
        telegramChatId: String(config.telegramChatId),
        maxChatId: String(config.maxChatId),
        ...stock(),
      };
    },
    listQueue() {
      return store.listPosts().map((record) => ({
        id: record.id,
        date: record.date,
        slot: record.slot,
        kind: record.kind,
        rubric: record.rubric,
        topic: record.topic,
        status: record.status,
        media: record.media || null,
        channels: record.channels,
      }));
    },
    listLog(limit) {
      return store.readLog({ limit });
    },
    upsertBatch(body) {
      const checked = validateBatch(body, { mediaDir: store.mediaDir, requireMedia: true });
      if (!checked.ok) return { ok: false, errors: checked.errors };
      const conflicts = slotConflicts(checked.posts);
      if (conflicts.length) return { ok: false, errors: conflicts };
      return { ok: true, ...upsertPosts(checked.posts) };
    },
    upsertOne(raw) {
      const checked = validatePost(raw, { mediaDir: store.mediaDir, requireMedia: true });
      if (!checked.ok) return { ok: false, errors: checked.errors };
      const conflicts = slotConflicts([checked.post]);
      if (conflicts.length) return { ok: false, errors: conflicts };
      return { ok: true, ...upsertPosts([checked.post]) };
    },
    cancelPost(id) {
      const record = store.getPost(id);
      if (!record) return { ok: false, error: 'post not found' };
      if (CHANNELS.some((name) => record.channels[name].status === 'sent')) {
        return { ok: false, error: 'cannot cancel a post that was already sent to a channel' };
      }
      for (const channelName of CHANNELS) {
        if (record.channels[channelName].status !== 'sent') {
          record.channels[channelName].status = 'cancelled';
        }
      }
      store.savePost(refreshPostStatus(record));
      store.log({ postId: id, event: 'cancelled' });
      return { ok: true, id };
    },
    setPaused(paused) {
      return store.setState({ paused: Boolean(paused) });
    },
    setEnabled(enabled) {
      return store.setState({ enabled: Boolean(enabled) });
    },
    async preflight() {
      const result = { ok: true, telegram: null, max: null };
      try {
        if (!config.telegramToken && !config.telegramClient) throw new Error('TELEGRAM_BOT_TOKEN is not set');
        result.telegram = await telegram.preflight();
      } catch (error) {
        result.ok = false;
        result.telegram = { ok: false, error: telegram.describeError(error) };
      }
      try {
        if (!config.maxToken && !config.maxClient) throw new Error('MAX_BOT_TOKEN is not set');
        result.max = await max.preflight();
      } catch (error) {
        result.ok = false;
        result.max = { ok: false, error: max.describeError(error) };
      }
      return result;
    },
    secrets: secretsOf(config),
  };
}
