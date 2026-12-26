import {
  buildMahjongBoard,
  gamePool,
  mahjongMatch,
  mahjongPairCount,
  mahjongPoints,
  mahjongTimeBonus,
  readHighScore,
  writeHighScore,
} from '/shared/arcade.js';
import { renderArcadeSummary } from './arcade.js';
import { mascotImg } from './mascot.js';
import { sfx, unlockAudio } from './sfx.js';

const timers = new Set();
let session = null;

function later(fn, ms) {
  const id = window.setTimeout(() => {
    timers.delete(id);
    fn();
  }, ms);
  timers.add(id);
  return id;
}

function clearTimers() {
  for (const id of timers) window.clearTimeout(id);
  timers.clear();
}
let hooks = {};
let lastTs = 0;
let raf = 0;

function dealBoard(state) {
  const width = document.getElementById('view')?.clientWidth || window.innerWidth || 390;
  const pairs = mahjongPairCount(state.pool.length, width);
  state.tiles = buildMahjongBoard(state.pool, { pairs, mode: state.matchMode });
  state.selected = null;
  state.lock = false;
  state.boardMistakes = 0;
  state.boardPairs = pairs;
  state.matched = 0;
}

function stopClock() {
  window.cancelAnimationFrame(raf);
  raf = 0;
}

function tick(ts) {
  if (!session?.playing) return;
  const dt = Math.min(0.05, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  session.timeLeft = Math.max(0, session.timeLeft - dt);
  const clock = document.getElementById('mahjong-time');
  const bar = document.getElementById('mahjong-bar');
  if (clock) clock.textContent = `${Math.ceil(session.timeLeft)} с`;
  if (bar) bar.style.width = `${Math.max(0, (session.timeLeft / (session.duration || 60)) * 100)}%`;
  if (session.timeLeft <= 0) {
    endGame(session);
    return;
  }
  raf = window.requestAnimationFrame(tick);
}

function endGame(state) {
  state.playing = false;
  clearTimers();
  state.lock = false;
  state.over = true;
  state.best = writeHighScore('mahjong', state.score);
  stopClock();
  sfx.over();
  hooks.onOver?.();
}

function paintHud(state) {
  const hud = document.querySelector('.game-hud');
  if (!hud) return;
  hud.innerHTML = `
    <b>Очки ${state.score}</b>
    <span class="meta">пары ${state.pairs}</span>
    <span class="meta">серия ${state.combo}</span>
    <span id="mahjong-time">${Math.ceil(state.timeLeft)} с</span>`;
}

function flashTiles(uids, cls) {
  uids.forEach((uid) => {
    document.querySelector(`[data-tile="${uid}"]`)?.classList.add(cls);
  });
}

function chooseTile(state, uid) {
  if (!state.playing || state.lock) return;
  const tile = state.tiles.find((item) => item.uid === uid && !item.gone);
  if (!tile) return;
  unlockAudio();
  if (state.selected === uid) {
    state.selected = null;
    hooks.onHud?.();
    renderBoard(state);
    return;
  }
  if (!state.selected) {
    state.selected = uid;
    renderBoard(state);
    return;
  }
  const first = state.tiles.find((item) => item.uid === state.selected);
  state.lock = true;
  if (mahjongMatch(first, tile)) {
    state.combo += 1;
    const gained = mahjongPoints(state.combo);
    state.score += gained;
    state.pairs += 1;
    state.matched += 1;
    state.hits = (state.hits || 0) + 1;
    state.hitWords = [...(state.hitWords || []), { hanzi: first.hanzi, pinyin: first.pinyin, translation: first.translation }];
    hooks.speak?.(first.hanzi, 1);
    first.gone = true;
    tile.gone = true;
    state.selected = null;
    hooks.haptic?.('success');
    sfx.match();
    if (state.combo >= 3) sfx.combo();
    if (state.combo > 0 && state.combo % 4 === 0) hooks.praise?.('game');
    paintHud(state);
    flashTiles([first.uid, tile.uid], 'match');
    later(() => {
      if (session !== state || !state.playing) return;
      state.lock = false;
      if (state.matched >= state.boardPairs) {
        const clean = state.boardMistakes === 0;
        let added = 0;
        if (clean) {
          const bonus = mahjongTimeBonus(state.timeLeft, state.bonusGiven || 0);
          state.timeLeft = bonus.timeLeft;
          state.bonusGiven = bonus.bonusGiven;
          added = bonus.added;
        }
        sfx.clear();
        if (clean && added > 0) state.teach = `Чистая доска! +${Math.round(added)} с`;
        else if (clean) state.teach = 'Чистая доска!';
        else state.teach = 'Доска собрана';
        dealBoard(state);
        hooks.onHud?.();
        renderBoard(state);
        later(() => {
          if (session === state) {
            state.teach = '';
            hooks.onHud?.();
          }
        }, 1200);
        return;
      }
      renderBoard(state);
    }, 220);
    return;
  }
  state.combo = 0;
  state.boardMistakes += 1;
  hooks.haptic?.('error');
  const missed = {
    hanzi: first?.hanzi || tile.hanzi,
    pinyin: first?.pinyin || tile.pinyin,
    translation: first?.translation || tile.translation,
  };
  state.misses = (state.misses || 0) + 1;
  state.missedWords = [...(state.missedWords || []), missed];
  // errors are collected and reported once per unique word at the end of the round
  state.pendingErrors = state.pendingErrors || [];
  if (!state.pendingErrors.some((item) => item.hanzi === missed.hanzi)) state.pendingErrors.push(missed);
  sfx.wrong();
  hooks.speak?.(missed.hanzi, 1);
  flashTiles([first.uid, tile.uid], 'wrong');
  paintHud(state);
  later(() => {
    if (session !== state) return;
    state.selected = null;
    state.lock = false;
    renderBoard(state);
  }, 380);
}

function renderBoard(state) {
  const grid = document.getElementById('mahjong-grid');
  if (!grid) return;
  const width = document.getElementById('view')?.clientWidth || 390;
  const cols = width < 420 ? 2 : 4;
  grid.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  grid.innerHTML = state.tiles.map((tile) => {
    if (tile.gone) return `<div class="mj-tile gone" aria-hidden="true"></div>`;
    const selected = state.selected === tile.uid ? ' selected' : '';
    const kind = tile.side === 'hanzi' ? 'hanzi' : 'gloss';
    return `<button class="mj-tile ${kind}${selected}" type="button" data-tile="${tile.uid}">${tile.label}</button>`;
  }).join('');
}

export function createMahjongSession(cards, dictionary, matchMode = 'ru', poolOptions = {}) {
  return {
    kind: 'mahjong',
    pool: gamePool(cards, dictionary, poolOptions),
    matchMode: matchMode === 'pinyin' ? 'pinyin' : 'ru',
    playing: false,
    over: false,
    score: 0,
    combo: 0,
    pairs: 0,
    best: readHighScore('mahjong'),
    timeLeft: poolOptions.duration || 60,
    duration: poolOptions.duration || 60,
    hits: 0,
    misses: 0,
    hitWords: [],
    missedWords: [],
    pendingErrors: [],
    bonusGiven: 0,
    tiles: [],
    selected: null,
    lock: false,
    teach: '',
    boardMistakes: 0,
    boardPairs: 0,
    matched: 0,
  };
}

export function startMahjongRound(state) {
  if (state.pool.length < 4) return;
  unlockAudio();
  state.playing = true;
  state.over = false;
  state.score = 0;
  state.combo = 0;
  state.pairs = 0;
  state.timeLeft = state.duration || 60;
  state.hits = 0;
  state.misses = 0;
  state.hitWords = [];
  state.missedWords = [];
  state.pendingErrors = [];
  state.bonusGiven = 0;
  state.teach = '';
  clearTimers();
  dealBoard(state);
  lastTs = 0;
  stopClock();
  raf = window.requestAnimationFrame(tick);
}

export function unmountMahjong() {
  stopClock();
  clearTimers();
  session = null;
}

export function mountMahjong(state, nextHooks) {
  unmountMahjong();
  session = state;
  hooks = nextHooks || {};
  const grid = document.getElementById('mahjong-grid');
  if (!grid) return;
  renderBoard(state);
  grid.onclick = (event) => {
    const button = event.target.closest('[data-tile]');
    if (!button) return;
    chooseTile(state, button.getAttribute('data-tile'));
  };
  if (state.playing) {
    lastTs = 0;
    raf = window.requestAnimationFrame(tick);
  }
}

export function renderMahjong(state, { esc }) {
  if (!state) return '<p class="empty">Готовлю маджонг…</p>';
  if (state.pool.length < 4) {
    return `
      <button class="back-link" type="button" data-action="go-games">← К играм</button>
      <p class="empty">Для игры нужно хотя бы 4 слова. Добавь свои слова или пройди урок 1 — или включи свободную практику.</p>
      <div class="stack empty-actions">
        <button class="primary" type="button" data-action="add-word">Добавить слово</button>
        <button class="ghost" type="button" data-lesson="tones">Начать урок 1</button>
        <button class="ghost" type="button" data-action="game-random-source">Случайные слова из словаря</button>
      </div>`;
  }
  if (!state.playing && !state.over) {
    return `
      <div class="game-lobby">
        <button class="back-link" type="button" data-action="go-games">← К играм</button>
        <section class="hello">
          ${mascotImg('tea', 'hero-avatar', 'Лаоша')}
          <div>
            <p class="eyebrow">блиц</p>
            <h2>Маджонг-блиц</h2>
            <p>Найди пары: иероглиф и его перевод. 60 секунд, комбо и новая доска сразу после сборки. Рекорд: ${state.best}.</p>
          </div>
        </section>
        <div class="segment" role="group" aria-label="Пара к иероглифу">
          <button type="button" data-game-mode="ru" class="${state.matchMode === 'ru' ? 'on' : ''}">Перевод</button>
          <button type="button" data-game-mode="pinyin" class="${state.matchMode === 'pinyin' ? 'on' : ''}">Пиньинь</button>
        </div>
        <button class="primary" type="button" data-action="game-start">Начать блиц</button>
      </div>`;
  }
  if (state.over) {
    return renderArcadeSummary(state, { esc, replay: 'Сыграть ещё раз', back: 'open-mahjong' });
  }
  return `
    <div class="game-shell mahjong-shell">
      <div class="game-top">
        <button class="back-link" type="button" data-action="go-games">← К играм</button>
        <button class="chip mute-btn" type="button" data-action="toggle-mute">${state.muted ? 'Звук выкл.' : 'Звук вкл.'}</button>
      </div>
      <div class="game-hud">
        <b>Очки ${state.score}</b>
        <span class="meta">пары ${state.pairs}</span>
        <span class="meta">серия ${state.combo}</span>
        <span id="mahjong-time">${Math.ceil(state.timeLeft)} с</span>
      </div>
      <div class="progress-line mahjong-timer"><i id="mahjong-bar" style="width:${Math.max(0, (state.timeLeft / (state.duration || 60)) * 100)}%"></i></div>
      <div id="game-teach-slot"><div class="game-teach">${state.teach ? esc(state.teach) : 'Найди пару: иероглиф и перевод'}</div></div>
      ${state.voiceHint ? `<div class="game-voice-hint meta">${esc(state.voiceHint)}</div>` : ''}
      <div class="mj-grid" id="mahjong-grid" data-game="mahjong"></div>
    </div>`;
}

export function refreshMahjongHud(state, { esc }) {
  paintHud(state);
  const teachHost = document.getElementById('game-teach-slot');
  if (teachHost) {
    teachHost.innerHTML = `<div class="game-teach">${state.teach ? esc(state.teach) : 'Найди пару: иероглиф и перевод'}</div>`;
  }
  return Boolean(document.getElementById('mahjong-grid'));
}
