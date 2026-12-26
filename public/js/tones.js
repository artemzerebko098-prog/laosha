import { readHighScore, writeHighScore } from '/shared/arcade.js';
import {
  TONE_META,
  buildTonePool,
  createToneDeck,
  evaluateToneAnswer,
  tonesModeConfig,
} from '/shared/tones-game.js';
import { gameVoiceHintOnce, hasChineseVoice } from './audio.js';
import { renderArcadeSummary } from './arcade.js';
import { heartsHtml, icon } from './icons.js';
import { mascotImg } from './mascot.js';
import { isMuted, sfx, unlockAudio } from './sfx.js';

export const TONES_REVEAL_CORRECT_MS = 650;
export const TONES_REVEAL_WRONG_MS = 1150;

const TONE_PATHS = {
  1: 'M 8 8 H 56',
  2: 'M 8 22 Q 32 18 56 6',
  3: 'M 8 13 Q 24 25 34 22 T 56 8',
  4: 'M 8 6 Q 30 12 56 23',
};

let session = null;
let hooks = {};
let nextTimer = 0;
let tickTimer = 0;
let keyHandler = null;
let stageClickHandler = null;
let stageRoot = null;

function clearTimers() {
  window.clearTimeout(nextTimer);
  window.clearInterval(tickTimer);
  nextTimer = 0;
  tickTimer = 0;
}

function noChineseVoice(state) {
  if (state?.noChineseVoice || state?.voiceHint) return true;
  return hasChineseVoice() === false;
}

function effectivePromptMode(state) {
  const raw = state?.promptMode || 'listen';
  if (raw === 'listen' && noChineseVoice(state)) return 'fallback';
  return raw;
}

function toneSvg(tone) {
  const d = TONE_PATHS[tone] || TONE_PATHS[1];
  return `<svg class="tone-contour tone-c-${tone}" viewBox="0 0 64 28" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

function soundWaveHtml() {
  return '<div class="tones-wave" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>';
}

function speakCurrent(state, rate = 0.96) {
  const word = state?.current;
  if (!word?.hanzi || isMuted()) return;
  const maybePromise = hooks.speak?.(word.hanzi, rate);
  if (maybePromise && typeof maybePromise.then === 'function') {
    maybePromise.then((res) => {
      if (!session || session !== state || !res || res.muted) return;
      if (!res.hadVoice && (!res.ok || res.voicesKnown)) {
        state.noChineseVoice = true;
        if (!state.voiceHint) {
          const hint = gameVoiceHintOnce({ assumeLoaded: true });
          if (hint) state.voiceHint = hint;
        }
        hooks.onHud?.();
      }
    }).catch(() => {});
  }
}

function finishRound(state) {
  clearTimers();
  state.playing = false;
  state.over = true;
  state.locked = false;
  state.best = writeHighScore('tones', state.score);
  sfx.over();
  hooks.onOver?.();
}

function advanceWord(state, { speakNow = true } = {}) {
  if (!state || state.over) return;
  const next = state.deck?.next?.();
  if (!next) {
    finishRound(state);
    return;
  }
  state.current = next;
  state.locked = false;
  state.pickedTone = 0;
  state.lastResult = null;
  hooks.onHud?.();
  if (speakNow && !noChineseVoice(state)) {
    speakCurrent(state, 0.96);
  }
}

function handlePick(state, chosenTone) {
  if (!state || !state.playing || state.over || state.locked || !state.current) return;
  unlockAudio();
  const res = evaluateToneAnswer(state, chosenTone);
  if (res.ignored) return;

  state.locked = true;
  state.pickedTone = Number(chosenTone);
  state.lastResult = res;

  if (res.correct) {
    if (state.combo >= 3) sfx.combo();
    else sfx.pop();
    hooks.haptic?.('light');
    if (state.combo > 0 && state.combo % 5 === 0) {
      hooks.praise?.(`Серия ×${state.combo}!`, 'happy');
    }
  } else {
    sfx.wrong();
    hooks.haptic?.('warning');
    // Speak once on wrong answer so the learner hears the true tone clearly
    if (!noChineseVoice(state)) speakCurrent(state, 0.88);
  }

  hooks.onHud?.();

  const delay = res.correct ? TONES_REVEAL_CORRECT_MS : TONES_REVEAL_WRONG_MS;
  window.clearTimeout(nextTimer);
  nextTimer = window.setTimeout(() => {
    if (!session || session !== state) return;
    if (res.roundOver) {
      finishRound(state);
    } else {
      advanceWord(state, { speakNow: true });
    }
  }, delay);
}

export function createTonesSession(cards, dictionary, promptMode = 'listen', options = {}) {
  const mode = tonesModeConfig(options.modeId || 'normal');
  const pool = buildTonePool(cards, dictionary, {
    fallback: options.fallback ?? true,
    hskLevel: options.hskLevel || 1,
  });
  const allowedPrompt = ['listen', 'hanzi', 'ru'].includes(promptMode) ? promptMode : 'listen';
  return {
    id: 'tones',
    modeId: mode.id,
    pool,
    deck: createToneDeck(pool),
    promptMode: allowedPrompt,
    muted: isMuted(),
    playing: false,
    over: false,
    locked: false,
    score: 0,
    best: readHighScore('tones'),
    hearts: mode.hearts,
    maxHearts: mode.hearts,
    totalQuestions: mode.totalQuestions,
    timed: mode.timed,
    timeLeft: mode.duration,
    duration: mode.duration,
    answered: 0,
    hits: 0,
    misses: 0,
    combo: 0,
    maxCombo: 0,
    current: null,
    pickedTone: 0,
    lastResult: null,
    hitWords: [],
    missedWords: [],
    pendingErrors: [],
    voiceHint: '',
  };
}

export function startTonesRound(state) {
  if (!state || state.pool.length < 4) return;
  clearTimers();
  const mode = tonesModeConfig(state.modeId);
  state.deck = createToneDeck(state.pool);
  state.playing = true;
  state.over = false;
  state.locked = false;
  state.score = 0;
  state.hearts = mode.hearts;
  state.maxHearts = mode.hearts;
  state.totalQuestions = mode.totalQuestions;
  state.timed = mode.timed;
  state.timeLeft = mode.duration;
  state.answered = 0;
  state.hits = 0;
  state.misses = 0;
  state.combo = 0;
  state.maxCombo = 0;
  state.pickedTone = 0;
  state.lastResult = null;
  state.hitWords = [];
  state.missedWords = [];
  state.pendingErrors = [];

  if (mode.timed) {
    tickTimer = window.setInterval(() => {
      if (!session || session !== state || !state.playing || state.over) return;
      state.timeLeft = Math.max(0, (state.timeLeft || 0) - 1);
      if (state.timeLeft <= 0) {
        finishRound(state);
      } else {
        hooks.onHud?.();
      }
    }, 1000);
  }

  advanceWord(state, { speakNow: true });
}

function renderPromptCardInner(state, { esc, pyHtml }) {
  const item = state.current;
  if (!item) return '<p class="meta">Готовим слово…</p>';

  const mode = effectivePromptMode(state);
  const revealed = Boolean(state.locked && state.lastResult);
  const badge = item.isMulti && item.syllableLabel
    ? `<span class="tones-syl-badge">${esc(item.syllableLabel)}</span>`
    : '';

  if (revealed) {
    const ok = state.lastResult.correct;
    const toneObj = TONE_META[item.targetTone - 1];
    return `
      <div class="tones-reveal ${ok ? 'ok' : 'bad'}">
        ${badge}
        <div class="tones-hanzi">${esc(item.hanzi)}</div>
        <div class="tones-pinyin">${pyHtml(item.pinyin)}</div>
        <div class="tones-ru">${esc(item.translation)}</div>
        <div class="tones-feedback-line">${ok ? `Верно · +${state.lastResult.points}` : `Это ${toneObj?.label || ''} (${toneObj?.sub || ''})`}</div>
      </div>`;
  }

  if (mode === 'fallback') {
    return `
      <div class="tones-prompt-body">
        ${badge}
        <div class="tones-hanzi">${esc(item.hanzi)}</div>
        <div class="tones-toneless">${esc(item.isMulti ? item.tonelessFull : item.tonelessTarget)}</div>
        <div class="tones-ru">${esc(item.translation)}</div>
        <p class="tones-ask meta">Какой тон${item.isMulti ? ` у ${item.targetIndex + 1}-го слога` : ''}?</p>
        ${state.voiceHint ? `<div class="game-voice-hint meta">${esc(state.voiceHint)}</div>` : ''}
      </div>`;
  }

  if (mode === 'hanzi') {
    return `
      <div class="tones-prompt-body">
        ${badge}
        <div class="tones-hanzi">${esc(item.hanzi)}</div>
        <div class="tones-toneless">${esc(item.isMulti ? item.tonelessFull : item.tonelessTarget)}</div>
        <button class="chip speak-chip tones-replay-btn" type="button" data-action="game-listen-replay" aria-label="Повторить звук">
          ${icon('speaker', 'icon')} <span>Повторить звук</span>
        </button>
        ${state.voiceHint ? `<div class="game-voice-hint meta">${esc(state.voiceHint)}</div>` : ''}
      </div>`;
  }

  if (mode === 'ru') {
    return `
      <div class="tones-prompt-body">
        ${badge}
        <div class="tones-ru-lead">${esc(item.translation)}</div>
        <div class="tones-hanzi-sm">${esc(item.hanzi)} · <span class="tones-toneless-inline">${esc(item.isMulti ? item.tonelessFull : item.tonelessTarget)}</span></div>
        <button class="chip speak-chip tones-replay-btn" type="button" data-action="game-listen-replay" aria-label="Повторить звук">
          ${icon('speaker', 'icon')} <span>Повторить звук</span>
        </button>
        ${state.voiceHint ? `<div class="game-voice-hint meta">${esc(state.voiceHint)}</div>` : ''}
      </div>`;
  }

  // Default audio-first ('listen') when Chinese voice is present
  return `
    <div class="tones-prompt-body">
      ${badge}
      ${soundWaveHtml()}
      <p class="tones-listen-title">Послушай и выбери тон</p>
      <button class="primary tones-replay-big" type="button" data-action="game-listen-replay" aria-label="Повторить звук">
        ${icon('speaker', 'icon')} <span>Повторить звук</span>
      </button>
      ${state.voiceHint ? `<div class="game-voice-hint meta">${esc(state.voiceHint)}</div>` : ''}
    </div>`;
}

function renderButtonsHtml(state) {
  const revealed = Boolean(state.locked && state.lastResult);
  const picked = state.pickedTone;
  const expected = state.current?.targetTone || 0;

  return TONE_META.map((meta) => {
    const classes = ['tone-btn', `tone-${meta.tone}`];
    if (revealed) {
      if (meta.tone === expected && picked === expected) classes.push('is-correct', 'pulse');
      else if (meta.tone === picked && picked !== expected) classes.push('is-wrong');
      else if (meta.tone === expected && picked !== expected) classes.push('is-expected', 'pulse');
      else classes.push('is-dim');
    }
    return `
      <button class="${classes.join(' ')}" type="button" data-tone-pick="${meta.tone}" ${revealed ? 'disabled' : ''} aria-label="${meta.label}, ${meta.sub}">
        <span class="tone-btn-head">
          <span class="tone-num">${meta.tone}</span>
          <span class="tone-mark">${meta.mark}</span>
        </span>
        ${toneSvg(meta.tone)}
        <span class="tone-sub">${meta.sub}</span>
      </button>`;
  }).join('');
}

function renderHudInner(state) {
  const progress = state.timed
    ? `<span class="tones-timer ${state.timeLeft <= 10 ? 'low' : ''}">${state.timeLeft} с</span>`
    : `<span class="meta">${Math.min(state.answered + (state.locked ? 0 : 1), state.totalQuestions)} / ${state.totalQuestions}</span>`;

  const right = state.maxHearts > 0
    ? heartsHtml(state.hearts, state.maxHearts)
    : `<span class="meta">${state.timed ? 'На время' : 'Без жизней'}</span>`;

  return `
    <span>Очки: <b>${state.score}</b>${state.combo >= 2 ? ` <em class="tones-combo">×${state.combo}</em>` : ''}</span>
    ${progress}
    ${right}`;
}

export function renderTones(state, { esc, pyHtml }) {
  if (!state) return '<p class="empty">Готовим игру…</p>';
  if (state.over) {
    return renderArcadeSummary(state, { esc, replay: 'Сыграть ещё раз', back: 'open-tones' });
  }
  const muted = isMuted();
  if (state.pool.length < 4) {
    return `
      <div class="game-top">
        <button class="back-link" type="button" data-action="go-games">← К играм</button>
        <button class="chip mute-btn" type="button" data-action="toggle-mute">${muted ? 'Звук выкл.' : 'Звук вкл.'}</button>
      </div>
      <div class="callout">
        <strong>Нужно хотя бы 4 слова с тонами 1–4</strong>
        <p>В выбранной подборке мало подходящих слов. Включи «Случайные слова» — там 175 односложных слов для тренировки слуха.</p>
      </div>
      <div class="stack">
        <button class="primary" type="button" data-action="game-random-source">Случайные слова из словаря</button>
        <button class="ghost" type="button" data-action="add-word">Добавить слово</button>
      </div>`;
  }

  if (!state.playing) {
    return `
      <div class="game-top">
        <button class="back-link" type="button" data-action="go-games">← К играм</button>
        <button class="chip mute-btn" type="button" data-action="toggle-mute">${muted ? 'Звук выкл.' : 'Звук вкл.'}</button>
      </div>
      <div class="game-lobby">
        <section class="hello">
          ${mascotImg('tea', 'hero-avatar', 'Лаоша')}
          <div>
            <p class="eyebrow">игра · тоны</p>
            <h2>Тоновые горки</h2>
            <p>Слушай слог и выбирай один из 4 тонов. Быстро, одной рукой — тренирует слух.</p>
          </div>
        </section>
        <div class="segment three" role="group" aria-label="Режим подсказки">
          <button type="button" data-game-mode="listen" class="${state.promptMode === 'listen' ? 'on' : ''}">На слух</button>
          <button type="button" data-game-mode="hanzi" class="${state.promptMode === 'hanzi' ? 'on' : ''}">По иероглифу</button>
          <button type="button" data-game-mode="ru" class="${state.promptMode === 'ru' ? 'on' : ''}">По переводу</button>
        </div>
        <p class="meta">Рекорд: ${state.best} · Слов в подборке: ${state.pool.length}</p>
        <button class="primary" type="button" data-action="game-start">Начать игру</button>
      </div>`;
  }

  return `
    <div class="game-shell tones-shell" id="tones-shell" data-target="${esc(state.current?.hanzi || '')}" data-tone="${state.current?.targetTone || ''}" data-mode="${esc(effectivePromptMode(state))}">
      <div class="game-top">
        <button class="back-link" type="button" data-action="go-games">← К играм</button>
        <button class="chip mute-btn" type="button" data-action="toggle-mute">${muted ? 'Звук выкл.' : 'Звук вкл.'}</button>
      </div>
      <div class="game-hud" id="tones-hud">
        ${renderHudInner(state)}
      </div>
      <div class="tones-card" id="tones-card">
        ${renderPromptCardInner(state, { esc, pyHtml })}
      </div>
      <div class="tones-grid" id="tones-grid" role="group" aria-label="Выбор тона">
        ${renderButtonsHtml(state)}
      </div>
      <p class="desktop-kbd-hint tones-kbd-hint">Клавиши <kbd>1</kbd>–<kbd>4</kbd> — выбрать тон · <kbd>R</kbd> или <kbd>Пробел</kbd> — повторить звук</p>
    </div>`;
}

export function refreshTonesHud(state, helpers) {
  const shell = document.getElementById('tones-shell');
  const hud = document.getElementById('tones-hud');
  const card = document.getElementById('tones-card');
  const grid = document.getElementById('tones-grid');
  if (!shell || !hud || !card || !grid || !state) return false;
  shell.dataset.target = state.current?.hanzi || '';
  shell.dataset.tone = String(state.current?.targetTone || '');
  shell.dataset.mode = effectivePromptMode(state);
  hud.innerHTML = renderHudInner(state);
  card.innerHTML = renderPromptCardInner(state, helpers);
  grid.innerHTML = renderButtonsHtml(state);
  return true;
}

export function mountTones(state, callbacks = {}) {
  unmountTones();
  session = state;
  hooks = callbacks;
  stageRoot = document.getElementById('tones-shell');
  if (!stageRoot) return;

  stageClickHandler = (event) => {
    const btn = event.target?.closest?.('[data-tone-pick]');
    if (!btn || !session || session !== state) return;
    const tone = Number(btn.getAttribute('data-tone-pick'));
    if (tone >= 1 && tone <= 4) handlePick(state, tone);
  };
  stageRoot.addEventListener('click', stageClickHandler);

  keyHandler = (event) => {
    if (!session || session !== state || !state.playing || state.over) return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const tag = (event.target?.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select' || event.target?.isContentEditable) return;

    if (event.key >= '1' && event.key <= '4') {
      event.preventDefault();
      handlePick(state, Number(event.key));
      return;
    }
    if (event.key === 'r' || event.key === 'R' || event.key === 'к' || event.key === 'К' || event.code === 'Space') {
      event.preventDefault();
      unlockAudio();
      speakCurrent(state, 0.96);
    }
  };
  window.addEventListener('keydown', keyHandler);
}

export function unmountTones() {
  clearTimers();
  if (stageRoot && stageClickHandler) {
    stageRoot.removeEventListener('click', stageClickHandler);
  }
  if (keyHandler) {
    window.removeEventListener('keydown', keyHandler);
  }
  stageRoot = null;
  stageClickHandler = null;
  keyHandler = null;
  session = null;
  hooks = {};
}
