import crypto from 'node:crypto';

export function parseInitData(initData) {
  const params = new URLSearchParams(String(initData || ''));
  const hash = params.get('hash') || '';
  const authDate = Number(params.get('auth_date') || 0);
  let user = null;
  const rawUser = params.get('user');
  if (rawUser) {
    try {
      user = JSON.parse(rawUser);
    } catch {
      user = null;
    }
  }
  return { params, hash, authDate, user };
}

export function verifyInitData(initData, botToken, { maxAgeSec = 7 * 24 * 60 * 60 } = {}) {
  const parsed = parseInitData(initData);
  if (!parsed.hash || !parsed.user?.id) {
    return { ok: false, reason: 'Нет данных Telegram', ...parsed };
  }
  if (parsed.authDate && Date.now() / 1000 - parsed.authDate > maxAgeSec) {
    return { ok: false, reason: 'Сессия Telegram устарела', ...parsed };
  }
  if (!botToken) {
    return { ok: true, verified: false, ...parsed };
  }

  const pairs = [];
  for (const [key, value] of parsed.params.entries()) {
    if (key === 'hash') continue;
    pairs.push([key, value]);
  }
  pairs.sort(([a], [b]) => a.localeCompare(b));
  const dataCheck = pairs.map(([key, value]) => `${key}=${value}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const digest = crypto.createHmac('sha256', secret).update(dataCheck).digest('hex');
  const left = Buffer.from(digest, 'hex');
  const right = Buffer.from(parsed.hash, 'hex');
  const match = left.length === right.length && crypto.timingSafeEqual(left, right);
  if (!match) return { ok: false, reason: 'Подпись Telegram не совпала', ...parsed };
  return { ok: true, verified: true, ...parsed };
}

export function signInitData(fields, botToken) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) params.set(key, value);
  const pairs = [...params.entries()].sort(([a], [b]) => a.localeCompare(b));
  const dataCheck = pairs.map(([key, value]) => `${key}=${value}`).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(botToken).digest();
  const hash = crypto.createHmac('sha256', secret).update(dataCheck).digest('hex');
  params.set('hash', hash);
  return params.toString();
}

export function anonymizeTelegramId(telegramId, botToken = '') {
  const raw = String(telegramId ?? '').trim();
  if (!raw) return null;
  if (raw.startsWith('anon_')) return raw;
  const salt = botToken
    ? crypto.createHash('sha256').update(`laosha-tg-salt:${botToken}`).digest('hex')
    : 'laosha-tg-dev-salt';
  const digest = crypto.createHash('sha256').update(`${salt}:${raw}`).digest('hex');
  return `anon_${digest}`;
}

export function anonymizeEmail(email, botToken = '') {
  const raw = String(email ?? '').trim().toLowerCase();
  if (!raw) return null;
  if (raw.startsWith('anon_email_')) return raw;
  const salt = botToken
    ? crypto.createHash('sha256').update(`laosha-email-salt:${botToken}`).digest('hex')
    : 'laosha-email-dev-salt';
  const digest = crypto.createHash('sha256').update(`${salt}:${raw}`).digest('hex');
  return `anon_email_${digest}`;
}
