import { THEME_KEY } from './config.js';

const THEME_COLORS = {
  dark: '#111318',
  light: '#F8F6F0',
};

export function readThemePref() {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') return stored;
  } catch {
    /* private mode */
  }
  return 'dark';
}

export function resolveTheme(pref = readThemePref()) {
  if (pref === 'light' || pref === 'dark') return pref;
  try {
    return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

export function readTheme() {
  return resolveTheme(readThemePref());
}

export function applyTheme(theme, telegram) {
  const next = theme === 'light' ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  document.documentElement.style.colorScheme = next;
  const color = THEME_COLORS[next];
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', color);
  try {
    telegram?.setHeaderColor?.(color);
    telegram?.setBackgroundColor?.(color);
  } catch {
    /* Telegram API is optional */
  }
  return next;
}

export function persistTheme(theme) {
  const next = theme === 'light' || theme === 'dark' || theme === 'system' ? theme : 'dark';
  try { localStorage.setItem(THEME_KEY, next); } catch { /* ignore */ }
  return next;
}

export function setThemePref(pref, telegram) {
  persistTheme(pref);
  return applyTheme(resolveTheme(pref), telegram);
}

export function toggleTheme(telegram) {
  const next = readTheme() === 'light' ? 'dark' : 'light';
  persistTheme(next);
  return applyTheme(next, telegram);
}

export function themeLabel(theme = readThemePref()) {
  if (theme === 'light') return 'Светлая';
  if (theme === 'system') return 'Как в системе';
  return 'Тёмная';
}

export function watchSystemTheme(telegram) {
  try {
    const media = window.matchMedia?.('(prefers-color-scheme: light)');
    media?.addEventListener?.('change', () => {
      if (readThemePref() === 'system') applyTheme(resolveTheme('system'), telegram);
    });
  } catch {
    /* optional */
  }
}
