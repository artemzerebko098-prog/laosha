import fs from 'node:fs';
import path from 'node:path';
import { CHANNELS, appendJsonl, readJson, sha256Hex, writeJsonAtomic } from './util.js';

function emptyChannel() {
  return {
    status: 'pending',
    attempts: 0,
    nextRetryAt: 0,
    sendingAt: 0,
    messageId: null,
    pollId: null,
    mid: null,
    url: null,
    error: null,
    fingerprint: null,
  };
}

export function emptyDelivery() {
  return {
    telegram: emptyChannel(),
    max: emptyChannel(),
  };
}

export function contentHash(post) {
  return sha256Hex(JSON.stringify({
    id: post.id,
    date: post.date,
    slot: post.slot,
    kind: post.kind,
    text: post.text,
    text_max: post.text_max,
    media: post.media,
    app_button: post.app_button,
    button: post.button,
    quiz: post.quiz,
  }));
}

export function createStore(dataDir) {
  const queueFile = path.join(dataDir, 'queue.json');
  const stateFile = path.join(dataDir, 'state.json');
  const logFile = path.join(dataDir, 'delivery.jsonl');
  const mediaDir = path.join(dataDir, 'media');

  fs.mkdirSync(mediaDir, { recursive: true });

  let queue = readJson(queueFile, { posts: {} });
  if (!queue || typeof queue !== 'object' || !queue.posts || typeof queue.posts !== 'object') {
    queue = { posts: {} };
  }
  let state = readJson(stateFile, null);
  if (!state || typeof state !== 'object') {
    state = { enabled: false, paused: false, updatedAt: new Date().toISOString() };
  }

  function persistQueue() {
    writeJsonAtomic(queueFile, queue);
  }

  function persistState() {
    writeJsonAtomic(stateFile, state);
  }

  persistQueue();
  persistState();

  return {
    dataDir,
    mediaDir,
    queueFile,
    logFile,
    getState() {
      return { ...state };
    },
    setState(patch) {
      state = { ...state, ...patch, updatedAt: new Date().toISOString() };
      persistState();
      return { ...state };
    },
    listPosts() {
      return Object.values(queue.posts).sort((a, b) => {
        const left = a.date + a.slot + a.id;
        const right = b.date + b.slot + b.id;
        return left < right ? -1 : left > right ? 1 : 0;
      });
    },
    getPost(id) {
      return queue.posts[id] ? structuredClone(queue.posts[id]) : null;
    },
    savePost(record) {
      queue.posts[record.id] = record;
      persistQueue();
      return structuredClone(record);
    },
    deletePost(id) {
      delete queue.posts[id];
      persistQueue();
    },
    log(entry) {
      appendJsonl(logFile, { at: new Date().toISOString(), ...entry });
    },
    readLog({ limit = 200 } = {}) {
      if (!fs.existsSync(logFile)) return [];
      const lines = fs.readFileSync(logFile, 'utf8').split('\n').filter(Boolean);
      const slice = lines.slice(Math.max(0, lines.length - Math.min(limit, 1000)));
      const rows = [];
      for (const line of slice) {
        try { rows.push(JSON.parse(line)); } catch { /* skip broken line */ }
      }
      return rows.reverse();
    },
    mediaPath(name) {
      return path.join(mediaDir, name);
    },
    reload() {
      queue = readJson(queueFile, { posts: {} });
      state = readJson(stateFile, state);
    },
  };
}

export function channelDone(channel) {
  return channel?.status === 'sent' || channel?.status === 'cancelled' || channel?.status === 'missed';
}

export function postPublished(record) {
  return CHANNELS.every((name) => record.channels?.[name]?.status === 'sent');
}

export function postTerminal(record) {
  return CHANNELS.every((name) => {
    const status = record.channels?.[name]?.status;
    return status === 'sent' || status === 'cancelled' || status === 'missed';
  });
}
