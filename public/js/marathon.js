/**
 * «Марафон китайского воина» — 4th game in Laosha Web App.
 * 10-level vocabulary marathon with countdown timer, progression scale,
 * 10 Laosha warrior evolution stages, and result sharing.
 */
import {
  MARATHON_LEVELS,
  buildMarathonQuestions,
  buildMarathonShareUrl,
  currentWarriorStage,
  getMarathonLevel,
  loadMarathonProgress,
  recordMarathonRun,
  saveMarathonProgress,
} from '/shared/marathon.js';
import { sfx, unlockAudio } from './sfx.js';
import { openShareSheet, copyText, detectShareHost } from './share.js';

let rafId = null;
let feedbackTimer = null;
let keyHandler = null;

export function createMarathonSession(dictionary = []) {
  const progress = loadMarathonProgress();
  const stage = currentWarriorStage(progress);
  return {
    screen: 'hub', // 'hub' | 'playing' | 'victory' | 'defeat'
    playing: false,
    dictionary: Array.isArray(dictionary) ? dictionary : [],
    progress,
    selectedLevel: stage,
    levelCfg: getMarathonLevel(stage),
    questions: [],
    qIndex: 0,
    lives: 3,
    correct: 0,
    streak: 0,
    bestStreak: 0,
    missedWords: [],
    answered: false,
    chosenIdx: -1,
    timedOut: false,
    qStartMs: 0,
    qDurationMs: 12000,
    remainingMs: 12000,
    evolvedTo: null,
    lockHint: '',
    shareNotice: '',
  };
}

function stopMarathonCountdown() {
  if (rafId != null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (keyHandler) {
    window.removeEventListener('keydown', keyHandler);
    keyHandler = null;
  }
}

export function unmountMarathon() {
  if (rafId != null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (feedbackTimer != null) {
    clearTimeout(feedbackTimer);
    feedbackTimer = null;
  }
  if (keyHandler) {
    window.removeEventListener('keydown', keyHandler);
    keyHandler = null;
  }
}

function renderProgressionScale(session, esc) {
  const unlocked = session.progress.highestUnlocked || 1;
  const cleared = session.progress.highestCleared || 0;
  return `
    <div class="marathon-scale-wrap">
      <div class="marathon-scale-head">
        <span>Путь воина</span>
        <strong>${cleared} / 10 пройдено</strong>
      </div>
      <div class="marathon-scale" role="tablist" aria-label="Уровни марафона">
        ${MARATHON_LEVELS.map((lvl) => {
          const isCleared = lvl.level <= cleared;
          const isUnlocked = lvl.level <= unlocked;
          const isSelected = lvl.level === session.selectedLevel;
          const cls = [
            'marathon-step',
            isCleared ? 'is-cleared' : '',
            isUnlocked ? 'is-unlocked' : 'is-locked',
            isSelected ? 'is-selected' : '',
          ].filter(Boolean).join(' ');
          return `
            <button
              class="${cls}"
              type="button"
              data-marathon-level="${lvl.level}"
              title="Уровень ${lvl.level}: ${esc(lvl.rank)}"
              aria-selected="${isSelected ? 'true' : 'false'}"
            >
              <span class="marathon-step-num">${isCleared ? '✓' : (isUnlocked ? lvl.level : '🔒')}</span>
              <span class="marathon-step-lvl">${lvl.level}</span>
            </button>`;
        }).join('')}
      </div>
    </div>`;
}

function renderHub(session, esc) {
  const lvl = getMarathonLevel(session.selectedLevel);
  const unlocked = session.progress.highestUnlocked || 1;
  const cleared = session.progress.highestCleared || 0;
  const isCleared = lvl.level <= cleared;
  const best = session.progress.bestByLevel?.[lvl.level];
  const stage = currentWarriorStage(session.progress);
  const modeHint = lvl.level >= 6
    ? 'Чистые иероглифы без пиньиня'
    : lvl.level >= 3
      ? 'Иероглифы, пиньинь и перевод вперемешку'
      : 'Иероглиф с пиньинем и перевод';

  return `
    <button class="back-link" type="button" data-action="go-games">← К играм</button>
    <div class="marathon-hub">
      <div class="marathon-hero-head">
        <span class="marathon-pill-adv">Продвинутая · 10 уровней</span>
        <h2>Марафон китайского воина</h2>
        <p class="marathon-lede">Прокачай Лаошу от чахлого новичка до легендарного воина — каждый уровень добавляет доспехи и усложняет слова.</p>
      </div>

      ${renderProgressionScale(session, esc)}
      ${session.lockHint ? `<p class="marathon-hint">${esc(session.lockHint)}</p>` : ''}

      <article class="marathon-stage-card">
        <div class="marathon-portrait-wrap stage-${lvl.level}">
          <img class="marathon-portrait" src="${lvl.img}" alt="Лаоша — ${esc(lvl.rank)} (уровень ${lvl.level})" width="480" height="480">
          <span class="marathon-level-tag">Уровень ${lvl.level} / 10</span>
        </div>
        <div class="marathon-stage-body">
          <h3>${esc(lvl.rank)}</h3>
          <p class="marathon-subtitle">${esc(lvl.subtitle)}</p>
          <div class="marathon-specs">
            <span>📝 ${lvl.questions} вопросов</span>
            <span>⏱ ${lvl.timerSec} сек</span>
            <span>❤️ ${lvl.lives} жизни</span>
          </div>
          <p class="marathon-mode-note">${esc(modeHint)}</p>
          ${best ? `<p class="marathon-best-note">Лучший результат на уровне: ${best.correct}/${best.total} (серия ${best.bestStreak})</p>` : ''}
        </div>
      </article>

      <div class="stack marathon-actions">
        <button class="primary" type="button" data-marathon-action="start-level">
          ${isCleared ? `Переиграть уровень ${lvl.level}` : `Начать уровень ${lvl.level}`}
        </button>
        ${stage > 1 || cleared > 0 ? `
          <button class="ghost" type="button" data-marathon-action="share">
            Поделиться результатом (ур. ${stage})
          </button>` : `
          <button class="ghost" type="button" data-marathon-action="share">
            Поделиться марафоном с другом
          </button>`}
        ${session.shareNotice ? `<p class="marathon-share-notice">${esc(session.shareNotice)}</p>` : ''}
        ${unlocked > lvl.level ? `
          <button class="ghost" type="button" data-marathon-level="${unlocked}">
            Перейти к открытому уровню ${unlocked}
          </button>` : ''}
      </div>
    </div>`;
}

function renderPlaying(session, esc) {
  const lvl = session.levelCfg;
  const q = session.questions[session.qIndex];
  if (!q) return '';
  const total = session.questions.length;
  const qPct = Math.round(((session.qIndex) / total) * 100);
  const timerPct = Math.max(0, Math.min(100, (session.remainingMs / session.qDurationMs) * 100));
  const timerSec = Math.max(0, session.remainingMs / 1000).toFixed(1);
  const timerState = timerPct < 25 ? 'is-danger' : timerPct < 48 ? 'is-warn' : '';
  const hearts = Array.from({ length: lvl.lives }, (_, i) =>
    `<span class="marathon-heart${i < session.lives ? '' : ' is-lost'}" aria-hidden="true">♥</span>`,
  ).join('');

  return `
    <div class="marathon-play">
      <div class="marathon-hud">
        <button class="marathon-exit" type="button" data-marathon-action="abort" aria-label="Выйти из уровня">✕</button>
        <div class="marathon-hud-lvl">
          <img class="marathon-mini-ava" src="${lvl.img}" alt="" width="36" height="36">
          <div>
            <strong>Ур. ${lvl.level} · ${esc(lvl.shortRank)}</strong>
            <span>Вопрос ${session.qIndex + 1} из ${total}</span>
          </div>
        </div>
        <div class="marathon-hud-right">
          ${session.streak >= 2 ? `<span class="marathon-streak">🔥 ×${session.streak}</span>` : ''}
          <div class="marathon-hearts" aria-label="Осталось жизней: ${session.lives}">${hearts}</div>
        </div>
      </div>

      <div class="marathon-qprogress" aria-hidden="true">
        <div class="marathon-qprogress-fill" style="width:${qPct}%"></div>
      </div>

      <div class="marathon-timer-wrap">
        <div class="marathon-timer-bar">
          <div class="marathon-timer-fill ${timerState}" id="marathon-timer-fill" style="width:${timerPct.toFixed(1)}%"></div>
        </div>
        <span class="marathon-timer-sec ${timerState}" id="marathon-timer-sec">${timerSec} с</span>
      </div>

      <div class="marathon-prompt-card">
        <p class="marathon-prompt-label">${esc(q.prompt.label)}</p>
        <div class="marathon-prompt-main kind-${q.prompt.mainKind}">${esc(q.prompt.main)}</div>
        ${q.prompt.sub ? `<div class="marathon-prompt-sub">${esc(q.prompt.sub)}</div>` : ''}
      </div>

      <div class="marathon-options count-${q.options.length}">
        ${q.options.map((opt, idx) => {
          let stateCls = '';
          if (session.answered) {
            if (opt.correct) stateCls = 'is-correct';
            else if (idx === session.chosenIdx) stateCls = 'is-wrong';
            else stateCls = 'is-dim';
          }
          return `
            <button
              class="marathon-opt ${opt.isHanzi ? 'is-hanzi' : ''} ${stateCls}"
              type="button"
              data-marathon-opt="${idx}"
              ${session.answered ? 'disabled' : ''}
            >
              <span class="marathon-opt-key">${idx + 1}</span>
              <span class="marathon-opt-body">
                <strong class="marathon-opt-main">${esc(opt.primary)}</strong>
                ${opt.secondary ? `<em class="marathon-opt-sub">${esc(opt.secondary)}</em>` : ''}
              </span>
            </button>`;
        }).join('')}
      </div>

      ${session.answered ? `
        <div class="marathon-feedback ${session.timedOut ? 'is-wrong' : (q.options[session.chosenIdx]?.correct ? 'is-correct' : 'is-wrong')}">
          ${session.timedOut
            ? `Время вышло! Правильно: <strong>${esc(q.target.hanzi)}</strong> (${esc(q.target.pinyin)}) — ${esc(q.target.shortRu)}`
            : q.options[session.chosenIdx]?.correct
              ? `Верно! <strong>${esc(q.target.hanzi)}</strong> · ${esc(q.target.pinyin)}`
              : `Не совсем. Правильно: <strong>${esc(q.target.hanzi)}</strong> (${esc(q.target.pinyin)}) — ${esc(q.target.shortRu)}`}
        </div>` : ''}
    </div>`;
}

function renderMissedList(missedWords, esc) {
  const unique = [];
  const seen = new Set();
  for (const w of missedWords || []) {
    if (!w?.hanzi || seen.has(w.hanzi)) continue;
    seen.add(w.hanzi);
    unique.push(w);
  }
  if (!unique.length) return '';
  return `
    <div class="marathon-missed">
      <strong>Слова, на которых споткнулись (${unique.length})</strong>
      <div class="marathon-missed-list">
        ${unique.map((w) => `
          <div class="word">
            <span class="hanzi-sm">${esc(w.hanzi)}</span>
            <strong>${esc(w.shortRu || w.ru || '')}</strong>
            <em>${esc(w.pinyin || '')}</em>
          </div>`).join('')}
      </div>
    </div>`;
}

function renderVictory(session, esc) {
  const clearedLvl = session.levelCfg;
  const nextNum = Math.min(10, clearedLvl.level + 1);
  const evolvedLvl = getMarathonLevel(nextNum);
  const isFinal = clearedLvl.level === 10;
  const shareStage = isFinal ? 10 : nextNum;

  return `
    <div class="marathon-result is-victory">
      <div class="marathon-evolve-badge">${isFinal ? '🏆 МАРАФОН ПРОЙДЕН!' : '✨ ЛАОША ЭВОЛЮЦИОНИРОВАЛ!'}</div>
      <div class="marathon-portrait-wrap is-evolved stage-${evolvedLvl.level}">
        <img class="marathon-portrait" src="${evolvedLvl.img}" alt="Лаоша — ${esc(evolvedLvl.rank)}" width="480" height="480">
        <span class="marathon-level-tag">Уровень ${evolvedLvl.level} / 10</span>
      </div>
      <h2>${esc(evolvedLvl.rank)}</h2>
      <p class="marathon-evolve-note">${esc(clearedLvl.evolutionNote)}</p>

      <div class="stats">
        <div class="stat"><b>${session.correct} / ${session.questions.length}</b><span>верных ответов</span></div>
        <div class="stat"><b>${session.bestStreak}</b><span>лучшая серия</span></div>
      </div>

      ${renderMissedList(session.missedWords, esc)}

      <div class="stack marathon-actions">
        ${!isFinal ? `
          <button class="primary" type="button" data-marathon-action="next-level">
            Идти на уровень ${nextNum}: ${esc(evolvedLvl.shortRank)} →
          </button>` : `
          <button class="primary" type="button" data-marathon-action="retry-level">
            Переиграть легендарный финал
          </button>`}
        <button class="ghost" type="button" data-marathon-action="share" data-share-level="${shareStage}">
          Поделиться результатом (ур. ${shareStage})
        </button>
        ${session.shareNotice ? `<p class="marathon-share-notice">${esc(session.shareNotice)}</p>` : ''}
        <button class="ghost" type="button" data-marathon-action="back-hub">К карте уровней</button>
      </div>
    </div>`;
}

function renderDefeat(session, esc) {
  const lvl = session.levelCfg;
  const stage = currentWarriorStage(session.progress);
  return `
    <div class="marathon-result is-defeat">
      <div class="marathon-evolve-badge is-defeat">Жизни закончились</div>
      <div class="marathon-portrait-wrap stage-${lvl.level}">
        <img class="marathon-portrait" src="${lvl.img}" alt="Лаоша — ${esc(lvl.rank)}" width="480" height="480">
        <span class="marathon-level-tag">Уровень ${lvl.level} / 10</span>
      </div>
      <h2>Уровень ${lvl.level} пока не взят</h2>
      <p class="marathon-evolve-note">Лаоша продержался ${session.qIndex + 1} из ${session.questions.length} вопросов. Загляни в ошибки ниже и попробуй ещё раз!</p>

      <div class="stats">
        <div class="stat"><b>${session.correct}</b><span>верных ответов</span></div>
        <div class="stat"><b>${session.bestStreak}</b><span>лучшая серия</span></div>
      </div>

      ${renderMissedList(session.missedWords, esc)}

      <div class="stack marathon-actions">
        <button class="primary" type="button" data-marathon-action="retry-level">Попробовать снова</button>
        <button class="ghost" type="button" data-marathon-action="share" data-share-level="${stage}">
          Поделиться результатом (ур. ${stage})
        </button>
        ${session.shareNotice ? `<p class="marathon-share-notice">${esc(session.shareNotice)}</p>` : ''}
        <button class="ghost" type="button" data-marathon-action="back-hub">К карте уровней</button>
      </div>
    </div>`;
}

export function renderMarathon(session, { esc } = {}) {
  if (!session) return '';
  if (session.screen === 'playing') return renderPlaying(session, esc);
  if (session.screen === 'victory') return renderVictory(session, esc);
  if (session.screen === 'defeat') return renderDefeat(session, esc);
  return renderHub(session, esc);
}

function startLevel(session, levelNum) {
  unmountMarathon();
  const lvl = getMarathonLevel(levelNum);
  const built = buildMarathonQuestions(session.dictionary, lvl.level);
  session.selectedLevel = lvl.level;
  session.levelCfg = built.level;
  session.questions = built.questions;
  session.qIndex = 0;
  session.lives = built.level.lives;
  session.correct = 0;
  session.streak = 0;
  session.bestStreak = 0;
  session.missedWords = [];
  session.answered = false;
  session.chosenIdx = -1;
  session.timedOut = false;
  session.qDurationMs = built.level.timerSec * 1000;
  session.remainingMs = session.qDurationMs;
  session.qStartMs = performance.now();
  session.screen = 'playing';
  session.playing = true;
  session.lockHint = '';
  session.shareNotice = '';
}

function finishQuestion(session, callbacks) {
  const isLast = session.qIndex + 1 >= session.questions.length;
  if (session.lives <= 0) {
    session.playing = false;
    session.screen = 'defeat';
    session.progress = saveMarathonProgress(recordMarathonRun(session.progress, {
      level: session.levelCfg.level,
      cleared: false,
      correct: session.correct,
      total: session.questions.length,
      bestStreak: session.bestStreak,
    }));
    callbacks.onRender();
    return;
  }
  if (isLast) {
    session.playing = false;
    session.screen = 'victory';
    session.progress = saveMarathonProgress(recordMarathonRun(session.progress, {
      level: session.levelCfg.level,
      cleared: true,
      correct: session.correct,
      total: session.questions.length,
      bestStreak: session.bestStreak,
    }));
    session.selectedLevel = Math.min(10, session.levelCfg.level + 1);
    sfx.combo();
    callbacks.haptic?.('success');
    callbacks.onFinish?.({
      cleared: true,
      level: session.levelCfg.level,
      correct: session.correct,
      total: session.questions.length,
    });
    callbacks.onRender();
    return;
  }
  session.qIndex += 1;
  session.answered = false;
  session.chosenIdx = -1;
  session.timedOut = false;
  session.qDurationMs = session.levelCfg.timerSec * 1000;
  session.remainingMs = session.qDurationMs;
  session.qStartMs = performance.now();
  callbacks.onRender();
}

export function answerMarathonOption(session, idx, callbacks) {
  if (!session || session.screen !== 'playing' || session.answered) return;
  const q = session.questions[session.qIndex];
  if (!q) return;
  if (rafId != null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  session.answered = true;
  session.chosenIdx = idx;
  session.timedOut = idx < 0;
  const picked = idx >= 0 ? q.options[idx] : null;
  const ok = Boolean(picked?.correct);

  if (ok) {
    session.correct += 1;
    session.streak += 1;
    if (session.streak > session.bestStreak) session.bestStreak = session.streak;
    if (session.streak >= 3) sfx.combo();
    else sfx.match();
    callbacks.haptic?.('light');
  } else {
    session.lives = Math.max(0, session.lives - 1);
    session.streak = 0;
    session.missedWords.push(q.target);
    callbacks.haptic?.('error');
  }

  callbacks.onRender();
  feedbackTimer = setTimeout(() => {
    feedbackTimer = null;
    finishQuestion(session, callbacks);
  }, ok ? 550 : 1200);
}

export function mountMarathon(session, callbacks) {
  // Re-mount happens after every render (including the answer feedback render).
  // Only stop the countdown and keyboard here; clearing the feedback timeout
  // would freeze the game on the answered question.
  stopMarathonCountdown();
  if (!session || session.screen !== 'playing') return;

  keyHandler = (event) => {
    if (session.screen !== 'playing' || session.answered) return;
    const n = Number(event.key);
    const q = session.questions[session.qIndex];
    if (n >= 1 && n <= (q?.options?.length || 0)) {
      event.preventDefault();
      answerMarathonOption(session, n - 1, callbacks);
    }
  };
  window.addEventListener('keydown', keyHandler);

  if (session.answered) return;

  const tick = (now) => {
    if (session.screen !== 'playing' || session.answered) return;
    const elapsed = now - session.qStartMs;
    const rem = Math.max(0, session.qDurationMs - elapsed);
    session.remainingMs = rem;
    const pct = Math.max(0, Math.min(100, (rem / session.qDurationMs) * 100));
    const fill = document.getElementById('marathon-timer-fill');
    const sec = document.getElementById('marathon-timer-sec');
    if (fill) {
      fill.style.width = `${pct.toFixed(1)}%`;
      fill.classList.toggle('is-danger', pct < 25);
      fill.classList.toggle('is-warn', pct >= 25 && pct < 48);
    }
    if (sec) {
      sec.textContent = `${(rem / 1000).toFixed(1)} с`;
      sec.classList.toggle('is-danger', pct < 25);
      sec.classList.toggle('is-warn', pct >= 25 && pct < 48);
    }
    if (rem <= 0) {
      answerMarathonOption(session, -1, callbacks);
      return;
    }
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}


function inTelegramApp() {
  try {
    const tg = window.Telegram?.WebApp;
    if (!tg?.openTelegramLink) return false;
    if (tg.initData) return true;
    return Boolean(tg.platform && tg.platform !== 'unknown');
  } catch {
    return false;
  }
}

async function shareMarathonResult(session, { text, url }) {
  const payload = `${text} ${url}`;
  const host = (() => { try { return detectShareHost(); } catch { return 'web'; } })();

  if (inTelegramApp() || host === 'telegram') {
    try {
      const tg = window.Telegram?.WebApp;
      if (tg?.openTelegramLink) {
        tg.openTelegramLink(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`);
        session.shareNotice = 'Открыл отправку в Telegram.';
        return;
      }
    } catch {
      /* fall through to sheet */
    }
  }

  if (typeof navigator.share === 'function' && host !== 'max') {
    try {
      await navigator.share({ title: 'Марафон китайского воина — Лаоша', text, url });
      session.shareNotice = 'Ссылка отправлена!';
      return;
    } catch (error) {
      // Cancel, or a WebView that rejects without showing the sheet:
      // still give a visible result by copying the link.
      void error;
    }
  }

  let copied = false;
  try {
    copied = await copyText(payload);
  } catch {
    copied = false;
  }
  if (copied) {
    session.shareNotice = 'Ссылка скопирована — можно отправить другу!';
    return;
  }

  const opened = openShareSheet({
    title: 'Поделиться результатом',
    text,
    url,
    selectUrl: true,
  });
  session.shareNotice = opened ? '' : `Ссылка: ${url}`;
}

export async function handleMarathonAction(session, target, callbacks) {
  if (!session) return false;

  const levelBtn = target.closest('[data-marathon-level]');
  if (levelBtn) {
    const num = Number(levelBtn.dataset.marathonLevel);
    const unlocked = session.progress.highestUnlocked || 1;
    if (num > unlocked) {
      session.lockHint = `Уровень ${num} откроется после прохождения уровня ${num - 1}.`;
      callbacks.onRender();
      return true;
    }
    session.selectedLevel = num;
    session.levelCfg = getMarathonLevel(num);
    session.lockHint = '';
    session.shareNotice = '';
    callbacks.onRender();
    return true;
  }

  const optBtn = target.closest('[data-marathon-opt]');
  if (optBtn) {
    unlockAudio();
    const idx = Number(optBtn.dataset.marathonOpt);
    answerMarathonOption(session, idx, callbacks);
    return true;
  }

  const actBtn = target.closest('[data-marathon-action]');
  if (!actBtn) return false;
  const action = actBtn.dataset.marathonAction;

  if (action === 'start-level') {
    unlockAudio();
    startLevel(session, session.selectedLevel);
    callbacks.onRender();
    return true;
  }
  if (action === 'retry-level') {
    unlockAudio();
    startLevel(session, session.levelCfg.level);
    callbacks.onRender();
    return true;
  }
  if (action === 'next-level') {
    unlockAudio();
    startLevel(session, Math.min(10, session.levelCfg.level + 1));
    callbacks.onRender();
    return true;
  }
  if (action === 'abort' || action === 'back-hub') {
    unmountMarathon();
    session.playing = false;
    session.screen = 'hub';
    session.shareNotice = '';
    callbacks.onRender();
    return true;
  }
  if (action === 'share') {
    const stage = Number(actBtn.dataset.shareLevel) || currentWarriorStage(session.progress);
    const lvl = getMarathonLevel(stage);
    const url = buildMarathonShareUrl({
      level: stage,
      score: session.correct || undefined,
      total: session.questions?.length || undefined,
    });
    const text = `Мой Лаоша дошёл до ${stage} уровня («${lvl.rank}») в Марафоне китайского воина! Сможешь выше?`;
    await shareMarathonResult(session, { stage, text, url });
    callbacks.onRender();
    return true;
  }
  return false;
}
