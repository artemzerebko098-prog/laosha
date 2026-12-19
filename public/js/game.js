import { GAME_SCORE_KEY } from './config.js';

const mascot = new Image();
mascot.src = '/images/laosha-avatar.jpg';

let raf = 0;
let running = false;
let canvas = null;
let ctx = null;
let keys = { left: false, right: false };
let pointerX = null;
let holdDir = 0;
let lastTs = 0;
let session = null;
let hooks = {};
let teachTimer = 0;

function highScore() {
  try { return Number(localStorage.getItem(GAME_SCORE_KEY) || 0) || 0; } catch { return 0; }
}

function saveHighScore(score) {
  const best = Math.max(highScore(), score);
  try { localStorage.setItem(GAME_SCORE_KEY, String(best)); } catch { /* ignore */ }
  return best;
}

function themePaint() {
  const light = document.documentElement.getAttribute('data-theme') === 'light';
  return {
    bg: light ? '#f7f0e4' : '#141518',
    ink: light ? '#2a241e' : '#f3efe7',
    muted: light ? '#6d645b' : '#a39c92',
    tile: light ? '#fffdf8' : '#2a2d34',
    line: light ? 'rgba(42,36,30,0.28)' : 'rgba(243,239,231,0.22)',
    accent: light ? '#c24b3c' : '#d85a48',
    brass: light ? '#8d6a38' : '#d4b483',
    basket: light ? '#c9a36a' : '#d4b483',
  };
}

export function gamePool(cards, dictionary) {
  const source = (cards.length >= 4 ? cards : dictionary.filter((word) => word.hsk === 1))
    .map((entry) => ({
      hanzi: entry.hanzi,
      pinyin: entry.pinyin,
      translation: entry.translation || entry.ru,
    }))
    .filter((entry) => entry.hanzi && entry.translation);
  const unique = [];
  const seen = new Set();
  for (const item of source) {
    if (seen.has(item.hanzi)) continue;
    seen.add(item.hanzi);
    unique.push(item);
  }
  return unique;
}

export function createGameSession(cards, dictionary, promptMode = 'both') {
  const pool = gamePool(cards, dictionary);
  return {
    pool,
    promptMode,
    playing: false,
    over: false,
    score: 0,
    combo: 0,
    hearts: 3,
    best: highScore(),
    target: null,
    teach: '',
  };
}

function pickTarget(pool, previous) {
  const choices = pool.filter((item) => item.hanzi !== previous?.hanzi);
  const list = choices.length ? choices : pool;
  return list[Math.floor(Math.random() * list.length)];
}

function spawnWave(state, width) {
  const target = pickTarget(state.pool, state.target);
  state.target = target;
  const distractors = [];
  const shuffled = [...state.pool].sort(() => Math.random() - 0.5);
  for (const item of shuffled) {
    if (item.hanzi === target.hanzi) continue;
    distractors.push(item);
    if (distractors.length === 3) break;
  }
  const maxDistractors = width < 420 ? 2 : 3;
  const pieces = [target, ...distractors.slice(0, maxDistractors)].sort(() => Math.random() - 0.5);
  const margin = 36;
  const usable = Math.max(80, width - margin * 2);
  state.drops = pieces.map((item, index) => ({
    ...item,
    x: margin + (usable * (index + 0.5)) / pieces.length,
    y: 26 + index * 54,
    speed: 42 + Math.random() * 22 + Math.min(32, state.score * 0.3),
    caught: false,
    missed: false,
  }));
}

function resizeCanvas() {
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.round(rect.width * dpr));
  const height = Math.max(1, Math.round(rect.height * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  canvas.dataset.cssW = String(rect.width);
  canvas.dataset.cssH = String(rect.height);
}

function syncCanvasSize() {
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  if (canvas.dataset.cssW !== String(rect.width) || canvas.dataset.cssH !== String(rect.height)) {
    resizeCanvas();
  }
}

function drawBasket(paint, x, y, w) {
  ctx.fillStyle = paint.basket;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.42, y);
  ctx.lineTo(x + w * 0.42, y);
  ctx.lineTo(x + w * 0.32, y + 22);
  ctx.lineTo(x - w * 0.32, y + 22);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = paint.line;
  ctx.stroke();
}

function draw(state) {
  if (!canvas || !ctx) return;
  syncCanvasSize();
  const paint = themePaint();
  const width = canvas.getBoundingClientRect().width;
  const height = canvas.getBoundingClientRect().height;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = paint.bg;
  ctx.fillRect(0, 0, width, height);

  for (const drop of state.drops || []) {
    if (drop.caught || drop.missed) continue;
    ctx.fillStyle = paint.tile;
    ctx.strokeStyle = paint.line;
    ctx.lineWidth = 1;
    const fontSize = drop.hanzi.length > 2 ? 20 : 26;
    const tw = Math.max(52, Math.min(118, drop.hanzi.length * (fontSize + 4) + 18));
    roundRect(drop.x - tw / 2, drop.y - 22, tw, 44, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = paint.ink;
    ctx.font = `600 ${fontSize}px "Noto Serif SC", serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(drop.hanzi, drop.x, drop.y + 1);
  }

  const px = state.playerX;
  const py = height - 78;
  if (mascot.complete) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(px, py - 18, 28, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(mascot, px - 28, py - 50, 56, 68);
    ctx.restore();
    ctx.strokeStyle = paint.line;
    ctx.beginPath();
    ctx.arc(px, py - 18, 28, 0, Math.PI * 2);
    ctx.stroke();
  }
  drawBasket(paint, px, py + 10, 78);
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function catchDrop(state, drop) {
  drop.caught = true;
  if (drop.hanzi === state.target.hanzi) {
    state.combo += 1;
    state.score += 10 + Math.min(20, state.combo * 2);
    hooks.haptic?.('success');
    if (state.combo > 0 && state.combo % 4 === 0) hooks.praise?.('game');
    spawnWave(state, canvas.getBoundingClientRect().width);
    hooks.onHud?.();
    return;
  }
  state.combo = 0;
  state.hearts -= 1;
  state.teach = `${drop.hanzi} — ${drop.translation}`;
  hooks.haptic?.('error');
  hooks.onHud?.();
  window.clearTimeout(teachTimer);
  teachTimer = window.setTimeout(() => {
    state.teach = '';
    hooks.onHud?.();
  }, 1600);
  if (state.hearts <= 0) endGame(state);
}

function missTarget(state, drop) {
  drop.missed = true;
  if (drop.hanzi !== state.target?.hanzi) return;
  state.combo = 0;
  state.hearts -= 1;
  state.teach = `Нужен был знак: ${state.target.hanzi} — ${state.target.translation}`;
  hooks.haptic?.('warning');
  hooks.onHud?.();
  window.clearTimeout(teachTimer);
  teachTimer = window.setTimeout(() => {
    state.teach = '';
    hooks.onHud?.();
  }, 1600);
  if (state.hearts <= 0) endGame(state);
  else spawnWave(state, canvas.getBoundingClientRect().width);
}

function endGame(state) {
  state.playing = false;
  state.over = true;
  state.best = saveHighScore(state.score);
  running = false;
  hooks.onOver?.();
}

function tick(ts) {
  if (!running || !session?.playing) return;
  const dt = Math.min(0.034, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  syncCanvasSize();
  const width = canvas.getBoundingClientRect().width;
  const height = canvas.getBoundingClientRect().height;
  const speed = 280;
  if (keys.left || holdDir < 0) session.playerX -= speed * dt;
  if (keys.right || holdDir > 0) session.playerX += speed * dt;
  if (pointerX != null) session.playerX += (pointerX - session.playerX) * Math.min(1, dt * 12);
  session.playerX = Math.max(36, Math.min(width - 36, session.playerX));

  const catchY = height - 86;
  for (const drop of session.drops) {
    if (drop.caught || drop.missed) continue;
    drop.y += drop.speed * dt;
    const hit = Math.abs(drop.x - session.playerX) < 46 && drop.y > catchY && drop.y < catchY + 42;
    if (hit) catchDrop(session, drop);
    else if (drop.y > height + 20) missTarget(session, drop);
  }
  draw(session);
  raf = window.requestAnimationFrame(tick);
}

function onKey(event, down) {
  if (!session?.playing) return;
  if (event.key === 'ArrowLeft' || event.key === 'a' || event.key === 'A' || event.key === 'ф' || event.key === 'Ф') {
    keys.left = down;
    event.preventDefault();
  }
  if (event.key === 'ArrowRight' || event.key === 'd' || event.key === 'D' || event.key === 'в' || event.key === 'В') {
    keys.right = down;
    event.preventDefault();
  }
}

function bindCanvas() {
  const point = (event) => {
    const rect = canvas.getBoundingClientRect();
    const src = event.touches ? event.touches[0] : event;
    pointerX = src.clientX - rect.left;
  };
  canvas.addEventListener('pointerdown', (event) => {
    canvas.setPointerCapture?.(event.pointerId);
    point(event);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (event.buttons || event.pointerType === 'touch') point(event);
  });
  canvas.addEventListener('pointerup', () => { pointerX = null; });
  canvas.addEventListener('pointercancel', () => { pointerX = null; });
}

export function startGameRound(state) {
  if (!canvas || state.pool.length < 4) return;
  state.playing = true;
  state.over = false;
  state.score = 0;
  state.combo = 0;
  state.hearts = 3;
  state.teach = '';
  const width = canvas.getBoundingClientRect().width;
  state.playerX = width / 2;
  spawnWave(state, width);
  running = true;
  lastTs = 0;
  window.cancelAnimationFrame(raf);
  raf = window.requestAnimationFrame(tick);
}

export function unmountGame() {
  running = false;
  window.cancelAnimationFrame(raf);
  window.clearTimeout(teachTimer);
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('keyup', onKeyUp);
  canvas = null;
  ctx = null;
  session = null;
  keys = { left: false, right: false };
  pointerX = null;
  holdDir = 0;
}

function onKeyDown(event) { onKey(event, true); }
function onKeyUp(event) { onKey(event, false); }

export function mountGame(state, nextHooks) {
  unmountGame();
  session = state;
  hooks = nextHooks || {};
  canvas = document.getElementById('game-canvas');
  if (!canvas) return;
  ctx = canvas.getContext('2d');
  resizeCanvas();
  bindCanvas();
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  document.querySelectorAll('[data-game-dir]').forEach((button) => {
    const dir = Number(button.getAttribute('data-game-dir'));
    const start = (event) => { event.preventDefault(); holdDir = dir; };
    const stop = () => { if (holdDir === dir) holdDir = 0; };
    button.addEventListener('pointerdown', start);
    button.addEventListener('pointerup', stop);
    button.addEventListener('pointerleave', stop);
    button.addEventListener('pointercancel', stop);
  });
  if (state.playing) {
    running = true;
    lastTs = 0;
    raf = window.requestAnimationFrame(tick);
  } else {
    session.playerX = canvas.getBoundingClientRect().width / 2;
    session.drops = session.drops || [];
    draw(session);
  }
}

export function renderGame(state, { esc, pyHtml }) {
  if (!state) return '<p class="empty">Готовлю игру…</p>';
  if (state.pool.length < 4) {
    return `
      <button class="back-link" type="button" data-action="go-study">← К учёбе</button>
      <p class="empty">Для игры нужно хотя бы четыре слова в колоде или словаре.</p>`;
  }
  const prompt = state.target || state.pool[0];
  const showRu = state.promptMode !== 'pinyin';
  const showPy = state.promptMode !== 'ru';
  if (!state.playing && !state.over) {
    return `
      <div class="game-lobby">
        <button class="back-link" type="button" data-action="go-study">← К учёбе</button>
        <section class="hello">
          <img class="hero-avatar" src="/images/laosha-avatar.jpg" alt="Лаоша">
          <div>
            <p class="eyebrow">мини-игра</p>
            <h2>Лаоша ловит иероглифы</h2>
            <p>Ведите журавля пальцем или кнопками. Поймайте знак, который подходит к подсказке. Рекорд: ${state.best}.</p>
          </div>
        </section>
        <div class="segment three" role="group" aria-label="Подсказка">
          <button type="button" data-game-mode="both" class="${state.promptMode === 'both' ? 'on' : ''}">Перевод + пиньинь</button>
          <button type="button" data-game-mode="ru" class="${state.promptMode === 'ru' ? 'on' : ''}">Только перевод</button>
          <button type="button" data-game-mode="pinyin" class="${state.promptMode === 'pinyin' ? 'on' : ''}">Только пиньинь</button>
        </div>
        <button class="primary" type="button" data-action="game-start">Начать ловлю</button>
      </div>`;
  }
  if (state.over) {
    return `
      <button class="back-link" type="button" data-action="go-study">← К учёбе</button>
      <div class="summary">
        <p class="eyebrow">игра закончена</p>
        <h2>${state.score} ${state.score === 1 ? 'очко' : 'очков'}</h2>
        <p class="lede">Рекорд: ${state.best}. Ошибки тоже учат: каждый чужой знак показывал свой смысл.</p>
      </div>
      <div class="stack" style="margin-top:16px">
        <button class="primary" type="button" data-action="game-start">Ещё раунд</button>
        <button class="ghost" type="button" data-action="start-game">К началу игры</button>
      </div>`;
  }
  return `
    <div class="game-shell">
      <button class="back-link" type="button" data-action="go-study">← К учёбе</button>
      <div class="game-hud">
        <b>Очки ${state.score}</b>
        <span class="hearts" aria-label="Жизни">${'♥'.repeat(state.hearts)}${'♡'.repeat(Math.max(0, 3 - state.hearts))}</span>
        <span class="meta">серия ${state.combo}</span>
      </div>
      <div class="game-prompt">
        <p class="eyebrow">поймайте знак</p>
        ${showRu ? `<strong>${esc(prompt.translation)}</strong>` : ''}
        ${showPy ? `<div class="pinyin">${pyHtml(prompt.pinyin)}</div>` : ''}
      </div>
      <div id="game-teach-slot"><div class="game-teach">${state.teach ? esc(state.teach) : 'Ведите Лаошу и ловите нужный знак'}</div></div>
      <div class="game-stage">
        <canvas id="game-canvas"></canvas>
      </div>
      <div class="game-pad">
        <button class="ghost" type="button" data-game-dir="-1">← Влево</button>
        <button class="ghost" type="button" data-game-dir="1">Вправо →</button>
      </div>
    </div>`;
}

export function refreshGameHud(state, { esc, pyHtml }) {
  const hud = document.querySelector('.game-hud');
  const prompt = document.querySelector('.game-prompt');
  const teachHost = document.getElementById('game-teach-slot');
  if (!hud || !prompt || !state.target) return false;
  hud.innerHTML = `
    <b>Очки ${state.score}</b>
    <span class="hearts" aria-label="Жизни">${'♥'.repeat(state.hearts)}${'♡'.repeat(Math.max(0, 3 - state.hearts))}</span>
    <span class="meta">серия ${state.combo}</span>`;
  const showRu = state.promptMode !== 'pinyin';
  const showPy = state.promptMode !== 'ru';
  prompt.innerHTML = `
    <p class="eyebrow">поймайте знак</p>
    ${showRu ? `<strong>${esc(state.target.translation)}</strong>` : ''}
    ${showPy ? `<div class="pinyin">${pyHtml(state.target.pinyin)}</div>` : ''}`;
  if (teachHost) {
    teachHost.innerHTML = `<div class="game-teach">${state.teach ? esc(state.teach) : 'Ведите Лаошу и ловите нужный знак'}</div>`;
  }
  return true;
}
