import { SHARE_CONFIG } from './config.js';

const COPY_TOAST = 'Ссылка скопирована — можно отправить другу!';

export function resolveShareUrl() {
  const override = String(SHARE_CONFIG.url || '').trim();
  if (override) return override;
  try {
    return window.location.origin;
  } catch {
    return '';
  }
}

export function scoreShareText(score) {
  const n = Math.max(0, Number(score) || 0);
  const n10 = n % 10;
  const n100 = n % 100;
  const word = n10 === 1 && n100 !== 11
    ? 'очко'
    : n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)
      ? 'очка'
      : 'очков';
  return `Набрал ${n} ${word} в «Лаоше»! Попробуй побить мой рекорд:`;
}

function toast(message) {
  const root = document.getElementById('toasts');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  root.appendChild(el);
  window.setTimeout(() => el.remove(), 3200);
}

function copyWithTextarea(value) {
  const area = document.createElement('textarea');
  area.value = value;
  area.setAttribute('readonly', '');
  area.setAttribute('aria-hidden', 'true');
  area.style.position = 'fixed';
  area.style.top = '0';
  area.style.left = '-9999px';
  document.body.appendChild(area);
  area.focus();
  area.select();
  area.setSelectionRange(0, area.value.length);
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

export async function copyText(value) {
  const text = String(value ?? '');
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* insecure context or denied permission — try the textarea fallback */
  }
  return copyWithTextarea(text);
}

function inTelegramApp() {
  const tg = window.Telegram?.WebApp;
  if (!tg?.openTelegramLink) return false;
  if (tg.initData) return true;
  return Boolean(tg.platform && tg.platform !== 'unknown');
}

function openTelegramShare(url, text) {
  if (!inTelegramApp()) return false;
  const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
  window.Telegram.WebApp.openTelegramLink(shareUrl);
  return true;
}

async function copySharePayload(text, url, urlOnly = false) {
  const payload = urlOnly ? url : `${text}\n${url}`;
  const ok = await copyText(payload);
  toast(ok ? COPY_TOAST : 'Не получилось скопировать ссылку');
  return { method: 'copy', ok };
}

export async function shareApp(customText) {
  const title = SHARE_CONFIG.title;
  const text = String(customText || SHARE_CONFIG.text);
  const url = resolveShareUrl();

  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url });
      return { method: 'share' };
    } catch (error) {
      if (error?.name === 'AbortError') return { method: 'cancel' };
    }
  }

  if (openTelegramShare(url, text)) return { method: 'telegram' };

  return copySharePayload(text, url, false);
}

export async function copyAppLink() {
  return copySharePayload(SHARE_CONFIG.text, resolveShareUrl(), true);
}
