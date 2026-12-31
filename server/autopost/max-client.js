import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import tls from 'node:tls';
import { MAX_TRUSTED_CA } from '../max-ca.js';
import {
  APP_BUTTON_TEXT,
  MAX_APP_LINK,
  MAX_BOT_USERNAME,
  fingerprintText,
  markSendError,
  safeErrorMessage,
  sleep,
} from './util.js';

function maxCa() {
  return [...tls.rootCertificates, ...MAX_TRUSTED_CA];
}

function requestRaw(urlString, { method = 'GET', headers = {}, body, timeoutMs = 30_000, write } = {}) {
  return new Promise((resolve, reject) => {
    const url = new URL(urlString);
    const lib = url.protocol === 'http:' ? http : https;
    const req = lib.request(url, {
      method,
      headers,
      ca: url.protocol === 'https:' ? maxCa() : undefined,
    }, (res) => {
      const chunks = [];
      let size = 0;
      res.on('data', (chunk) => {
        size += chunk.length;
        if (size <= 2_000_000) chunks.push(chunk);
      });
      res.on('end', () => {
        clearTimeout(timer);
        const raw = Buffer.concat(chunks).toString('utf8');
        let parsed = null;
        try { parsed = raw ? JSON.parse(raw) : null; } catch { parsed = null; }
        resolve({ status: res.statusCode, headers: res.headers, raw, json: parsed });
      });
      res.on('error', (error) => { clearTimeout(timer); reject(error); });
    });
    const timer = setTimeout(() => {
      req.destroy(Object.assign(new Error('MAX API timeout'), { code: 'ETIMEDOUT', ambiguous: true }));
    }, timeoutMs);
    req.on('error', (error) => { clearTimeout(timer); reject(error); });
    if (typeof write === 'function') {
      Promise.resolve(write(req)).then(() => req.end()).catch((error) => {
        clearTimeout(timer);
        req.destroy();
        reject(error);
      });
    } else if (body) req.end(body);
    else req.end();
  });
}

function fail(res, fallback, phase = 'send') {
  const error = new Error(res.json?.message || res.raw || fallback);
  error.status = res.status;
  if (typeof res.json?.code === 'string') error.code = res.json.code;
  throw markSendError(error, { phase });
}

export function maxButtons(post) {
  const buttons = [];
  if (post.app_button) {
    buttons.push([{ type: 'open_app', text: APP_BUTTON_TEXT, web_app: MAX_BOT_USERNAME }]);
  }
  if (post.button) {
    const url = post.button.url;
    if (/t\.me\//i.test(url) || /telegram/i.test(url)) {
      throw new Error('Telegram links are not allowed in the MAX channel');
    }
    buttons.push([{ type: 'link', text: post.button.text, url }]);
  }
  return buttons.length ? { type: 'inline_keyboard', payload: { buttons } } : null;
}

export function buildMaxBody(post, { imageToken, videoToken } = {}) {
  const text = post.kind === 'quiz' ? post.text_max : (post.text_max || post.text);
  const body = { text, format: 'html' };
  const attachments = [];
  if (imageToken) attachments.push({ type: 'image', payload: { token: imageToken } });
  if (videoToken) attachments.push({ type: 'video', payload: { token: videoToken } });
  const keyboard = maxButtons(post);
  if (keyboard) attachments.push(keyboard);
  if (attachments.length) body.attachments = attachments;
  return body;
}

export function createMaxClient({
  token,
  apiBase = 'https://platform-api2.max.ru',
  chatId,
  timeoutMs = 30_000,
  uploadTimeoutMs = 180_000,
  imagePauseMs = 2000,
  videoPauseMs = 5000,
  retryDelays = [3, 5, 8, 12, 18, 25],
  maxRetries = 6,
} = {}) {
  const authHeaders = {
    Authorization: token,
    Accept: 'application/json',
  };

  async function jsonRequest(method, pathname, { query, body, timeout = timeoutMs } = {}) {
    const url = new URL(pathname, apiBase.endsWith('/') ? apiBase : apiBase + '/');
    if (query) {
      for (const [key, value] of Object.entries(query)) url.searchParams.set(key, String(value));
    }
    const payload = body ? Buffer.from(JSON.stringify(body)) : null;
    try {
      return await requestRaw(url.toString(), {
        method,
        timeoutMs: timeout,
        headers: {
          ...authHeaders,
          ...(payload ? { 'Content-Type': 'application/json', 'Content-Length': payload.length } : {}),
        },
        body: payload,
      });
    } catch (error) {
      const phase = method === 'POST' && String(pathname).includes('messages') ? 'send' : 'read';
      throw markSendError(error, { phase });
    }
  }

  async function upload(type, filePath) {
    const start = await jsonRequest('POST', 'uploads', { query: { type } });
    if (start.status < 200 || start.status >= 300) fail(start, 'POST /uploads failed', 'upload');
    const uploadUrl = start.json?.url;
    if (!uploadUrl) throw new Error('POST /uploads missing url');

    const filename = path.basename(filePath);
    const mime = type === 'video' ? 'video/mp4' : (filename.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');
    const boundary = '----laosha' + Date.now().toString(16);
    const header = Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="data"; filename="${filename}"\r\nContent-Type: ${mime}\r\n\r\n`,
    );
    const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
    const fileSize = fs.statSync(filePath).size;
    let uploaded;
    try {
      uploaded = await requestRaw(uploadUrl, {
      method: 'POST',
      timeoutMs: uploadTimeoutMs,
      headers: {
        Authorization: token,
        'Content-Type': 'multipart/form-data; boundary=' + boundary,
        'Content-Length': header.length + fileSize + footer.length,
      },
      write: (req) => new Promise((resolve, reject) => {
        req.write(header);
        const stream = fs.createReadStream(filePath);
        stream.on('error', reject);
        stream.on('end', () => {
          req.write(footer);
          resolve();
        });
        stream.pipe(req, { end: false });
      }),
      });
    } catch (error) {
      throw markSendError(error, { phase: 'upload' });
    }
    if (uploaded.status < 200 || uploaded.status >= 300) fail(uploaded, 'MAX upload failed', 'upload');
    const data = uploaded.json || {};
    if (typeof data.token === 'string' && data.token) return data.token;
    if (data.photos && typeof data.photos === 'object') {
      const first = Object.values(data.photos)[0];
      if (first?.token) return first.token;
    }
    if (typeof start.json?.token === 'string' && start.json.token) return start.json.token;
    throw new Error('Could not extract media token from MAX upload response');
  }

  async function sendWithRetry(body, { video = false } = {}) {
    const retries = video ? Math.max(maxRetries, 10) : maxRetries;
    let lastError = null;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      const res = await jsonRequest('POST', 'messages', {
        query: { chat_id: chatId },
        body,
      });
      if (res.status >= 200 && res.status < 300) return res.json;
      if (res.status === 400 && res.json?.code === 'attachment.not.ready' && attempt < retries) {
        await sleep((retryDelays[Math.min(attempt, retryDelays.length - 1)] ?? 5) * 1000);
        continue;
      }
      lastError = res;
      break;
    }
    fail(lastError || { status: 500, raw: 'Unknown MAX send error' }, 'POST /messages failed', 'send');
  }

  return {
    async preflight() {
      const me = await jsonRequest('GET', 'me');
      if (me.status < 200 || me.status >= 300) fail(me, 'GET /me failed', 'preflight');
      const chat = await jsonRequest('GET', 'chats/' + encodeURIComponent(chatId));
      if (chat.status < 200 || chat.status >= 300) fail(chat, 'GET /chats failed', 'preflight');
      return {
        ok: true,
        bot: me.json?.username || me.json?.name || me.json?.user_id || null,
        chat: chat.json?.title || chat.json?.chat_id || null,
        chatStatus: chat.json?.status || null,
      };
    },
    async listRecent(count = 50) {
      const res = await jsonRequest('GET', 'messages', { query: { chat_id: chatId, count } });
      if (res.status < 200 || res.status >= 300) fail(res, 'GET /messages failed', 'preflight');
      return Array.isArray(res.json?.messages) ? res.json.messages : [];
    },
    async reconcile(post, sinceMs) {
      const expected = fingerprintText(post.kind === 'quiz' ? post.text_max : (post.text_max || post.text));
      const messages = await this.listRecent(50);
      for (const message of messages) {
        const text = message?.body?.text || '';
        const ts = Number(message?.timestamp || 0);
        if (fingerprintText(text) !== expected) continue;
        if (sinceMs && ts && ts + 60_000 < sinceMs) continue;
        const mid = message?.body?.mid || message?.mid || null;
        return {
          mid,
          url: message?.url || null,
        };
      }
      return null;
    },
    async publish(post, mediaPath) {
      let imageToken = null;
      let videoToken = null;
      if (post.kind === 'photo') imageToken = await upload('image', mediaPath);
      if (post.kind === 'video') videoToken = await upload('video', mediaPath);
      if (videoToken) await sleep(videoPauseMs);
      else if (imageToken) await sleep(imagePauseMs);
      const body = buildMaxBody(post, { imageToken, videoToken });
      const resp = await sendWithRetry(body, { video: Boolean(videoToken) });
      const msg = resp?.message || resp;
      const bodyObj = msg?.body || {};
      return {
        mid: bodyObj.mid || null,
        url: msg?.url || null,
      };
    },
    fallbackAppLinkButton() {
      return { type: 'link', text: APP_BUTTON_TEXT, url: MAX_APP_LINK };
    },
    describeError(error) {
      return safeErrorMessage(error, [token]);
    },
  };
}
