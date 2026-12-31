import HanziWriter from '/vendor/hanzi-writer.js';
import { mascotImg } from './mascot.js';
import { icon } from './icons.js';
import { pinyinForCharacter } from '/shared/pinyin.js';

const HAN = /\p{Script=Han}/u;

let writer = null;
let hintTimer = 0;
let strokeIndex = 0;
let missCount = 0;
let loadToken = 0;
let peekTimer = 0;

export function hanChars(text) {
  return [...String(text || '')].filter((ch) => HAN.test(ch));
}

export function practiceItems(cards, dictionary, { fallback = false, hskLevel = 1 } = {}) {
  const maxLevel = Number(hskLevel) === 2 ? 2 : 1;
  const levelWords = dictionary.filter((word) => {
    const level = Number(word.hsk);
    return level >= 1 && level <= maxLevel;
  });
  const source = cards.length ? cards : (fallback ? levelWords : []);
  const items = [];
  const seen = new Set();
  for (const entry of source) {
    const hanzi = entry.hanzi;
    const chars = hanChars(hanzi);
    if (!chars.length) continue;
    const key = hanzi;
    if (seen.has(key)) continue;
    seen.add(key);
    items.push({
      hanzi,
      pinyin: entry.pinyin,
      translation: entry.translation || entry.ru,
      chars,
    });
  }
  if (items.length || !fallback) return items;
  return levelWords.slice(0, 24).map((word) => ({
    hanzi: word.hanzi,
    pinyin: word.pinyin,
    translation: word.ru,
    chars: hanChars(word.hanzi),
  }));
}

function colors() {
  const light = document.documentElement.getAttribute('data-theme') === 'light';
  return {
    strokeColor: light ? '#202124' : '#F6F4EE',
    outlineColor: light ? 'rgba(32,33,36,0.16)' : 'rgba(246,244,238,0.2)',
    drawingColor: light ? '#C83F32' : '#EF6250',
    highlightColor: light ? '#C99A45' : '#E5BA66',
  };
}

function levelOptions(level) {
  if (level === 'memory') {
    return { showOutline: false, showHintAfterMisses: false };
  }
  if (level === 'medium') {
    return { showOutline: true, showHintAfterMisses: false };
  }
  return { showOutline: true, showHintAfterMisses: 1 };
}

async function loadCharData(char) {
  const res = await fetch(`/api/hanzi/${encodeURIComponent(char)}`);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Нет данных о чертах');
  }
  return res.json();
}

function clearHint() {
  window.clearTimeout(hintTimer);
  hintTimer = 0;
}

function showNextHint(level) {
  if (!writer || level !== 'easy') return;
  clearHint();
  try {
    writer.highlightStroke(strokeIndex);
  } catch {
    /* writer may already be gone */
  }
}

export function unmountHandwriting() {
  clearHint();
  window.clearTimeout(peekTimer);
  peekTimer = 0;
  loadToken += 1;
  writer = null;
  const target = document.getElementById('hanzi-target');
  if (target) target.innerHTML = '';
}

function startQuiz(session, hooks, token, level, opts) {
  if (!writer || token !== loadToken) return;
  const status = document.getElementById('write-status');
  writer.quiz({
    showHintAfterMisses: opts.showHintAfterMisses,
    highlightOnComplete: true,
    onMistake: () => {
      missCount += 1;
      hooks.haptic?.('warning');
      hooks.onMistake?.();
      if (status) {
        status.textContent = missCount >= 2
          ? 'Черта пока другая. Можно повторить ещё раз.'
          : 'Порядок черт важен. Попробуй ещё раз.';
      }
      if (level === 'medium' && missCount >= 2 && writer) {
        writer.showOutline();
        writer.highlightStroke(strokeIndex);
      }
    },
    onCorrectStroke: (strokeData) => {
      strokeIndex = (strokeData?.strokeNum ?? strokeIndex) + 1;
      missCount = 0;
      hooks.haptic?.('light');
      if (status) status.textContent = 'Верно. Следующая черта.';
      showNextHint(level);
    },
    onComplete: () => {
      hooks.haptic?.('success');
      hooks.onCharComplete?.();
    },
  });
  if (status) {
    status.textContent = level === 'memory'
      ? 'Сетка пустая: напиши знак по памяти.'
      : level === 'medium'
        ? 'Есть бледный контур. Подсказка появится после пары ошибок.'
        : 'Бледный контур и подсказка следующей черты.';
  }
  showNextHint(level);
}

export async function mountHandwriting(session, hooks) {
  unmountHandwriting();
  const token = loadToken;
  const item = session.items[session.index];
  const target = document.getElementById('hanzi-target');
  const status = document.getElementById('write-status');
  if (!item || !target) return;

  const char = item.chars[session.charIndex];
  strokeIndex = 0;
  missCount = 0;
  if (status) status.textContent = 'Загружаю порядок черт…';

  let data;
  try {
    data = await loadCharData(char);
  } catch (error) {
    if (token !== loadToken) return;
    session.missing = error.message || 'Для этого знака нет данных о чертах';
    if (status) status.textContent = session.missing;
    hooks.onMissing?.(char);
    return;
  }
  if (token !== loadToken) return;
  session.missing = '';

  const size = Math.round(target.getBoundingClientRect().width) || 260;
  const palette = colors();
  const level = session.level;
  const opts = levelOptions(level);

  writer = HanziWriter.create(target, char, {
    width: size,
    height: size,
    padding: 18,
    showCharacter: false,
    showOutline: opts.showOutline,
    strokeColor: palette.strokeColor,
    outlineColor: palette.outlineColor,
    drawingColor: palette.drawingColor,
    highlightColor: palette.highlightColor,
    drawingWidth: 18,
    charDataLoader: () => data,
    onLoadCharDataError: () => {
      session.missing = 'Не удалось показать этот иероглиф';
      if (status) status.textContent = session.missing;
    },
  });

  writer.hideCharacter({ duration: 0 });
  if (!opts.showOutline) writer.hideOutline({ duration: 0 });
  startQuiz(session, hooks, token, level, opts);
}

export async function animateCurrentStrokes(session) {
  if (!writer) return;
  const status = document.getElementById('write-status');
  if (status) status.textContent = 'Смотри порядок черт.';
  try {
    writer.showCharacter({ duration: 0 });
    await writer.animateCharacter();
  } catch {
    /* animation can be interrupted by remount */
  }
  if (!writer) return;
  writer.hideCharacter({ duration: 0 });
  const opts = levelOptions(session?.level);
  if (!opts.showOutline) writer.hideOutline({ duration: 0 });
  else writer.showOutline({ duration: 0 });
}

export function peekCharacter(session) {
  if (!writer) return;
  window.clearTimeout(peekTimer);
  try {
    writer.showCharacter({ duration: 120 });
    if (session?.level !== 'memory') writer.showOutline({ duration: 120 });
  } catch {
    return;
  }
  peekTimer = window.setTimeout(() => {
    if (!writer) return;
    writer.hideCharacter({ duration: 180 });
    if (session?.level === 'memory') writer.hideOutline({ duration: 0 });
  }, 1000);
}

export function renderHandwriting(session, { esc, pyHtml }) {
  if (!session) return '<p class="empty">Готовлю прописи…</p>';
  if (!session.items.length) {
    return `
      <button class="back-link" type="button" data-action="go-practice">← К практике</button>
      <p class="empty">Пока нет знакомых иероглифов для прописей. Добавь свои слова или пройди урок 1 — или включи свободную практику.</p>
      <div class="stack empty-actions">
        <button class="primary" type="button" data-action="add-word">Добавить слово</button>
        <button class="ghost" type="button" data-lesson="tones">Начать урок 1</button>
        <button class="ghost" type="button" data-practice-scope="free">Все слова курса (свободная практика)</button>
      </div>`;
  }
  if (session.done) {
    return `
      <button class="back-link" type="button" data-action="go-practice">← К практике</button>
      <div class="summary">
        ${mascotImg('happy', 'mascot-figure', 'Лаоша радуется')}
        <p class="eyebrow">прописи</p>
        <h2>Знаки написаны</h2>
        <p class="lede">Лаоша доволен. Можно пройти ещё круг или вернуться к плану дня.</p>
      </div>
      <div class="stack" style="margin-top:16px">
        <button class="primary" type="button" data-action="start-write">Ещё прописи</button>
        <button class="ghost" type="button" data-action="go-practice">К практике</button>
      </div>`;
  }

  const item = session.items[session.index];
  const char = item.chars[session.charIndex];
  const memory = session.level === 'memory';
  const levels = [
    ['easy', 'Легко'],
    ['medium', 'Средне'],
    ['memory', 'По памяти'],
  ];
  const picker = session.items.length > 1 || item.chars.length > 1
    ? `<div class="filters write-picker" aria-label="Выбор знака">
        ${session.items.map((entry, index) => entry.chars.map((glyph, charIndex) => {
          const on = index === session.index && charIndex === session.charIndex;
          const label = memory ? `${entry.translation}` : glyph;
          return `<button class="chip ${on ? 'on' : ''}" type="button" data-write-pick="${index}:${charIndex}">${esc(memory ? `${charIndex + 1}` : glyph)}<small>${esc(pinyinForCharacter(entry.hanzi, entry.pinyin, charIndex))}</small></button>`;
        }).join('')).join('')}
      </div>`
    : '';
  return `
    <button class="back-link" type="button" data-action="go-practice">← К практике</button>
    <div class="write-hero">
      ${mascotImg('write', 'mascot-figure', 'Лаоша пишет иероглиф')}
      <div>
        <p class="eyebrow">прописи · ${session.index + 1} из ${session.items.length}</p>
        <h2>Черта за чертой</h2>
      </div>
    </div>
    <div class="segment three" role="group" aria-label="Сложность прописей">
      ${levels.map(([id, label]) => `<button type="button" data-write-level="${id}" class="${session.level === id ? 'on' : ''}">${label}</button>`).join('')}
    </div>
    <div class="write-meta">
      ${memory
        ? `<div class="write-hanzi write-hanzi-hidden" aria-hidden="true">?</div>`
        : `<div class="write-hanzi">${esc(item.hanzi)}</div>`}
      <div class="pinyin">${pyHtml(item.pinyin)}</div>
      <p class="lede">${esc(item.translation)}</p>
      <p class="meta">${memory
        ? `Пишем по памяти${item.chars.length > 1 ? ` · знак ${session.charIndex + 1} из ${item.chars.length}` : ''}`
        : `Сейчас пишем: ${esc(char)}${item.chars.length > 1 ? ` · знак ${session.charIndex + 1} из ${item.chars.length}` : ''}`}</p>
    </div>
    ${picker}
    <div class="tianzige" id="tianzige">
      <div id="hanzi-target"></div>
    </div>
    <p class="write-status" id="write-status"></p>
    <div class="row write-tools" style="justify-content:center;margin-bottom:12px;flex-wrap:wrap">
      <button class="icon-btn" type="button" data-speak-text="${esc(item.hanzi)}" aria-label="Прослушать">
        ${icon('speaker')}
      </button>
      <button class="icon-btn" type="button" data-share-write="1" aria-label="Поделиться словом" title="Поделиться">${icon('share')}</button>
      <button class="chip" type="button" data-action="write-animate">Показать порядок черт</button>
      ${memory ? '<button class="chip" type="button" data-action="write-peek">Подглядеть на 1 сек</button>' : ''}
      <button class="chip" type="button" data-action="write-skip">Другой знак</button>
    </div>`;
}
