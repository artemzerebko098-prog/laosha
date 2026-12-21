import {
  applyHearts,
  buildWaveItems,
  catcherCatchResult,
  catcherMissResult,
  gamePool,
  pickTarget,
  pointsForHit,
  readHighScore,
  waveSize,
  writeHighScore,
} from '/shared/arcade.js';
import { renderArcadeSummary } from './arcade.js';
import { burst, createFx, drawFx, drawLanternBody, drawSky, popup, stepFx, themeStage } from './arcade-fx.js';
import { sfx, unlockAudio } from './sfx.js';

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
let waveTimer = 0;
let tilt = 0;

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

function laneX(lane, lanes, width) {
  const margin = 42;
  const usable = Math.max(80, width - margin * 2);
  return margin + (usable * (lane + 0.5)) / lanes;
}

function publishDebug(state) {
  if (!canvas || !state) return;
  const live = (state.drops || []).filter((drop) => !drop.caught && !drop.missed);
  canvas.dataset.target = state.target?.hanzi || '';
  canvas.dataset.wave = live.map((drop) => drop.hanzi).join(',');
  canvas.dataset.hearts = String(state.hearts);
  canvas.dataset.waveHasTarget = live.some((drop) => drop.hanzi === state.target?.hanzi) ? '1' : '0';
  canvas.dataset.spots = live.map((drop) => `${drop.hanzi}@${Math.round(drop.x)},${Math.round(drop.y)}`).join('|');
}

function spawnWave(state, width) {
  const target = pickTarget(state.pool, state.target);
  state.target = target;
  const lanes = waveSize('catcher', width);
  const items = buildWaveItems(state.pool, target, lanes);
  state.waveId = (state.waveId || 0) + 1;
  state.waveDone = false;
  state.targetResolved = false;
  const speed = (48 + Math.min(16, state.score * 0.08)) * (state.modeSpeed || 1);
  state.drops = items.map((item, index) => ({
    ...item,
    lane: index,
    x: laneX(index, items.length, width),
    y: -36 - index * 42,
    speed,
    waveId: state.waveId,
    caught: false,
    missed: false,
  }));
  state.waveHasTarget = state.drops.some((drop) => drop.hanzi === target.hanzi);
  publishDebug(state);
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

function draw(state, ts = 0) {
  if (!canvas || !ctx) return;
  syncCanvasSize();
  const paint = themeStage();
  const width = canvas.getBoundingClientRect().width;
  const height = canvas.getBoundingClientRect().height;
  const shake = state.fx?.shake ? (Math.random() - 0.5) * 8 * state.fx.shake : 0;
  ctx.save();
  ctx.translate(shake, 0);
  ctx.clearRect(-8, 0, width + 16, height);
  drawSky(ctx, width, height, paint, ts);

  for (const drop of state.drops || []) {
    if (drop.caught || drop.missed) continue;
    drawLanternBody(ctx, drop.x, drop.y, drop.hanzi, paint);
  }

  const px = state.playerX;
  const bounce = state.fx?.bounce ? Math.sin(state.fx.bounce * 12) * 6 : 0;
  const py = height - 78 - bounce;
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(tilt * 0.18);
  if (mascot.complete) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, -18, 28, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(mascot, -28, -50, 56, 68);
    ctx.restore();
    ctx.strokeStyle = paint.line;
    ctx.beginPath();
    ctx.arc(0, -18, 28, 0, Math.PI * 2);
    ctx.stroke();
  }
  drawBasket(paint, 0, 10, 78);
  ctx.restore();
  if (state.fx) drawFx(ctx, state.fx);
  ctx.restore();
  publishDebug(state);
}

function teach(state, text) {
  state.teach = text;
  hooks.onHud?.();
  window.clearTimeout(teachTimer);
  teachTimer = window.setTimeout(() => {
    state.teach = '';
    hooks.onHud?.();
  }, 1700);
}

function finishWave(state) {
  for (const drop of state.drops || []) {
    if (!drop.caught && !drop.missed) drop.missed = true;
  }
  state.waveDone = true;
  window.clearTimeout(waveTimer);
  waveTimer = window.setTimeout(() => {
    if (!session?.playing || !canvas) return;
    spawnWave(session, canvas.getBoundingClientRect().width);
    hooks.onHud?.();
  }, 280);
}

function endGame(state) {
  state.playing = false;
  state.over = true;
  state.best = writeHighScore('catcher', state.score);
  running = false;
  sfx.over();
  hooks.onOver?.();
}

function catchDrop(state, drop) {
  if (state.waveDone || drop.caught || drop.missed) return;
  drop.caught = true;
  const result = catcherCatchResult(state.target.hanzi, drop.hanzi);
  if (result.kind === 'hit') {
    state.combo += 1;
    const gained = pointsForHit(state.combo);
    state.score += gained;
    state.fx.bounce = 1;
    burst(state.fx, drop.x, drop.y, '#D4A553', 18);
    popup(state.fx, drop.x, drop.y - 18, `+${gained}`);
    if (state.combo >= 3) popup(state.fx, drop.x, drop.y - 40, `×${state.combo} комбо!`, '#D94E3B');
    hooks.haptic?.('success');
    sfx.catch();
    if (state.combo >= 3) sfx.combo();
    if (state.combo > 0 && state.combo % 4 === 0) hooks.praise?.('game');
    state.targetResolved = true;
    state.hits = (state.hits || 0) + 1;
    state.hitWords = [...(state.hitWords || []), state.target];
    finishWave(state);
    hooks.onHud?.();
    return;
  }
  state.combo = 0;
  state.hearts = applyHearts(state.hearts, result.heartsDelta);
  state.fx.shake = 1;
  teach(state, `Это было ${drop.hanzi} — ${drop.translation}`);
  hooks.haptic?.('error');
  hooks.onMistake?.(state.target);
  state.misses = (state.misses || 0) + 1;
  state.missedWords = [...(state.missedWords || []), state.target];
  hooks.speak?.(state.target?.hanzi, 1);
  sfx.wrong();
  hooks.onHud?.();
  if (state.hearts <= 0) endGame(state);
}

function missDrop(state, drop) {
  if (state.waveDone || drop.caught || drop.missed) return;
  drop.missed = true;
  const result = catcherMissResult(state.target.hanzi, drop.hanzi);
  if (result.kind === 'miss-distractor') {
    publishDebug(state);
    return;
  }
  state.combo = 0;
  state.hearts = applyHearts(state.hearts, result.heartsDelta);
  teach(state, `Нужен был знак: ${state.target.hanzi} — ${state.target.translation}`);
  hooks.haptic?.('warning');
  hooks.onMistake?.(state.target);
  state.misses = (state.misses || 0) + 1;
  state.missedWords = [...(state.missedWords || []), state.target];
  sfx.miss();
  state.targetResolved = true;
  finishWave(state);
  hooks.onHud?.();
  if (state.hearts <= 0) endGame(state);
}

function tick(ts) {
  if (!running || !session?.playing) return;
  const dt = Math.min(0.034, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  syncCanvasSize();
  const width = canvas.getBoundingClientRect().width;
  const height = canvas.getBoundingClientRect().height;
  const speed = 300;
  const prevX = session.playerX;
  if (keys.left || holdDir < 0) session.playerX -= speed * dt;
  if (keys.right || holdDir > 0) session.playerX += speed * dt;
  if (pointerX != null) session.playerX += (pointerX - session.playerX) * Math.min(1, dt * 14);
  session.playerX = Math.max(36, Math.min(width - 36, session.playerX));
  tilt += ((session.playerX - prevX) * 0.08 - tilt) * Math.min(1, dt * 10);

  if (!session.waveDone) {
    const catchY = height - 86;
    const live = session.drops.filter((drop) => !drop.caught && !drop.missed);
    for (const drop of live) {
      drop.y += drop.speed * dt;
    }
    let nearest = null;
    let nearestDist = 48;
    for (const drop of live) {
      if (drop.caught || drop.missed) continue;
      const dist = Math.abs(drop.x - session.playerX);
      if (dist < nearestDist && drop.y > catchY && drop.y < catchY + 44) {
        nearest = drop;
        nearestDist = dist;
      }
    }
    if (nearest) catchDrop(session, nearest);
    if (!session.waveDone) {
      for (const drop of live) {
        if (!drop.caught && !drop.missed && drop.y > height + 28) missDrop(session, drop);
      }
    }
  }

  stepFx(session.fx, dt);
  draw(session, ts);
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
  let startX = 0;
  let dragging = false;
  const localX = (event) => {
    const rect = canvas.getBoundingClientRect();
    return event.clientX - rect.left;
  };
  canvas.addEventListener('pointerdown', (event) => {
    unlockAudio();
    canvas.setPointerCapture?.(event.pointerId);
    startX = localX(event);
    dragging = false;
    pointerX = startX;
  });
  canvas.addEventListener('pointermove', (event) => {
    if (pointerX == null && !event.buttons && event.pointerType !== 'touch') return;
    const x = localX(event);
    if (Math.abs(x - startX) > 8) dragging = true;
    pointerX = x;
  });
  canvas.addEventListener('pointerup', (event) => {
    const x = localX(event);
    if (!dragging && session?.playing) {
      const width = canvas.getBoundingClientRect().width;
      session.playerX += x < width / 2 ? -54 : 54;
    }
    pointerX = null;
    dragging = false;
  });
  canvas.addEventListener('pointercancel', () => {
    pointerX = null;
    dragging = false;
  });
}

export function createCatcherSession(cards, dictionary, promptMode = 'ru', poolOptions = {}) {
  const pool = gamePool(cards, dictionary, poolOptions);
  return {
    kind: 'catcher',
    pool,
    promptMode: promptMode === 'pinyin' ? 'pinyin' : 'ru',
    playing: false,
    over: false,
    score: 0,
    combo: 0,
    hearts: poolOptions.hearts || 3,
    heartsMax: poolOptions.hearts || 3,
    modeSpeed: poolOptions.speed || 1,
    hits: 0,
    misses: 0,
    hitWords: [],
    missedWords: [],
    best: readHighScore('catcher'),
    target: null,
    teach: '',
    drops: [],
    fx: createFx(),
    waveId: 0,
    waveDone: false,
  };
}

export function startCatcherRound(state) {
  if (!canvas || state.pool.length < 4) return;
  unlockAudio();
  state.playing = true;
  state.over = false;
  state.score = 0;
  state.combo = 0;
  state.hearts = state.heartsMax || state.hearts || 3;
  state.hits = 0;
  state.misses = 0;
  state.hitWords = [];
  state.missedWords = [];
  state.teach = '';
  state.fx = createFx();
  const width = canvas.getBoundingClientRect().width;
  state.playerX = width / 2;
  spawnWave(state, width);
  running = true;
  lastTs = 0;
  window.cancelAnimationFrame(raf);
  raf = window.requestAnimationFrame(tick);
}

export function unmountCatcher() {
  running = false;
  window.cancelAnimationFrame(raf);
  window.clearTimeout(teachTimer);
  window.clearTimeout(waveTimer);
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('keyup', onKeyUp);
  canvas = null;
  ctx = null;
  session = null;
  keys = { left: false, right: false };
  pointerX = null;
  holdDir = 0;
  tilt = 0;
}

function onKeyDown(event) { onKey(event, true); }
function onKeyUp(event) { onKey(event, false); }

export function mountCatcher(state, nextHooks) {
  unmountCatcher();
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
    session.fx = session.fx || createFx();
    draw(session);
  }
}

function promptHtml(state, { esc, pyHtml }) {
  const prompt = state.target || state.pool[0];
  if (!prompt) return '';
  if (state.promptMode === 'pinyin') return `<div class="pinyin">${pyHtml(prompt.pinyin)}</div>`;
  return `<strong>${esc(prompt.translation)}</strong>`;
}

export function renderCatcher(state, helpers) {
  const { esc } = helpers;
  if (!state) return '<p class="empty">Готовлю игру…</p>';
  if (state.pool.length < 4) {
    return `
      <button class="back-link" type="button" data-action="go-games">← К играм</button>
      <p class="empty">Для игры нужно хотя бы четыре изученных слова. Пройдите урок 1 или включите свободную практику.</p>
      <button class="ghost" type="button" data-practice-scope="free">Все слова курса (свободная практика)</button>`;
  }
  if (!state.playing && !state.over) {
    return `
      <div class="game-lobby">
        <button class="back-link" type="button" data-action="go-games">← К играм</button>
        <section class="hello">
          <img class="hero-avatar" src="/images/laosha-avatar.jpg" alt="Лаоша">
          <div>
            <p class="eyebrow">аркада</p>
            <h2>Лаоша ловит иероглифы</h2>
            <p>Ведите журавля пальцем, касанием слева/справа или кнопками. В каждой волне есть нужный знак. Рекорд: ${state.best}.</p>
          </div>
        </section>
        <div class="segment" role="group" aria-label="Подсказка">
          <button type="button" data-game-mode="ru" class="${state.promptMode === 'ru' ? 'on' : ''}">По переводу</button>
          <button type="button" data-game-mode="pinyin" class="${state.promptMode === 'pinyin' ? 'on' : ''}">По пиньиню</button>
        </div>
        <button class="primary" type="button" data-action="game-start">Начать ловлю</button>
      </div>`;
  }
  if (state.over) {
    return renderArcadeSummary(state, { esc, replay: 'Ещё раунд', back: 'open-catcher' });
  }
  return `
    <div class="game-shell">
      <div class="game-top">
        <button class="back-link" type="button" data-action="go-games">← К играм</button>
        <button class="chip mute-btn" type="button" data-action="toggle-mute">${state.muted ? 'Звук выкл.' : 'Звук вкл.'}</button>
      </div>
      <div class="game-hud">
        <b>Очки ${state.score}</b>
        <span class="hearts" aria-label="Жизни">${'♥'.repeat(state.hearts)}${'♡'.repeat(Math.max(0, 3 - state.hearts))}</span>
        <span class="meta">серия ${state.combo}</span>
      </div>
      <div class="game-prompt">
        <p class="eyebrow">поймайте знак</p>
        ${promptHtml(state, helpers)}
      </div>
      <div id="game-teach-slot"><div class="game-teach">${state.teach ? esc(state.teach) : 'Ведите Лаошу и ловите нужный знак'}</div></div>
      <div class="game-stage">
        <canvas id="game-canvas" data-game="catcher"></canvas>
      </div>
      <div class="game-pad">
        <button class="ghost" type="button" data-game-dir="-1">← Влево</button>
        <button class="ghost" type="button" data-game-dir="1">Вправо →</button>
      </div>
    </div>`;
}

export function refreshCatcherHud(state, helpers) {
  const hud = document.querySelector('.game-hud');
  const prompt = document.querySelector('.game-prompt');
  const teachHost = document.getElementById('game-teach-slot');
  if (!hud || !prompt || !state.target) return false;
  hud.innerHTML = `
    <b>Очки ${state.score}</b>
    <span class="hearts" aria-label="Жизни">${'♥'.repeat(state.hearts)}${'♡'.repeat(Math.max(0, 3 - state.hearts))}</span>
    <span class="meta">серия ${state.combo}</span>`;
  prompt.innerHTML = `
    <p class="eyebrow">поймайте знак</p>
    ${promptHtml(state, helpers)}`;
  if (teachHost) {
    teachHost.innerHTML = `<div class="game-teach">${state.teach ? helpers.esc(state.teach) : 'Ведите Лаошу и ловите нужный знак'}</div>`;
  }
  return true;
}
