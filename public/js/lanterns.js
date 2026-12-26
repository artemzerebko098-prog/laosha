import {
  applyHearts,
  buildWaveItems,
  gamePool,
  lanternEscapeResult,
  lanternTapResult,
  pickTarget,
  pointsForHit,
  readHighScore,
  waveSize,
  writeHighScore,
} from '/shared/arcade.js';
import { renderArcadeSummary } from './arcade.js';
import { mascotImg, mascotSrc } from './mascot.js';
import { heartsHtml } from './icons.js';
import { burst, createFx, drawFx, drawLanternBody, drawSky, popup, stepFx, themeStage } from './arcade-fx.js';
import { sfx, unlockAudio } from './sfx.js';

export const LANTERN_WAVE_PAUSE_MS = 160;

const mascot = new Image();
mascot.src = mascotSrc('tea');

let raf = 0;
let running = false;
let canvas = null;
let ctx = null;
let lastTs = 0;
let session = null;
let hooks = {};
let teachTimer = 0;
let waveTimer = 0;
let cheer = 0;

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

function publishDebug(state) {
  if (!canvas || !state) return;
  const live = (state.lanterns || []).filter((item) => !item.popped && !item.escaped);
  canvas.dataset.target = state.target?.hanzi || '';
  canvas.dataset.wave = live.map((item) => item.hanzi).join(',');
  canvas.dataset.hearts = String(state.hearts);
  canvas.dataset.waveHasTarget = live.some((item) => item.hanzi === state.target?.hanzi) ? '1' : '0';
  canvas.dataset.spots = live.map((item) => `${item.hanzi}@${Math.round(item.x)},${Math.round(item.y)}`).join('|');
}

function spawnWave(state, width, height) {
  const target = pickTarget(state.pool, state.target);
  state.target = target;
  const count = waveSize('lanterns', width);
  const items = buildWaveItems(state.pool, target, count);
  state.waveId = (state.waveId || 0) + 1;
  state.waveDone = false;
  state.reveal = false;
  const speed = (38 + Math.min(14, state.score * 0.06)) * (state.modeSpeed || 1);
  state.lanterns = items.map((item, index) => {
    const lane = (index + 0.5) / items.length;
    const x = 40 + lane * Math.max(80, width - 80);
    return {
      ...item,
      x,
      y: Math.max(120, height * 0.58) - (index % 2) * 52,
      baseX: x,
      speed,
      sway: 10 + (index % 3) * 4,
      phase: index * 0.9,
      waveId: state.waveId,
      popped: false,
      escaped: false,
      shake: 0,
    };
  });
  publishDebug(state);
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
  drawSky(ctx, width, height, paint, ts);

  for (const lantern of state.lanterns || []) {
    if (lantern.popped || lantern.escaped) continue;
    const wobble = lantern.shake ? Math.sin(lantern.shake * 28) * 5 : 0;
    ctx.save();
    if (lantern.wrongTapped) ctx.globalAlpha = 0.38;
    drawLanternBody(ctx, lantern.x + wobble, lantern.y, lantern.hanzi, paint, { scale: 1.05 });
    ctx.restore();
  }

  const cheerY = height - 18 - (cheer > 0 ? Math.sin(cheer * 10) * 8 : 0);
  if (mascot.complete) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(width / 2, cheerY - 28, 26, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(mascot, width / 2 - 28, cheerY - 62, 56, 70);
    ctx.restore();
  }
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
  for (const lantern of state.lanterns || []) {
    if (!lantern.popped && !lantern.escaped) lantern.escaped = true;
  }
  state.waveDone = true;
  window.clearTimeout(waveTimer);
  waveTimer = window.setTimeout(() => {
    if (!session?.playing || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    spawnWave(session, rect.width, rect.height);
    if (session.promptMode === 'listen') hooks.speak?.(session.target?.hanzi, 1);
    hooks.onHud?.();
  }, LANTERN_WAVE_PAUSE_MS);
}

function endGame(state) {
  state.playing = false;
  state.over = true;
  state.best = writeHighScore('lanterns', state.score);
  running = false;
  sfx.over();
  hooks.onOver?.();
}

function popLantern(state, lantern) {
  if (state.waveDone || lantern.popped || lantern.escaped) return;
  // one wrong lantern costs one life per wave, even if tapped again
  if (lantern.wrongTapped) return;
  const result = lanternTapResult(state.target.hanzi, lantern.hanzi);
  if (result.kind === 'hit') {
    lantern.popped = true;
    state.combo += 1;
    const gained = pointsForHit(state.combo);
    state.score += gained;
    cheer = 1;
    burst(state.fx, lantern.x, lantern.y, '#D4A553', 22);
    burst(state.fx, lantern.x, lantern.y, '#D94E3B', 10);
    popup(state.fx, lantern.x, lantern.y - 16, `+${gained}`);
    if (state.combo >= 3) popup(state.fx, lantern.x, lantern.y - 38, `×${state.combo} комбо!`, '#D94E3B');
    hooks.haptic?.('success');
    sfx.pop();
    if (state.combo >= 3) sfx.combo();
    if (state.combo > 0 && state.combo % 4 === 0) hooks.praise?.('game');
    state.hits = (state.hits || 0) + 1;
    state.hitWords = [...(state.hitWords || []), state.target];
    state.reveal = true;
    if (state.promptMode !== 'listen') hooks.speak?.(state.target?.hanzi, 1);
    finishWave(state);
    hooks.onHud?.();
    return;
  }
  lantern.shake = 1;
  lantern.wrongTapped = true;
  state.combo = 0;
  state.hearts = applyHearts(state.hearts, result.heartsDelta);
  state.fx.shake = 1;
  teach(state, `Это было ${lantern.hanzi} — ${lantern.translation}`);
  hooks.haptic?.('error');
  hooks.onMistake?.(state.target);
  state.misses = (state.misses || 0) + 1;
  state.missedWords = [...(state.missedWords || []), state.target];
  hooks.speak?.(state.target?.hanzi, 1);
  sfx.wrong();
  hooks.onHud?.();
  if (state.hearts <= 0) endGame(state);
}

function escapeLantern(state, lantern) {
  if (state.waveDone || lantern.popped || lantern.escaped) return;
  lantern.escaped = true;
  const result = lanternEscapeResult(state.target.hanzi, lantern.hanzi);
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
    state.reveal = true;
  sfx.miss();
  finishWave(state);
  hooks.onHud?.();
  if (state.hearts <= 0) endGame(state);
}

function hitTest(state, x, y) {
  const live = (state.lanterns || []).filter((item) => !item.popped && !item.escaped);
  let best = null;
  let bestDist = 46;
  for (const lantern of live) {
    const dist = Math.hypot(lantern.x - x, lantern.y - y);
    if (dist < bestDist) {
      best = lantern;
      bestDist = dist;
    }
  }
  return best;
}

function tick(ts) {
  if (!running || !session?.playing) return;
  const dt = Math.min(0.034, (ts - lastTs) / 1000 || 0.016);
  lastTs = ts;
  syncCanvasSize();
  cheer = Math.max(0, cheer - dt * 2.4);
  if (!session.waveDone) {
    for (const lantern of session.lanterns) {
      if (lantern.popped || lantern.escaped) continue;
      lantern.y -= lantern.speed * dt;
      lantern.phase += dt * 1.6;
      lantern.x = lantern.baseX + Math.sin(lantern.phase) * lantern.sway;
      lantern.shake = Math.max(0, lantern.shake - dt * 3);
      if (lantern.y < -48) escapeLantern(session, lantern);
    }
  }
  stepFx(session.fx, dt);
  draw(session, ts);
  raf = window.requestAnimationFrame(tick);
}

function bindCanvas() {
  canvas.addEventListener('pointerdown', (event) => {
    unlockAudio();
    if (!session?.playing || session.waveDone) return;
    const rect = canvas.getBoundingClientRect();
    const lantern = hitTest(session, event.clientX - rect.left, event.clientY - rect.top);
    if (lantern) popLantern(session, lantern);
  });
}

export function createLanternSession(cards, dictionary, promptMode = 'ru', poolOptions = {}) {
  return {
    kind: 'lanterns',
    pool: gamePool(cards, dictionary, poolOptions),
    promptMode: promptMode === 'pinyin' || promptMode === 'listen' ? promptMode : 'ru',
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
    best: readHighScore('lanterns'),
    target: null,
    teach: '',
    lanterns: [],
    fx: createFx(),
    waveId: 0,
    waveDone: false,
  };
}

export function startLanternRound(state) {
  if (!canvas || state.pool.length < 4) return;
  unlockAudio();
  state.playing = true;
  state.over = false;
  state.score = 0;
  state.combo = 0;
  state.hearts = state.heartsMax || 3;
  state.hits = 0;
  state.misses = 0;
  state.hitWords = [];
  state.missedWords = [];
  state.teach = '';
  state.fx = createFx();
  const rect = canvas.getBoundingClientRect();
  state.reveal = false;
  spawnWave(state, rect.width, rect.height);
  if (state.promptMode === 'listen') hooks.speak?.(state.target?.hanzi, 1);
  running = true;
  lastTs = 0;
  window.cancelAnimationFrame(raf);
  raf = window.requestAnimationFrame(tick);
}

export function unmountLanterns() {
  running = false;
  window.cancelAnimationFrame(raf);
  window.clearTimeout(teachTimer);
  window.clearTimeout(waveTimer);
  canvas = null;
  ctx = null;
  session = null;
  cheer = 0;
}

export function mountLanterns(state, nextHooks) {
  unmountLanterns();
  session = state;
  hooks = nextHooks || {};
  canvas = document.getElementById('game-canvas');
  if (!canvas) return;
  ctx = canvas.getContext('2d');
  resizeCanvas();
  bindCanvas();
  if (state.playing) {
    running = true;
    lastTs = 0;
    raf = window.requestAnimationFrame(tick);
  } else {
    session.fx = session.fx || createFx();
    draw(session);
  }
}

function promptHtml(state, { esc, pyHtml }) {
  const prompt = state.target || state.pool[0];
  if (!prompt) return '';
  if (state.promptMode === 'pinyin') return `<div class="pinyin">${pyHtml(prompt.pinyin)}</div>`;
  if (state.promptMode === 'listen') {
    return `<button class="chip speak-chip listen-replay" type="button" data-action="game-listen-replay" aria-label="Повторить звук">🔊 Повторить звук</button>`;
  }
  return `<strong>${esc(prompt.translation)}</strong>`;
}

export function renderLanterns(state, helpers) {
  const { esc } = helpers;
  if (!state) return '<p class="empty">Готовлю фонарики…</p>';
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
            <p class="eyebrow">аркада</p>
            <h2>Лопай фонарики</h2>
            <p>Нажимай на фонарик с нужным знаком. Удобно одной рукой. Рекорд: ${state.best}.</p>
          </div>
        </section>
        <div class="segment" role="group" aria-label="Подсказка">
          <button type="button" data-game-mode="ru" class="${state.promptMode === 'ru' ? 'on' : ''}">По переводу</button>
          <button type="button" data-game-mode="pinyin" class="${state.promptMode === 'pinyin' ? 'on' : ''}">По пиньиню</button>
          <button type="button" data-game-mode="listen" class="${state.promptMode === 'listen' ? 'on' : ''}">На слух</button>
        </div>
        <button class="primary" type="button" data-action="game-start">Зажечь фонарики</button>
      </div>`;
  }
  if (state.over) {
    return renderArcadeSummary(state, { esc, replay: 'Ещё раунд', back: 'open-lanterns' });
  }
  const prompt = state.target || state.pool[0];
  return `
    <div class="game-shell">
      <div class="game-top">
        <button class="back-link" type="button" data-action="go-games">← К играм</button>
        <button class="chip mute-btn" type="button" data-action="toggle-mute">${state.muted ? 'Звук выкл.' : 'Звук вкл.'}</button>
      </div>
      <div class="game-hud">
        <b>Очки ${state.score}</b>
        ${heartsHtml(state.hearts)}
        <span class="meta">серия ${state.combo}</span>
      </div>
      <div class="game-prompt">
        <p class="eyebrow">лопни фонарик</p>
        ${promptHtml(state, helpers)}
        ${state.promptMode === 'ru' && state.reveal ? `<div class="meta">${esc(prompt.pinyin)}</div>` : ''}
        ${state.voiceHint ? `<div class="game-voice-hint meta">${esc(state.voiceHint)}</div>` : ''}
      </div>
      <div id="game-teach-slot"><div class="game-teach">${state.teach ? esc(state.teach) : 'Нажми на фонарик с правильным ответом'}</div></div>
      <div class="game-stage">
        <canvas id="game-canvas" data-game="lanterns"></canvas>
      </div>
    </div>`;
}

export function refreshLanternHud(state, helpers) {
  const hud = document.querySelector('.game-hud');
  const prompt = document.querySelector('.game-prompt');
  const teachHost = document.getElementById('game-teach-slot');
  if (!hud || !prompt || !state.target) return false;
  hud.innerHTML = `
    <b>Очки ${state.score}</b>
    ${heartsHtml(state.hearts)}
    <span class="meta">серия ${state.combo}</span>`;
  prompt.innerHTML = `
    <p class="eyebrow">лопни фонарик</p>
    ${promptHtml(state, helpers)}
    ${state.promptMode === 'ru' && state.reveal ? `<div class="meta">${helpers.esc(state.target.pinyin)}</div>` : ''}
    ${state.voiceHint ? `<div class="game-voice-hint meta">${helpers.esc(state.voiceHint)}</div>` : ''}`;
  if (teachHost) {
    teachHost.innerHTML = `<div class="game-teach">${state.teach ? helpers.esc(state.teach) : 'Нажми на фонарик с правильным ответом'}</div>`;
  }
  prompt.parentElement?.querySelectorAll(':scope > .game-voice-hint').forEach((node) => node.remove());
  return true;
}
