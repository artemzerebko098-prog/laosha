import { numberedToMarked, plainPinyin, suggestWords, toneOfSyllable } from '/shared/pinyin.js';
import { previewLabels } from '/shared/srs.js';
import { checkSentence as sentenceMatches, dealTiles } from '/shared/sentences.js';
import { dailyPlan, teaSteps, uniqueHanziCount } from '/shared/progress.js';
import {
  dailyGoalPlan,
  greetingForHour,
  nextUnfinishedStep,
  remainingMinutes,
  resolveTodayState,
  todayCopy,
  todayRoute,
} from '/shared/today.js';
import { DICTIONARY_FILTERS, filterDictionaryCards } from '/shared/dictionary-filters.js';
import { chapterArt } from '/shared/chapter-art.js';
import { lessonMetaLine, lessonShortTitle, levelProgress, nextCourseLesson } from '/shared/course.js';
import {
  CHAPTER_CHECKPOINTS,
  chapterReady,
  LEVEL_TESTS,
  levelReady,
  PLACEMENT_QUESTIONS,
  recommendPlacement,
  scoreAssessment,
} from '/shared/assessments.js';
import { DIALOGUES, dialogueForLesson, dialogueStepCorrect } from '/shared/dialogues.js';
import {
  createLessonFlow,
  currentLessonStep,
  errorKindLabel,
  groupLessonsByChapter,
  lessonProgressRatio,
  lessonVisualState,
  metWordsPhrase,
  nextLessonStep,
  quickCheckForLesson,
  toneCurvePath,
} from '/shared/lesson-flow.js';
import { cardsForGameSource, GAME_MODES, GAME_SOURCES, gameModeById } from '/shared/games-setup.js';
import {
  answersInOriginalOrder,
  isCorrectPick,
  missedQuestionIds,
  optionText,
  prepareQuiz,
} from '/shared/quiz.js';
import {
  cardsForScope,
  emptyPracticeCopy,
  filterSentencesByCards,
  knowledgeProgress,
  lessonButtonLabel,
  PRACTICE_SCOPES,
  todayPrimaryAction,
} from '/shared/study.js';
import {
  hskComingSoonCopy,
  hskExplainCopy,
  HSK_EXPLAINED_KEY,
  HSK_LEVELS,
  HSK_STORAGE_KEY,
  lessonsForLevel,
  normalizeHskLevel,
} from '/shared/hsk.js';
import { primeVoices, speak, voiceHint } from './audio.js';
import { bindPraise, dismissPraise, mascotImg, praise } from './mascot.js';
import { icon } from './icons.js';
import { CONTACTS } from './config.js';
import { copyAppLink, scoreShareText, shareApp } from './share.js';
import { applyTheme, readTheme, readThemePref, setThemePref, watchSystemTheme } from './theme.js';
import { closeTour, resetTourFlag, shouldShowTour, startTour } from './tour.js';
import {
  animateCurrentStrokes, mountHandwriting, peekCharacter, practiceItems, renderHandwriting, unmountHandwriting,
} from './handwriting.js';
import { renderGamesLobby } from './arcade.js';
import {
  createCatcherSession, mountCatcher, refreshCatcherHud, renderCatcher, startCatcherRound, unmountCatcher,
} from './catcher.js';
import {
  createLanternSession, mountLanterns, refreshLanternHud, renderLanterns, startLanternRound, unmountLanterns,
} from './lanterns.js';
import {
  createMahjongSession, mountMahjong, refreshMahjongHud, renderMahjong, startMahjongRound, unmountMahjong,
} from './mahjong.js';
import { isMuted, setMuted, toggleMuted, unlockAudio } from './sfx.js';

const tg = window.Telegram?.WebApp;
const view = document.getElementById('view');
const sheetRoot = document.getElementById('sheet');

const state = {
  token: localStorage.getItem('laosha.token') || '',
  user: null,
  cards: [],
  allCards: [],
  lessons: [],
  allLessons: [],
  dictionary: [],
  allDictionary: [],
  hskLevel: normalizeHskLevel(localStorage.getItem(HSK_STORAGE_KEY) || 1),
  stats: null,
  errors: [],
  seals: [],
  view: 'today',
  lesson: null,
  lessonQuiz: null,
  front: localStorage.getItem('laosha.front') || 'both',
  review: null,
  quiz: null,
  builder: null,
  sentences: null,
  wordFilter: 'all',
  assessment: null,
  dialogue: null,
  wordQuery: '',
  wordDetail: null,
  lessonFlow: null,
  gameSetup: { source: 'studied', mode: 'normal', gameId: null },
  practiceFrom: 'practice',
  verification: 'off',
  write: null,
  game: null,
  lanterns: null,
  mahjong: null,
  studyPane: 'practice',
  theme: readTheme(),
  combo: 0,
  practiceScope: localStorage.getItem('laosha.practiceScope') || 'studied',
  errorPick: null,
};

const SUB = {
  today: 'план на сегодня',
  study: 'план на сегодня',
  practice: 'тренировка и словарь',
  review: 'карточки',
  quiz: 'быстрый тест',
  builder: 'сборка предложений',
  write: 'прописи',
  games: 'закрепление в игре',
  catcher: 'ловит иероглифы',
  lanterns: 'лопай фонарики',
  mahjong: 'маджонг-блиц',
  words: 'мой словарь',
  lessons: 'короткие шаги',
  lesson: 'урок',
  lessonQuiz: 'зачёт урока',
  errors: 'работа над ошибками',
  profile: 'результаты и настройки',
  faq: 'вопросы и контакты',
  checkpoint: 'проверка главы',
  levelTest: 'итоговый тест',
  placement: 'определение уровня',
};

const FAQ = [
  {
    q: 'Как работает интервальное повторение?',
    a: 'После карточки ты ставишь оценку. «Снова» вернёт слово примерно через 10 минут. «Трудно» на новой карточке вернёт её через 12 часов, «Хорошо» — через день, «Легко» — через четыре дня. Чем легче вспоминается слово, тем реже оно появляется.',
  },
  {
    q: 'Как перевернуть карточку и спрятать пиньинь?',
    a: 'Нажми на карточку, чтобы увидеть перевод. Переключатель «Иероглиф + пиньинь» или «Только иероглиф» меняет лицевую сторону. Выбор запоминается.',
  },
  {
    q: 'Почему нет звука или голос странный?',
    a: 'Лаоша читает слова голосом браузера. Включи звук, сними беззвучный режим и при необходимости поставь китайский голос: на iPhone это Ting-Ting или Meijia. Кнопка 0.65× читает медленнее.',
  },
  {
    q: 'Можно ли добавить слово без тонов?',
    a: 'Да. Во вкладке «Практика» открой «Мой словарь», нажми «Добавить» и набери ma, nihao или ni3 hao3. Лаоша предложит варианты из словаря, а цифры тонов превратит в знаки вроде nǐ hǎo.',
  },
  {
    q: 'Как синхронизировать колоду?',
    a: 'Гостевой прогресс живёт, пока не очистишь данные браузера. Чтобы открыть ту же колоду на другом устройстве, создай аккаунт по почте в профиле. В Telegram вход происходит сам.',
  },
];

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function plural(n, one, few, many) {
  const n10 = n % 10;
  const n100 = n % 100;
  if (n10 === 1 && n100 !== 11) return one;
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few;
  return many;
}

function pyHtml(pinyin) {
  return String(pinyin || '').split(/(\s+)/).map((part) => {
    if (!part.trim()) return esc(part);
    return `<span class="t${toneOfSyllable(part)}">${esc(part)}</span>`;
  }).join('');
}

function isDue(card) {
  return new Date(card.dueAt).getTime() <= Date.now();
}

function dueCards() {
  return state.cards.filter(isDue).sort((a, b) => a.dueAt.localeCompare(b.dueAt));
}

function haptic(kind = 'light') {
  const h = tg?.HapticFeedback;
  if (!h) return;
  if (kind === 'success' || kind === 'error' || kind === 'warning') h.notificationOccurred(kind);
  else h.impactOccurred(kind);
}

function toast(message) {
  const root = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  root.appendChild(el);
  window.setTimeout(() => el.remove(), 3200);
}

function saveToken(token) {
  state.token = token;
  localStorage.setItem('laosha.token', token);
}

function localClock() {
  const now = new Date();
  const localDate = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
  return { localDate, tzOffset: now.getTimezoneOffset() };
}

async function api(path, options = {}) {
  const clock = localClock();
  const res = await fetch(path, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-Local-Date': clock.localDate,
      'X-Timezone-Offset': String(clock.tzOffset),
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
    },
    body: options.body ? JSON.stringify({ ...clock, ...options.body }) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const error = new Error(data.error || 'Не получилось выполнить запрос');
    error.status = res.status;
    throw error;
  }
  return data;
}

async function refreshAll() {
  const [me, cards, lessons, dictionary, errors] = await Promise.all([
    api('/api/me'),
    api('/api/cards'),
    api('/api/lessons'),
    api('/api/dictionary'),
    api('/api/errors'),
  ]);
  state.user = me.user;
  state.stats = me.stats;
  state.verification = me.telegramVerification;
  state.allCards = cards.cards;
  state.cards = cards.cards;
  state.allLessons = lessons.lessons;
  state.allDictionary = dictionary.words;
  if (me.user.prefs?.hskLevel) state.hskLevel = normalizeHskLevel(me.user.prefs.hskLevel);
  applyHskLevel(state.hskLevel, { persist: false });
  state.errors = errors.errors || [];
  state.seals = me.stats?.seals || [];
  if (me.user.prefs?.front) state.front = me.user.prefs.front;
  if (me.user.prefs?.pinyinDefault) state.front = me.user.prefs.pinyinDefault;
  if (typeof me.user.prefs?.sfx === 'boolean') setMuted(!me.user.prefs.sfx);
  updateBadge();
}

async function reportActivity(kind, extra = {}) {
  try {
    const data = await api('/api/activity', { method: 'POST', body: { kind, ...extra } });
    state.stats = data.stats;
    if (data.seals?.length) {
      toast(`Новая печать: ${data.seals.length}`);
    }
    if (data.streak?.usedFreeze) toast('Чашка-оберег сохранила серию дней');
    if (data.streak?.awardedFreeze) toast('Лаоша подарил ещё одну чашку-оберег');
    updateBadge();
    maybeTeaPraise();
    return data;
  } catch {
    return null;
  }
}

async function reportError(item, source) {
  const hanzi = item?.hanzi || item?.zh || '';
  const questionId = item?.questionId || '';
  if (!hanzi && !questionId) return;
  const translation = item.translation || item.ru || item.explanation || '';
  try {
    const data = await api('/api/errors', {
      method: 'POST',
      body: {
        hanzi,
        pinyin: item.pinyin || item.py || '',
        translation,
        dictId: item.dictId || null,
        source,
        kind: item.kind || (questionId ? 'quiz' : (source === 'sentence' ? 'sentence' : 'word')),
        questionId,
        lessonId: item.lessonId || '',
        prompt: item.prompt || item.q || '',
        explanation: item.explanation || '',
        payload: item.payload || {
          q: item.prompt || item.q || (hanzi ? `Что значит ${hanzi}?` : ''),
          options: item.options || [],
          correct: item.correct || translation,
          explanation: item.explanation || '',
          audioSamples: item.audioSamples || (hanzi ? [hanzi] : []),
          taughtInStep: item.taughtInStep || '',
          kind: item.kind || '',
        },
      },
    });
    if (data.cards) rememberCards(data.cards);
    if (data.stats) state.stats = data.stats;
    const errors = await api('/api/errors');
    state.errors = errors.errors || [];
    updateBadge();
  } catch {
    /* ошибка записи не должна ломать практику */
  }
}

function maybeTeaPraise() {
  const tea = state.stats?.tea || teaSteps(state.stats?.daily);
  if (tea?.filled >= 3 && !state.stats?.daily?.teaPraised) {
    praise('tea');
    reportActivity('tea');
  }
}

function bumpCombo(ok) {
  state.combo = ok ? (state.combo || 0) + 1 : 0;
  return state.combo;
}

function comboHtml() {
  if ((state.combo || 0) < 3) return '';
  return `<p class="combo-banner">×${state.combo} подряд!</p>`;
}

function updateBadge() {
  const badge = document.getElementById('due-badge');
  const n = dueCards().length;
  badge.hidden = n === 0;
  badge.textContent = n > 99 ? '99+' : String(n);
  const stats = state.stats || {};
  const streakEl = document.getElementById('header-streak');
  const freezeEl = document.getElementById('header-freezes');
  if (streakEl) streakEl.innerHTML = `${icon('flame')} <b>${stats.streak || 0}</b>`;
  if (freezeEl) freezeEl.innerHTML = `${icon('cup')} <b>${stats.streakFreezes || 0}</b>`;
}

function greeting() {
  return greetingForHour(new Date().getHours());
}

function dailyGoal() {
  return state.user?.prefs?.dailyGoal || 5;
}

function audioRate(fallback = 1) {
  const pref = Number(state.user?.prefs?.audioSpeed);
  if (fallback !== 1) return fallback;
  return pref === 0.65 ? 0.65 : 1;
}

function practiceBack() {
  return state.practiceFrom === 'today' ? 'go-study' : 'go-practice';
}

function practiceBackLabel() {
  return state.practiceFrom === 'today' ? '← На сегодня' : '← К практике';
}

function setFront(front) {
  state.front = front;
  localStorage.setItem('laosha.front', front);
  api('/api/me', { method: 'PATCH', body: { prefs: { front, pinyinDefault: front } } }).catch(() => {});
}

function frontToggle() {
  return `
    <div class="segment" role="group" aria-label="Лицевая сторона карточки">
      <button type="button" data-front="both" class="${state.front === 'both' ? 'on' : ''}">Иероглиф + пиньинь</button>
      <button type="button" data-front="hanzi" class="${state.front === 'hanzi' ? 'on' : ''}">Только иероглиф</button>
    </div>`;
}

function rememberCards(cards) {
  state.allCards = cards || [];
  state.cards = [...state.allCards];
}

function applyHskLevel(level, { persist = true } = {}) {
  state.hskLevel = normalizeHskLevel(level);
  localStorage.setItem(HSK_STORAGE_KEY, String(state.hskLevel));
  const readyLevel = state.hskLevel === 3 ? 2 : state.hskLevel;
  state.lessons = lessonsForLevel(state.allLessons || [], readyLevel);
  state.dictionary = [...(state.allDictionary || [])];
  state.cards = [...(state.allCards || state.cards || [])];
  state.sentences = null;
  if (persist) {
    api('/api/me', { method: 'PATCH', body: { prefs: { hskLevel: state.hskLevel } } }).catch(() => {});
  }
}

function hskSwitcher() {
  return `
    <div class="hsk-switch-wrap">
      <div class="hsk-switch" role="tablist" aria-label="Уровень HSK">
        ${HSK_LEVELS.map((item) => `
          <button class="hsk-tab ${state.hskLevel === item.id ? 'on' : ''} ${item.ready ? '' : 'soon'}" type="button" role="tab" aria-selected="${state.hskLevel === item.id}" data-hsk-level="${item.id}">
            <span>${esc(item.label)}</span>
            <small>${esc(item.subtitle)}${item.ready ? '' : ' · Скоро'}</small>
          </button>`).join('')}
      </div>
      <button class="chip hsk-help" type="button" data-action="explain-hsk" aria-label="Что такое HSK?">Что такое HSK?</button>
    </div>`;
}

function maybeExplainHsk() {
  try {
    if (localStorage.getItem(HSK_EXPLAINED_KEY) === '1') return;
    localStorage.setItem(HSK_EXPLAINED_KEY, '1');
  } catch { /* ignore */ }
  explainHsk();
}

function explainHsk() {
  const copy = hskExplainCopy();
  openSheet(copy.title, `
    <p class="lede">${esc(copy.text)}</p>
    <div class="stack">
      ${copy.levels.map((item) => `<div class="callout"><strong>${esc(item.title)}</strong><p>${esc(item.text)}</p></div>`).join('')}
    </div>
    <p class="meta" style="margin-top:12px">${esc(copy.note)}</p>
  `);
}

function hskComingSoon() {
  const copy = hskComingSoonCopy();
  return `
    ${hskSwitcher()}
    <section class="hero-card hsk-soon">
      ${mascotImg('tea', 'hero-avatar', 'Лаоша')}
      <div class="hero-copy">
        <p class="eyebrow">HSK 3</p>
        <h2>${esc(copy.title)}</h2>
        <p class="lede">${esc(copy.text)}</p>
        <button class="primary" type="button" data-hsk-level="2">${esc(copy.action)}</button>
      </div>
    </section>`;
}

function withHskChrome(html) {
  if (state.view === 'lessons' && state.hskLevel === 3) return hskComingSoon();
  if (state.view === 'lessons') return `${hskSwitcher()}${html}`;
  return html;
}

function nextLesson() {
  return nextCourseLesson(state.allLessons || []) || state.lessons.find((lesson) => !lesson.completed) || state.lessons[0] || null;
}

function currentLessonMeta() {
  return nextLesson() || state.lessons[0] || null;
}

function setPracticeScope(scope) {
  const next = PRACTICE_SCOPES.some((item) => item.id === scope) ? scope : 'studied';
  state.practiceScope = next;
  localStorage.setItem('laosha.practiceScope', next);
}

function scopedCards() {
  const lesson = currentLessonMeta();
  return cardsForScope(state.cards, state.dictionary, {
    scope: state.practiceScope,
    lessonVocab: lesson?.vocab || [],
  });
}

function poolOptions() {
  return { fallback: state.practiceScope === 'free' };
}

function practiceScopeBar() {
  return `
    <div class="filters practice-scope" role="group" aria-label="Какие слова брать в упражнения">
      ${PRACTICE_SCOPES.map((item) => `
        <button class="chip ${state.practiceScope === item.id ? 'on' : ''}" type="button" data-practice-scope="${item.id}">${esc(item.label)}</button>
      `).join('')}
    </div>`;
}

function emptyPracticeState() {
  return `
    <div class="callout empty-practice">
      <strong>Пока нечего тренировать</strong>
      <p>${esc(emptyPracticeCopy(state.practiceScope))}</p>
      <div class="stack" style="margin-top:12px">
        <button class="primary" type="button" data-lesson="tones">Начать урок 1</button>
        ${state.practiceScope === 'free' ? '' : '<button class="ghost" type="button" data-practice-scope="free">Все слова курса (свободная практика)</button>'}
      </div>
    </div>`;
}

function progressLine(ratio) {
  const pct = Math.max(0, Math.min(100, Math.round((Number(ratio) || 0) * 100)));
  return `<div class="progress-line ${pct === 0 ? 'is-empty' : ''}"><i style="width:${pct}%"></i></div>`;
}

function optionValue(option) {
  return option && typeof option === 'object' ? option.id : option;
}

function optionLabel(option) {
  return optionText(option);
}

function quizFeedback(question, picked) {
  if (picked == null) return '';
  const ok = isCorrectPick(question, picked);
  const samples = question.audioSamples || [];
  return feedbackCard(ok, question.explanation || (ok ? 'Этот ответ подходит к вопросу.' : `Правильный ответ: ${question.correct}`), samples);
}

function feedbackCard(ok, explanation, samples = []) {
  return `
    <div class="feedback-card ${ok ? 'ok' : 'bad'}">
      ${mascotImg(ok ? 'happy' : 'support', 'mascot-figure', ok ? 'Лаоша радуется' : 'Лаоша поддерживает')}
      <div>
        <div class="feedback-head">${icon(ok ? 'check' : 'alert')}<strong>${ok ? 'Верно' : 'Почти получилось'}</strong></div>
        <p>${esc(explanation)}</p>
        ${samples.length ? `<div class="row" style="flex-wrap:wrap;margin-top:8px">${samples.map((sample) => `
          <button class="chip speak-chip" type="button" data-speak-text="${esc(sample)}">${icon('speaker')} ${esc(sample)}</button>
        `).join('')}</div>` : ''}
      </div>
    </div>`;
}

function teaSegClass(done, current) {
  if (done) return 'on';
  if (current) return 'now';
  return '';
}

function todayModel() {
  const stats = state.stats || {};
  const daily = stats.daily || {};
  const goal = dailyGoal();
  const completed = (state.allLessons || []).filter((item) => item.completed).length;
  const stateId = resolveTodayState({
    lessonsCompleted: completed,
    daily,
    dailyGoal: goal,
  });
  const lesson = nextLesson();
  const due = dueCards().length;
  const remaining = remainingMinutes({
    daily,
    goal,
    due,
    hasLesson: Boolean(lesson && !lesson.completed),
  });
  const firstLesson = (state.allLessons || []).find((item) => item.id === 'tones') || lesson;
  const wordCount = firstLesson?.vocabCount || firstLesson?.vocab?.length || 9;
  const copy = todayCopy(stateId, {
    wordCount: completed === 1 ? wordCount : Math.max(state.cards.length, wordCount),
    greeting: greeting(),
    remaining,
    lessonTitle: firstLesson?.title || 'Тоны и пиньинь',
    lessonMinutes: firstLesson?.minutes || 9,
  });
  const route = todayRoute({
    state: stateId,
    due,
    daily,
    dailyGoal: goal,
    nextLesson: lesson,
    lesson1Words: 9,
  });
  return { stateId, copy, route, remaining, lesson, due, daily, goal };
}

function routeButtons(route) {
  return `
    <div class="today-route">
      ${route.map((row) => `
        <button class="plan-row ${row.done ? 'done' : ''}" type="button" ${row.action ? `data-today-step="${esc(row.action)}" data-lesson-id="${esc(row.lessonId || '')}"` : 'disabled'}>
          <strong>${esc(row.title)}${row.done ? icon('check') : ''}</strong>
          <span>${esc(row.done ? 'Выполнено' : row.detail)}</span>
        </button>`).join('')}
    </div>`;
}

function renderToday() {
  const model = todayModel();
  const stats = state.stats || {};
  if (model.stateId === 1) {
    const lesson = (state.allLessons || []).find((item) => item.id === 'tones') || model.lesson;
    return `
      <section class="hero-card today-welcome">
        ${mascotImg('tea', 'hero-avatar', 'Лаоша')}
        <div class="hero-copy">
          <p class="eyebrow">${esc(model.copy.kicker)}</p>
          <h2>Привет, я рядом</h2>
          <p class="lede">Короткий первый урок — и китайский уже начнёт звучать знакомо.</p>
        </div>
      </section>
      <section class="today-hero-card">
        <p class="eyebrow">сегодня</p>
        <h2>${esc(model.copy.title)}</h2>
        <button class="primary" type="button" data-lesson="${esc(lesson?.id || 'tones')}">${esc(model.copy.cta)}</button>
      </section>
      <section class="learn-today">
        <p class="eyebrow">сегодня ты научишься</p>
        <ul>
          ${model.copy.bullets.map((item) => `<li>${esc(item)}</li>`).join('')}
        </ul>
      </section>`;
  }
  if (model.stateId === 4) {
    const daily = model.daily;
    return `
      <section class="hero-card">
        ${mascotImg('tea', 'hero-avatar', 'Лаоша')}
        <div class="hero-copy">
          <p class="eyebrow">${esc(model.copy.kicker)}</p>
          <h2>${esc(model.copy.title)}</h2>
          <p class="lede">Увидимся завтра. Сегодня ты повторил ${daily.cards || 0} ${plural(daily.cards || 0, 'слово', 'слова', 'слов')}, прошёл ${daily.lessons || 0} ${plural(daily.lessons || 0, 'урок', 'урока', 'уроков')} и написал ${daily.writes || 0} ${plural(daily.writes || 0, 'иероглиф', 'иероглифа', 'иероглифов')}.</p>
        </div>
      </section>
      <div class="stack">
        <button class="ghost" type="button" data-action="go-practice">Ещё немного позаниматься</button>
        <button class="ghost" type="button" data-action="go-games">Поиграть</button>
        <button class="ghost" type="button" data-action="go-profile">Посмотреть прогресс</button>
      </div>`;
  }
  const next = nextUnfinishedStep(model.route);
  const ctaAction = model.stateId === 2 ? 'start-review' : (next?.action || 'start-review');
  return `
    <section class="hero-card">
      ${mascotImg('tea', 'hero-avatar', 'Лаоша')}
      <div class="hero-copy">
        <p class="eyebrow">${esc(model.copy.kicker)}</p>
        <h2>${esc(model.stateId === 2 ? model.copy.title : greeting())}</h2>
        <p class="lede">${model.stateId === 3
          ? `${stats.streak || 0} ${plural(stats.streak || 0, 'день', 'дня', 'дней')} подряд · осталось около ${model.remaining} мин`
          : 'Давай закрепим новые слова.'}</p>
      </div>
    </section>
    ${routeButtons(model.route)}
    <button class="primary hero-cta" type="button" data-today-step="${esc(ctaAction)}" data-lesson-id="${esc(next?.lessonId || model.lesson?.id || '')}">${esc(model.copy.cta)}</button>`;
}

function practiceCountLabel(kind) {
  const due = dueCards().length;
  const chars = uniqueHanziCount(state.cards);
  if (kind === 'review') return due ? `${due} ${plural(due, 'слово', 'слова', 'слов')} к повторению` : 'Пока нет слов к повторению';
  if (kind === 'cards') return `${state.cards.length} ${plural(state.cards.length, 'слово', 'слова', 'слов')} в колоде`;
  if (kind === 'dict') return `${state.cards.length} ${plural(state.cards.length, 'слово', 'слова', 'слов')} в словаре`;
  if (kind === 'write') return `${chars} ${plural(chars, 'доступный знак', 'доступных знака', 'доступных знаков')}`;
  if (kind === 'builder') return state.cards.length ? 'Знакомые слова и выражения' : 'сначала пройди урок';
  if (kind === 'quiz') return `${state.cards.length} ${plural(state.cards.length, 'слово', 'слова', 'слов')} для проверки`;
  if (kind === 'errors') {
    const n = state.errors.length;
    return n ? `${n} ${plural(n, 'ошибка', 'ошибки', 'ошибок')} на разбор` : 'Пока нет ошибок на разбор';
  }
  return '';
}

function renderPractice() {
  const due = dueCards().length;
  const cards = [
    { action: 'start-review', icon: 'repeat', title: 'Повторение', text: 'Слова, которые пора освежить в памяти.', count: practiceCountLabel('review') },
    { action: 'start-flashcards', icon: 'cards', title: 'Карточки', text: 'Свободная тренировка всей колоды.', count: practiceCountLabel('cards') },
    { action: 'open-words', icon: 'book', title: 'Мой словарь', text: 'Поиск, добавление и правка своих слов.', count: practiceCountLabel('dict') },
    { action: 'start-write', icon: 'pen', title: 'Прописи', text: 'Пиши иероглиф черта за чертой.', count: practiceCountLabel('write') },
    { action: 'start-builder', icon: 'puzzle', title: 'Сборка предложений', text: 'Грамматика и порядок слов в живых фразах.', count: practiceCountLabel('builder') },
    { action: 'start-quiz', icon: 'bolt', title: 'Быстрый тест', text: 'Короткая проверка, что уже держится в памяти.', count: practiceCountLabel('quiz') },
    { action: 'start-errors', icon: 'wrench', title: 'Работа над ошибками', text: 'Слова, тоны, произношение, грамматика и вопросы из зачётов.', count: practiceCountLabel('errors') },
  ];
  return `
    <section class="practice-hero">
      ${mascotImg('write', 'mascot-figure', 'Лаоша пишет иероглиф')}
      <div>
        <p class="eyebrow">практика</p>
        <h2>Практика</h2>
        <p class="lede">Выбери, что хочешь потренировать</p>
      </div>
    </section>
    <div class="practice-cards">
      ${cards.map((card) => {
        const primary = due > 0 && card.action === 'start-review';
        return `
        <article class="practice-card">
          <div class="practice-card-top">
            <span class="practice-icon" aria-hidden="true">${icon(card.icon)}</span>
            <div>
              <strong>${esc(card.title)}</strong>
              <p>${esc(card.text)}</p>
              <em>${esc(card.count)}</em>
            </div>
          </div>
          <button class="${primary ? 'primary' : 'secondary'}" type="button" data-action="${esc(card.action)}">Начать</button>
        </article>`;
      }).join('')}
    </div>`;
}

function renderStudy() {
  return state.studyPane === 'words' ? renderWords() : renderToday();
}

function currentCard() {
  return state.review?.queue[0] || null;
}

function actionIcons() {
  return `
    <div class="face-actions">
      <button class="icon-btn" type="button" data-speak="1" data-stop aria-label="Прослушать">
        <svg viewBox="0 0 24 24"><path d="M4 10v4h3l4 3V7L7 10H4Z"/><path d="M16 9.5a3.5 3.5 0 0 1 0 5"/></svg>
      </button>
      <button class="icon-btn" type="button" data-speak="0.65" data-stop aria-label="Прослушать медленно"><small>0.65×</small></button>
      <button class="icon-btn" type="button" data-open="examples" data-stop aria-label="Примеры">
        <svg viewBox="0 0 24 24"><path d="M6 7h12v8H9l-3 3V7Z"/></svg>
      </button>
      <button class="icon-btn" type="button" data-open="notes" data-stop aria-label="Заметки">
        <svg viewBox="0 0 24 24"><path d="M7 4.5h10v15H7z"/><path d="M9.5 9h5M9.5 12.5h5M9.5 16h3"/></svg>
      </button>
    </div>`;
}

function renderReview() {
  const session = state.review;
  if (!session || !session.queue.length) {
    return `
      <button class="back-link" type="button" data-action="${practiceBack()}">${practiceBackLabel()}</button>
      <div class="summary">
        <p class="eyebrow">сессия закончена</p>
        <h2>${session?.reviewed ? 'Хорошая работа' : 'Пока нечего повторять'}</h2>
        <p class="lede">${session?.reviewed ? `Повторено ${session.reviewed} ${plural(session.reviewed, 'карточка', 'карточки', 'карточек')}. Следующий срок уже записан.` : 'Сейчас нет карточек к повторению.'}</p>
      </div>
      <div class="stack" style="margin-top:18px">
        <button class="primary" type="button" data-action="${practiceBack()}">Вернуться</button>
        <button class="ghost" type="button" data-action="start-quiz">Быстрый тест</button>
      </div>`;
  }
  const card = currentCard();
  const labels = previewLabels({
    ease: card.ease,
    repetitions: card.repetitions,
    interval_days: card.intervalDays,
    lapses: card.lapses,
  });
  const done = session.reviewed;
  const remaining = session.queue.length;
  const total = session.reviewed + session.queue.length;
  const showPinyinFront = state.front === 'both';
  return `
    <button class="back-link" type="button" data-action="${practiceBack()}">${practiceBackLabel()}</button>
    ${comboHtml()}
    ${progressLine(done / Math.max(total, 1))}
    <div class="row" style="justify-content:space-between;margin:6px 0 8px">
      <p class="meta">Осталось ${remaining} ${plural(remaining, 'карточка', 'карточки', 'карточек')}</p>
      <button class="chip fav-chip ${card.favorite ? 'on' : ''}" type="button" data-fav-card="${esc(card.id)}">${icon('star')} ${card.favorite ? 'В избранном' : 'В избранное'}</button>
    </div>
    ${frontToggle()}
    <div class="card-stage">
      <div class="flip ${session.flipped ? 'is-flipped' : ''}" data-flip>
        <div class="face">
          <div class="hanzi">${esc(card.hanzi)}</div>
          <div class="pinyin">${showPinyinFront ? pyHtml(card.pinyin) : ''}</div>
          ${actionIcons()}
        </div>
        <div class="face back">
          <div class="hanzi small">${esc(card.hanzi)}</div>
          ${showPinyinFront ? '' : `<div class="pinyin">${pyHtml(card.pinyin)}</div>`}
          <div class="translation">${esc(card.translation)}</div>
          ${actionIcons()}
        </div>
      </div>
    </div>
    <div class="row flash-tools">
      <button class="ghost" type="button" data-action="undo-review" ${session.last ? '' : 'disabled'}>Отменить оценку</button>
      <button class="ghost" type="button" data-write-hanzi="${esc(card.hanzi)}">Написать иероглиф</button>
    </div>
    <div class="ratings" ${session.flipped ? '' : 'hidden'}>
      <button class="rate again" type="button" data-rate="again"><b>Снова</b><span>${esc(labels.again)}</span></button>
      <button class="rate hard" type="button" data-rate="hard"><b>Трудно</b><span>${esc(labels.hard)}</span></button>
      <button class="rate good" type="button" data-rate="good"><b>Хорошо</b><span>${esc(labels.good)}</span></button>
      <button class="rate easy" type="button" data-rate="easy"><b>Легко</b><span>${esc(labels.easy)}</span></button>
    </div>
    <button class="ghost" style="margin-top:12px" type="button" data-action="finish-review">Завершить и сохранить</button>
    <p class="hint-keys kbd">Пробел — перевернуть, 1–4 — оценка</p>`;
}

function quizPrompt(question) {
  if (question.type === 'ru-hanzi') return `<div class="prompt plain">${esc(question.card.translation)}</div>`;
  return `<div class="prompt">${esc(question.card.hanzi)}</div>`;
}

function renderQuiz() {
  const quiz = state.quiz;
  if (!quiz) return '';
  if (quiz.empty) {
    return `
      <button class="back-link" type="button" data-action="${practiceBack()}">${practiceBackLabel()}</button>
      ${practiceScopeBar()}
      ${emptyPracticeState()}`;
  }
  if (quiz.done) {
    const pct = Math.round((quiz.score / quiz.questions.length) * 100);
    const missCount = quiz.misses.length;
    return `
      <button class="back-link" type="button" data-action="${practiceBack()}">${practiceBackLabel()}</button>
      <div class="summary">
        ${mascotImg(pct >= 70 ? 'happy' : 'support', 'mascot-figure', pct >= 70 ? 'Лаоша радуется' : 'Лаоша поддерживает')}
        <p class="eyebrow">квиз закончен</p>
        <h2>${quiz.score} из ${quiz.questions.length}</h2>
        <p class="lede">${pct >= 70 ? 'Хороший результат. Ошибки можно разобрать в практике.' : 'Ничего страшного. Сложные слова лучше вернуть в карточки.'}</p>
      </div>
      <div class="stack" style="margin-top:16px">
        ${quiz.misses.map((item) => `<div class="word"><span class="hanzi-sm">${esc(item.hanzi)}</span><strong>${esc(item.translation)}</strong><em>${esc(item.pinyin)}</em></div>`).join('') || '<p class="empty">Ошибок нет.</p>'}
        ${missCount ? `<button class="primary" type="button" data-action="review-quiz-misses">Разобрать ошибки (${missCount})</button>` : ''}
        <button class="${missCount ? 'ghost' : 'primary'}" type="button" data-action="start-quiz">Ещё один квиз</button>
      </div>`;
  }
  const question = quiz.questions[quiz.index];
  const labels = {
    'hanzi-ru': 'Что значит этот иероглиф?',
    'ru-hanzi': 'Какой иероглиф подходит к переводу?',
    'hanzi-py': 'Какой пиньинь у этого иероглифа?',
  };
  return `
    <button class="back-link" type="button" data-action="${practiceBack()}">${practiceBackLabel()}</button>
    ${comboHtml()}
    ${progressLine(quiz.index / quiz.questions.length)}
    <p class="meta">${quiz.index + 1} из ${quiz.questions.length}</p>
    <p class="eyebrow" style="text-align:center;margin-top:12px">${labels[question.type]}</p>
    ${quizPrompt(question)}
    <div class="row" style="justify-content:center;margin-bottom:10px">
      <button class="icon-btn" type="button" data-speak-text="${esc(question.card.hanzi)}" aria-label="Прослушать">
        <svg viewBox="0 0 24 24"><path d="M4 10v4h3l4 3V7L7 10H4Z"/><path d="M16 9.5a3.5 3.5 0 0 1 0 5"/></svg>
      </button>
    </div>
    <div class="stack">
      ${question.options.map((option) => {
        const value = optionValue(option);
        const label = optionLabel(option);
        let cls = 'option';
        if (quiz.picked != null) {
          if (isCorrectPick(question, value) || label === question.correct) cls += ' correct';
          else if (value === quiz.picked || label === quiz.picked) cls += ' wrong';
        }
        return `<button class="${cls}" type="button" data-option="${esc(value)}" ${quiz.picked != null ? 'disabled' : ''}>${esc(label)}</button>`;
      }).join('')}
    </div>
    ${quiz.picked != null ? quizFeedback(question, quiz.picked) : ''}
    ${quiz.picked != null ? `<button class="primary" style="margin-top:14px" type="button" data-action="quiz-next">${quiz.index + 1 === quiz.questions.length ? 'Итог' : 'Дальше'}</button>` : ''}`;
}

function renderBuilder() {
  const b = state.builder;
  if (!b) return '<p class="empty">Собираю фразы…</p>';
  if (b.empty) {
    return `
      <button class="back-link" type="button" data-action="${practiceBack()}">${practiceBackLabel()}</button>
      <p class="eyebrow">сборка предложений</p>
      ${practiceScopeBar()}
      ${emptyPracticeState()}`;
  }
  const lessons = state.sentences?.lessons || [];
  return `
    <button class="back-link" type="button" data-action="${practiceBack()}">${practiceBackLabel()}</button>
    ${comboHtml()}
    <p class="eyebrow">сборка предложений</p>
    ${practiceScopeBar()}
    <div class="filters" id="builder-filters">
      <button class="chip ${b.lessonId === 'open' ? 'on' : ''}" type="button" data-builder-lesson="open">Открытые</button>
      ${lessons.map((lesson) => `<button class="chip ${b.lessonId === lesson.id ? 'on' : ''}" type="button" data-builder-lesson="${esc(lesson.id)}">${lesson.number}</button>`).join('')}
    </div>
    <p class="sentence-ru">${esc(b.sentence.ru)}</p>
    <div class="slots" id="slots">
      ${b.placed.length ? b.placed.map((tile) => `<button class="slot" type="button" data-unplace="${esc(tile.uid)}"><span>${esc(tile.zh)}</span>${b.hint ? `<small>${esc(tile.py)}</small>` : ''}</button>`).join('') : '<span class="muted">Нажимай плитки ниже</span>'}
    </div>
    <div class="tiles">
      ${b.pool.map((tile) => `<button class="tile" type="button" data-place="${esc(tile.uid)}"><span>${esc(tile.zh)}</span>${b.hint ? `<small>${esc(tile.py)}</small>` : ''}</button>`).join('')}
    </div>
    <div class="row" style="margin-top:14px">
      <button class="chip ${b.hint ? 'on' : ''}" type="button" data-action="toggle-hint">Пиньинь</button>
      <button class="chip" type="button" data-action="speak-sentence">Прослушать</button>
      <button class="chip" type="button" data-action="speak-sentence-slow">Медленно</button>
    </div>
    <div class="stack" style="margin-top:14px">
      <button class="primary" type="button" data-action="check-sentence">Проверить</button>
      <button class="ghost" type="button" data-action="next-sentence">Другая фраза</button>
    </div>
    ${b.result ? `<p class="explain ${b.ok ? 'ok' : 'bad'}">${esc(b.result)}</p>` : ''}`;
}

function unopenedCourseWords() {
  const owned = new Set(state.cards.map((card) => card.dictId).filter(Boolean));
  const courseIds = new Set((state.lessons || []).flatMap((lesson) => lesson.vocab || []));
  return (state.dictionary || []).filter((word) => courseIds.has(word.id) && !owned.has(word.id));
}

function filteredWords() {
  const raw = state.wordQuery.trim();
  const q = raw.toLowerCase();
  const plain = plainPinyin(raw);
  const source = state.wordFilter === 'new'
    ? unopenedCourseWords().map((word) => ({
      id: `new-${word.id}`,
      hanzi: word.hanzi,
      translation: word.ru,
      pinyin: word.pinyin,
      dictId: word.id,
      repetitions: 0,
      favorite: false,
      fresh: true,
    }))
    : filterDictionaryCards(state.cards, state.wordFilter, Date.now(), new Map((state.allDictionary || []).map((word) => [word.id, word])));
  return source.filter((card) => {
    if (!q) return true;
    if (card.hanzi.includes(raw)) return true;
    if (card.translation.toLowerCase().includes(q)) return true;
    if (card.pinyin.toLowerCase().includes(q)) return true;
    return Boolean(plain) && plainPinyin(card.pinyin).includes(plain);
  });
}

function wordRows(cards) {
  if (!cards.length) return '<p class="empty">Здесь пока пусто. Добавь слово или возьми его из урока.</p>';
  return cards.map((card) => `
    <button class="word" type="button" ${card.fresh ? 'disabled' : `data-word-detail="${esc(card.id)}"`}>
      <span class="hanzi-sm">${esc(card.hanzi)}</span>
      <strong>${esc(card.translation)}</strong>
      <em>${esc(card.pinyin)}${card.fresh ? ' · новое, ещё не открывал' : ''}${card.favorite ? ' · избранное' : ''}${!card.fresh && isDue(card) ? ' · к повторению' : ''}</em>
    </button>`).join('');
}

function renderWords() {
  const back = state.wordsFrom === 'profile' ? 'go-profile' : 'go-practice';
  const backLabel = state.wordsFrom === 'profile' ? '← К профилю' : '← К практике';
  return `
    <button class="back-link" type="button" data-action="${back}">${backLabel}</button>
    <div class="row">
      <h2 class="grow">Мой словарь</h2>
      <button class="ghost" type="button" data-action="add-word">Добавить</button>
    </div>
    <p class="lede">Ищи по иероглифу, пиньиню или переводу. Новое слово можно набрать без тонов.</p>
    <input class="search" id="word-search" value="${esc(state.wordQuery)}" placeholder="你好, nihao или привет" autocomplete="off">
    <div class="filters dict-filters">
      ${DICTIONARY_FILTERS.map((item) => `<button class="chip ${state.wordFilter === item.id ? 'on' : ''}" type="button" data-filter="${item.id}">${esc(item.label)}</button>`).join('')}
    </div>
    <div class="word-list" id="word-list">${wordRows(filteredWords())}</div>`;
}

function renderLessons() {
  if (state.hskLevel === 3) return hskComingSoon();
  const done = state.lessons.filter((lesson) => lesson.completed).length;
  const current = state.lessons.find((lesson) => !lesson.completed) || state.lessons[0];
  const chapters = groupLessonsByChapter(state.lessons, state.hskLevel === 3 ? 2 : state.hskLevel);
  const chapterCount = chapters.length;
  const levelDone = levelReady(state.lessons, state.hskLevel === 3 ? 2 : state.hskLevel);
  return `
    <section class="route-head">
      <p class="eyebrow">уроки · HSK ${state.hskLevel} · ${state.hskLevel === 2 ? 'Базовый' : 'С нуля'}</p>
      <h2>Маршрут курса</h2>
      <p class="lede">${chapterCount} ${plural(chapterCount, 'глава', 'главы', 'глав')}. Пройдено ${done} из ${state.lessons.length}.</p>
    </section>
    ${chapters.map((chapter) => {
      const ready = chapterReady(chapter, state.lessons);
      const passed = Boolean(state.user?.prefs?.checkpoints?.[chapter.id]);
      return `
      <section class="chapter-block">
        <div class="chapter-head">
          ${chapterArt(chapter.id)}
          <div>
            <p class="eyebrow">${esc(chapter.title)}</p>
            ${ready ? `<button class="chip ${passed ? 'on' : ''}" type="button" data-checkpoint="${esc(chapter.id)}">${passed ? 'Глава закрыта' : 'Контрольная главы'}</button>` : ''}
          </div>
        </div>
        <ol class="route-map">
          ${chapter.lessons.map((lesson, index) => {
            const visual = lessonVisualState(lesson, { currentId: current?.id });
            const stateClass = visual === 'completed' ? 'done' : visual === 'current' ? 'current' : visual === 'in-progress' ? 'progressing' : 'upcoming';
            const mark = lesson.completed ? icon('check') : String(lesson.number);
            return `
            <li class="route-station ${stateClass} ${index % 2 ? 'alt' : ''}">
              ${visual === 'current' ? mascotImg('teach', 'station-mascot', '') : ''}
              <button class="route-node" type="button" data-lesson="${esc(lesson.id)}" aria-label="Урок ${lesson.number}: ${esc(lesson.title)}">${mark}</button>
              <button class="route-copy" type="button" data-lesson="${esc(lesson.id)}">
                <strong>${esc(lessonShortTitle(lesson))}</strong>
                <span>${esc(lessonMetaLine(lesson))}</span>
                ${visual === 'in-progress' ? progressLine(lesson.theoryDone ? 0.7 : 0.35) : ''}
              </button>
            </li>`;
          }).join('')}
        </ol>
      </section>`;
    }).join('')}
    ${levelDone ? `<button class="primary" type="button" data-level-test="${state.hskLevel === 2 ? 2 : 1}">Итоговый тест HSK ${state.hskLevel === 2 ? 2 : 1}</button>` : ''}`;
}

function renderSection(section) {
  if (section.type === 'lead') return `<p class="lead">${esc(section.text)}</p>`;
  if (section.type === 'p') return `<p>${esc(section.text)}</p>`;
  if (section.type === 'h') return `<h3>${esc(section.text)}</h3>`;
  if (section.type === 'callout') return `<div class="callout"><strong>${esc(section.title)}</strong><p>${esc(section.text)}</p></div>`;
  if (section.type === 'formula') return `<div class="formula">${esc(section.text)}</div>`;
  if (section.type === 'list') return `<ul>${section.items.map((item) => `<li>${esc(item)}</li>`).join('')}</ul>`;
  if (section.type === 'table') {
    return `<table><thead><tr>${section.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${section.rows.map((row) => `<tr>${row.map((cell) => `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }
  if (section.type === 'tones') {
    return `<div class="tone-grid">${section.items.map((item) => `
      <div class="tone">
        <div><div class="hanzi small" style="font-size:32px">${esc(item.zh)}</div><div>${pyHtml(item.py)}</div></div>
        <div>
          <strong>${esc(item.contour)}</strong>
          <p class="meta">${esc(item.ru)}. ${esc(item.hint)}</p>
          <button class="chip speak-chip" type="button" data-speak-text="${esc(item.zh)}">${icon('speaker')} Прослушать</button>
        </div>
      </div>`).join('')}</div>`;
  }
  if (section.type === 'audio') {
    return `<div class="audio-list">${section.items.map((item) => `
      <div class="audio-row">
        <div class="hanzi small" style="font-size:26px">${esc(item.zh)}</div>
        <div><div>${pyHtml(item.py)}</div><div class="meta">${esc(item.ru)}</div></div>
        <button class="icon-btn" type="button" data-speak-text="${esc(item.zh)}" aria-label="Прослушать"><svg viewBox="0 0 24 24"><path d="M4 10v4h3l4 3V7L7 10H4Z"/><path d="M16 9.5a3.5 3.5 0 0 1 0 5"/></svg></button>
      </div>`).join('')}</div>`;
  }
  return '';
}

function toneNumber(py) {
  const marked = String(py || '');
  if (/[āēīōūǖ]/.test(marked)) return 1;
  if (/[áéíóúǘ]/.test(marked)) return 2;
  if (/[ǎěǐǒǔǚ]/.test(marked)) return 3;
  if (/[àèìòùǜ]/.test(marked)) return 4;
  return 0;
}

function toneCurveSvg(tone) {
  return `<svg class="tone-curve" viewBox="0 0 96 88" aria-hidden="true"><path d="${toneCurvePath(tone)}" /></svg>`;
}

function cheatSheetHtml(lesson) {
  return `
    <div class="cheat-sheet" ${state.lessonFlow?.cheatOpen ? '' : 'hidden'}>
      <div class="cheat-sheet-card">
        <div class="cheat-hero">
          ${mascotImg('teach', 'mascot-figure', 'Лаоша объясняет урок')}
          <div class="row">
            <h3 class="grow">Шпаргалка урока</h3>
            <button class="ghost" type="button" data-action="toggle-cheat">Закрыть</button>
          </div>
        </div>
        <div class="prose">${lesson.sections.map(renderSection).join('')}</div>
        <h3>Фразы для сборки</h3>
        <div class="stack">
          ${lesson.sentences.map((sentence) => `<div class="callout"><strong>${esc(sentence.ru)}</strong><p>${esc(sentence.tiles.map((tile) => tile.zh).join(' '))} · ${esc(sentence.tiles.map((tile) => tile.py).join(' '))}</p></div>`).join('')}
        </div>
      </div>
    </div>`;
}

function listenCardsHtml(items = []) {
  return `<div class="listen-grid">${items.map((item) => {
    const tone = item.kind === 'tone' ? toneNumber(item.py) : null;
    return `
      <article class="listen-card">
        ${tone != null ? toneCurveSvg(tone) : ''}
        <div class="hanzi small">${esc(item.zh)}</div>
        <div>${pyHtml(item.py)}</div>
        <p class="meta">${esc(item.ru || item.contour || '')}</p>
        ${item.hint ? `<p class="meta">${esc(item.hint)}</p>` : ''}
        <button class="chip speak-chip" type="button" data-speak-text="${esc(item.zh)}">${icon('speaker')} Слушать</button>
      </article>`;
  }).join('')}</div>`;
}

function renderLesson() {
  const lesson = state.lesson;
  if (!lesson) return '<p class="empty">Открываю урок…</p>';
  if (!state.lessonFlow || state.lessonFlow.lessonId !== lesson.id) {
    state.lessonFlow = createLessonFlow(lesson, lesson.stepIndex || 0);
  }
  const flow = state.lessonFlow;
  const { steps, index, step, readyForQuiz } = currentLessonStep(lesson, flow);
  const check = quickCheckForLesson(lesson, step);
  let body = '';
  if (flow.stage === 'complete') {
    const quiz = state.lessonQuiz;
    const wordCount = lesson.vocabWords?.length || lesson.vocab?.length || 0;
    const passed = quiz ? Boolean(quiz.passed) : Boolean(lesson.completed);
    const score = quiz?.score ?? lesson.quizScore ?? '—';
    const total = quiz?.questions?.length ?? lesson.quizTotal ?? lesson.quiz?.length ?? '—';
    body = passed ? `
      <div class="summary">
        ${mascotImg('happy', 'mascot-figure', 'Лаоша радуется')}
        <p class="eyebrow">урок завершён</p>
        <h2>${esc(lesson.title)}</h2>
        <p class="lede">${esc(metWordsPhrase(wordCount))}. Зачёт: ${score} из ${total}.</p>
      </div>
      <div class="stack">
        ${(quiz?.missIds || []).length ? `<p class="lede">Ошибки к повторению: ${quiz.missIds.length}. Их можно сразу разобрать в практике.</p>
          <button class="primary" type="button" data-action="start-errors">Разобрать ошибки</button>` : '<p class="lede">Ошибок для разбора нет.</p>'}
        <button class="${(quiz?.missIds || []).length ? 'ghost' : 'primary'}" type="button" data-action="start-review">Закрепить знания</button>
        <button class="ghost" type="button" data-action="go-lessons">Все уроки</button>
      </div>` : `
      <div class="summary">
        ${mascotImg('support', 'mascot-figure', 'Лаоша поддерживает')}
        <p class="eyebrow">зачёт пока не сдан</p>
        <h2>${esc(lesson.title)}</h2>
        <p class="lede">Зачёт: ${score} из ${total}. Нужно не меньше 75%. Слова попадут в словарь после успешного зачёта.</p>
      </div>
      <div class="stack">
        ${(quiz?.missIds || []).length ? `<button class="primary" type="button" data-action="start-errors">Разобрать ошибки</button>` : ''}
        <button class="${(quiz?.missIds || []).length ? 'ghost' : 'primary'}" type="button" data-action="start-lesson-quiz">Пройти зачёт ещё раз</button>
        <button class="ghost" type="button" data-action="go-lessons">Все уроки</button>
      </div>`;
  } else if (readyForQuiz || flow.stage === 'quiz') {
    body = `
      <p class="eyebrow">зачёт</p>
      <h3>Проверим то, что было в обязательных шагах</h3>
      <p class="lede">Шпаргалка остаётся под рукой, но вопросы зачёта идут только по пройденным шагам.</p>
      <button class="primary" type="button" data-action="start-lesson-quiz">Пройти зачёт</button>`;
  } else if (step?.kind === 'explain') {
    body = `
      <div class="lesson-intro">
        ${mascotImg('teach', 'mascot-figure', 'Лаоша объясняет урок')}
        <div>
          <p class="eyebrow">${esc(step.kicker || 'коротко о главном')}</p>
          <h3>${esc(step.title || '')}</h3>
          ${(step.paragraphs || []).map((text) => `<p class="lead">${esc(text)}</p>`).join('')}
        </div>
      </div>
      ${step.samples?.length ? listenCardsHtml(step.samples) : ''}
      <button class="primary" type="button" data-action="lesson-next">Дальше</button>`;
  } else if (step?.kind === 'listen') {
    body = `
      <p class="eyebrow">${esc(step.kicker || 'слушай и повторяй')}</p>
      <h3>${esc(step.title || '')}</h3>
      ${(step.paragraphs || []).map((text) => `<p class="lede">${esc(text)}</p>`).join('')}
      ${listenCardsHtml(step.items || [])}
      <button class="primary" type="button" data-action="lesson-next">Дальше</button>`;
  } else if (step?.kind === 'check') {
    body = `
      <p class="eyebrow">${esc(step.kicker || 'быстрая проверка')}</p>
      <h3>${esc(check.q)}</h3>
      <div class="stack" style="margin-top:12px">
        ${check.options.map((option) => {
          const label = typeof option === 'object' ? option.text || option.id : option;
          let cls = 'option';
          if (flow.checkPicked != null) {
            if (label === check.correct) cls += ' correct';
            else if (label === flow.checkPicked) cls += ' wrong';
          }
          return `<button class="${cls}" type="button" data-lesson-check="${esc(label)}" ${flow.checkPicked != null ? 'disabled' : ''}>${esc(label)}</button>`;
        }).join('')}
      </div>
      ${flow.checkPicked != null ? feedbackCard(flow.checkOk, check.explanation || '') : ''}
      ${flow.checkPicked != null ? '<button class="primary" type="button" data-action="lesson-next">Дальше</button>' : ''}`;
  } else if (step?.kind === 'dialogue') {
    const dialogue = dialogueForLesson(lesson.id) || DIALOGUES[step.dialogueId] || null;
    const session = state.dialogue?.lessonId === lesson.id ? state.dialogue : { lessonId: lesson.id, index: 0, picked: null, answers: [] };
    state.dialogue = session;
    const turn = dialogue?.steps?.[session.index];
    body = !dialogue || !turn ? '<p class="empty">Диалог сейчас недоступен.</p>' : `
      <p class="eyebrow">${esc(step.kicker || 'живая ситуация')}</p>
      <h3>${esc(dialogue.title)}</h3>
      <p class="lede">${esc(dialogue.scene)}</p>
      <div class="callout">
        <strong>${esc(turn.speaker)}</strong>
        <p class="hanzi small">${esc(turn.zh)}</p>
        <p>${esc(turn.py)}</p>
        <p class="meta">${esc(turn.ru)}</p>
        <button class="chip speak-chip" type="button" data-speak-text="${esc(turn.zh)}">${icon('speaker')} Слушать</button>
      </div>
      <p class="lede">${esc(turn.prompt)}</p>
      <div class="stack">
        ${turn.options.map((option) => {
          let cls = 'option';
          if (session.picked != null) {
            if (option.zh === turn.correct) cls += ' correct';
            else if (option.zh === session.picked) cls += ' wrong';
          }
          return `<button class="${cls}" type="button" data-dialogue-pick="${esc(option.zh)}" ${session.picked != null ? 'disabled' : ''}>
            <strong>${esc(option.zh)}</strong><span class="meta">${esc(option.py)} · ${esc(option.ru)}</span>
          </button>`;
        }).join('')}
      </div>
      ${session.picked != null ? `<button class="primary" type="button" data-action="lesson-next">${session.index + 1 < dialogue.steps.length ? 'Дальше по диалогу' : 'К словам урока'}</button>` : ''}`;
  } else if (step?.kind === 'vocab') {
    const page = step.page || [];
    body = `
      <p class="eyebrow">слова · ${(step.pageIndex || 0) + 1} из ${step.pageCount || 1}</p>
      <div class="vocab-grid">
        ${page.map((word) => `
          <div class="audio-row">
            <div class="hanzi small" style="font-size:28px">${esc(word.hanzi)}</div>
            <div><div>${pyHtml(word.pinyin)}</div><div class="meta">${esc(word.ru)}</div></div>
            <button class="icon-btn" type="button" data-speak-text="${esc(word.hanzi)}" aria-label="Прослушать"><svg viewBox="0 0 24 24"><path d="M4 10v4h3l4 3V7L7 10H4Z"/><path d="M16 9.5a3.5 3.5 0 0 1 0 5"/></svg></button>
          </div>`).join('')}
      </div>
      <button class="primary" type="button" data-action="lesson-next">${index + 1 < steps.length ? 'Дальше' : 'Перейти к зачёту'}</button>`;
  } else {
    body = `<button class="primary" type="button" data-action="start-lesson-quiz">Пройти зачёт</button>`;
  }
  return `
    <button class="back-link" type="button" data-action="go-lessons">← Все уроки</button>
    <div class="row lesson-toolbar">
      <div class="grow">
        <p class="eyebrow">урок ${lesson.number} · ${esc(lesson.kicker)}</p>
        <h2>${esc(lesson.title)}</h2>
      </div>
      <button class="ghost" type="button" data-action="toggle-cheat">Шпаргалка урока</button>
    </div>
    ${progressLine(lessonProgressRatio(flow, lesson))}
    <div class="lesson-step">${body}</div>
    ${cheatSheetHtml(lesson)}`;
}

function renderFaq() {
  const mail = CONTACTS.email;
  const telegram = CONTACTS.telegram.replace(/^@/, '');
  return `
    <button class="back-link" type="button" data-action="go-profile">← К профилю</button>
    <p class="eyebrow">справка</p>
    <h2>Частые вопросы</h2>
    <p class="lede">Коротко о карточках, звуке и синхронизации. Если ответа нет, напиши Лаоше.</p>
    <div class="faq-list">
      ${FAQ.map((item) => `
        <details class="faq-item">
          <summary>${esc(item.q)}</summary>
          <p>${esc(item.a)}</p>
        </details>`).join('')}
    </div>
    <div class="contact-card">
      <p class="eyebrow">контакты и обратная связь</p>
      <h3>Напиши нам</h3>
      <p class="lede">Если ответа нет в справке, напиши на почту или в Telegram.</p>
      <div class="stack" style="margin-top:12px">
        <a class="primary" href="mailto:${esc(mail)}" style="display:grid;place-items:center;text-decoration:none">Написать на ${esc(mail)}</a>
        <a class="ghost" href="${esc(CONTACTS.telegramUrl)}" target="_blank" rel="noopener noreferrer" style="display:grid;place-items:center;text-decoration:none">Telegram @${esc(telegram)}</a>
      </div>
    </div>`;
}

function monthCalendarHtml() {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const first = new Date(year, month, 1);
  const startPad = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const active = new Set(state.stats?.activityDays || []);
  const cells = [];
  for (let i = 0; i < startPad; i += 1) cells.push('<i></i>');
  for (let day = 1; day <= days; day += 1) {
    const stamp = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    cells.push(`<b class="${active.has(stamp) ? 'on' : ''}">${day}</b>`);
  }
  return `<div class="activity-cal">${cells.join('')}</div>`;
}

function profileDisplayName(guest) {
  const tgFirstName = String(tg?.initDataUnsafe?.user?.first_name || '').trim();
  if (tgFirstName) return tgFirstName;
  return guest ? 'Гость' : 'Ученик Лаоши';
}

function renderProfile() {
  const user = state.user || {};
  const stats = state.stats || {};
  const inTelegram = Boolean(tg?.initData);
  const themePref = readThemePref();
  const hasEmail = Boolean(user.hasEmail || user.email);
  const hasTelegram = Boolean(user.hasTelegram || user.telegramId);
  const guest = Boolean(user.isGuest && !hasEmail && !hasTelegram);
  const signIn = hasTelegram ? 'Telegram' : hasEmail ? 'Почта' : 'Гость';
  const goal = dailyGoal();
  const legalTelegram = CONTACTS.telegram.replace(/^@/, '');
  return `
    <section class="profile-section">
      <p class="eyebrow">аккаунт</p>
      <div class="greet">
        ${mascotImg('tea', 'greet-avatar', 'Лаоша')}
        <div>
          <h2>${esc(profileDisplayName(guest))}</h2>
          <p class="lede">HSK 1: ${levelProgress(state.allLessons || [], 1).completed} из ${levelProgress(state.allLessons || [], 1).total} · HSK 2: ${levelProgress(state.allLessons || [], 2).completed} из ${levelProgress(state.allLessons || [], 2).total} · вход: ${esc(signIn)}</p>
          <p class="status-pill ${guest ? 'guest' : 'synced'}">${guest ? 'Гость' : 'Синхронизировано'}</p>
        </div>
      </div>
    </section>
    <section class="profile-section">
      <p class="eyebrow">мои результаты</p>
      <div class="stats">
        <div class="stat"><b>${stats.streak || 0}</b><span>${plural(stats.streak || 0, 'день', 'дня', 'дней')} серии</span></div>
        <div class="stat"><b>${stats.knowledge?.new || 0}</b><span>новые</span></div>
        <div class="stat"><b>${stats.knowledge?.learning || 0}</b><span>изучаю</span></div>
        <div class="stat"><b>${stats.knowledge?.reinforcing || 0}</b><span>закрепляю</span></div>
        <div class="stat"><b>${stats.knowledge?.mastered || stats.learned || 0}</b><span>выучено</span></div>
        <div class="stat"><b>${stats.lessonsCompleted || 0}</b><span>${plural(stats.lessonsCompleted || 0, 'урок пройден', 'урока пройдено', 'уроков пройдено')}</span></div>
        <div class="stat"><b>${stats.writesTotal || stats.memoryWrites || 0}</b><span>знаков написано</span></div>
      </div>
    </section>
    <section class="profile-section">
      <p class="eyebrow">календарь активности</p>
      <h3>Этот месяц</h3>
      ${monthCalendarHtml()}
    </section>
    <section class="seals-shelf profile-section">
      <p class="eyebrow">достижения</p>
      ${mascotImg('happy', 'mascot-figure seal-mascot', 'Лаоша празднует достижения')}
      <h3>Печати и чайные знаки</h3>
      <div class="seal-grid">
        ${(state.stats?.sealShelf || defaultSeals()).map((seal) => `
          <div class="seal ${seal.unlocked ? 'on' : ''}">
            <b>${esc(seal.glyph)}</b>
            <strong>${esc(seal.title)}</strong>
            <span>${esc(seal.hint)}</span>
          </div>`).join('')}
      </div>
    </section>
    <section class="settings-card profile-section">
      <p class="eyebrow">настройки обучения</p>
      <h3>Ритм и звук</h3>
      <div class="segment three" role="group" aria-label="Цель дня">
        ${[5, 10, 15].map((item) => `<button type="button" data-goal-pref="${item}" class="${goal === item ? 'on' : ''}">${item} мин</button>`).join('')}
      </div>
      <div class="segment" role="group" aria-label="Скорость звука">
        <button type="button" data-audio-speed="1" class="${Number(user.prefs?.audioSpeed || 1) === 1 ? 'on' : ''}">Обычная</button>
        <button type="button" data-audio-speed="0.65" class="${Number(user.prefs?.audioSpeed) === 0.65 ? 'on' : ''}">Медленная</button>
      </div>
      ${frontToggle()}
      <button class="theme-btn" type="button" data-action="toggle-sfx">
        <span>
          <strong>Звуковые эффекты</strong>
          <span>${isMuted() ? 'Сейчас выключены' : 'Сейчас включены'}</span>
        </span>
      </button>
    </section>
    <section class="settings-card profile-section">
      <p class="eyebrow">настройки приложения</p>
      <h3>Тема, помощь и аккаунт</h3>
      <div class="segment three" role="group" aria-label="Тема">
        <button type="button" data-theme-pref="light" class="${themePref === 'light' ? 'on' : ''}">Светлая</button>
        <button type="button" data-theme-pref="dark" class="${themePref === 'dark' ? 'on' : ''}">Тёмная</button>
        <button type="button" data-theme-pref="system" class="${themePref === 'system' ? 'on' : ''}">Как в системе</button>
      </div>
      <div class="stack" style="margin-top:10px">
        <button class="ghost" type="button" data-action="open-faq">Помощь / FAQ</button>
        <button class="ghost" type="button" data-action="share-app">Поделиться приложением</button>
        <button class="ghost" type="button" data-action="replay-tour">Пройти обучение снова</button>
        <button class="ghost" type="button" data-action="restart-placement">Определить уровень снова</button>
      </div>
      <div class="callout" style="margin-top:12px">
        <strong>Синхронизация</strong>
        <p>${guest
          ? 'Гостевой прогресс хранится на этом устройстве. Создай аккаунт, чтобы открыть колоду в другом браузере.'
          : 'Ты вошёл. Колода, заметки и повторения синхронизируются между устройствами.'}</p>
        <p>${inTelegram ? 'Telegram · вход выполнен автоматически' : 'В Telegram вход происходит сам.'}</p>
      </div>
      <form id="auth-form" class="stack">
        <div class="field"><label for="email">Почта</label><input id="email" name="email" type="email" autocomplete="username" placeholder="${hasEmail ? 'Почта уже привязана' : ''}" ${hasEmail ? 'disabled' : ''}></div>
        <div class="field"><label for="password">Пароль</label><input id="password" name="password" type="password" autocomplete="current-password" placeholder="не короче 6 символов"></div>
        <button class="primary" type="submit" data-auth="register">${hasEmail ? 'Почта уже сохранена' : 'Создать аккаунт'}</button>
        <button class="ghost" type="submit" data-auth="login">Войти</button>
      </form>
      ${user.isGuest ? '' : '<button class="danger" style="margin-top:12px" type="button" data-action="logout">Выйти</button>'}
    </section>
    <details class="legal-info">
      <summary>Правовая информация</summary>
      <div class="legal-info-body">
        <p>«Лаоша» — интерактивный тренажёр для самостоятельной практики китайского языка. Приложение активно развивается, не является официальным учебным пособием или образовательной программой и не заменяет преподавателя.</p>
        <p>Материалы и пояснения подготовлены в том числе с использованием автоматизированных инструментов, поэтому возможны отдельные неточности.</p>
        <p>«Лаоша» — независимый проект, не связанный и не аффилированный с Chinese Testing International (CTI) / Hanban. HSK является товарным знаком соответствующего правообладателя и упоминается исключительно для обозначения уровней владения языком.</p>
        <p>Оператор и контакты: ИП Жеребко · <a href="mailto:${esc(CONTACTS.email)}">${esc(CONTACTS.email)}</a> · <a href="${esc(CONTACTS.telegramUrl)}" target="_blank" rel="noopener noreferrer">@${esc(legalTelegram)}</a></p>
      </div>
    </details>`;
}

function defaultSeals() {
  return [
    { id: 'first-sip', title: 'Первый глоток', hint: 'Пройди первый урок', glyph: '茶', unlocked: state.seals.includes('first-sip') },
    { id: 'tone-master', title: 'Мастер тонов', hint: 'Зачёт по уроку 1', glyph: '声', unlocked: state.seals.includes('tone-master') },
    { id: 'chars-25', title: 'Первые 25 иероглифов', hint: '25 знаков в колоде', glyph: '字', unlocked: state.seals.includes('chars-25') },
    { id: 'words-50', title: 'Первые 50 слов', hint: '50 слов в колоде', glyph: '词', unlocked: state.seals.includes('words-50') },
    { id: 'calligrapher', title: 'Каллиграф', hint: '10 прописей по памяти', glyph: '书', unlocked: state.seals.includes('calligrapher') },
    { id: 'days-5', title: '5 дней с Лаошей', hint: 'Пять дней подряд', glyph: '日', unlocked: state.seals.includes('days-5') },
    { id: 'perfect-quiz', title: 'Без ошибок', hint: 'Идеальный квиз', glyph: '满', unlocked: state.seals.includes('perfect-quiz') },
  ];
}

function renderLessonQuiz() {
  const quiz = state.lessonQuiz;
  const lesson = state.lesson;
  if (!quiz || !lesson) return '<p class="empty">Готовлю зачёт…</p>';
  if (quiz.done) {
    const missCount = quiz.missIds?.length || 0;
    const next = quiz.nextLesson;
    const nextLabel = next ? lessonButtonLabel(next, next) : '';
    return `
      <button class="back-link" type="button" data-action="back-lesson">← К уроку</button>
      <div class="summary">
        ${mascotImg(quiz.passed || quiz.review ? 'happy' : 'support', 'mascot-figure', quiz.passed ? 'Лаоша радуется' : 'Лаоша поддерживает')}
        <p class="eyebrow">${quiz.review ? 'разбор ошибок' : 'зачёт урока'}</p>
        <h2>${quiz.score} из ${quiz.questions.length}</h2>
        <p class="lede">${quiz.review
          ? 'Это повтор только пропущенных вопросов. Чтобы закрыть урок, пройди полный зачёт.'
          : (quiz.passed ? 'Урок засчитан. Слова уже можно повторять в колоде.' : 'Пока меньше 75%. Можно перечитать урок и пройти зачёт ещё раз.')}</p>
      </div>
      <div class="stack" style="margin-top:16px">
        ${missCount ? `<button class="primary" type="button" data-action="review-lesson-misses">Разобрать ошибки (${missCount})</button>` : ''}
        ${quiz.passed && !quiz.review && lesson.number === 1 ? `<button class="${missCount ? 'ghost' : 'primary'}" type="button" data-action="start-review">Закрепить ${lesson.vocab?.length || 9} слов из урока 1</button>` : ''}
        ${quiz.passed && next && !quiz.review ? `<button class="ghost" type="button" data-lesson="${esc(next.id)}">${esc(nextLabel)}</button>` : ''}
        <button class="${quiz.passed || missCount ? 'ghost' : 'primary'}" type="button" data-action="start-lesson-quiz">Ещё раз</button>
        <button class="ghost" type="button" data-action="go-lessons">Все уроки</button>
      </div>`;
  }
  const question = quiz.questions[quiz.index];
  return `
    <button class="back-link" type="button" data-action="back-lesson">← К уроку</button>
    ${comboHtml()}
    ${progressLine(quiz.index / quiz.questions.length)}
    <p class="eyebrow">${quiz.review ? 'ошибки' : 'зачёт'} · ${quiz.index + 1} из ${quiz.questions.length}</p>
    <h2>${esc(question.q)}</h2>
    <div class="stack" style="margin-top:14px">
      ${question.options.map((option) => {
        const value = optionValue(option);
        const label = optionLabel(option);
        let cls = 'option';
        if (quiz.picked != null) {
          if (isCorrectPick(question, value) || label === question.correct) cls += ' correct';
          else if (value === quiz.picked || label === quiz.picked) cls += ' wrong';
        }
        return `<button class="${cls}" type="button" data-lesson-option="${esc(value)}" ${quiz.picked != null ? 'disabled' : ''}>${esc(label)}</button>`;
      }).join('')}
    </div>
    ${quiz.picked != null ? quizFeedback(question, quiz.picked) : ''}
    ${quiz.picked != null ? `<button class="primary" style="margin-top:14px" type="button" data-action="lesson-quiz-next">${quiz.index + 1 === quiz.questions.length ? 'Итог' : 'Дальше'}</button>` : ''}`;
}

function errorGroups(items = []) {
  const order = ['word', 'tone', 'pronunciation', 'grammar', 'sentence', 'quiz'];
  const groups = new Map();
  for (const item of items) {
    const kind = order.includes(item.kind) ? item.kind : (item.questionId ? 'quiz' : 'word');
    if (!groups.has(kind)) groups.set(kind, []);
    groups.get(kind).push({ ...item, kind });
  }
  return order.filter((kind) => groups.has(kind)).map((kind) => ({ kind, label: errorKindLabel(kind), items: groups.get(kind) }));
}

function errorOptions(item) {
  const stored = item.payload?.options;
  if (Array.isArray(stored) && stored.length) {
    return stored.map((option) => (typeof option === 'object' ? (option.text || option.label || option.value || '') : String(option)));
  }
  const correct = item.payload?.correct || item.translation || '';
  if (!correct) return [];
  const decoys = [];
  for (const card of state.cards) {
    if (card.translation && card.translation !== correct && !decoys.includes(card.translation)) decoys.push(card.translation);
    if (decoys.length >= 3) break;
  }
  for (const extra of ['спасибо', 'пока', 'вода']) {
    if (decoys.length >= 3) break;
    if (extra !== correct && !decoys.includes(extra)) decoys.push(extra);
  }
  return [correct, ...decoys];
}

function renderErrors() {
  const items = state.errors;
  const groups = errorGroups(items);
  const pick = state.errorPick;
  return `
    <button class="back-link" type="button" data-action="${practiceBack()}">${practiceBackLabel()}</button>
    <div class="lesson-intro">
      ${mascotImg('support', 'mascot-figure', 'Лаоша поддерживает')}
      <div>
        <p class="eyebrow">работа над ошибками</p>
        <h2>${items.length ? `${items.length} ${plural(items.length, 'ошибка', 'ошибки', 'ошибок')}` : 'Очередь пуста'}</h2>
      </div>
    </div>
    <p class="lede">Сюда попадают слова, тоны, произношение, грамматика, предложения и вопросы из зачётов. Открой ошибку, прочитай объяснение и ответь верно — тогда она закроется.</p>
    <div class="stack" style="margin-top:14px">
      ${groups.map((group) => `
        <section class="error-group">
          <p class="eyebrow">${esc(group.label)} · ${group.items.length}</p>
          ${group.items.map((item) => {
            const options = errorOptions(item);
            const prompt = item.prompt || item.payload?.q || (item.hanzi ? `Что значит ${item.hanzi}?` : 'Разбери ошибку');
            const speak = (item.payload?.audioSamples || []).find((sample) => /\p{Script=Han}/u.test(String(sample))) || (/\p{Script=Han}/u.test(item.hanzi || '') ? item.hanzi : '');
            const open = pick?.id === item.id;
            return `
              <article class="word error-row">
                <span class="kind-badge">${esc(group.label)}</span>
                <strong>${esc(prompt)}</strong>
                ${item.hanzi && /\p{Script=Han}/u.test(item.hanzi) ? `<span class="hanzi-sm">${esc(item.hanzi)}</span>` : ''}
                ${item.pinyin ? `<em>${esc(item.pinyin)}</em>` : ''}
                <p class="meta">${esc(item.explanation || item.translation || '')}</p>
                <div class="row">
                  ${speak ? `<button class="chip" type="button" data-speak-text="${esc(speak)}">Слушать</button>` : ''}
                  <button class="chip" type="button" data-open-error="${esc(item.id)}">${open ? 'Скрыть' : 'Разобрать'}</button>
                </div>
                ${open ? `<div class="stack" style="margin-top:8px">
                  ${options.map((option) => {
                    let cls = 'option';
                    if (pick?.value) {
                      const correct = item.payload?.correct || item.translation;
                      if (option === correct) cls += ' correct';
                      else if (option === pick.value && !pick.ok) cls += ' wrong';
                    }
                    return `<button class="${cls}" type="button" data-error-option="${esc(option)}" data-error-id="${esc(item.id)}">${esc(option)}</button>`;
                  }).join('') || '<p class="empty">Для этой ошибки нет вариантов. Повтори слово в карточках.</p>'}
                </div>` : ''}
              </article>`;
          }).join('')}
        </section>`).join('') || '<p class="empty">Сейчас ошибок нет.</p>'}
    </div>`;
}

function currentArcade() {
  if (state.view === 'catcher') return state.game;
  if (state.view === 'lanterns') return state.lanterns;
  if (state.view === 'mahjong') return state.mahjong;
  return null;
}

function leavePractice() {
  unmountHandwriting();
  unmountCatcher();
  unmountLanterns();
  unmountMahjong();
  view.classList.remove('game-lock');
}

function startAssessment(kind, payload) {
  const questions = payload.questions || [];
  state.assessment = {
    kind,
    id: payload.id,
    title: payload.title,
    questions,
    index: 0,
    picked: null,
    answers: [],
    done: false,
    result: null,
  };
  state.view = kind;
  render();
}

function renderAssessment() {
  const session = state.assessment;
  if (!session) return '<p class="empty">Готовлю проверку…</p>';
  if (session.done && session.result) {
    const result = session.result;
    const rec = session.kind === 'placement' ? recommendPlacement(result) : null;
    return `
      <button class="back-link" type="button" data-action="${session.kind === 'placement' ? 'go-profile' : 'go-lessons'}">← Назад</button>
      <div class="summary">
        ${mascotImg(result.pct >= 70 ? 'happy' : 'support', 'mascot-figure', 'Лаоша')}
        <p class="eyebrow">${esc(session.title)}</p>
        <h2>${result.score} из ${result.total} · ${result.pct}%</h2>
      </div>
      ${session.kind === 'levelTest' ? `<div class="stats">${result.skills.map((skill) => `<div class="stat"><b>${skill.pct}%</b><span>${esc(skill.label)}</span></div>`).join('')}</div>` : ''}
      ${result.weakLessons?.length ? `<p class="lede">Стоит повторить: ${result.weakLessons.map((id) => esc((state.allLessons || []).find((lesson) => lesson.id === id)?.shortTitle || id)).join(', ')}</p>` : ''}
      ${rec ? `<div class="callout"><strong>${esc(rec.title)}</strong><p>${esc(rec.text)}</p></div>
        <button class="primary" type="button" data-lesson="${esc(rec.lessonId)}">Открыть рекомендованный урок</button>` : ''}
      <button class="ghost" type="button" data-action="${session.kind === 'placement' ? 'go-profile' : 'go-lessons'}">Закрыть</button>`;
  }
  const question = session.questions[session.index];
  return `
    <button class="back-link" type="button" data-action="${session.kind === 'placement' ? 'go-profile' : 'go-lessons'}">← Назад</button>
    ${progressLine(session.index / session.questions.length)}
    <p class="eyebrow">${esc(session.title)} · ${session.index + 1} из ${session.questions.length}</p>
    <h2>${esc(question.q)}</h2>
    ${question.audioSamples?.length ? `<button class="chip speak-chip" type="button" data-speak-text="${esc(question.audioSamples[0])}">Слушать</button>` : ''}
    <div class="stack" style="margin-top:14px">
      ${question.options.map((option) => {
        let cls = 'option';
        if (session.picked != null) {
          if (option === question.correct) cls += ' correct';
          else if (option === session.picked) cls += ' wrong';
        }
        return `<button class="${cls}" type="button" data-assess-option="${esc(option)}" ${session.picked != null ? 'disabled' : ''}>${esc(option)}</button>`;
      }).join('')}
    </div>
    ${session.picked != null ? `<p class="lede">${esc(question.explanation)}</p><button class="primary" type="button" data-action="assess-next">${session.index + 1 === session.questions.length ? 'Итог' : 'Дальше'}</button>` : ''}`;
}

function render() {
  if (state.view !== 'write') unmountHandwriting();
  if (state.view !== 'catcher') unmountCatcher();
  if (state.view !== 'lanterns') unmountLanterns();
  if (state.view !== 'mahjong') unmountMahjong();
  const arcade = currentArcade();
  view.classList.toggle('game-lock', Boolean(arcade?.playing));
  document.getElementById('brand-sub').textContent = SUB[state.view] || SUB.today;
  document.querySelectorAll('[data-nav]').forEach((button) => {
    const nav = button.getAttribute('data-nav');
    const active = nav === state.view
      || (nav === 'today' && ['today', 'study'].includes(state.view))
      || (nav === 'practice' && ['practice', 'review', 'quiz', 'builder', 'write', 'words', 'errors'].includes(state.view) && state.wordsFrom !== 'profile')
      || (nav === 'games' && ['catcher', 'lanterns', 'mahjong'].includes(state.view))
      || (nav === 'lessons' && ['lesson', 'lessonQuiz', 'checkpoint', 'levelTest'].includes(state.view))
      || (nav === 'profile' && state.view === 'placement')
      || (nav === 'profile' && ['faq', 'words'].includes(state.view) && state.wordsFrom === 'profile');
    button.classList.toggle('on', active);
  });
  const map = {
    today: renderToday,
    study: renderStudy,
    practice: renderPractice,
    review: renderReview,
    quiz: renderQuiz,
    builder: renderBuilder,
    write: () => renderHandwriting(state.write, { esc, pyHtml }),
    games: () => renderGamesLobby(),
    catcher: () => renderCatcher(state.game, { esc, pyHtml }),
    lanterns: () => renderLanterns(state.lanterns, { esc, pyHtml }),
    mahjong: () => renderMahjong(state.mahjong, { esc, pyHtml }),
    words: renderWords,
    errors: renderErrors,
    lessons: renderLessons,
    lesson: renderLesson,
    lessonQuiz: renderLessonQuiz,
    profile: renderProfile,
    faq: renderFaq,
    checkpoint: renderAssessment,
    levelTest: renderAssessment,
    placement: renderAssessment,
  };
  view.innerHTML = withHskChrome((map[state.view] || renderToday)());
  document.body.classList.toggle('has-inline-mascot', Boolean(view.querySelector('.hero-avatar, .mascot-figure, .station-mascot, .greet-avatar')));
  updateBadge();
  if (state.view === 'words') bindWords();
  if (state.view === 'profile') bindProfile();
  if (state.view === 'write' && state.write && !state.write.done) bindHandwriting();
  if (state.view === 'catcher') bindCatcher();
  if (state.view === 'lanterns') bindLanterns();
  if (state.view === 'mahjong') bindMahjong();
}

function currentWriteCharDone() {
  const session = state.write;
  if (!session) return;
  const item = session.items[session.index];
  if (session.charIndex + 1 < item.chars.length) {
    session.charIndex += 1;
    render();
    return;
  }
  praise('write');
  reportActivity('write', { count: 1, memory: session.level === 'memory' });
  if (session.index + 1 >= session.items.length) {
    session.done = true;
    render();
    return;
  }
  session.index += 1;
  session.charIndex = 0;
  render();
}

function skipWriteItem() {
  const session = state.write;
  if (!session || session.done) return;
  if (session.index + 1 >= session.items.length) {
    session.done = true;
  } else {
    session.index += 1;
    session.charIndex = 0;
  }
  render();
}

function skipWriteChar() {
  const session = state.write;
  if (!session || session.done) return;
  const item = session.items[session.index];
  if (session.charIndex + 1 < item.chars.length) {
    session.charIndex += 1;
    render();
    return;
  }
  skipWriteItem();
}

function bindHandwriting() {
  window.requestAnimationFrame(() => {
    if (state.view !== 'write' || !state.write || state.write.done) return;
    mountHandwriting(state.write, {
      haptic,
      onMissing: () => {
        window.setTimeout(() => {
          if (state.view === 'write') skipWriteChar();
        }, 1100);
      },
      onCharComplete: currentWriteCharDone,
      onMistake: () => {
        const item = state.write?.items[state.write.index];
        if (item) reportError(item, 'handwriting');
      },
    });
  });
}

function bindCatcher() {
  if (!state.game) return;
  window.requestAnimationFrame(() => {
    if (state.view !== 'catcher' || !state.game) return;
    mountCatcher(state.game, {
      haptic,
      praise,
      speak,
      onMistake: (item) => reportError(item, 'catcher'),
      onHud: () => {
        if (!refreshCatcherHud(state.game, { esc, pyHtml })) render();
      },
      onOver: () => {
        reportGameRound(state.game);
        render();
      },
    });
    if (state.game.pendingStart) {
      state.game.pendingStart = false;
      startCatcherRound(state.game);
      refreshCatcherHud(state.game, { esc, pyHtml });
    }
  });
}

function bindLanterns() {
  if (!state.lanterns) return;
  window.requestAnimationFrame(() => {
    if (state.view !== 'lanterns' || !state.lanterns) return;
    mountLanterns(state.lanterns, {
      haptic,
      praise,
      speak,
      onMistake: (item) => reportError(item, 'lanterns'),
      onHud: () => {
        if (!refreshLanternHud(state.lanterns, { esc, pyHtml })) render();
      },
      onOver: () => {
        reportGameRound(state.lanterns);
        render();
      },
    });
    if (state.lanterns.pendingStart) {
      state.lanterns.pendingStart = false;
      startLanternRound(state.lanterns);
      refreshLanternHud(state.lanterns, { esc, pyHtml });
    }
  });
}

function bindMahjong() {
  if (!state.mahjong) return;
  window.requestAnimationFrame(() => {
    if (state.view !== 'mahjong' || !state.mahjong) return;
    if (state.mahjong.pendingStart) {
      state.mahjong.pendingStart = false;
      startMahjongRound(state.mahjong);
    }
    mountMahjong(state.mahjong, {
      haptic,
      praise,
      speak,
      onMistake: (item) => reportError(item, 'mahjong'),
      onHud: () => {
        if (!refreshMahjongHud(state.mahjong, { esc, pyHtml })) render();
      },
      onOver: () => {
        reportGameRound(state.mahjong);
        render();
      },
    });
  });
}

function startWrite(level, onlyHanzi) {
  const source = onlyHanzi
    ? [{ hanzi: onlyHanzi, pinyin: '', translation: '', chars: [...onlyHanzi] }]
    : scopedCards();
  const items = onlyHanzi
    ? practiceItems(source, state.dictionary, { fallback: false, hskLevel: state.hskLevel === 3 ? 2 : state.hskLevel })
    : practiceItems(source, state.dictionary, { ...poolOptions(), hskLevel: state.hskLevel === 3 ? 2 : state.hskLevel }).slice(0, 16);
  state.write = {
    items,
    index: 0,
    charIndex: 0,
    level: level || state.write?.level || 'easy',
    done: false,
    missing: '',
  };
  dismissPraise();
  state.view = 'write';
  render();
}

function withMute(session) {
  session.muted = isMuted();
  return session;
}

function gamePoolOptions() {
  const mode = gameModeById(state.gameSetup.mode);
  return {
    fallback: state.gameSetup.source === 'course',
    hearts: mode.hearts,
    speed: mode.speed,
    duration: mode.duration,
    hskLevel: state.hskLevel === 3 ? 2 : state.hskLevel,
  };
}

function gameCards() {
  return cardsForGameSource(state.cards, state.dictionary, {
    source: state.gameSetup.source,
    lessons: state.lessons,
    hskLevel: state.hskLevel === 3 ? 2 : state.hskLevel,
  });
}

function openGameSetup(gameId) {
  state.gameSetup.gameId = gameId;
  openSheet('Перед стартом', `
    <p class="lede">Выбери слова и темп раунда.</p>
    <p class="meta">Источник слов</p>
    <div class="stack">
      ${GAME_SOURCES.map((item) => `<button class="option ${state.gameSetup.source === item.id ? 'correct' : ''}" type="button" data-game-source="${item.id}">${esc(item.label)}</button>`).join('')}
    </div>
    <p class="meta" style="margin-top:12px">Режим</p>
    <div class="segment three">
      ${GAME_MODES.map((item) => `<button type="button" data-game-pace="${item.id}" class="${state.gameSetup.mode === item.id ? 'on' : ''}">${esc(item.label)}</button>`).join('')}
    </div>
    <button class="primary" type="button" data-game-launch="${esc(gameId)}" style="margin-top:14px">Начать игру</button>
  `, (root) => {
    root.querySelectorAll('[data-game-source]').forEach((button) => {
      button.addEventListener('click', () => {
        state.gameSetup.source = button.getAttribute('data-game-source');
        closeSheet();
        openGameSetup(gameId);
      });
    });
    root.querySelectorAll('[data-game-pace]').forEach((button) => {
      button.addEventListener('click', () => {
        state.gameSetup.mode = button.getAttribute('data-game-pace');
        closeSheet();
        openGameSetup(gameId);
      });
    });
    root.querySelector('[data-game-launch]')?.addEventListener('click', () => {
      closeSheet();
      if (gameId === 'catcher') openCatcher();
      if (gameId === 'lanterns') openLanterns();
      if (gameId === 'mahjong') openMahjong();
    });
  });
}

function openCatcher() {
  state.game = withMute(createCatcherSession(gameCards(), state.dictionary, state.game?.promptMode || 'ru', gamePoolOptions()));
  dismissPraise();
  state.view = 'catcher';
  render();
}

function openLanterns() {
  state.lanterns = withMute(createLanternSession(gameCards(), state.dictionary, state.lanterns?.promptMode || 'ru', gamePoolOptions()));
  dismissPraise();
  state.view = 'lanterns';
  render();
}

function openMahjong() {
  state.mahjong = withMute(createMahjongSession(gameCards(), state.dictionary, state.mahjong?.matchMode || 'ru', gamePoolOptions()));
  dismissPraise();
  state.view = 'mahjong';
  render();
}

function bindWords() {
  const input = document.getElementById('word-search');
  input?.addEventListener('input', () => {
    state.wordQuery = input.value;
    document.getElementById('word-list').innerHTML = wordRows(filteredWords());
  });
}

function bindProfile() {
  const form = document.getElementById('auth-form');
  form?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const mode = event.submitter?.getAttribute('data-auth') || 'login';
    if ((state.user?.hasEmail || state.user?.email) && mode === 'register') return;
    const email = form.email.value.trim();
    const password = form.password.value;
    try {
      const data = await api(mode === 'register' ? '/api/auth/register' : '/api/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      saveToken(data.token);
      await refreshAll();
      toast(mode === 'register' ? 'Аккаунт создан. Колода сохранена.' : 'Ты вошёл. Колода синхронизирована.');
      render();
    } catch (error) {
      toast(error.message);
    }
  });
}

function closeSheet() {
  sheetRoot.hidden = true;
  sheetRoot.innerHTML = '';
  sheetRoot.onclick = null;
}

function openSheet(title, body, bind) {
  sheetRoot.hidden = false;
  sheetRoot.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="handle"></div>
      <div class="share-sheet-head">
        <h3>${esc(title)}</h3>
        <button class="icon-btn share-sheet-close" type="button" data-sheet-close aria-label="Закрыть">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
      </div>
      ${body}
    </div>`;
  sheetRoot.onclick = (event) => {
    if (event.target === sheetRoot) closeSheet();
  };
  sheetRoot.querySelector('[data-sheet-close]')?.addEventListener('click', closeSheet);
  bind?.(sheetRoot);
}

function exampleSheet(card) {
  const examples = card.examples?.length ? card.examples : [];
  openSheet('Примеры', examples.length ? examples.map((item) => `
    <div class="example">
      <div class="hanzi small" style="font-size:26px">${esc(item.zh)}</div>
      <div><div>${pyHtml(item.py)}</div><div class="meta">${esc(item.ru)}</div></div>
      <button class="icon-btn" type="button" data-speak-text="${esc(item.zh)}" aria-label="Прослушать пример"><svg viewBox="0 0 24 24"><path d="M4 10v4h3l4 3V7L7 10H4Z"/><path d="M16 9.5a3.5 3.5 0 0 1 0 5"/></svg></button>
    </div>`).join('') : '<p class="empty">Для этой карточки примеров пока нет. Их можно добавить при редактировании слова.</p>');
  sheetRoot.querySelectorAll('[data-speak-text]').forEach((button) => {
    button.addEventListener('click', () => play(button.getAttribute('data-speak-text'), 1, button));
  });
}

function notesSheet(card) {
  openSheet('Заметка', `
    <p class="lede">Заметка сохранится в профиле и откроется на другом устройстве.</p>
    <div class="field"><label for="note-text">Твой комментарий</label><textarea id="note-text">${esc(card.notes || '')}</textarea></div>
    <button class="primary" type="button" id="save-note">Сохранить</button>
  `, (root) => {
    root.querySelector('#save-note').addEventListener('click', async () => {
      try {
        const notes = root.querySelector('#note-text').value;
        const data = await api(`/api/cards/${card.id}`, { method: 'PATCH', body: { notes } });
        replaceCard(data.card);
        toast('Заметка сохранена');
        closeSheet();
      } catch (error) {
        toast(error.message);
      }
    });
  });
}

function replaceCard(card) {
  const allIndex = (state.allCards || []).findIndex((item) => item.id === card.id);
  if (allIndex >= 0) state.allCards[allIndex] = card;
  else state.allCards = [card, ...(state.allCards || [])];
  const index = state.cards.findIndex((item) => item.id === card.id);
  if (index >= 0) state.cards[index] = card;
  else state.cards.unshift(card);
  if (state.review) {
    state.review.queue = state.review.queue.map((item) => (item.id === card.id ? card : item));
  }
}

function examplesEditor(examples) {
  const rows = (examples?.length ? examples : [{ zh: '', py: '', ru: '' }]).map((item, index) => `
    <div class="example-edit" data-example>
      <div class="field"><label>Китайский</label><input data-ex="zh" value="${esc(item.zh)}"></div>
      <div class="field"><label>Пиньинь</label><input data-ex="py" value="${esc(item.py)}"></div>
      <div class="field"><label>Перевод</label><input data-ex="ru" value="${esc(item.ru)}"></div>
      ${index ? '' : ''}
    </div>`).join('');
  return `<div id="examples-box">${rows}</div><button class="ghost" type="button" id="add-example">Добавить пример</button>`;
}

function readExamples(root) {
  return [...root.querySelectorAll('[data-example]')].map((row) => ({
    zh: row.querySelector('[data-ex="zh"]').value.trim(),
    py: row.querySelector('[data-ex="py"]').value.trim(),
    ru: row.querySelector('[data-ex="ru"]').value.trim(),
  })).filter((item) => item.zh || item.ru);
}

function wordDetailSheet(card) {
  const example = card.examples?.[0];
  openSheet(card.hanzi, `
    <div class="word-detail">
      <div class="hanzi">${esc(card.hanzi)}</div>
      <div class="pinyin">${pyHtml(card.pinyin)}</div>
      <p class="translation">${esc(card.translation)}</p>
      <button class="primary speak-chip" type="button" data-speak-text="${esc(card.hanzi)}">${icon('speaker')} Слушать</button>
      ${example ? `<div class="callout"><strong>Пример</strong><p>${esc(example.zh)} · ${esc(example.ru)}</p></div>` : '<p class="empty">Примера пока нет.</p>'}
      <div class="field"><label for="detail-note">Личная заметка</label><textarea id="detail-note">${esc(card.notes || '')}</textarea></div>
      <div class="stack">
        <button class="ghost" type="button" data-write-hanzi="${esc(card.hanzi)}">Написать иероглиф</button>
        <button class="ghost" type="button" data-review-one="${esc(card.id)}">Повторить</button>
        <button class="ghost" type="button" data-fav-card="${esc(card.id)}">${card.favorite ? 'Убрать из избранного' : 'В избранное'}</button>
        <button class="ghost" type="button" data-edit="${esc(card.id)}">Изменить слово</button>
        <button class="primary" type="button" id="save-detail-note">Сохранить заметку</button>
      </div>
    </div>
  `, (root) => {
    root.querySelector('[data-speak-text]')?.addEventListener('click', (event) => {
      play(card.hanzi, 1, event.currentTarget);
    });
    root.querySelector('#save-detail-note')?.addEventListener('click', async () => {
      try {
        const notes = root.querySelector('#detail-note').value;
        const data = await api(`/api/cards/${card.id}`, { method: 'PATCH', body: { notes } });
        replaceCard(data.card);
        toast('Заметка сохранена');
        closeSheet();
        render();
      } catch (error) {
        toast(error.message);
      }
    });
    root.querySelector('[data-write-hanzi]')?.addEventListener('click', () => {
      closeSheet();
      startWrite(state.write?.level, card.hanzi);
    });
    root.querySelector('[data-review-one]')?.addEventListener('click', () => {
      closeSheet();
      startReview([card]);
    });
    root.querySelector('[data-fav-card]')?.addEventListener('click', async () => {
      try {
        const data = await api(`/api/cards/${card.id}`, { method: 'PATCH', body: { favorite: !card.favorite } });
        replaceCard(data.card);
        closeSheet();
        render();
      } catch (error) {
        toast(error.message);
      }
    });
    root.querySelector('[data-edit]')?.addEventListener('click', () => {
      closeSheet();
      wordSheet(card);
    });
  });
}

function wordSheet(card = null) {
  openSheet(card ? 'Слово' : 'Новое слово', `
    <p class="lede">${card ? 'Можно поправить иероглиф, пиньинь, перевод и примеры.' : 'Напиши пиньинь без тонов — Лаоша подскажет варианты. Например: ma, nihao, xie xie или ni3 hao3.'}</p>
    ${card ? '' : `
      <div class="field"><label for="pinyin-query">Пиньинь, цифры тонов или иероглиф</label><input id="pinyin-query" autocomplete="off" placeholder="ma"></div>
      <div class="preview-py" id="py-preview"></div>
      <div class="suggest" id="suggest"></div>`}
    <div class="field"><label for="f-hanzi">Иероглиф</label><input id="f-hanzi" value="${esc(card?.hanzi || '')}"></div>
    <div class="field"><label for="f-pinyin">Пиньинь</label><input id="f-pinyin" value="${esc(card?.pinyin || '')}"></div>
    <div class="field"><label for="f-ru">Перевод</label><input id="f-ru" value="${esc(card?.translation || '')}"></div>
    <p class="meta">Примеры</p>
    ${examplesEditor(card?.examples)}
    <div class="field"><label for="f-notes">Заметка</label><textarea id="f-notes">${esc(card?.notes || '')}</textarea></div>
    <div class="stack">
      <button class="primary" type="button" id="save-word">Сохранить</button>
      ${card ? '<button class="danger" type="button" id="delete-word">Удалить из колоды</button>' : ''}
    </div>
  `, (root) => {
    const query = root.querySelector('#pinyin-query');
    const suggest = root.querySelector('#suggest');
    const preview = root.querySelector('#py-preview');
    const fill = (word) => {
      root.querySelector('#f-hanzi').value = word.hanzi;
      root.querySelector('#f-pinyin').value = word.pinyin;
      root.querySelector('#f-ru').value = word.ru;
      const wrap = document.createElement('div');
      wrap.innerHTML = examplesEditor(word.examples);
      root.querySelector('#examples-box').replaceWith(wrap.querySelector('#examples-box'));
      root.dataset.dictId = word.id;
    };
    const refreshSuggest = () => {
      const raw = query.value.trim();
      const marked = /[1-5]/.test(raw) ? numberedToMarked(raw) : '';
      preview.textContent = marked ? `С тонами: ${marked}` : '';
      const words = suggestWords(state.dictionary, marked || raw, 8);
      suggest.innerHTML = words.map((word) => `
        <button type="button" data-pick="${esc(word.id)}">
          <span class="hz">${esc(word.hanzi)}</span>
          <span>${pyHtml(word.pinyin)}</span>
          <span class="meta">${esc(word.ru)}</span>
        </button>`).join('');
      suggest.querySelectorAll('[data-pick]').forEach((button) => {
        button.addEventListener('click', () => {
          const word = state.dictionary.find((item) => item.id === button.getAttribute('data-pick'));
          if (!word) return;
          fill(word);
          haptic('light');
        });
      });
    };
    query?.addEventListener('input', refreshSuggest);
    root.querySelector('#add-example').addEventListener('click', () => {
      root.querySelector('#examples-box').insertAdjacentHTML('beforeend', `
        <div class="example-edit" data-example>
          <div class="field"><label>Китайский</label><input data-ex="zh"></div>
          <div class="field"><label>Пиньинь</label><input data-ex="py"></div>
          <div class="field"><label>Перевод</label><input data-ex="ru"></div>
        </div>`);
    });
    root.querySelector('#f-pinyin').addEventListener('blur', (event) => {
      if (/[1-5]/.test(event.target.value)) event.target.value = numberedToMarked(event.target.value);
    });
    root.querySelector('#save-word').addEventListener('click', async () => {
      const payload = {
        hanzi: root.querySelector('#f-hanzi').value.trim(),
        pinyin: root.querySelector('#f-pinyin').value.trim(),
        translation: root.querySelector('#f-ru').value.trim(),
        notes: root.querySelector('#f-notes').value,
        examples: readExamples(root),
        dictId: root.dataset.dictId || card?.dictId || null,
      };
      try {
        const data = card
          ? await api(`/api/cards/${card.id}`, { method: 'PATCH', body: payload })
          : await api('/api/cards', { method: 'POST', body: payload });
        replaceCard(data.card);
        if (!card) rememberCards((await api('/api/cards')).cards);
        closeSheet();
        toast('Слово сохранено');
        render();
      } catch (error) {
        toast(error.message);
      }
    });
    root.querySelector('#delete-word')?.addEventListener('click', async () => {
      const button = root.querySelector('#delete-word');
      if (button.dataset.confirm !== '1') {
        button.dataset.confirm = '1';
        button.textContent = 'Точно удалить?';
        return;
      }
      try {
        await api(`/api/cards/${card.id}`, { method: 'DELETE' });
        rememberCards((state.allCards || state.cards).filter((item) => item.id !== card.id));
        closeSheet();
        toast('Слово удалено');
        render();
      } catch (error) {
        toast(error.message);
      }
    });
  });
}

async function play(text, rate, button) {
  button?.classList.add('speaking');
  const result = await speak(text, audioRate(rate));
  button?.classList.remove('speaking');
  const hint = voiceHint(result);
  if (hint) toast(hint);
  else if (!result.ok) toast('Не удалось прочитать. Проверь звук и попробуй ещё раз.');
}

function startReview(queueCards) {
  const queue = (queueCards || dueCards()).slice(0, 20);
  state.review = { queue, flipped: false, reviewed: 0, goodStreak: 0, finishedPraised: false, last: null, mode: 'review' };
  state.combo = 0;
  dismissPraise();
  if (state.view !== 'today' && state.view !== 'lesson' && state.view !== 'lessonQuiz') state.practiceFrom = state.practiceFrom || 'practice';
  else if (state.view === 'today') state.practiceFrom = 'today';
  state.view = 'review';
  render();
  if (!queue.length) toast('Сейчас нет карточек к повторению');
}

function startFlashcards() {
  const queue = [...state.cards].slice(0, 30);
  state.review = { queue, flipped: false, reviewed: 0, goodStreak: 0, finishedPraised: false, last: null, mode: 'flashcards' };
  state.combo = 0;
  state.practiceFrom = 'practice';
  dismissPraise();
  state.view = 'review';
  render();
  if (!queue.length) toast('В колоде пока нет карточек');
}

function shuffle(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function quizPool() {
  return scopedCards().map((card) => ({
    hanzi: card.hanzi,
    pinyin: card.pinyin,
    translation: card.translation || card.ru,
  })).filter((card) => card.hanzi && card.translation);
}

function buildQuiz() {
  const pool = quizPool();
  const types = ['hanzi-ru', 'ru-hanzi', 'hanzi-py'];
  const questions = [];
  const used = new Set();
  let guard = 0;
  while (questions.length < 10 && guard < 400) {
    guard += 1;
    const card = pool[Math.floor(Math.random() * pool.length)];
    const type = types[questions.length % types.length];
    const key = `${type}:${card.hanzi}`;
    if (used.has(key) && used.size < pool.length) continue;
    used.add(key);
    const correct = type === 'hanzi-ru' ? card.translation : type === 'ru-hanzi' ? card.hanzi : card.pinyin;
    const options = [correct];
    for (const other of shuffle(pool)) {
      const value = type === 'hanzi-ru' ? other.translation : type === 'ru-hanzi' ? other.hanzi : other.pinyin;
      if (!options.includes(value)) options.push(value);
      if (options.length === 4) break;
    }
    if (options.length < 4) continue;
    const prepared = prepareQuiz([{
      type,
      card,
      correct,
      options,
      explanation: type === 'hanzi-ru'
        ? `${card.hanzi} читается ${card.pinyin} и значит «${card.translation}».`
        : type === 'ru-hanzi'
          ? `Переводу «${card.translation}» соответствует знак ${card.hanzi}.`
          : `${card.hanzi} читается ${card.pinyin}.`,
      audioSamples: [card.hanzi],
    }])[0];
    questions.push(prepared);
  }
  return questions;
}

function startQuiz(reviewMisses = false) {
  if (reviewMisses && state.quiz?.misses?.length) {
    const missedCards = state.quiz.misses;
    const questions = prepareQuiz(state.quiz.questions.filter((question) => (
      missedCards.some((card) => card.hanzi === question.card.hanzi && card.translation === question.card.translation)
    )), { shuffleQuestions: true });
    state.quiz = { questions, index: 0, picked: null, score: 0, streak: 0, misses: [], done: false, praised: false, review: true };
    dismissPraise();
    state.view = 'quiz';
    render();
    return;
  }
  const questions = buildQuiz();
  if (questions.length < 4) {
    state.quiz = { empty: true, questions: [], misses: [] };
    dismissPraise();
    state.view = 'quiz';
    render();
    return;
  }
  state.quiz = { questions, index: 0, picked: null, score: 0, streak: 0, misses: [], done: false, praised: false };
  dismissPraise();
  state.view = 'quiz';
  render();
}

function availableSentences(lessonId) {
  const data = state.sentences;
  if (!data) return [];
  let list = [];
  if (lessonId && lessonId !== 'open') {
    list = data.lessons.find((lesson) => lesson.id === lessonId)?.sentences || [];
  } else {
    list = data.lessons.flatMap((lesson) => lesson.sentences);
  }
  if (state.practiceScope === 'free') return list;
  if (state.practiceScope === 'lesson') {
    const lesson = currentLessonMeta();
    const lessonCards = cardsForScope(state.cards, state.dictionary, {
      scope: 'lesson',
      lessonVocab: lesson?.vocab || [],
    });
    return filterSentencesByCards(list, lessonCards.length ? lessonCards : state.cards);
  }
  return filterSentencesByCards(list, scopedCards());
}

function dealSentence(lessonId, previousId) {
  const list = availableSentences(lessonId);
  const choices = list.filter((item) => item.id !== previousId);
  const sentence = (choices.length ? choices : list)[Math.floor(Math.random() * (choices.length || list.length))] || null;
  if (!sentence) {
    return { empty: true, lessonId: lessonId || 'open', sentence: { ru: '', tiles: [] }, pool: [], placed: [], hint: false, result: '', ok: false };
  }
  return {
    lessonId: lessonId || 'open',
    sentence,
    pool: dealTiles(sentence),
    placed: [],
    hint: state.builder?.hint || false,
    result: '',
    ok: false,
  };
}

async function startBuilder(lessonId = 'open') {
  if (!state.sentences) state.sentences = await api('/api/sentences');
  state.builder = dealSentence(lessonId);
  state.combo = 0;
  dismissPraise();
  state.view = 'builder';
  render();
}

async function reportGameRound(session) {
  if (!session) return;
  try {
    const data = await api('/api/game/result', {
      method: 'POST',
      body: {
        game: session.kind,
        score: session.score || 0,
        hits: session.hitWords || [],
        misses: session.missedWords || [],
      },
    });
    if (data.stats) state.stats = data.stats;
    const errors = await api('/api/errors');
    state.errors = errors.errors || [];
    updateBadge();
  } catch {
    reportActivity('game', { score: session.score || 0 });
  }
}

async function rateCard(rating) {
  const session = state.review;
  const card = currentCard();
  if (!session || !card || !session.flipped) return;
  try {
    const snapshot = { ...card, queue: [...session.queue], reviewed: session.reviewed };
    const data = await api(`/api/cards/${card.id}/review`, { method: 'POST', body: { rating } });
    replaceCard(data.card);
    state.stats = data.stats;
    session.last = snapshot;
    session.queue.shift();
    session.reviewed += 1;
    session.flipped = false;
    if (rating === 'again') {
      const insertAt = Math.min(2, session.queue.length);
      session.queue.splice(insertAt, 0, data.card);
      session.goodStreak = 0;
      bumpCombo(false);
      reportError(card, 'cards');
    } else if (rating === 'good' || rating === 'easy') {
      session.goodStreak += 1;
      bumpCombo(true);
    } else {
      session.goodStreak = 0;
      bumpCombo(true);
    }
    haptic(rating === 'again' ? 'warning' : 'light');
    let praised = false;
    if (session.goodStreak >= 3 && session.goodStreak % 3 === 0) {
      praise('streak');
      praised = true;
    }
    if (state.combo >= 3 && state.combo % 3 === 0) praise('streak');
    if (!session.queue.length && session.reviewed && !praised) {
      praise('session');
      session.finishedPraised = true;
    }
    render();
  } catch (error) {
    toast(error.message);
  }
}

function answerQuiz(option) {
  const quiz = state.quiz;
  if (!quiz || quiz.picked != null || quiz.done) return;
  const question = quiz.questions[quiz.index];
  quiz.picked = option;
  const correct = isCorrectPick(question, option);
  if (correct) {
    quiz.score += 1;
    quiz.streak += 1;
    bumpCombo(true);
    haptic('success');
    play(question.card.hanzi, 1);
  } else {
    quiz.streak = 0;
    quiz.misses.push(question.card);
    bumpCombo(false);
    haptic('error');
    reportError(question.card, 'quiz');
  }
  if (quiz.streak >= 3 && quiz.streak % 3 === 0) {
    praise('quiz');
    quiz.praised = true;
  }
  render();
}

function nextQuiz() {
  const quiz = state.quiz;
  if (!quiz || quiz.picked == null) return;
  if (quiz.index + 1 >= quiz.questions.length) {
    quiz.done = true;
    const good = quiz.score / quiz.questions.length >= 0.7;
    if (good && !quiz.praised) praise('quiz');
    reportActivity('quiz', {
      score: quiz.score,
      perfect: quiz.score === quiz.questions.length,
    });
    render();
    return;
  }
  quiz.index += 1;
  quiz.picked = null;
  render();
}

function checkSentence() {
  const b = state.builder;
  if (!b) return;
  if (b.pool.length) {
    b.ok = false;
    b.result = 'Сначала собери все плитки.';
    render();
    return;
  }
  if (sentenceMatches(b.placed, b.sentence)) {
    b.ok = true;
    b.result = b.sentence.explain;
    bumpCombo(true);
    haptic('success');
    praise('sentence');
    play(b.sentence.zh, 1);
    reportActivity('sentence', { clean: true });
  } else {
    b.ok = false;
    b.result = 'Порядок пока другой. Можно поправить плитки и проверить ещё раз.';
    bumpCombo(false);
    haptic('error');
    const missed = b.sentence.tiles[0];
    reportError({
      hanzi: b.sentence.zh,
      pinyin: b.sentence.py,
      translation: b.sentence.ru,
    }, 'sentence');
    if (missed) {
      reportError({ hanzi: missed.zh, pinyin: missed.py, translation: b.sentence.ru }, 'sentence');
    }
  }
  render();
}

view.addEventListener('click', async (event) => {
  const flip = event.target.closest('[data-flip]');
  if (flip && !event.target.closest('[data-stop]') && state.view === 'review' && state.review?.queue.length) {
    state.review.flipped = !state.review.flipped;
    flip.classList.toggle('is-flipped', state.review.flipped);
    const ratings = view.querySelector('.ratings');
    if (ratings) ratings.hidden = !state.review.flipped;
    haptic('light');
    return;
  }
  const target = event.target.closest('button');
  if (!target || !view.contains(target)) return;

  if (target.dataset.hskLevel) {
    applyHskLevel(Number(target.dataset.hskLevel));
    maybeExplainHsk();
    if (state.view === 'lesson' || state.view === 'lessonQuiz') state.view = 'lessons';
    render();
    return;
  }
  if (target.dataset.action === 'explain-hsk') {
    explainHsk();
    return;
  }
  if (target.dataset.front) {
    setFront(target.dataset.front);
    render();
    return;
  }
  if (target.dataset.action === 'go-study') {
    dismissPraise();
    leavePractice();
    state.view = 'today';
    state.studyPane = 'practice';
    render();
    return;
  }
  if (target.dataset.action === 'go-practice') {
    dismissPraise();
    leavePractice();
    state.view = 'practice';
    state.practiceFrom = 'practice';
    render();
    return;
  }
  if (target.dataset.action === 'open-words') {
    state.wordsFrom = state.view === 'profile' ? 'profile' : 'practice';
    state.view = 'words';
    render();
    return;
  }
  if (target.dataset.action === 'add-starter') {
    try {
      const data = await api('/api/cards/starter', { method: 'POST', body: {} });
      rememberCards(data.cards);
      state.stats = data.stats;
      toast(`В колоду добавлено ${data.added}`);
      updateBadge();
      render();
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  if (target.dataset.action === 'start-errors') {
    state.view = 'errors';
    render();
    return;
  }
  if (target.dataset.action === 'back-lesson') {
    state.view = 'lesson';
    render();
    return;
  }
  if (target.dataset.action === 'start-lesson-quiz' && state.lesson) {
    const source = state.lesson.quiz || [];
    if (source.length < 4) {
      toast('Для этого урока зачёт ещё не готов');
      return;
    }
    try {
      await api(`/api/lessons/${state.lesson.id}/progress`, { method: 'POST', body: { opened: true, theoryDone: true } });
    } catch { /* progress mark is optional for the quiz itself */ }
    const retake = Boolean(state.lesson.completed || state.lesson.theoryDone || state.lessonQuiz);
    const questions = prepareQuiz(source, { shuffleQuestions: retake });
    state.lessonQuiz = {
      questions,
      original: source,
      index: 0,
      picked: null,
      score: 0,
      answersById: {},
      missIds: [],
      done: false,
      passed: false,
      review: false,
    };
    state.combo = 0;
    state.view = 'lessonQuiz';
    render();
    return;
  }
  if (target.dataset.action === 'review-lesson-misses' && state.lessonQuiz && state.lesson) {
    const missIds = state.lessonQuiz.missIds || [];
    const source = (state.lesson.quiz || []).filter((question, index) => missIds.includes(question.id || `q-${index}`));
    if (!source.length) return;
    state.lessonQuiz = {
      questions: prepareQuiz(source, { shuffleQuestions: true }),
      original: source,
      index: 0,
      picked: null,
      score: 0,
      answersById: {},
      missIds: [],
      done: false,
      passed: false,
      review: true,
    };
    state.view = 'lessonQuiz';
    render();
    return;
  }
  if (target.dataset.lessonOption && state.lessonQuiz) {
    const quiz = state.lessonQuiz;
    if (quiz.picked != null || quiz.done) return;
    const question = quiz.questions[quiz.index];
    quiz.picked = target.dataset.lessonOption;
    quiz.answersById[question.id] = quiz.picked;
    const correct = isCorrectPick(question, quiz.picked);
    if (correct) {
      quiz.score += 1;
      bumpCombo(true);
      haptic('success');
    } else {
      quiz.missIds = [...new Set([...(quiz.missIds || []), question.id])];
      bumpCombo(false);
      haptic('error');
      const sample = (question.audioSamples || []).find((item) => /\p{Script=Han}/u.test(String(item))) || '';
      reportError({
        hanzi: sample,
        translation: question.explanation || '',
        questionId: question.id,
        lessonId: state.lesson?.id,
        prompt: question.q,
        explanation: question.explanation || '',
        kind: question.kind || 'quiz',
        correct: question.correct,
        options: question.options,
        audioSamples: question.audioSamples || [],
        taughtInStep: question.taughtInStep || '',
        payload: {
          q: question.q,
          options: question.options || [],
          correct: question.correct || '',
          explanation: question.explanation || '',
          audioSamples: question.audioSamples || [],
          taughtInStep: question.taughtInStep || '',
          kind: question.kind || 'quiz',
        },
      }, 'lesson-quiz');
    }
    render();
    return;
  }
  if (target.dataset.action === 'lesson-quiz-next' && state.lessonQuiz) {
    const quiz = state.lessonQuiz;
    if (quiz.picked == null) return;
    if (quiz.index + 1 >= quiz.questions.length) {
      if (quiz.review) {
        quiz.done = true;
        quiz.passed = false;
        quiz.missIds = missedQuestionIds(quiz.questions, quiz.answersById);
        render();
        return;
      }
      try {
        const data = await api(`/api/lessons/${state.lesson.id}/quiz`, {
          method: 'POST',
          body: { answers: answersInOriginalOrder(quiz.original || state.lesson.quiz, quiz.answersById) },
        });
        quiz.done = true;
        quiz.passed = data.passed;
        quiz.score = data.score;
        quiz.missIds = missedQuestionIds(state.lesson.quiz, Object.fromEntries(
          (state.lesson.quiz || []).map((question, index) => [question.id, answersInOriginalOrder(state.lesson.quiz, quiz.answersById)[index]]),
        ));
        state.stats = data.stats;
        rememberCards(data.cards);
        const listItem = state.lessons.find((item) => item.id === state.lesson.id);
        if (listItem && data.passed) listItem.completed = true;
        if (data.passed) {
          state.lesson.completed = true;
          praise('lesson');
          state.sentences = null;
        }
        quiz.nextLesson = state.lessons.find((item) => !item.completed) || null;
        await refreshAll();
        if (state.lessonFlow) state.lessonFlow.stage = 'complete';
        state.view = 'lesson';
        render();
      } catch (error) {
        toast(error.message);
      }
      return;
    }
    quiz.index += 1;
    quiz.picked = null;
    render();
    return;
  }
  if (target.dataset.openError) {
    state.errorPick = state.errorPick?.id === target.dataset.openError ? null : { id: target.dataset.openError, value: '', ok: false };
    render();
    return;
  }
  if (target.dataset.errorOption) {
    const errorId = target.dataset.errorId;
    const picked = target.dataset.errorOption;
    const item = state.errors.find((entry) => entry.id === errorId);
    state.errorPick = { id: errorId, value: picked, ok: false };
    try {
      const data = await api('/api/errors/resolve', { method: 'POST', body: { id: errorId, picked } });
      if (data.resolved) {
        state.errors = state.errors.filter((entry) => entry.id !== errorId);
        state.errorPick = null;
        if (data.stats) state.stats = data.stats;
        haptic('success');
      } else {
        state.errorPick = { id: errorId, value: picked, ok: false };
        if (item && data.explanation) item.explanation = data.explanation;
        haptic('error');
      }
      render();
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  if (target.dataset.action === 'go-games') {
    dismissPraise();
    leavePractice();
    state.view = 'games';
    render();
    return;
  }
  if (target.dataset.studyPane) {
    state.studyPane = target.dataset.studyPane === 'words' ? 'words' : 'practice';
    state.view = target.dataset.studyPane === 'words' ? 'words' : 'today';
    render();
    return;
  }
  if (target.dataset.action === 'go-profile') {
    dismissPraise();
    state.view = 'profile';
    render();
    return;
  }
  if (target.dataset.action === 'go-lessons') {
    dismissPraise();
    state.view = 'lessons';
    render();
    return;
  }
  if (target.dataset.todayStep) {
    const step = target.dataset.todayStep;
    const lessonId = target.dataset.lessonId;
    state.practiceFrom = 'today';
    if (step === 'open-lesson' && lessonId) {
      target.dataset.lesson = lessonId;
    } else if (step === 'start-review') {
      startReview();
      return;
    } else if (step === 'start-write') {
      startWrite();
      return;
    } else if (step === 'go-games') {
      state.view = 'games';
      render();
      return;
    }
  }
  if (target.dataset.action === 'start-review') {
    state.practiceFrom = state.view === 'today' ? 'today' : 'practice';
    startReview();
    return;
  }
  if (target.dataset.action === 'start-flashcards') {
    startFlashcards();
    return;
  }
  if (target.dataset.action === 'finish-review') {
    state.review = { ...(state.review || {}), queue: [], reviewed: state.review?.reviewed || 0 };
    render();
    return;
  }
  if (target.dataset.action === 'undo-review' && state.review?.last) {
    try {
      const last = state.review.last;
      const data = await api(`/api/cards/${last.id}/undo-review`, { method: 'POST', body: {} });
      replaceCard(data.card);
      state.stats = data.stats;
      state.review.queue = last.queue;
      state.review.reviewed = last.reviewed;
      state.review.flipped = true;
      state.review.last = null;
      render();
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  if (target.dataset.favCard) {
    const card = state.cards.find((item) => item.id === target.dataset.favCard);
    if (!card) return;
    try {
      const data = await api(`/api/cards/${card.id}`, { method: 'PATCH', body: { favorite: !card.favorite } });
      replaceCard(data.card);
      render();
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  if (target.dataset.writeHanzi) {
    startWrite(state.write?.level, target.dataset.writeHanzi);
    return;
  }
  if (target.dataset.action === 'start-quiz') {
    startQuiz();
    return;
  }
  if (target.dataset.action === 'review-quiz-misses') {
    startQuiz(true);
    return;
  }
  if (target.dataset.action === 'start-write-memory') {
    startWrite('memory');
    return;
  }
  if (target.dataset.practiceScope) {
    setPracticeScope(target.dataset.practiceScope);
    if (state.view === 'quiz') startQuiz();
    else if (state.view === 'builder') startBuilder(state.builder?.lessonId || 'open');
    else if (state.view === 'write') startWrite();
    else if (state.view === 'catcher') openCatcher();
    else if (state.view === 'lanterns') openLanterns();
    else if (state.view === 'mahjong') openMahjong();
    else render();
    return;
  }
  if (target.dataset.action === 'start-builder') {
    try { await startBuilder('open'); } catch (error) { toast(error.message); }
    return;
  }
  if (target.dataset.action === 'start-write') {
    startWrite();
    return;
  }
  if (target.dataset.action === 'open-catcher') {
    openGameSetup('catcher');
    return;
  }
  if (target.dataset.action === 'open-lanterns') {
    openGameSetup('lanterns');
    return;
  }
  if (target.dataset.action === 'open-mahjong') {
    openGameSetup('mahjong');
    return;
  }
  if (target.dataset.action === 'review-game-misses') {
    const arcade = currentArcade();
    const missed = arcade?.missedWords || [];
    const queue = state.cards.filter((card) => missed.some((item) => item.hanzi === card.hanzi));
    startReview(queue.length ? queue : dueCards());
    return;
  }
  if (target.dataset.action === 'toggle-mute') {
    unlockAudio();
    const muted = toggleMuted();
    if (state.game) state.game.muted = muted;
    if (state.lanterns) state.lanterns.muted = muted;
    if (state.mahjong) state.mahjong.muted = muted;
    render();
    return;
  }
  if (target.dataset.writeLevel && state.write) {
    state.write.level = target.dataset.writeLevel;
    render();
    return;
  }
  if (target.dataset.action === 'write-skip') {
    skipWriteItem();
    return;
  }
  if (target.dataset.action === 'write-animate' && state.write) {
    animateCurrentStrokes(state.write);
    return;
  }
  if (target.dataset.action === 'write-peek' && state.write) {
    peekCharacter(state.write);
    return;
  }
  if (target.dataset.writePick && state.write) {
    const [index, charIndex] = target.dataset.writePick.split(':').map(Number);
    state.write.index = index;
    state.write.charIndex = charIndex;
    state.write.done = false;
    render();
    return;
  }
  if (target.dataset.gameMode && state.view === 'catcher' && state.game) {
    state.game.promptMode = target.dataset.gameMode === 'pinyin' ? 'pinyin' : 'ru';
    render();
    return;
  }
  if (target.dataset.gameMode && state.view === 'lanterns' && state.lanterns) {
    state.lanterns.promptMode = target.dataset.gameMode === 'pinyin' ? 'pinyin' : 'ru';
    render();
    return;
  }
  if (target.dataset.gameMode && state.view === 'mahjong' && state.mahjong) {
    state.mahjong.matchMode = target.dataset.gameMode === 'pinyin' ? 'pinyin' : 'ru';
    render();
    return;
  }
  if (target.dataset.action === 'game-start') {
    const arcade = currentArcade();
    if (!arcade) return;
    arcade.playing = true;
    arcade.over = false;
    arcade.pendingStart = true;
    render();
    return;
  }
  if (target.dataset.action === 'share-app') {
    shareApp();
    return;
  }
  if (target.dataset.action === 'copy-app-link') {
    copyAppLink();
    return;
  }
  if (target.dataset.action === 'share-score') {
    const arcade = currentArcade();
    shareApp(scoreShareText(arcade?.score || 0));
    return;
  }
  if (target.dataset.themePref) {
    state.theme = setThemePref(target.dataset.themePref, tg);
    api('/api/me', { method: 'PATCH', body: { prefs: { theme: target.dataset.themePref } } }).catch(() => {});
    render();
    return;
  }
  if (target.dataset.goalPref) {
    try {
      const data = await api('/api/me', { method: 'PATCH', body: { prefs: { dailyGoal: Number(target.dataset.goalPref) } } });
      state.user = data.user;
      render();
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  if (target.dataset.audioSpeed) {
    try {
      const data = await api('/api/me', { method: 'PATCH', body: { prefs: { audioSpeed: Number(target.dataset.audioSpeed) } } });
      state.user = data.user;
      render();
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  if (target.dataset.action === 'toggle-sfx') {
    const muted = toggleMuted();
    api('/api/me', { method: 'PATCH', body: { prefs: { sfx: !muted } } }).catch(() => {});
    render();
    return;
  }
  if (target.dataset.action === 'replay-tour') {
    resetTourFlag();
    startTour({
      force: true,
      speak: (text, rate) => play(text, rate),
      onComplete: async (result) => {
        try {
          const data = await api('/api/onboarding/complete', {
            method: 'POST',
            body: {
              chineseLevel: result.chineseLevel,
              dailyGoal: result.dailyGoal,
              firstWordLearned: result.firstWordLearned,
            },
          });
          state.user = data.user;
          rememberCards(data.cards);
          state.stats = data.stats;
        } catch { /* replay still closes */ }
        state.view = 'today';
        render();
      },
    });
    return;
  }
  if (target.dataset.action === 'open-faq') {
    state.view = 'faq';
    render();
    return;
  }
  if (target.dataset.action === 'add-word') {
    wordSheet();
    return;
  }
  if (target.dataset.filter) {
    state.wordFilter = target.dataset.filter;
    render();
    return;
  }
  if (target.dataset.wordDetail) {
    const card = state.cards.find((item) => item.id === target.dataset.wordDetail);
    if (card) wordDetailSheet(card);
    return;
  }
  if (target.dataset.edit) {
    const card = state.cards.find((item) => item.id === target.dataset.edit);
    if (card) wordSheet(card);
    return;
  }
  if (target.dataset.dialoguePick && state.lesson) {
    const dialogue = dialogueForLesson(state.lesson.id);
    const session = state.dialogue || { lessonId: state.lesson.id, index: 0, picked: null, answers: [] };
    if (session.picked != null) return;
    session.picked = target.dataset.dialoguePick;
    session.answers[session.index] = session.picked;
    state.dialogue = session;
    const turn = dialogue?.steps?.[session.index];
    if (turn && !dialogueStepCorrect(turn, session.picked)) {
      reportError({ hanzi: turn.zh, pinyin: turn.py, translation: turn.ru, kind: 'sentence' }, 'dialogue');
    }
    render();
    return;
  }
  if (target.dataset.assessOption && state.assessment) {
    if (state.assessment.picked != null) return;
    state.assessment.picked = target.dataset.assessOption;
    state.assessment.answers[state.assessment.index] = state.assessment.picked;
    render();
    return;
  }
  if (target.dataset.action === 'assess-next' && state.assessment) {
    const session = state.assessment;
    if (session.picked == null) return;
    if (session.index + 1 >= session.questions.length) {
      const result = scoreAssessment(session.questions, session.answers);
      session.result = result;
      session.done = true;
      try {
        if (session.kind === 'checkpoint') {
          await api(`/api/checkpoints/${session.id}`, { method: 'POST', body: { answers: session.answers } });
        } else if (session.kind === 'levelTest') {
          await api(`/api/level-test/${session.id}`, { method: 'POST', body: { answers: session.answers } });
        } else if (session.kind === 'placement') {
          const data = await api('/api/placement', { method: 'POST', body: { answers: session.answers } });
          if (data.user) state.user = data.user;
          if (data.recommendation?.level) applyHskLevel(data.recommendation.level);
        }
        await refreshAll();
      } catch { /* local result still visible */ }
      render();
      return;
    }
    session.index += 1;
    session.picked = null;
    render();
    return;
  }
  if (target.dataset.checkpoint) {
    const checkpoint = CHAPTER_CHECKPOINTS[target.dataset.checkpoint];
    if (checkpoint) startAssessment('checkpoint', checkpoint);
    return;
  }
  if (target.dataset.levelTest) {
    const test = LEVEL_TESTS[Number(target.dataset.levelTest)];
    if (test) startAssessment('levelTest', { ...test, id: test.level });
    return;
  }
  if (target.dataset.action === 'restart-placement') {
    startAssessment('placement', { id: 'placement', title: 'Определение уровня', questions: PLACEMENT_QUESTIONS });
    return;
  }
  if (target.dataset.action === 'lesson-next' && state.lessonFlow && state.lesson) {
    if (state.lessonFlow.stage === 'complete' || state.lessonFlow.stage === 'quiz') return;
    const current = currentLessonStep(state.lesson, state.lessonFlow).step;
    if (current?.kind === 'dialogue' && state.dialogue) {
      const dialogue = dialogueForLesson(state.lesson.id);
      if (state.dialogue.picked == null) return;
      if (state.dialogue.index + 1 < (dialogue?.steps.length || 0)) {
        state.dialogue.index += 1;
        state.dialogue.picked = null;
        render();
        return;
      }
    }
    const next = nextLessonStep(state.lessonFlow, state.lesson);
    state.lessonFlow = next;
    try {
      await api(`/api/lessons/${state.lesson.id}/progress`, {
        method: 'POST',
        body: { opened: true, stepIndex: next.stepIndex, theoryDone: next.stage === 'quiz' },
      });
      state.lesson.stepIndex = next.stepIndex;
      if (next.stage === 'quiz') state.lesson.theoryDone = true;
      const listItem = state.lessons.find((item) => item.id === state.lesson.id);
      if (listItem) {
        listItem.opened = true;
        listItem.stepIndex = next.stepIndex;
        if (next.stage === 'quiz') {
          listItem.theoryDone = true;
          if (!listItem.completed) listItem.status = 'theory_done';
        }
      }
    } catch { /* progress still stays in this session */ }
    if (next.stage === 'quiz') {
      const source = state.lesson.quiz || [];
      const questions = prepareQuiz(source, { shuffleQuestions: Boolean(state.lesson.completed) });
      state.lessonQuiz = {
        questions,
        original: source,
        index: 0,
        picked: null,
        score: 0,
        answersById: {},
        missIds: [],
        done: false,
        passed: false,
        review: false,
      };
      state.view = 'lessonQuiz';
    }
    render();
    return;
  }
  if (target.dataset.lessonCheck && state.lessonFlow && state.lesson) {
    const check = quickCheckForLesson(state.lesson);
    state.lessonFlow.checkPicked = target.dataset.lessonCheck;
    state.lessonFlow.checkOk = target.dataset.lessonCheck === check.correct;
    render();
    return;
  }
  if (target.dataset.action === 'toggle-cheat' && state.lessonFlow) {
    state.lessonFlow.cheatOpen = !state.lessonFlow.cheatOpen;
    render();
    return;
  }
  if (target.dataset.lesson) {
    try {
      const data = await api(`/api/lessons/${target.dataset.lesson}`);
      state.lesson = data.lesson;
      state.dialogue = { lessonId: data.lesson.id, index: 0, picked: null, answers: [] };
      state.lessonFlow = createLessonFlow(data.lesson, data.lesson.completed ? 0 : data.lesson.stepIndex || 0);
      const listItem = state.lessons.find((item) => item.id === data.lesson.id);
      if (listItem) {
        listItem.opened = true;
        if (!listItem.completed && listItem.status === 'not_started') listItem.status = 'in_progress';
      }
      dismissPraise();
      state.view = 'lesson';
      render();
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  if (target.dataset.speak) {
    const card = currentCard();
    if (card) play(card.hanzi, Number(target.dataset.speak), target);
    return;
  }
  if (target.dataset.speakText) {
    play(target.dataset.speakText, 1, target);
    return;
  }
  if (target.dataset.action === 'speak-write' && state.write) {
    const item = state.write.items[state.write.index];
    if (item) play(item.hanzi, 1, target);
    return;
  }
  if (target.dataset.open === 'examples') {
    const card = currentCard();
    if (card) exampleSheet(card);
    return;
  }
  if (target.dataset.open === 'notes') {
    const card = currentCard();
    if (card) notesSheet(card);
    return;
  }
  if (target.dataset.rate) {
    rateCard(target.dataset.rate);
    return;
  }
  if (target.dataset.option) {
    answerQuiz(target.dataset.option);
    return;
  }
  if (target.dataset.action === 'quiz-next') {
    nextQuiz();
    return;
  }
  if (target.dataset.builderLesson) {
    state.builder = dealSentence(target.dataset.builderLesson, state.builder?.sentence?.id);
    render();
    return;
  }
  if (target.dataset.place && state.builder) {
    const tile = state.builder.pool.find((item) => item.uid === target.dataset.place);
    if (!tile) return;
    state.builder.pool = state.builder.pool.filter((item) => item.uid !== tile.uid);
    state.builder.placed.push(tile);
    state.builder.result = '';
    render();
    return;
  }
  if (target.dataset.unplace && state.builder) {
    const tile = state.builder.placed.find((item) => item.uid === target.dataset.unplace);
    if (!tile) return;
    state.builder.placed = state.builder.placed.filter((item) => item.uid !== tile.uid);
    state.builder.pool.push(tile);
    state.builder.result = '';
    render();
    return;
  }
  if (target.dataset.action === 'toggle-hint' && state.builder) {
    state.builder.hint = !state.builder.hint;
    render();
    return;
  }
  if (target.dataset.action === 'speak-sentence' && state.builder) {
    play(state.builder.sentence.zh, 1, target);
    return;
  }
  if (target.dataset.action === 'speak-sentence-slow' && state.builder) {
    play(state.builder.sentence.zh, 0.65, target);
    return;
  }
  if (target.dataset.action === 'check-sentence') {
    checkSentence();
    return;
  }
  if (target.dataset.action === 'next-sentence' && state.builder) {
    state.builder = dealSentence(state.builder.lessonId, state.builder.sentence.id);
    render();
    return;
  }
  if (target.dataset.action === 'import-lesson' && state.lesson) {
    try {
      const data = await api('/api/cards/import', { method: 'POST', body: { lessonId: state.lesson.id } });
      rememberCards(data.cards);
      const note = document.getElementById('import-note');
      if (note) note.textContent = `Добавлено ${data.added} ${plural(data.added, 'слово', 'слова', 'слов')}. Уже были в колоде: ${data.skipped}.`;
      toast(`В повторение добавлено ${data.added}`);
      praise('lesson');
      updateBadge();
    } catch (error) {
      toast(error.message);
    }
    return;
  }
  if (target.dataset.action === 'builder-lesson' && state.lesson) {
    try { await startBuilder(state.lesson.id); } catch (error) { toast(error.message); }
    return;
  }
  if (target.dataset.action === 'logout') {
    try { await api('/api/auth/logout', { method: 'POST', body: {} }); } catch { /* session may already be gone */ }
    localStorage.removeItem('laosha.token');
    state.token = '';
    const guest = await api('/api/auth/guest', { method: 'POST', body: {} });
    saveToken(guest.token);
    await refreshAll();
    toast('Ты вышел. На этом устройстве снова гостевой режим.');
    dismissPraise();
    state.view = 'profile';
    render();
  }
});

document.querySelector('.app-header').addEventListener('click', (event) => {
  const share = event.target.closest('[data-action="share-app"]');
  if (share) {
    shareApp();
    return;
  }
  const freeze = event.target.closest('[data-action="explain-freeze"]');
  if (freeze) {
    const n = state.stats?.streakFreezes || 0;
    openSheet('Чашка-оберег', `<p class="lede">Чашка-оберег — поможет сохранить серию занятий, если ты пропустишь один день. У тебя сейчас: ${n}.</p>`);
    return;
  }
  const streak = event.target.closest('[data-action="explain-streak"]');
  if (streak) {
    const n = state.stats?.streak || 0;
    const freezes = state.stats?.streakFreezes || 0;
    openSheet('Серия дней', `<p class="lede">Сейчас серия: ${n} ${plural(n, 'день', 'дня', 'дней')}. Занимайся хотя бы коротко каждый день, чтобы она росла. Если пропустишь один день, чашка-оберег может сохранить серию. Чашек сейчас: ${freezes}.</p>`);
  }
});

document.querySelector('.tabbar').addEventListener('click', (event) => {
  const button = event.target.closest('[data-nav]');
  if (!button) return;
  closeSheet();
  closeTour();
  dismissPraise();
  leavePractice();
  const nav = button.getAttribute('data-nav');
  if (nav === 'today') state.studyPane = 'practice';
  state.view = nav;
  render();
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    closeSheet();
    closeTour();
    return;
  }
  if (event.target.matches('input, textarea')) return;
  if (['catcher', 'lanterns', 'mahjong'].includes(state.view)) return;
  if (state.view !== 'review' || !state.review) return;
  if (event.code === 'Space') {
    event.preventDefault();
    if (!state.review.queue.length) return;
    state.review.flipped = !state.review.flipped;
    render();
  }
  if (!state.review.flipped) return;
  const map = { 1: 'again', 2: 'hard', 3: 'good', 4: 'easy' };
  if (map[event.key]) rateCard(map[event.key]);
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.token) {
    refreshAll().then(() => {
      if (['today', 'study', 'practice', 'words', 'games', 'lessons', 'profile', 'errors'].includes(state.view)) render();
    }).catch(() => {});
  }
});

function setupTelegram() {
  applyTheme(readTheme(), tg);
  watchSystemTheme(tg);
  if (!tg) return;
  try {
    tg.ready();
    tg.expand?.();
    tg.disableVerticalSwipes?.();
    const apply = () => {
      const height = tg.viewportStableHeight || tg.viewportHeight;
      if (height) document.documentElement.style.setProperty('--app-h', `${height}px`);
    };
    apply();
    tg.onEvent?.('viewportChanged', apply);
  } catch {
    /* Telegram API is optional outside the mini app */
  }
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* PWA install is optional; the app still works in the browser */
    });
  });
}

async function boot() {
  setupTelegram();
  registerServiceWorker();
  primeVoices();
  bindPraise();
  view.innerHTML = '<p class="empty">Лаоша открывает колоду…</p>';
  try {
    if (state.token) {
      try {
        await api('/api/me');
      } catch {
        state.token = '';
        localStorage.removeItem('laosha.token');
      }
    }
    if (!state.token) {
      const guest = await api('/api/auth/guest', { method: 'POST', body: {} });
      saveToken(guest.token);
    }
    if (tg?.initData) {
      const synced = await api('/api/auth/telegram', { method: 'POST', body: { initData: tg.initData } });
      saveToken(synced.token);
    }
    await refreshAll();
    render();
    if (shouldShowTour() && !state.user?.prefs?.onboardingDone) {
      startTour({
        speak: (text, rate) => play(text, rate),
        onComplete: async (result) => {
          try {
            const data = await api('/api/onboarding/complete', {
              method: 'POST',
              body: {
                chineseLevel: result.chineseLevel,
                dailyGoal: result.dailyGoal,
                firstWordLearned: result.firstWordLearned,
              },
            });
            state.user = data.user;
            rememberCards(data.cards);
            state.stats = data.stats;
            updateBadge();
          } catch { /* local flag still lets the user in */ }
          state.view = 'today';
          render();
        },
      });
    }
  } catch (error) {
    view.innerHTML = `<p class="empty">Не удалось открыть Лаошу. ${esc(error.message)}</p>`;
  }
}

boot();
