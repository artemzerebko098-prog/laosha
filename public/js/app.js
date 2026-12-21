import { numberedToMarked, plainPinyin, suggestWords, toneOfSyllable } from '/shared/pinyin.js';
import { previewLabels } from '/shared/srs.js';
import { checkSentence as sentenceMatches, dealTiles } from '/shared/sentences.js';
import { dailyPlan, teaSteps } from '/shared/progress.js';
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
import { primeVoices, speak, voiceHint } from './audio.js';
import { bindPraise, dismissPraise, praise } from './mascot.js';
import { CONTACTS } from './config.js';
import { copyAppLink, scoreShareText, shareApp } from './share.js';
import { applyTheme, readTheme, toggleTheme } from './theme.js';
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
import { isMuted, toggleMuted, unlockAudio } from './sfx.js';

const tg = window.Telegram?.WebApp;
const view = document.getElementById('view');
const sheetRoot = document.getElementById('sheet');

const state = {
  token: localStorage.getItem('laosha.token') || '',
  user: null,
  cards: [],
  lessons: [],
  dictionary: [],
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
  wordQuery: '',
  verification: 'off',
  write: null,
  game: null,
  lanterns: null,
  mahjong: null,
  studyPane: 'practice',
  theme: readTheme(),
  combo: 0,
  practiceScope: localStorage.getItem('laosha.practiceScope') || 'studied',
};

const SUB = {
  today: 'план на сегодня',
  study: 'план на сегодня',
  review: 'карточки',
  quiz: 'быстрый квиз',
  builder: 'сборка предложений',
  write: 'прописи',
  games: 'праздничная аркада',
  catcher: 'ловит иероглифы',
  lanterns: 'лопай фонарики',
  mahjong: 'маджонг-блиц',
  words: 'ваша колода',
  lessons: 'короткие шаги',
  lesson: 'урок',
  lessonQuiz: 'зачёт урока',
  errors: 'работа над ошибками',
  profile: 'синхронизация',
  faq: 'вопросы и контакты',
};

const FAQ = [
  {
    q: 'Как работает интервальное повторение?',
    a: 'После карточки вы ставите оценку. «Снова» вернёт слово примерно через 10 минут. «Трудно» на новой карточке вернёт её через 12 часов, «Хорошо» — через день, «Легко» — через четыре дня. Чем спокойнее вспоминается слово, тем реже оно появляется.',
  },
  {
    q: 'Как перевернуть карточку и спрятать пиньинь?',
    a: 'Нажмите на карточку, чтобы увидеть перевод. Переключатель «Иероглиф + пиньинь» или «Только иероглиф» меняет лицевую сторону. Выбор запоминается.',
  },
  {
    q: 'Почему нет звука или голос странный?',
    a: 'Лаоша читает слова голосом браузера. Включите звук, снимите беззвучный режим и при необходимости поставьте китайский голос: на iPhone это Ting-Ting или Meijia. Кнопка 0.65× читает медленнее.',
  },
  {
    q: 'Можно ли добавить слово без тонов?',
    a: 'Да. На экране «Сегодня» или в профиле откройте «Мои слова», нажмите «Добавить» и наберите ma, nihao или ni3 hao3. Лаоша предложит варианты из словаря, а цифры тонов превратит в знаки вроде nǐ hǎo.',
  },
  {
    q: 'Как синхронизировать колоду?',
    a: 'Гостевой прогресс живёт, пока вы не очистите данные браузера. Чтобы открыть ту же колоду на другом устройстве, создайте вход по почте в профиле. В Telegram вход происходит сам.',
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
  state.cards = cards.cards;
  state.lessons = lessons.lessons;
  state.dictionary = dictionary.words;
  state.errors = errors.errors || [];
  state.seals = me.stats?.seals || [];
  if (me.user.prefs?.front) state.front = me.user.prefs.front;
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
  if (!item?.hanzi) return;
  try {
    const data = await api('/api/errors', {
      method: 'POST',
      body: {
        hanzi: item.hanzi,
        pinyin: item.pinyin || item.py || '',
        translation: item.translation || item.ru || '',
        dictId: item.dictId || item.id || null,
        source,
      },
    });
    if (data.cards) state.cards = data.cards;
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
  if (streakEl) streakEl.innerHTML = `🔥 <b>${stats.streak || 0}</b>`;
  if (freezeEl) freezeEl.innerHTML = `☕ <b>${stats.streakFreezes || 0}</b>`;
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return 'Доброе утро';
  if (hour < 18) return 'Добрый день';
  return 'Добрый вечер';
}

function setFront(front) {
  state.front = front;
  localStorage.setItem('laosha.front', front);
  api('/api/me', { method: 'PATCH', body: { prefs: { front } } }).catch(() => {});
}

function frontToggle() {
  return `
    <div class="segment" role="group" aria-label="Лицевая сторона карточки">
      <button type="button" data-front="both" class="${state.front === 'both' ? 'on' : ''}">Иероглиф + пиньинь</button>
      <button type="button" data-front="hanzi" class="${state.front === 'hanzi' ? 'on' : ''}">Только иероглиф</button>
    </div>`;
}

function nextLesson() {
  return state.lessons.find((lesson) => !lesson.completed) || state.lessons[0] || null;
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
  return `
    <div class="feedback-card ${ok ? 'ok' : 'bad'}">
      <strong>${ok ? 'Верно' : 'Почти получилось'}</strong>
      <p>${esc(question.explanation || (ok ? 'Этот ответ подходит к вопросу.' : `Правильный ответ: ${question.correct}`))}</p>
      ${samples.length ? `<div class="row" style="flex-wrap:wrap;margin-top:8px">${samples.map((sample) => `
        <button class="chip" type="button" data-speak-text="${esc(sample)}">🔊 ${esc(sample)}</button>
      `).join('')}</div>` : ''}
    </div>`;
}

function teaSegClass(done, current) {
  if (done) return 'on';
  if (current) return 'now';
  return '';
}

function renderToday() {
  const due = dueCards().length;
  const total = state.cards.length;
  const stats = state.stats || {};
  const lesson = nextLesson();
  const fresh = (stats.lessonsCompleted || 0) === 0;
  const tea = stats.tea || teaSteps(stats.daily);
  const errors = state.errors.length;
  const challenge = stats.challenge;
  const plan = dailyPlan(stats.daily, challenge);
  const knowledge = stats.knowledge || knowledgeProgress(state.cards);
  const action = todayPrimaryAction({
    lessons: state.lessons,
    cards: state.cards,
    daily: stats.daily || {},
  });
  const cardsDone = tea.cards >= tea.cardsGoal;
  const writesDone = tea.writes >= tea.writesGoal;
  const miniDone = tea.mini >= tea.miniGoal;
  const courseDone = stats.lessonsCompleted || 0;
  const courseTotal = stats.lessonsTotal || state.lessons.length || 8;
  const cta = action.kind === 'consolidate'
    ? `<button class="primary hero-cta" type="button" data-action="start-review">Закрепить ${action.wordCount} ${plural(action.wordCount, 'слово', 'слова', 'слов')} из урока 1</button>
       <button class="ghost hero-cta" type="button" data-lesson="${esc(action.lesson.id)}">${esc(action.secondaryLabel)}</button>`
    : action.lesson
      ? `<button class="primary hero-cta" type="button" data-lesson="${esc(action.lesson.id)}">${esc(action.primaryLabel)}</button>`
      : '';
  return `
    <section class="hero-card">
      <img class="hero-avatar" src="/images/laosha-avatar.jpg" alt="Лаоша">
      <div class="hero-copy">
        <p class="eyebrow">${esc(greeting())}</p>
        <h2>Завари чай</h2>
        <p class="lede">${fresh ? 'Сначала тоны и пиньинь. Слова попадут в колоду после зачёта.' : 'Три спокойных шага дня: карточки, прописи и мини-практика.'}</p>
        <div class="tea-bar" role="img" aria-label="План дня: ${tea.filled || 0} из 3">
          <i class="tea-seg ${teaSegClass(cardsDone, !cardsDone)}"></i>
          <i class="tea-seg ${teaSegClass(writesDone, cardsDone && !writesDone)}"></i>
          <i class="tea-seg ${teaSegClass(miniDone, cardsDone && writesDone && !miniDone)}"></i>
        </div>
        <div class="tea-steps">
          ${plan.rows.filter((row) => row.id !== 'challenge').map((row) => `
            <button class="plan-row ${row.done ? 'done' : ''}" type="button" data-action="${esc(row.action)}">
              <strong>${esc(row.title)}</strong>
              <span>${esc(row.detail)}</span>
            </button>`).join('')}
        </div>
      </div>
    </section>
    <section class="progress-stack">
      <div class="progress-card">
        <p class="eyebrow">прогресс курса</p>
        <strong>${courseDone} из ${courseTotal} уроков</strong>
        ${progressLine(courseTotal ? courseDone / courseTotal : 0)}
      </div>
      <div class="progress-card">
        <p class="eyebrow">прогресс знаний</p>
        <strong>${knowledge.total} ${plural(knowledge.total, 'слово', 'слова', 'слов')} в колоде</strong>
        <p class="meta">Новые: ${knowledge.new} · учатся: ${knowledge.learning} · закрепились: ${knowledge.mastered} · пора повторить: ${knowledge.due}</p>
        ${progressLine(knowledge.total ? knowledge.mastered / knowledge.total : 0)}
      </div>
      <div class="progress-card">
        <p class="eyebrow">прогресс дня</p>
        <strong>${tea.filled || 0} из 3 шагов</strong>
        ${progressLine((tea.filled || 0) / 3)}
      </div>
    </section>
    ${stats.welcomeBack ? `
      <div class="callout welcome-back">
        <strong>Разминка на 60 секунд</strong>
        <p>Вы вернулись после паузы. Короткий квиз или две прописи — и можно спокойно продолжать.</p>
        <button class="ghost" type="button" data-action="start-quiz">Размяться</button>
      </div>` : ''}
    ${cta}
    <div class="plan-grid">
      ${challenge ? `
        <button class="mode challenge-card" type="button" data-action="${esc(plan.rows.find((row) => row.id === 'challenge')?.action || 'start-quiz')}">
          <strong>Вызов дня</strong>
          <span>${esc(challenge.title)}</span>
          <em>${challenge.done ? 'Готово · маленький знак дня ваш' : `${challenge.current || 0} / ${challenge.goal}`}</em>
          <span>${esc(plan.rows.find((row) => row.id === 'challenge')?.hint || '')}</span>
        </button>` : ''}
      <button class="mode" type="button" data-action="start-review" ${due ? '' : 'disabled'}>
        <strong>${due ? `Пора повторить ${due} ${plural(due, 'слово', 'слова', 'слов')}` : 'Пока нечего повторять'}</strong>
        <span>${due ? 'Лаоша выбрал слова, которые стоит освежить в памяти.' : 'Сейчас нет карточек к повторению.'}</span>
        ${due ? '<em class="mode-cta">Начать повторение</em>' : ''}
      </button>
      ${errors ? `
        <button class="mode" type="button" data-action="start-errors">
          <strong>Работа над ошибками (${errors})</strong>
          <span>Слова, которые недавно не получились в квизе, прописях, фразах или играх.</span>
        </button>` : ''}
    </div>
    ${practiceScopeBar()}
    ${frontToggle()}
    <div class="trainer-pills">
      ${due ? `<button class="chip" type="button" data-action="start-review">Карточки</button>` : ''}
      <button class="chip" type="button" data-action="start-quiz">Быстрый квиз</button>
      <button class="chip" type="button" data-action="start-builder">Сборка предложений</button>
      <button class="chip" type="button" data-action="start-write">Прописи</button>
      <button class="chip" type="button" data-action="open-words">Мои слова · ${total}</button>
      ${fresh ? `<button class="chip" type="button" data-action="add-starter">Стартовый набор</button>` : ''}
    </div>
    <p class="meta streak-line">${stats.streak || 0} ${plural(stats.streak || 0, 'день', 'дня', 'дней')} подряд · чашек-оберегов: ${stats.streakFreezes || 0}</p>`;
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
      <button class="back-link" type="button" data-action="go-study">← На сегодня</button>
      <div class="summary">
        <p class="eyebrow">сессия закончена</p>
        <h2>${session?.reviewed ? 'Хорошая работа' : 'Колода спокойна'}</h2>
        <p class="lede">${session?.reviewed ? `Повторено ${session.reviewed} ${plural(session.reviewed, 'карточка', 'карточки', 'карточек')}. Следующий срок уже записан.` : 'Сейчас нет карточек к повторению.'}</p>
      </div>
      <div class="stack" style="margin-top:18px">
        <button class="primary" type="button" data-action="go-study">Вернуться</button>
        <button class="ghost" type="button" data-action="start-quiz">Быстрый квиз</button>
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
  const total = session.reviewed + session.queue.length;
  const showPinyinFront = state.front === 'both';
  return `
    <button class="back-link" type="button" data-action="go-study">← На сегодня</button>
    ${comboHtml()}
    ${progressLine(done / Math.max(total, 1))}
    <p class="meta">${done + 1} из ${total}</p>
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
    <div class="ratings" ${session.flipped ? '' : 'hidden'}>
      <button class="rate again" type="button" data-rate="again"><b>Снова</b><span>${esc(labels.again)}</span></button>
      <button class="rate hard" type="button" data-rate="hard"><b>Трудно</b><span>${esc(labels.hard)}</span></button>
      <button class="rate good" type="button" data-rate="good"><b>Хорошо</b><span>${esc(labels.good)}</span></button>
      <button class="rate easy" type="button" data-rate="easy"><b>Легко</b><span>${esc(labels.easy)}</span></button>
    </div>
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
      <button class="back-link" type="button" data-action="go-study">← На сегодня</button>
      ${practiceScopeBar()}
      ${emptyPracticeState()}`;
  }
  if (quiz.done) {
    const pct = Math.round((quiz.score / quiz.questions.length) * 100);
    const missCount = quiz.misses.length;
    return `
      <button class="back-link" type="button" data-action="go-study">← На сегодня</button>
      <div class="summary">
        <p class="eyebrow">квиз закончен</p>
        <h2>${quiz.score} из ${quiz.questions.length}</h2>
        <p class="lede">${pct >= 70 ? 'Хороший результат. Ошибки можно спокойно повторить карточками.' : 'Ничего страшного. Сложные слова лучше вернуть в карточки.'}</p>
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
    <button class="back-link" type="button" data-action="go-study">← На сегодня</button>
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
      <button class="back-link" type="button" data-action="go-study">← На сегодня</button>
      <p class="eyebrow">сборка предложений</p>
      ${practiceScopeBar()}
      ${emptyPracticeState()}`;
  }
  const lessons = state.sentences?.lessons || [];
  return `
    <button class="back-link" type="button" data-action="go-study">← На сегодня</button>
    ${comboHtml()}
    <p class="eyebrow">сборка предложений</p>
    ${practiceScopeBar()}
    <div class="filters" id="builder-filters">
      <button class="chip ${b.lessonId === 'open' ? 'on' : ''}" type="button" data-builder-lesson="open">Открытые</button>
      ${lessons.map((lesson) => `<button class="chip ${b.lessonId === lesson.id ? 'on' : ''}" type="button" data-builder-lesson="${esc(lesson.id)}">${lesson.number}</button>`).join('')}
    </div>
    <p class="sentence-ru">${esc(b.sentence.ru)}</p>
    <div class="slots" id="slots">
      ${b.placed.length ? b.placed.map((tile) => `<button class="slot" type="button" data-unplace="${esc(tile.uid)}"><span>${esc(tile.zh)}</span>${b.hint ? `<small>${esc(tile.py)}</small>` : ''}</button>`).join('') : '<span class="muted">Нажимайте плитки ниже</span>'}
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

function filteredWords() {
  const raw = state.wordQuery.trim();
  const q = raw.toLowerCase();
  const plain = plainPinyin(raw);
  return state.cards.filter((card) => {
    if (state.wordFilter === 'due' && !isDue(card)) return false;
    if (state.wordFilter === 'new' && card.repetitions !== 0) return false;
    if (!q) return true;
    if (card.hanzi.includes(raw)) return true;
    if (card.translation.toLowerCase().includes(q)) return true;
    if (card.pinyin.toLowerCase().includes(q)) return true;
    return Boolean(plain) && plainPinyin(card.pinyin).includes(plain);
  });
}

function wordRows(cards) {
  if (!cards.length) return '<p class="empty">Здесь пока пусто. Добавьте слово или возьмите его из урока.</p>';
  return cards.map((card) => `
    <button class="word" type="button" data-edit="${esc(card.id)}">
      <span class="hanzi-sm">${esc(card.hanzi)}</span>
      <strong>${esc(card.translation)}</strong>
      <em>${esc(card.pinyin)}${isDue(card) ? ' · к повторению' : ''}</em>
    </button>`).join('');
}

function renderWords() {
  const back = state.wordsFrom === 'profile' ? 'go-profile' : 'go-study';
  const backLabel = state.wordsFrom === 'profile' ? '← К профилю' : '← На сегодня';
  return `
    <button class="back-link" type="button" data-action="${back}">${backLabel}</button>
    <div class="row">
      <h2 class="grow">Мои слова</h2>
      <button class="ghost" type="button" data-action="add-word">Добавить</button>
    </div>
    <p class="lede">Ищите по иероглифу, пиньиню или переводу. Новое слово можно набрать без тонов.</p>
    <input class="search" id="word-search" value="${esc(state.wordQuery)}" placeholder="你好, nihao или привет" autocomplete="off">
    <div class="filters">
      <button class="chip ${state.wordFilter === 'all' ? 'on' : ''}" type="button" data-filter="all">Все</button>
      <button class="chip ${state.wordFilter === 'due' ? 'on' : ''}" type="button" data-filter="due">К повторению</button>
      <button class="chip ${state.wordFilter === 'new' ? 'on' : ''}" type="button" data-filter="new">Новые</button>
    </div>
    <div class="word-list" id="word-list">${wordRows(filteredWords())}</div>`;
}

function renderLessons() {
  const done = state.lessons.filter((lesson) => lesson.completed).length;
  const current = nextLesson();
  return `
    <section class="route-head">
      <p class="eyebrow">уроки</p>
      <h2>Маршрут</h2>
      <p class="lede">Сначала смысл, потом шпаргалка, потом слова в повторение. Пройдено ${done} из ${state.lessons.length}.</p>
    </section>
    <ol class="route-map">
      ${state.lessons.map((lesson, index) => {
        const isCurrent = Boolean(current && lesson.id === current.id && !lesson.completed);
        const stateClass = lesson.completed ? 'done' : isCurrent ? 'current' : 'upcoming';
        const mark = lesson.completed ? '✓' : String(lesson.number);
        const words = lesson.vocabCount || 0;
        const actionLabel = lessonButtonLabel(lesson, lesson);
        return `
        <li class="route-station ${stateClass} ${index % 2 ? 'alt' : ''}">
          ${isCurrent ? '<img class="station-mascot" src="/images/laosha-avatar.jpg" alt="">' : ''}
          <button class="route-node" type="button" data-lesson="${esc(lesson.id)}" aria-label="Урок ${lesson.number}: ${esc(lesson.title)}">${mark}</button>
          <button class="route-copy" type="button" data-lesson="${esc(lesson.id)}">
            <strong>${esc(lesson.title)}</strong>
            <span>${esc(actionLabel)} · ${lesson.completed ? 'пройден' : `${words} ${plural(words, 'слово', 'слова', 'слов')}`} · ${lesson.minutes} мин</span>
          </button>
        </li>`;
      }).join('')}
    </ol>`;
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
          <button class="chip" type="button" data-speak-text="${esc(item.zh)}">Прослушать</button>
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

function renderLesson() {
  const lesson = state.lesson;
  if (!lesson) return '<p class="empty">Открываю урок…</p>';
  return `
    <button class="back-link" type="button" data-action="go-lessons">← Все уроки</button>
    <p class="eyebrow">урок ${lesson.number} · ${esc(lesson.kicker)}</p>
    <h2>${esc(lesson.title)}</h2>
    <p class="lede">${esc(lesson.summary)}</p>
    <div class="prose">${lesson.sections.map(renderSection).join('')}</div>
    <h3>Слова урока</h3>
    <div class="vocab-grid">
      ${lesson.vocabWords.map((word) => `
        <div class="audio-row">
          <div class="hanzi small" style="font-size:28px">${esc(word.hanzi)}</div>
          <div><div>${pyHtml(word.pinyin)}</div><div class="meta">${esc(word.ru)}</div></div>
          <button class="icon-btn" type="button" data-speak-text="${esc(word.hanzi)}" aria-label="Прослушать"><svg viewBox="0 0 24 24"><path d="M4 10v4h3l4 3V7L7 10H4Z"/><path d="M16 9.5a3.5 3.5 0 0 1 0 5"/></svg></button>
        </div>`).join('')}
    </div>
    <h3>Фразы для сборки</h3>
    <div class="stack">
      ${lesson.sentences.map((sentence) => `<div class="callout"><strong>${esc(sentence.ru)}</strong><p>${esc(sentence.tiles.map((tile) => tile.zh).join(' '))} · ${esc(sentence.tiles.map((tile) => tile.py).join(' '))}</p></div>`).join('')}
    </div>
    <div class="stack" style="margin-top:16px">
      <button class="primary" type="button" data-action="start-lesson-quiz">${lesson.completed ? 'Пройти зачёт ещё раз' : (lesson.theoryDone ? 'Пройти зачёт' : 'Зачёт: мини-квиз урока')}</button>
      <button class="ghost" type="button" data-action="import-lesson">Добавить слова урока в повторение</button>
      <button class="ghost" type="button" data-action="builder-lesson">Собрать фразы этого урока</button>
    </div>
    <p class="empty" id="import-note"></p>`;
}

function renderFaq() {
  const mail = CONTACTS.email;
  const telegram = CONTACTS.telegram.replace(/^@/, '');
  return `
    <button class="back-link" type="button" data-action="go-profile">← К профилю</button>
    <p class="eyebrow">справка</p>
    <h2>Частые вопросы</h2>
    <p class="lede">Коротко о карточках, звуке и синхронизации. Если ответа нет, напишите Лаоше.</p>
    <div class="faq-list">
      ${FAQ.map((item) => `
        <details class="faq-item">
          <summary>${esc(item.q)}</summary>
          <p>${esc(item.a)}</p>
        </details>`).join('')}
    </div>
    <div class="contact-card">
      <p class="eyebrow">контакты и обратная связь</p>
      <h3>Напишите нам</h3>
      <p class="lede">Если ответа нет в справке, напишите на почту или в Telegram.</p>
      <div class="stack" style="margin-top:12px">
        <a class="primary" href="mailto:${esc(mail)}" style="display:grid;place-items:center;text-decoration:none">Написать на ${esc(mail)}</a>
        <a class="ghost" href="${esc(CONTACTS.telegramUrl)}" target="_blank" rel="noopener noreferrer" style="display:grid;place-items:center;text-decoration:none">Telegram @${esc(telegram)}</a>
      </div>
    </div>`;
}

function renderProfile() {
  const user = state.user || {};
  const stats = state.stats || {};
  const inTelegram = Boolean(tg?.initData);
  const theme = readTheme();
  return `
    <section class="greet">
      <img class="greet-avatar" src="/images/laosha-avatar.jpg" alt="Лаоша">
      <div>
        <p class="eyebrow">профиль</p>
        <h2>${esc(user.displayName || 'Лаоша')}</h2>
        <p class="lede">${user.isGuest && !user.email && !user.telegramId
          ? 'Гостевой прогресс хранится только на этом устройстве и в этом браузере. Войдите или создайте аккаунт, чтобы синхронизировать колоду.'
          : 'Вы вошли. Колода, заметки и повторения синхронизируются между устройствами.'}</p>
      </div>
    </section>
    <div class="settings-card">
      <h3>Настройки</h3>
      <button class="theme-btn" type="button" data-action="toggle-theme" aria-pressed="${theme === 'light' ? 'true' : 'false'}">
        <span>
          <strong>${theme === 'light' ? 'Светлая тема' : 'Ночная тема'}</strong>
          <span>Нажмите, чтобы включить ${theme === 'light' ? 'ночную' : 'светлую'}</span>
        </span>
        <i class="theme-knob" aria-hidden="true"><i></i></i>
      </button>
      <div class="stack" style="margin-top:10px">
        <button class="ghost" type="button" data-action="replay-tour">Пройти обучение снова</button>
        <button class="ghost" type="button" data-action="open-faq">Частые вопросы и контакты</button>
      </div>
    </div>
    <div class="share-card">
      <p class="eyebrow">поделиться</p>
      <h3>Поделиться приложением</h3>
      <p class="lede">Отправьте «Лаошу» другу — карточки, прописи пальцем и мини-игры бесплатно.</p>
      <div class="stack" style="margin-top:12px">
        <button class="primary" type="button" data-action="share-app">Поделиться приложением</button>
        <button class="ghost share-copy" type="button" data-action="copy-app-link">
          <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M6 16H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
          Скопировать ссылку
        </button>
      </div>
    </div>
    <div class="stats">
      <div class="stat"><b>${stats.cards || 0}</b><span>слов в колоде</span></div>
      <div class="stat"><b>${stats.due || 0}</b><span>к повторению</span></div>
      <div class="stat"><b>${stats.learned || 0}</b><span>уже закрепились</span></div>
      <div class="stat"><b>${stats.streak || 0}</b><span>${plural(stats.streak || 0, 'день', 'дня', 'дней')} подряд</span></div>
    </div>
    <div class="stack" style="margin-bottom:16px">
      <button class="ghost" type="button" data-action="open-words">Мои слова</button>
    </div>
    <section class="seals-shelf">
      <p class="eyebrow">полка Лаоши</p>
      <h3>Печати и чайные знаки</h3>
      <p class="lede">Красные печати открываются за настоящие шаги: урок, слова, прописи и спокойная серия дней. Чашек-оберегов сейчас: ${stats.streakFreezes || 0}.</p>
      <div class="seal-grid">
        ${(state.stats?.sealShelf || defaultSeals()).map((seal) => `
          <div class="seal ${seal.unlocked ? 'on' : ''}">
            <b>${esc(seal.glyph)}</b>
            <strong>${esc(seal.title)}</strong>
            <span>${esc(seal.hint)}</span>
          </div>`).join('')}
      </div>
    </section>
    <div class="callout">
      <strong>Telegram</strong>
      <p>${inTelegram ? `Вы в Telegram${user.telegramUsername ? ` как @${esc(user.telegramUsername)}` : ''}. Прогресс привязан к этому аккаунту.` : 'Откройте Лаошу из Telegram — вход произойдёт сам, без пароля.'}</p>
    </div>
    <h3>${user.email ? 'Почта подключена' : 'Вход по почте'}</h3>
    <p class="lede">${user.email ? `Сейчас вы вошли как ${esc(user.email)}. Откройте ту же ссылку в другом браузере и войдите снова.` : 'Сейчас вы в гостевом режиме: прогресс сохраняется только здесь. Создайте вход по почте, чтобы та же колода открылась в Safari и на компьютере.'}</p>
    <form id="auth-form" class="stack">
      <div class="field"><label for="email">Почта</label><input id="email" name="email" type="email" autocomplete="username" value="${esc(user.email || '')}" ${user.email ? 'readonly' : ''}></div>
      <div class="field"><label for="password">Пароль</label><input id="password" name="password" type="password" autocomplete="current-password" placeholder="не короче 6 символов"></div>
      <button class="primary" type="submit" data-auth="register">${user.email ? 'Почта уже сохранена' : 'Создать аккаунт'}</button>
      <button class="ghost" type="submit" data-auth="login">Войти</button>
    </form>
    ${user.isGuest ? '' : '<button class="danger" style="margin-top:12px" type="button" data-action="logout">Выйти</button>'}
    <p class="empty">Уроков пройдено: ${stats.lessonsCompleted || 0} из ${stats.lessonsTotal || 8}. Повторений сегодня: ${stats.reviewsToday || 0}.</p>`;
}

function defaultSeals() {
  return [
    { id: 'first-sip', title: 'Первый глоток', hint: 'Пройдите первый урок', glyph: '茶', unlocked: state.seals.includes('first-sip') },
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
        <p class="eyebrow">${quiz.review ? 'разбор ошибок' : 'зачёт урока'}</p>
        <h2>${quiz.score} из ${quiz.questions.length}</h2>
        <p class="lede">${quiz.review
          ? 'Это повтор только пропущенных вопросов. Чтобы закрыть урок, пройдите полный зачёт.'
          : (quiz.passed ? 'Урок засчитан. Слова уже можно повторять в колоде.' : 'Пока меньше 75%. Можно спокойно перечитать урок и пройти зачёт ещё раз.')}</p>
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

function renderErrors() {
  const items = state.errors;
  return `
    <button class="back-link" type="button" data-action="go-study">← На сегодня</button>
    <p class="eyebrow">работа над ошибками</p>
    <h2>${items.length ? `${items.length} ${plural(items.length, 'слово', 'слова', 'слов')}` : 'Очередь пуста'}</h2>
    <p class="lede">Сюда попадают промахи из квиза, прописей, сборки фраз и игр. Повторите слово и отметьте, что оно снова на месте.</p>
    <div class="stack" style="margin-top:14px">
      ${items.map((item) => `
        <div class="word error-row">
          <span class="hanzi-sm">${esc(item.hanzi)}</span>
          <strong>${esc(item.translation)}</strong>
          <em>${esc(item.pinyin)}</em>
          <button class="chip" type="button" data-speak-text="${esc(item.hanzi)}">Слушать</button>
          <button class="chip" type="button" data-resolve-error="${esc(item.hanzi)}">Получилось</button>
        </div>`).join('') || '<p class="empty">Сейчас ошибок нет.</p>'}
      ${items.length ? '<button class="primary" type="button" data-action="start-review">Повторить карточки</button>' : ''}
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
      || (nav === 'today' && ['today', 'study', 'review', 'quiz', 'builder', 'write', 'words', 'errors'].includes(state.view))
      || (nav === 'games' && ['catcher', 'lanterns', 'mahjong'].includes(state.view))
      || (nav === 'lessons' && ['lesson', 'lessonQuiz'].includes(state.view))
      || (nav === 'profile' && ['faq', 'words'].includes(state.view) && state.wordsFrom === 'profile');
    button.classList.toggle('on', active);
  });
  const map = {
    today: renderToday,
    study: renderStudy,
    review: renderReview,
    quiz: renderQuiz,
    builder: renderBuilder,
    write: () => renderHandwriting(state.write, { esc, pyHtml }),
    games: () => `${practiceScopeBar()}${renderGamesLobby()}`,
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
  };
  view.innerHTML = (map[state.view] || renderToday)();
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
        reportActivity('game', { score: state.game?.score || 0 });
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
        reportActivity('game', { score: state.lanterns?.score || 0 });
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
        reportActivity('game', { score: state.mahjong?.score || 0 });
        render();
      },
    });
  });
}

function startWrite(level) {
  const items = practiceItems(scopedCards(), state.dictionary, poolOptions()).slice(0, 16);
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

function openCatcher() {
  state.game = withMute(createCatcherSession(scopedCards(), state.dictionary, state.game?.promptMode || 'ru', poolOptions()));
  dismissPraise();
  state.view = 'catcher';
  render();
}

function openLanterns() {
  state.lanterns = withMute(createLanternSession(scopedCards(), state.dictionary, state.lanterns?.promptMode || 'ru', poolOptions()));
  dismissPraise();
  state.view = 'lanterns';
  render();
}

function openMahjong() {
  state.mahjong = withMute(createMahjongSession(scopedCards(), state.dictionary, state.mahjong?.matchMode || 'ru', poolOptions()));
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
    if (state.user?.email && mode === 'register') return;
    const email = form.email.value.trim();
    const password = form.password.value;
    try {
      const data = await api(mode === 'register' ? '/api/auth/register' : '/api/auth/login', {
        method: 'POST',
        body: { email, password },
      });
      saveToken(data.token);
      await refreshAll();
      toast(mode === 'register' ? 'Аккаунт создан. Колода сохранена.' : 'Вы вошли. Колода синхронизирована.');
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
    <div class="field"><label for="note-text">Ваш комментарий</label><textarea id="note-text">${esc(card.notes || '')}</textarea></div>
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

function wordSheet(card = null) {
  openSheet(card ? 'Слово' : 'Новое слово', `
    <p class="lede">${card ? 'Можно поправить иероглиф, пиньинь, перевод и примеры.' : 'Напишите пиньинь без тонов — Лаоша подскажет варианты. Например: ma, nihao, xie xie или ni3 hao3.'}</p>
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
        if (!card) state.cards = (await api('/api/cards')).cards;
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
        state.cards = state.cards.filter((item) => item.id !== card.id);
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
  const result = await speak(text, rate);
  button?.classList.remove('speaking');
  const hint = voiceHint(result);
  if (hint) toast(hint);
  else if (!result.ok) toast('Не удалось прочитать. Проверьте звук и попробуйте ещё раз.');
}

function startReview() {
  const queue = dueCards().slice(0, 20);
  state.review = { queue, flipped: false, reviewed: 0, goodStreak: 0, finishedPraised: false };
  state.combo = 0;
  dismissPraise();
  state.view = 'review';
  render();
  if (!queue.length) toast('Сейчас нет карточек к повторению');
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

async function rateCard(rating) {
  const session = state.review;
  const card = currentCard();
  if (!session || !card || !session.flipped) return;
  try {
    const data = await api(`/api/cards/${card.id}/review`, { method: 'POST', body: { rating } });
    replaceCard(data.card);
    state.stats = data.stats;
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
    b.result = 'Сначала соберите все плитки.';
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
  if (target.dataset.action === 'open-words') {
    state.wordsFrom = state.view === 'profile' ? 'profile' : 'today';
    state.view = 'words';
    render();
    return;
  }
  if (target.dataset.action === 'add-starter') {
    try {
      const data = await api('/api/cards/starter', { method: 'POST', body: {} });
      state.cards = data.cards;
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
        state.cards = data.cards;
        const listItem = state.lessons.find((item) => item.id === state.lesson.id);
        if (listItem && data.passed) listItem.completed = true;
        if (data.passed) {
          state.lesson.completed = true;
          praise('lesson');
          state.sentences = null;
        }
        quiz.nextLesson = state.lessons.find((item) => !item.completed) || null;
        await refreshAll();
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
  if (target.dataset.resolveError) {
    try {
      await api('/api/errors/resolve', { method: 'POST', body: { hanzi: target.dataset.resolveError } });
      state.errors = state.errors.filter((item) => item.hanzi !== target.dataset.resolveError);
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
  if (target.dataset.action === 'start-review') {
    startReview();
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
    openCatcher();
    return;
  }
  if (target.dataset.action === 'open-lanterns') {
    openLanterns();
    return;
  }
  if (target.dataset.action === 'open-mahjong') {
    openMahjong();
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
  if (target.dataset.action === 'toggle-theme') {
    state.theme = toggleTheme(tg);
    render();
    return;
  }
  if (target.dataset.action === 'replay-tour') {
    resetTourFlag();
    startTour({ force: true });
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
  if (target.dataset.edit) {
    const card = state.cards.find((item) => item.id === target.dataset.edit);
    if (card) wordSheet(card);
    return;
  }
  if (target.dataset.lesson) {
    try {
      const data = await api(`/api/lessons/${target.dataset.lesson}`);
      state.lesson = data.lesson;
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
      state.cards = data.cards;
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
    toast('Вы вышли. На этом устройстве снова гостевой режим.');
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
    openSheet('Серия дней', `<p class="lede">Сейчас серия: ${n} ${plural(n, 'день', 'дня', 'дней')}. Занимайтесь хотя бы коротко каждый день, чтобы она росла. Если пропустите один день, чашка-оберег может сохранить серию. Чашек сейчас: ${freezes}.</p>`);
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
      if (['today', 'study', 'words', 'games', 'lessons', 'profile', 'errors'].includes(state.view)) render();
    }).catch(() => {});
  }
});

function setupTelegram() {
  applyTheme(readTheme(), tg);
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
    if (shouldShowTour()) startTour();
  } catch (error) {
    view.innerHTML = `<p class="empty">Не удалось открыть Лаошу. ${esc(error.message)}</p>`;
  }
}

boot();
