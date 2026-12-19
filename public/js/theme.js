import { THEME_KEY } from './config.js';

const THEME_COLORS = {
  dark: '#0d0d0f',
  light: '#f3eee4',
};

export function readTheme() {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === 'light' || stored === 'dark') return stored;
  } catch {
    /* private mode */
  }
  return 'dark';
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
  const next = theme === 'light' ? 'light' : 'dark';
  try { localStorage.setItem(THEME_KEY, next); } catch { /* ignore */ }
  return next;
}

export function toggleTheme(telegram) {
  const next = readTheme() === 'light' ? 'dark' : 'light';
  persistTheme(next);
  return applyTheme(next, telegram);
}

export function themeLabel(theme = readTheme()) {
  return theme === 'light' ? 'Светлая' : 'Ночная';
}
