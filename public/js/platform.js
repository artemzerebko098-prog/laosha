/*
 * Определяет, где открыто приложение (MAX, Telegram или обычный браузер), и подгружает нужный SDK
 * НЕ блокируя первый экран: если telegram.org или st.max.ru недоступны, приложение всё равно стартует.
 * Вход при этом работает и без SDK: стартовые данные берутся из #WebAppData=... / #tgWebAppData=... в адресе.
 */

const MAX_SDK = 'https://st.max.ru/js/max-web-app.js';
const TELEGRAM_SDK = 'https://telegram.org/js/telegram-web-app.js';
const MAX_WAIT_MS = 1500;
const TELEGRAM_WAIT_MS = 2000;

function launchSource() {
  // index.html запоминает адрес запуска до загрузки любых скриптов
  const early = window.__laoshaLaunch || {};
  const hash = String(early.hash ?? window.location.hash ?? '');
  const search = String(early.search ?? window.location.search ?? '');
  return { hash, search, all: `${hash}&${search}` };
}

function hasParam(source, name) {
  return new RegExp(`(^|[#?&])${name}=`).test(source);
}

function rawParam(source, name) {
  const match = new RegExp(`(?:^|[#?&])${name}=([^&]*)`).exec(source);
  if (!match) return '';
  try { return decodeURIComponent(match[1]); } catch { return ''; }
}

function sessionHas(key) {
  try { return Boolean(window.sessionStorage?.getItem(key)); } catch { return false; }
}

export function detectHost() {
  const { all } = launchSource();
  if (hasParam(all, 'WebAppData') || hasParam(all, 'WebAppPlatform')) return 'max';
  if (
    hasParam(all, 'tgWebAppData')
    || hasParam(all, 'tgWebAppPlatform')
    || hasParam(all, 'tgWebAppVersion')
    || window.TelegramWebviewProxy
    || window.TelegramWebview
    || window.Telegram?.WebApp?.initData
    || sessionHas('__telegram__initParams')
  ) return 'telegram';
  return 'web';
}

function loadScript(src, waitMs) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };
    try {
      const script = document.createElement('script');
      script.src = src;
      script.async = true;
      script.addEventListener('load', () => { const late = settled; done(true); if (late) loadScript.onLate?.(src); });
      script.addEventListener('error', () => done(false));
      document.head.appendChild(script);
    } catch {
      done(false);
      return;
    }
    window.setTimeout(() => done(false), waitMs);
  });
}

function currentTelegram() {
  return window.Telegram?.WebApp || null;
}

function currentMax() {
  const app = window.WebApp;
  if (!app || app === window.Telegram?.WebApp) return null;
  return app;
}

function telegramInitData(tg, source) {
  if (tg?.initData) return String(tg.initData);
  const fromHash = rawParam(source, 'tgWebAppData');
  if (fromHash) return fromHash;
  try {
    const saved = JSON.parse(window.sessionStorage?.getItem('__telegram__initParams') || 'null');
    if (saved && typeof saved.tgWebAppData === 'string') return saved.tgWebAppData;
  } catch { /* ignore */ }
  return '';
}

function maxInitData(app, source) {
  if (typeof app?.initData === 'string' && app.initData) return app.initData; // как есть, без пересборки
  return rawParam(source, 'WebAppData');
}

/**
 * Никогда не бросает исключений и не ждёт дольше нескольких секунд.
 * @returns {Promise<{kind: 'max'|'telegram'|'web', tg: object|null, max: object|null, initData: string}>}
 */
export async function initPlatform({ onLate } = {}) {
  const kind = detectHost();
  const { all } = launchSource();
  loadScript.onLate = onLate ? () => { try { onLate(snapshot(kind, all)); } catch { /* ignore */ } } : null;
  try {
    if (kind === 'max' && !currentMax()) await loadScript(MAX_SDK, MAX_WAIT_MS);
    if (kind === 'telegram' && !currentTelegram()) await loadScript(TELEGRAM_SDK, TELEGRAM_WAIT_MS);
  } catch { /* SDK is optional */ }
  return snapshot(kind, all);
}

function snapshot(kind, source) {
  const tg = kind === 'telegram' ? currentTelegram() : null;
  const max = kind === 'max' ? currentMax() : null;
  let initData = '';
  try {
    initData = kind === 'max' ? maxInitData(max, source) : kind === 'telegram' ? telegramInitData(tg, source) : '';
  } catch { initData = ''; }
  return { kind, tg, max, initData };
}
