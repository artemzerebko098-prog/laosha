import crypto from 'node:crypto';
import https from 'node:https';
import tls from 'node:tls';
import { MAX_TRUSTED_CA } from './max-ca.js';

const BOT_USERNAME = 'id280123631588_bot';
const APP_LINK = 'https://max.ru/' + BOT_USERNAME + '?startapp';
const WEB_LINK = 'https://app.laosha-cn.ru/';
export const WELCOME_TEXT = 'Привет! Лаоша — бесплатный тренажёр, с которым можно учить китайский с нуля. Нажми «Открыть Лаошу», и начнём.';

// Отдельный секрет вебхука, выведенный из токена: сам токен в MAX не передаётся.
export function maxWebhookSecret(token, configured = process.env.MAX_WEBHOOK_SECRET || '') {
  if (!token) return '';
  if (configured) return configured;
  return crypto.createHmac('sha256', token).update('laosha-max-webhook-v1').digest('hex');
}

function secureEqual(a, b) {
  if (typeof a !== 'string' || !a || !b) return false;
  const left = crypto.createHash('sha256').update(a).digest();
  const right = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(left, right);
}

export function sendMaxMessage(token, userId, body) {
  return new Promise((resolve, reject) => {
    const data = Buffer.from(JSON.stringify(body));
    const req = https.request('https://platform-api2.max.ru/messages?user_id=' + encodeURIComponent(userId), {
      method: 'POST',
      ca: [...tls.rootCertificates, ...MAX_TRUSTED_CA],
      headers: {
        Authorization: token,
        'Content-Type': 'application/json',
        'Content-Length': data.length,
      },
    }, (res) => {
      const chunks = [];
      let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size <= 1_000_000) chunks.push(chunk);
      });
      res.on('end', () => {
        clearTimeout(timer);
        let parsed = null;
        try { parsed = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch {}
        if (res.statusCode >= 200 && res.statusCode < 300 && parsed?.success !== false) {
          resolve(parsed);
        } else {
          const error = new Error('MAX API HTTP ' + res.statusCode);
          error.status = res.statusCode;
          if (typeof parsed?.code === 'string' && /^[\w.-]{1,80}$/.test(parsed.code)) error.code = parsed.code;
          reject(error);
        }
      });
      res.on('error', (error) => { clearTimeout(timer); reject(error); });
    });
    const timer = setTimeout(() => req.destroy(Object.assign(new Error('MAX API timeout'), { code: 'ETIMEDOUT' })), 10_000);
    req.on('error', (error) => { clearTimeout(timer); reject(error); });
    req.end(data);
  });
}

export function welcomeBody(payload = '', fallback = false) {
  const buttons = [];
  if (!fallback) {
    const button = { type: 'open_app', text: 'Открыть Лаошу', web_app: BOT_USERNAME };
    if (payload) button.payload = payload;
    buttons.push([button]);
  } else {
    const url = payload ? APP_LINK + '=' + encodeURIComponent(payload) : APP_LINK;
    buttons.push([{ type: 'link', text: 'Открыть Лаошу', url }]);
    buttons.push([{ type: 'link', text: 'Открыть в браузере', url: WEB_LINK }]);
  }
  return {
    text: WELCOME_TEXT,
    attachments: [{ type: 'inline_keyboard', payload: { buttons } }],
  };
}

function normalizeUserId(value) {
  if (typeof value === 'number' && !Number.isSafeInteger(value)) return '';
  const id = String(value ?? '');
  return /^[1-9]\d{0,19}$/.test(id) ? id : '';
}

function extractEvent(update) {
  let sender;
  let payload = '';
  let eventId;
  if (update.update_type === 'bot_started') {
    sender = update.user;
    if (typeof update.payload === 'string' && /^[A-Za-z0-9_-]{1,512}$/.test(update.payload)) {
      payload = update.payload;
    }
    eventId = JSON.stringify(['bot_started', sender?.user_id, update.timestamp, update.chat_id, update.payload ?? '']);
  } else if (update.update_type === 'message_created') {
    const message = update.message;
    if (!message || message.recipient?.chat_type !== 'dialog') return null;
    sender = message.sender;
    eventId = message.body?.mid
      ? JSON.stringify(['message_created', sender?.user_id, message.body.mid])
      : JSON.stringify(['message_created', sender?.user_id, update.timestamp, message.body?.text ?? '']);
  } else {
    return null;
  }
  if (!sender || sender.is_bot) return null;
  const userId = normalizeUserId(sender.user_id);
  if (!userId || userId === '673468390') return null;
  return { userId, payload, eventId: crypto.createHash('sha256').update(eventId).digest('hex'), type: update.update_type };
}

function errorInfo(error) {
  return [
    error?.status ? 'HTTP ' + error.status : '',
    typeof error?.code === 'string' && /^[\w.-]{1,80}$/.test(error.code) ? error.code : '',
  ].filter(Boolean).join(' ') || 'unknown error';
}

export function createMaxWebhook({
  token = '',
  secret = maxWebhookSecret(token),
  transport = sendMaxMessage,
  now = Date.now,
  throttleMs = 3 * 60 * 1000,
  paceMs = 40,
  logger = console,
} = {}) {
  const recent = new Map();
  const seen = new Map();
  const pending = new Set();
  let queue = Promise.resolve();

  function remember(map, key, value, ttl, maxSize) {
    const time = now();
    map.delete(key);
    map.set(key, value);
    if (map.size > maxSize || map.size % 100 === 0) {
      for (const [k, v] of map) {
        if (time - v.time >= ttl) map.delete(k);
      }
    }
    while (map.size > maxSize) map.delete(map.keys().next().value);
  }

  function reply(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
  }

  async function deliver(event, reservation) {
    try {
      try {
        await transport(token, event.userId, welcomeBody(event.payload));
        logger.log('[max-webhook] welcome sent (' + event.type + ', open_app)');
        return;
      } catch (error) {
        logger.warn('[max-webhook] open_app failed: ' + errorInfo(error));
        if (error?.status === 401) throw error;
      }
      await transport(token, event.userId, welcomeBody(event.payload, true));
      logger.log('[max-webhook] welcome sent (' + event.type + ', link)');
    } catch (error) {
      if (recent.get(event.userId) === reservation) recent.delete(event.userId);
      logger.error('[max-webhook] delivery failed: ' + errorInfo(error));
    }
  }

  function accept(update) {
    const event = extractEvent(update);
    if (!event) return;
    const time = now();
    const previousEvent = seen.get(event.eventId);
    if (previousEvent && time - previousEvent.time < 8 * 60 * 60 * 1000) return;
    remember(seen, event.eventId, { time }, 8 * 60 * 60 * 1000, 20_000);
    const previous = recent.get(event.userId);
    if (previous && time - previous.time < throttleMs) return;
    const reservation = { time };
    remember(recent, event.userId, reservation, throttleMs, 20_000);

    const job = queue.then(async () => {
      await deliver(event, reservation);
      if (paceMs > 0) await new Promise((resolve) => {
        const timer = setTimeout(resolve, paceMs);
        timer.unref?.();
      });
    }).catch(() => {
      logger.error('[max-webhook] unexpected delivery error');
    });
    queue = job;
    pending.add(job);
    job.finally(() => pending.delete(job));
  }

  const accepted = new Set();

  async function handle(req, res) {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return reply(res, 405, { error: 'Method not allowed' });
    }
    if (!token || !secret) return reply(res, 503, { error: 'MAX webhook is not configured' });
    if (!secureEqual(req.headers['x-max-bot-api-secret'], secret)) {
      return reply(res, 403, { error: 'Forbidden' });
    }

    let update;
    try {
      const raw = await new Promise((resolve, reject) => {
        const chunks = [];
        let size = 0;
        req.on('data', (chunk) => {
          size += chunk.length;
          if (size > 1_000_000) {
            reject(Object.assign(new Error('Too large'), { status: 413 }));
            return;
          }
          chunks.push(chunk);
        });
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        req.on('error', reject);
      });
      update = JSON.parse(raw);
      if (!update || typeof update !== 'object' || Array.isArray(update)) throw new Error('Invalid update');
    } catch (error) {
      return reply(res, error.status === 413 ? 413 : 400, { error: 'Invalid webhook payload' });
    }

    let resolveDone;
    const done = new Promise((resolve) => { resolveDone = resolve; });
    accepted.add(done);
    setImmediate(() => {
      try {
        accept(update);
      } catch {
        logger.error('[max-webhook] failed to process update');
      } finally {
        accepted.delete(done);
        resolveDone();
      }
    });
    reply(res, 200, { ok: true });
  }

  return {
    handle,
    async idle() {
      while (accepted.size || pending.size) {
        await Promise.all([...accepted, ...pending]);
      }
    },
  };
}
