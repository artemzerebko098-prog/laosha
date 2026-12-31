import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const SLOTS = ['09:00', '13:00', '17:00', '21:00'];
export const MSK_OFFSET_MS = 3 * 60 * 60 * 1000;
export const CHANNELS = ['telegram', 'max'];

export const TG_APP_URL = 'https://t.me/Laosha_cn_bot/app';
export const APP_BUTTON_TEXT = 'Открыть Лаошу';
export const MAX_BOT_USERNAME = 'id280123631588_bot';
export const MAX_APP_LINK = 'https://max.ru/id280123631588_bot?startapp';

export function sha256Hex(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function tokensEqual(candidate, expected) {
  if (typeof candidate !== 'string' || typeof expected !== 'string' || !candidate || !expected) return false;
  const left = crypto.createHash('sha256').update(candidate).digest();
  const right = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(left, right);
}

export function redactSecrets(text, secrets = []) {
  let out = String(text ?? '');
  for (const secret of secrets) {
    if (secret && secret.length >= 6) out = out.split(secret).join('[redacted]');
  }
  return out.replace(/\d{6,}:[A-Za-z0-9_-]{20,}/g, '[redacted]');
}

const PRECONNECT_CODES = new Set([
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EADDRNOTAVAIL',
  'UND_ERR_CONNECT_TIMEOUT',
  'CERT_HAS_EXPIRED',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
  'DEPTH_ZERO_SELF_SIGNED_CERT',
]);

const AMBIGUOUS_CODES = new Set([
  'ETIMEDOUT',
  'ECONNRESET',
  'EPIPE',
  'ECONNABORTED',
  'UND_ERR_SOCKET',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_ABORTED',
]);

export function errorCode(error) {
  const code = error?.code || error?.cause?.code || error?.cause?.cause?.code;
  return typeof code === 'string' ? code : '';
}

export function isAmbiguousSendError(error) {
  if (!error) return true;
  if (error.ambiguous) return true;
  if (error.certainNotSent) return false;
  if (error.name === 'AbortError') return true;
  const code = errorCode(error);
  if (AMBIGUOUS_CODES.has(code)) return true;
  const status = Number(error.status);
  if (status === 408 || status >= 500) return true;
  return false;
}

export function isRetryableSendError(error) {
  if (!error || isAmbiguousSendError(error)) return false;
  if (error.certainNotSent) return true;
  const status = Number(error.status);
  if (status === 429 || (status >= 400 && status < 500)) return true;
  return PRECONNECT_CODES.has(errorCode(error));
}

export function markSendError(error, { phase = 'send' } = {}) {
  const err = error instanceof Error ? error : new Error(String(error || 'send failed'));
  err.phase = phase;
  if (phase !== 'send') {
    err.certainNotSent = true;
    err.ambiguous = false;
    return err;
  }
  if (isAmbiguousSendError(err) || !isRetryableSendError(err)) {
    err.ambiguous = true;
  }
  return err;
}

export function safeErrorMessage(error, secrets = []) {
  const parts = [
    error?.status ? 'HTTP ' + error.status : '',
    typeof error?.code === 'string' && /^[\w.-]{1,80}$/.test(error.code) ? error.code : '',
    error?.message || String(error || 'unknown error'),
  ].filter(Boolean);
  return redactSecrets(parts.join(' '), secrets).slice(0, 500);
}

export function writeJsonAtomic(file, data) {
  const dir = path.dirname(file);
  fs.mkdirSync(dir, { recursive: true });
  const tmp = file + '.' + process.pid + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

export function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

export function appendJsonl(file, row) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(row) + '\n');
}

export function slotInstantMs(date, slot) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(slot)) return NaN;
  return Date.parse(date + 'T' + slot + ':00+03:00');
}

export function mskParts(nowMs) {
  const shifted = new Date(nowMs + MSK_OFFSET_MS);
  const yyyy = shifted.getUTCFullYear();
  const mm = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getUTCDate()).padStart(2, '0');
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mi = String(shifted.getUTCMinutes()).padStart(2, '0');
  return { date: `${yyyy}-${mm}-${dd}`, time: `${hh}:${mi}`, iso: `${yyyy}-${mm}-${dd} ${hh}:${mi}` };
}

export function stripHtml(html) {
  return String(html ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

export function visibleLength(html) {
  return [...stripHtml(html)].length;
}

export function fingerprintText(text) {
  return sha256Hex(stripHtml(text).replace(/\s+/g, ' ').trim()).slice(0, 24);
}

export function sleep(ms, { unref = false } = {}) {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    if (unref) timer.unref?.();
  });
}

export function envFlag(value) {
  const raw = String(value ?? '').trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes' || raw === 'on';
}

export function resolveAutopostDir({ dataDir, dataPath } = {}) {
  if (dataDir) return path.resolve(dataDir);
  if (process.env.AUTOPOST_DATA_DIR) return path.resolve(process.env.AUTOPOST_DATA_DIR);
  try {
    if (fs.existsSync('/data') && fs.statSync('/data').isDirectory()) {
      fs.accessSync('/data', fs.constants.W_OK);
      return '/data/autopost';
    }
  } catch {
    // Fall through to a directory next to the app database.
  }
  const base = dataPath ? path.dirname(path.resolve(dataPath)) : path.resolve('data');
  return path.join(base, 'autopost');
}

export function isSafeMediaName(name) {
  return typeof name === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,118}$/.test(name) && !name.includes('..');
}

export function mediaKindFromName(name) {
  const ext = path.extname(String(name || '')).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg' || ext === '.png') return 'photo';
  if (ext === '.mp4') return 'video';
  return null;
}
