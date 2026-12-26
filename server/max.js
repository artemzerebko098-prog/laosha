import crypto from 'node:crypto';

/*
 * Проверка стартовых данных мини-приложения MAX.
 * Спецификация: https://dev.max.ru/docs/webapps/validation/
 *   secret_key = HMAC-SHA256(key='WebAppData', data=BOT_TOKEN)
 *   hash       = hex(HMAC-SHA256(key=secret_key, data=launch_params))
 *   launch_params = пары key=value (значения URL-декодированы), без hash, по ключам a→z, через \n
 */

const MAX_INIT_LENGTH = 16 * 1024;
const HASH_RE = /^[0-9a-f]{64}$/i;

function decode(value, plusAsSpace) {
  const text = plusAsSpace ? value.replace(/\+/g, ' ') : value;
  return decodeURIComponent(text);
}

/** Достаёт строку key=value&... из того, что прислал клиент: initData «как есть», целый фрагмент #WebAppData=... или кодированное значение. */
function extractLaunchString(raw) {
  let text = String(raw ?? '').trim();
  if (text.startsWith('#')) text = text.slice(1);
  if (!text) return '';
  // целый фрагмент URL: WebAppData=...&WebAppPlatform=...&WebAppVersion=...
  if (/(^|&)WebAppData=/.test(text)) {
    const parts = text.split('&');
    const seen = new Set();
    let value = null;
    for (const part of parts) {
      if (!part) continue;
      const eq = part.indexOf('=');
      const key = eq === -1 ? part : part.slice(0, eq);
      if (seen.has(key)) return null; // каждый параметр ровно один раз
      seen.add(key);
      if (key === 'WebAppData') value = eq === -1 ? '' : part.slice(eq + 1);
    }
    if (value === null) return '';
    try { return decodeURIComponent(value); } catch { return null; }
  }
  // значение WebAppData целиком в URL-кодировке (нет ни одного «=», но есть %3D)
  if (!text.includes('=') && /%3D/i.test(text)) {
    try { return decodeURIComponent(text); } catch { return null; }
  }
  return text;
}

/** Разбор key=value&... без пересборки: [[key, rawValue], ...]. null — если формат нарушен (дубликат ключа, битая кодировка). */
function splitPairs(launch) {
  const pairs = [];
  const seen = new Set();
  for (const part of launch.split('&')) {
    if (!part) continue;
    const eq = part.indexOf('=');
    if (eq <= 0) return null;
    let key;
    try { key = decodeURIComponent(part.slice(0, eq)); } catch { return null; }
    if (seen.has(key)) return null;
    seen.add(key);
    pairs.push([key, part.slice(eq + 1)]);
  }
  return pairs;
}

function sortedLaunchParams(pairs) {
  return pairs
    .slice()
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${key}=${value}`)
    .join('\n');
}

function signature(launchParams, botToken) {
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  return crypto.createHmac('sha256', secret).update(launchParams).digest();
}

function parseUser(value) {
  if (!value) return null;
  try {
    const user = JSON.parse(value);
    if (user && typeof user === 'object' && user.id !== undefined && user.id !== null && String(user.id).trim() !== '') {
      return user;
    }
  } catch { /* ignore */ }
  return null;
}

export function verifyMaxInitData(rawInitData, botToken, { maxAgeSeconds = 7 * 24 * 60 * 60, now = Date.now() } = {}) {
  if (!botToken) return { ok: false, verified: false, reason: 'MAX не настроен' };
  const raw = String(rawInitData ?? '');
  if (!raw.trim() || raw.length > MAX_INIT_LENGTH) return { ok: false, verified: false, reason: 'Нет данных MAX' };

  const launch = extractLaunchString(raw);
  if (!launch) return { ok: false, verified: false, reason: 'Нет данных MAX' };
  const all = splitPairs(launch);
  if (!all) return { ok: false, verified: false, reason: 'Данные MAX повреждены' };

  const hashPairs = all.filter(([key]) => key === 'hash');
  if (hashPairs.length !== 1 || !HASH_RE.test(hashPairs[0][1])) {
    return { ok: false, verified: false, reason: 'В данных MAX нет подписи' };
  }
  const expected = Buffer.from(hashPairs[0][1], 'hex');
  const rest = all.filter(([key]) => key !== 'hash');

  // основной вариант: значения URL-декодируются (decodeURIComponent); запасные — «+» как пробел и «значения уже декодированы»
  const variants = [
    (v) => decode(v, false),
    (v) => decode(v, true),
    (v) => v,
  ];
  let matched = null;
  for (const variant of variants) {
    let decoded;
    try {
      decoded = rest.map(([key, value]) => [key, variant(value)]);
    } catch {
      continue;
    }
    const digest = signature(sortedLaunchParams(decoded), botToken);
    if (digest.length === expected.length && crypto.timingSafeEqual(digest, expected)) {
      matched = decoded;
      break;
    }
  }
  if (!matched) return { ok: false, verified: false, reason: 'Подпись MAX не совпала' };

  const fields = Object.fromEntries(matched);
  const authDate = Number(fields.auth_date || 0);
  if (authDate && now / 1000 - authDate > maxAgeSeconds) {
    return { ok: false, verified: false, reason: 'Сессия MAX устарела' };
  }
  const user = parseUser(fields.user);
  if (!user) return { ok: false, verified: false, reason: 'В данных MAX нет пользователя' };
  return { ok: true, verified: true, authDate, user };
}

/** Тестовая подпись по той же спецификации: возвращает строку initData (значения кодируются один раз). */
export function signMaxInitData(fields, botToken) {
  const pairs = Object.entries(fields).map(([key, value]) => [key, String(value)]);
  const hash = signature(sortedLaunchParams(pairs), botToken).toString('hex');
  return [...pairs, ['hash', hash]]
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
}

/** Обезличенный ключ пользователя MAX. Пространство имён «max», поэтому числовые ID MAX и Telegram никогда не пересекутся. */
export function anonymizeMaxId(maxUserId, botToken = '') {
  const raw = String(maxUserId ?? '').trim();
  if (!raw) return null;
  if (raw.startsWith('anon_max_')) return raw;
  const salt = botToken
    ? crypto.createHash('sha256').update(`laosha-max-salt:${botToken}`).digest('hex')
    : 'laosha-max-dev-salt';
  const digest = crypto.createHash('sha256').update(`${salt}:max:${raw}`).digest('hex');
  return `anon_max_${digest}`;
}
