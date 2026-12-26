import { SHARE_CONFIG } from './config.js';

const COPY_TOAST = 'Ссылка скопирована — можно отправить другу!';
const SHARE_SHEET_TITLE = 'Поделиться «Лаошей»';
const COPY_BUTTON_LABEL = 'Скопировать ссылку';
const COPIED_BUTTON_LABEL = 'Скопировано';

let inFlight = false;
let shareSheetKeyHandler = null;
let copyResetTimer = 0;

export function resolveShareUrl(hostOverride) {
  const override = String(SHARE_CONFIG.url || '').trim();
  if (override) return override;
  const host = hostOverride || detectShareHost();
  const platformUrl = String(SHARE_CONFIG.platformUrls?.[host] || '').trim();
  if (platformUrl) return platformUrl;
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

export function shareLinks(url, text) {
  const safeUrl = String(url || '');
  const safeText = String(text || '');
  const encodedUrl = encodeURIComponent(safeUrl);
  const encodedText = encodeURIComponent(safeText);
  const whatsappText = encodeURIComponent(`${safeText} ${safeUrl}`.trim());
  return {
    telegram: `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`,
    whatsapp: `https://wa.me/?text=${whatsappText}`,
    vk: `https://vk.com/share.php?url=${encodedUrl}&title=${encodedText}`,
  };
}

export function canUseNativeShare(url) {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') return false;
  if (typeof navigator.canShare !== 'function') return true;
  try {
    return Boolean(navigator.canShare({ url }));
  } catch {
    return false;
  }
}

export function isShareInFlight() {
  return inFlight;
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

function writeClipboard(value) {
  try {
    if (navigator.clipboard?.writeText) {
      return Promise.resolve(navigator.clipboard.writeText(value)).then(() => true).catch(() => false);
    }
  } catch {
    /* clipboard may throw synchronously in restricted WebViews */
  }
  return Promise.resolve(false);
}

async function copyUrlReliably(url) {
  const syncOk = copyWithTextarea(url);
  const clipOk = await writeClipboard(url);
  return Boolean(syncOk || clipOk);
}

export async function copyText(value) {
  const text = String(value ?? '');
  const clipOk = await writeClipboard(text);
  if (clipOk) return true;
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
  try {
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
    window.Telegram.WebApp.openTelegramLink(shareUrl);
    return true;
  } catch {
    return false;
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function sheetRoot() {
  return document.getElementById('sheet');
}

function isShareSheetOpen() {
  const root = sheetRoot();
  return Boolean(root && !root.hidden && root.querySelector('.share-sheet'));
}

export function closeShareSheet() {
  const root = sheetRoot();
  if (shareSheetKeyHandler) {
    document.removeEventListener('keydown', shareSheetKeyHandler);
    shareSheetKeyHandler = null;
  }
  if (copyResetTimer) {
    window.clearTimeout(copyResetTimer);
    copyResetTimer = 0;
  }
  if (!root || !root.querySelector('.share-sheet')) return;
  root.hidden = true;
  root.innerHTML = '';
  root.onclick = null;
}

function selectShareUrl(input) {
  if (!input) return;
  try {
    input.focus();
    input.select();
    input.setSelectionRange(0, String(input.value || '').length);
  } catch {
    /* some WebViews ignore selection APIs */
  }
}

function markCopied(button) {
  if (!button) return;
  button.textContent = COPIED_BUTTON_LABEL;
  toast(COPY_TOAST);
  if (copyResetTimer) window.clearTimeout(copyResetTimer);
  copyResetTimer = window.setTimeout(() => {
    copyResetTimer = 0;
    if (button.isConnected !== false) button.textContent = COPY_BUTTON_LABEL;
  }, 1800);
}

export function openShareSheet({ title, text, url, selectUrl = false } = {}) {
  const root = sheetRoot();
  if (!root) return false;

  const shareUrl = String(url || resolveShareUrl());
  const shareText = String(text || SHARE_CONFIG.text);
  const heading = String(title || SHARE_SHEET_TITLE);
  const preview = heading === SHARE_SHEET_TITLE ? shareText : '';
  const links = shareLinks(shareUrl, shareText);

  closeShareSheet();

  root.hidden = false;
  root.innerHTML = `
    <div class="sheet share-sheet" role="dialog" aria-modal="true" aria-labelledby="share-sheet-title">
      <div class="handle"></div>
      <div class="share-sheet-head">
        <h3 id="share-sheet-title">${escapeHtml(heading)}</h3>
        <button class="icon-btn share-sheet-close" type="button" data-share-close aria-label="Закрыть">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
      </div>
      ${preview ? `<p class="lede share-sheet-preview">${escapeHtml(preview)}</p>` : ''}
      <label class="share-url-label" for="share-url">Ссылка</label>
      <input id="share-url" class="share-url" type="text" readonly value="${escapeHtml(shareUrl)}" inputmode="url" autocomplete="off" spellcheck="false">
      <button class="primary share-sheet-copy" type="button" data-share-copy>${COPY_BUTTON_LABEL}</button>
      <div class="share-messengers">
        <a class="ghost share-messenger" data-share-telegram href="${escapeHtml(links.telegram)}" target="_blank" rel="noopener noreferrer">Telegram</a>
        <a class="ghost share-messenger" data-share-whatsapp href="${escapeHtml(links.whatsapp)}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
        <a class="ghost share-messenger" data-share-vk href="${escapeHtml(links.vk)}" target="_blank" rel="noopener noreferrer">ВКонтакте</a>
      </div>
    </div>`;

  const input = root.querySelector('#share-url');
  const copyBtn = root.querySelector('[data-share-copy]');
  const closeBtn = root.querySelector('[data-share-close]');
  const telegramLink = root.querySelector('[data-share-telegram]');

  const onSelect = () => selectShareUrl(input);
  input?.addEventListener('focus', onSelect);
  input?.addEventListener('click', onSelect);

  root.onclick = (event) => {
    if (event.target === root) closeShareSheet();
  };
  closeBtn?.addEventListener('click', () => closeShareSheet());

  shareSheetKeyHandler = (event) => {
    if (event.key !== 'Escape') return;
    if (!isShareSheetOpen()) return;
    event.preventDefault();
    closeShareSheet();
  };
  document.addEventListener('keydown', shareSheetKeyHandler);

  copyBtn?.addEventListener('click', () => {
    const syncOk = copyWithTextarea(shareUrl);
    const clipPromise = writeClipboard(shareUrl);
    if (syncOk) markCopied(copyBtn);
    clipPromise.then((clipOk) => {
      if (clipOk && !syncOk) markCopied(copyBtn);
      if (!clipOk && !syncOk) {
        selectShareUrl(input);
        toast('Скопируй ссылку вручную');
      }
    });
  });

  telegramLink?.addEventListener('click', (event) => {
    if (!inTelegramApp()) return;
    event.preventDefault();
    try {
      window.Telegram.WebApp.openTelegramLink(telegramLink.href);
    } catch {
      /* keep the real href as a fallback if the Mini App bridge fails */
    }
  });

  if (selectUrl) selectShareUrl(input);
  return true;
}

function openShareFallback(title, text, url, selectUrl = false) {
  openShareSheet({ title, text, url, selectUrl });
  return { method: 'sheet', ok: true };
}

export async function shareApp(customText) {
  if (inFlight) return { method: 'busy', ok: false };

  const text = String(customText || SHARE_CONFIG.text);
  const url = resolveShareUrl();
  const title = customText ? text : SHARE_SHEET_TITLE;
  const nativeTitle = SHARE_CONFIG.title;

  inFlight = true;
  try {
    if (inTelegramApp()) {
      if (openTelegramShare(url, text)) return { method: 'telegram', ok: true };
      return openShareFallback(title, text, url);
    }

    if (canUseNativeShare(url)) {
      try {
        await navigator.share({ title: nativeTitle, text, url });
        return { method: 'share', ok: true };
      } catch (error) {
        if (error?.name === 'AbortError') return { method: 'cancel', ok: false };
      }
    }

    return openShareFallback(title, text, url);
  } finally {
    inFlight = false;
  }
}

export async function copyAppLink() {
  const url = resolveShareUrl();
  const ok = await copyUrlReliably(url);
  if (ok) {
    toast(COPY_TOAST);
    return { method: 'copy', ok: true };
  }
  openShareSheet({
    title: SHARE_SHEET_TITLE,
    text: SHARE_CONFIG.text,
    url,
    selectUrl: true,
  });
  return { method: 'sheet', ok: false };
}

/* ---------- Единое окно «Поделиться» для слова, подборки и набора ---------- */

export const SHARE_PLATFORMS = [
  ['telegram', 'Telegram'],
  ['max', 'MAX'],
  ['web', 'Сайт'],
];

export function detectShareHost() {
  try {
    const early = window.__laoshaLaunch || {};
    const all = `${early.hash ?? window.location.hash ?? ''}&${early.search ?? window.location.search ?? ''}`;
    if (/(^|[#?&])(WebAppData|WebAppPlatform)=/.test(all)) return 'max';
    if (
      /(^|[#?&])(tgWebAppData|tgWebAppPlatform|tgWebAppVersion)=/.test(all)
      || window.TelegramWebviewProxy
      || window.TelegramWebview
      || window.Telegram?.WebApp?.initData
    ) return 'telegram';
    const max = window.WebApp;
    if (max && max !== window.Telegram?.WebApp && max.initData) return 'max';
  } catch {
    /* ignore */
  }
  return 'web';
}

export function absoluteShareUrls(urls = {}, origin = '') {
  const web = String(urls.web || '');
  const base = String(origin || '').replace(/\/+$/, '');
  return {
    telegram: String(urls.telegram || ''),
    max: String(urls.max || ''),
    web: /^https?:\/\//.test(web) ? web : `${base}${web.startsWith('/') ? '' : '/'}${web}`,
  };
}

function primaryLabelFor(host, platform, nativeOk) {
  if (host === 'telegram' && platform === 'telegram') return 'Отправить в Telegram';
  if (host === 'web' && !nativeOk) return 'Копировать ссылку';
  return 'Поделиться';
}

/**
 * share: { kind, title, cards, urls, previewText, deckId? }
 * hooks: { onRevoke?, speak? }
 */
export function openUnifiedShareSheet(share = {}, hooks = {}) {
  const root = sheetRoot();
  if (!root) return false;
  const kind = share.kind === 'word' || share.kind === 'list' ? share.kind : 'deck';
  const cards = Array.isArray(share.cards) ? share.cards : [];
  const urls = absoluteShareUrls(share.urls || {}, (() => { try { return window.location.origin; } catch { return ''; } })());
  const previewText = String(share.previewText || '');
  const host = detectShareHost();
  let platform = host;
  const nativeOk = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  closeShareSheet();
  root.hidden = false;

  const count = cards.length;
  const countWord = count % 10 === 1 && count % 100 !== 11 ? 'слово' : (count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 12 || count % 100 > 14) ? 'слова' : 'слов');
  const previewHtml = kind === 'word'
    ? (() => {
      const c = cards[0] || {};
      return `
        <div class="share-preview share-preview-word">
          <div class="share-preview-hanzi">${escapeHtml(c.hanzi || share.title || '')}</div>
          <div class="share-preview-text">
            <div class="pinyin">${escapeHtml(c.pinyin || '')}</div>
            <div class="share-preview-ru">${escapeHtml(c.translation || '')}</div>
          </div>
        </div>`;
    })()
    : `
        <div class="share-preview share-preview-deck">
          <div class="share-preview-title">${escapeHtml(share.title || (kind === 'list' ? 'Подборка' : 'Набор'))}</div>
          <div class="meta">${kind === 'list' ? 'Подборка' : 'Набор'} · ${count} ${countWord}</div>
          <div class="share-preview-chips">${cards.slice(0, 6).map((c) => `<span>${escapeHtml(c.hanzi)}</span>`).join('')}${count > 6 ? `<span class="more">+${count - 6}</span>` : ''}</div>
        </div>`;

  root.innerHTML = `
    <div class="sheet share-sheet share-sheet-v2" role="dialog" aria-modal="true" aria-labelledby="share-sheet-title">
      <div class="handle"></div>
      <div class="share-sheet-head">
        <h3 id="share-sheet-title">Поделиться</h3>
        <button class="icon-btn share-sheet-close" type="button" data-share-close aria-label="Закрыть">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
      </div>
      ${previewHtml}
      <button class="primary share-primary" type="button" data-share-primary></button>
      <button class="ghost share-copy" type="button" data-share-copy-v2>Копировать ссылку</button>
      <div class="share-platform-switch" role="tablist" aria-label="Куда отправить ссылку">
        ${SHARE_PLATFORMS.map(([id, label]) => `<button type="button" role="tab" data-share-platform="${id}">${label}</button>`).join('')}
      </div>
      <p class="share-link-preview" data-share-link aria-live="polite"></p>
      <p class="meta share-privacy">По ссылке видны только слова — без твоих заметок и личных данных.</p>
      ${share.deckId && hooks.onRevoke ? '<button class="link-quiet share-revoke" type="button" data-share-revoke>Отозвать ссылку</button>' : ''}
    </div>`;

  const primary = root.querySelector('[data-share-primary]');
  const copyBtn = root.querySelector('[data-share-copy-v2]');
  const linkEl = root.querySelector('[data-share-link]');

  const currentUrl = () => urls[platform] || urls.web;

  const sync = () => {
    root.querySelectorAll('[data-share-platform]').forEach((btn) => {
      const on = btn.dataset.sharePlatform === platform;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (linkEl) linkEl.textContent = currentUrl();
    const label = primaryLabelFor(host, platform, nativeOk);
    primary.textContent = label;
    copyBtn.hidden = label === 'Копировать ссылку';
  };

  const copyCurrent = async () => {
    const ok = await copyUrlReliably(currentUrl());
    if (ok) {
      toast('Ссылка скопирована — можно отправлять');
      copyBtn.textContent = 'Скопировано';
      window.setTimeout(() => { if (copyBtn.isConnected !== false) copyBtn.textContent = 'Копировать ссылку'; }, 1800);
    } else {
      toast('Не вышло скопировать — выдели ссылку ниже вручную');
    }
    return ok;
  };

  root.querySelectorAll('[data-share-platform]').forEach((btn) => {
    btn.addEventListener('click', () => {
      platform = btn.dataset.sharePlatform;
      sync();
    });
  });

  copyBtn.addEventListener('click', copyCurrent);

  primary.addEventListener('click', async () => {
    const url = currentUrl();
    if (host === 'telegram' && platform === 'telegram' && window.Telegram?.WebApp?.openTelegramLink) {
      try {
        window.Telegram.WebApp.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(previewText)}`);
        return;
      } catch {
        /* fall through to copy */
      }
    }
    if (platform !== 'telegram' || host !== 'telegram') {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && !(host === 'web' && !nativeOk)) {
        try {
          await navigator.share({ title: 'Лаоша', text: previewText, url });
          return;
        } catch (error) {
          if (error?.name === 'AbortError') return;
        }
      }
    }
    await copyCurrent();
  });

  root.querySelector('[data-share-close]')?.addEventListener('click', () => closeShareSheet());
  root.onclick = (event) => {
    if (event.target === root) closeShareSheet();
  };
  shareSheetKeyHandler = (event) => {
    if (event.key !== 'Escape') return;
    if (!isShareSheetOpen()) return;
    event.preventDefault();
    closeShareSheet();
  };
  document.addEventListener('keydown', shareSheetKeyHandler);

  const revoke = root.querySelector('[data-share-revoke]');
  revoke?.addEventListener('click', async () => {
    try {
      await hooks.onRevoke();
      closeShareSheet();
    } catch (error) {
      toast(error?.message || 'Не получилось отозвать ссылку');
    }
  });

  sync();
  return true;
}
