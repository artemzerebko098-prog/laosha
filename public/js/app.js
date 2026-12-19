import { numberedToMarked, plainPinyin, suggestWords, toneOfSyllable } from '/shared/pinyin.js';
import { previewLabels } from '/shared/srs.js';
import { primeVoices, speak, voiceHint } from './audio.js';
import { bindPraise, dismissPraise, praise } from './mascot.js';
import { CONTACTS } from './config.js';
import { copyAppLink, scoreShareText, shareApp } from './share.js';
import { applyTheme, readTheme, toggleTheme } from './theme.js';
import { closeTour, resetTourFlag, shouldShowTour, startTour } from './tour.js';
import {
  mountHandwriting, practiceItems, renderHandwriting, unmountHandwriting,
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
  view: 'study',
  lesson: null,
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
};

const SUB = {
  study: 'иероглифы без спешки',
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
  profile: 'синхронизация',
  faq: 'вопросы и контакты',
};

const FAQ = [
  {
    q: 'Как работает интервальное повторение?',
    a: 'После карточки вы ставите оценку. «Снова» вернёт слово примерно через 10 минут. «Хорошо» и «Легко» отодвигают повтор на дни и недели. Чем спокойнее вспоминается слово, тем реже оно появляется.',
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
    a: 'Да. Во вкладке «Учить» откройте «Мои слова», нажмите «Добавить» и наберите ma, nihao или ni3 hao3. Лаоша предложит варианты из словаря, а цифры тонов превратит в знаки вроде nǐ hǎo.',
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

async function api(path, options = {}) {
  const res = await fetch(path, {
    method: options.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(state.token ? { Authorization: `Bearer ${state.token}` } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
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
  const [me, cards, lessons, dictionary] = await Promise.all([
    api('/api/me'),
    api('/api/cards'),
    api('/api/lessons'),
    api('/api/dictionary'),
  ]);
  state.user = me.user;
  state.stats = me.stats;
  state.verification = me.telegramVerification;
  state.cards = cards.cards;
  state.lessons = lessons.lessons;
  state.dictionary = dictionary.words;
  if (me.user.prefs?.front) state.front = me.user.prefs.front;
  updateBadge();
}

function updateBadge() {
  const badge = document.getElementById('due-badge');
  const n = dueCards().length;
  badge.hidden = n === 0;
  badge.textContent = n > 99 ? '99+' : String(n);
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

function studyPills() {
  return `
    <div class="segment" role="tablist" aria-label="Раздел учёбы">
      <button type="button" data-study-pane="practice" class="${state.studyPane === 'practice' ? 'on' : ''}">Практика</button>
      <button type="button" data-study-pane="words" class="${state.studyPane === 'words' ? 'on' : ''}">Мои слова</button>
    </div>`;
}

function renderStudyPractice() {
  const due = dueCards().length;
  const total = state.cards.length;
  return `
    <section class="hello">
      <img class="hero-avatar" src="/images/laosha-avatar.jpg" alt="Лаоша">
      <div>
        <p class="eyebrow">${esc(greeting())}</p>
        <h2>${due ? `${due} ${plural(due, 'карточка', 'карточки', 'карточек')} к повторению` : 'На сегодня всё'}</h2>
        <p>${due ? 'Лаоша уже разложил колоду. Можно начать сразу.' : 'Новых повторений нет. Можно пройти квиз, собрать фразу, прописи или открыть свои слова.'}</p>
      </div>
    </section>
    ${frontToggle()}
    <button class="primary" type="button" data-action="start-review" ${due ? '' : 'disabled'}>${due ? 'Начать повторение' : 'Повторять пока нечего'}</button>
    <div class="modes">
      <button class="mode" type="button" data-action="start-review">
        <strong>Карточки</strong>
        <span>Переворот, оценка и интервальное повторение. В колоде ${total} ${plural(total, 'слово', 'слова', 'слов')}.</span>
      </button>
      <button class="mode" type="button" data-action="start-quiz">
        <strong>Быстрый квиз</strong>
        <span>Десять вопросов: иероглиф, перевод и пиньинь.</span>
      </button>
      <button class="mode" type="button" data-action="start-builder">
        <strong>Сборка предложений</strong>
        <span>Соберите китайскую фразу из плиток в правильном порядке.</span>
      </button>
      <button class="mode" type="button" data-action="start-write">
        <strong>Прописи</strong>
        <span>Пишите иероглиф пальцем по сетке и настоящему порядку черт.</span>
      </button>
    </div>`;
}

function renderStudy() {
  return `${studyPills()}${state.studyPane === 'words' ? renderWords() : renderStudyPractice()}`;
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
      <button class="back-link" type="button" data-action="go-study">← К учёбе</button>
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
    <button class="back-link" type="button" data-action="go-study">← К учёбе</button>
    <div class="progress-line"><i style="width:${Math.round((done / Math.max(total, 1)) * 100)}%"></i></div>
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
  if (quiz.done) {
    const pct = Math.round((quiz.score / quiz.questions.length) * 100);
    return `
      <button class="back-link" type="button" data-action="go-study">← К учёбе</button>
      <div class="summary">
        <p class="eyebrow">квиз закончен</p>
        <h2>${quiz.score} из ${quiz.questions.length}</h2>
        <p class="lede">${pct >= 70 ? 'Хороший результат. Ошибки можно спокойно повторить карточками.' : 'Ничего страшного. Сложные слова лучше вернуть в карточки.'}</p>
      </div>
      <div class="stack" style="margin-top:16px">
        ${quiz.misses.map((item) => `<div class="word"><span class="hanzi-sm">${esc(item.hanzi)}</span><strong>${esc(item.translation)}</strong><em>${esc(item.pinyin)}</em></div>`).join('') || '<p class="empty">Ошибок нет.</p>'}
        <button class="primary" type="button" data-action="start-quiz">Ещё один квиз</button>
      </div>`;
  }
  const question = quiz.questions[quiz.index];
  const labels = {
    'hanzi-ru': 'Что значит этот иероглиф?',
    'ru-hanzi': 'Какой иероглиф подходит к переводу?',
    'hanzi-py': 'Какой пиньинь у этого иероглифа?',
  };
  return `
    <button class="back-link" type="button" data-action="go-study">← К учёбе</button>
    <div class="progress-line"><i style="width:${Math.round((quiz.index / quiz.questions.length) * 100)}%"></i></div>
    <p class="meta">${quiz.index + 1} из ${quiz.questions.length}</p>
    <p class="eyebrow" style="text-align:center;margin-top:12px">${labels[question.type]}</p>
    ${quizPrompt(question)}
    <div class="stack">
      ${question.options.map((option) => {
        let cls = 'option';
        if (quiz.picked != null) {
          if (option === question.correct) cls += ' correct';
          else if (option === quiz.picked) cls += ' wrong';
        }
        return `<button class="${cls}" type="button" data-option="${esc(option)}" ${quiz.picked != null ? 'disabled' : ''}>${esc(option)}</button>`;
      }).join('')}
    </div>
    ${quiz.picked != null ? `<button class="primary" style="margin-top:14px" type="button" data-action="quiz-next">${quiz.index + 1 === quiz.questions.length ? 'Итог' : 'Дальше'}</button>` : ''}`;
}

function renderBuilder() {
  const b = state.builder;
  if (!b) return '<p class="empty">Собираю фразы…</p>';
  const lessons = state.sentences?.lessons || [];
  return `
    <button class="back-link" type="button" data-action="go-study">← К учёбе</button>
    <p class="eyebrow">сборка предложений</p>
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
  return `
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
  return `
    <section class="greet">
      <img class="greet-avatar" src="/images/laosha-avatar.jpg" alt="Лаоша">
      <div>
        <p class="eyebrow">уроки</p>
        <h2>Короткие шаги</h2>
        <p class="lede">Сначала смысл, потом шпаргалка, потом слова в повторение. Пройдено ${done} из ${state.lessons.length}.</p>
      </div>
    </section>
    <div class="stack">
      ${state.lessons.map((lesson) => `
        <button class="lesson ${lesson.completed ? 'done' : ''}" type="button" data-lesson="${esc(lesson.id)}">
          <span class="num">${lesson.completed ? '✓' : lesson.number}</span>
          <span class="lesson-body">
            <span class="meta">${esc(lesson.kicker)} · ${lesson.minutes} мин</span>
            <strong style="display:block;margin:4px 0">${esc(lesson.title)}</strong>
            <span class="meta">${esc(lesson.summary)}</span>
          </span>
        </button>`).join('')}
    </div>`;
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
      <button class="primary" type="button" data-action="import-lesson">Добавить слова урока в повторение</button>
      <button class="ghost" type="button" data-action="toggle-lesson">${lesson.completed ? 'Снять отметку «пройден»' : 'Отметить урок пройденным'}</button>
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
      <p class="lede">Почта и Telegram задаются в одном месте в настройках приложения. Сейчас это учебные адреса-заглушки.</p>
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
        <p class="lede">Колода, заметки и повторения хранятся на сервере и открываются с другого устройства.</p>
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
    <div class="callout">
      <strong>Telegram</strong>
      <p>${inTelegram ? `Вы в Telegram${user.telegramUsername ? ` как @${esc(user.telegramUsername)}` : ''}. Прогресс привязан к этому аккаунту.` : 'Откройте Лаошу из Telegram — вход произойдёт сам, без пароля.'}</p>
      <p class="meta">${state.verification === 'on' ? 'Подпись Telegram проверяется на сервере.' : 'Проверка подписи включится, когда на сервере будет задан TELEGRAM_BOT_TOKEN.'}</p>
    </div>
    <h3>${user.email ? 'Почта подключена' : 'Вход по почте'}</h3>
    <p class="lede">${user.email ? `Сейчас вы вошли как ${esc(user.email)}. Откройте ту же ссылку в другом браузере и войдите снова.` : 'Создайте вход по почте, чтобы та же колода открылась в Safari и на компьютере. Гостевой прогресс этого устройства перенесётся.'}</p>
    <form id="auth-form" class="stack">
      <div class="field"><label for="email">Почта</label><input id="email" name="email" type="email" autocomplete="username" value="${esc(user.email || '')}" ${user.email ? 'readonly' : ''}></div>
      <div class="field"><label for="password">Пароль</label><input id="password" name="password" type="password" autocomplete="current-password" placeholder="не короче 6 символов"></div>
      <button class="primary" type="submit" data-auth="register">${user.email ? 'Почта уже сохранена' : 'Создать аккаунт'}</button>
      <button class="ghost" type="submit" data-auth="login">Войти</button>
    </form>
    ${user.isGuest ? '' : '<button class="danger" style="margin-top:12px" type="button" data-action="logout">Выйти</button>'}
    <p class="empty">Уроков пройдено: ${stats.lessonsCompleted || 0} из ${stats.lessonsTotal || 8}. Повторений сегодня: ${stats.reviewsToday || 0}.</p>`;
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
  document.getElementById('brand-sub').textContent = SUB[state.view] || SUB.study;
  document.querySelectorAll('[data-nav]').forEach((button) => {
    const nav = button.getAttribute('data-nav');
    const active = nav === state.view
      || (nav === 'study' && ['review', 'quiz', 'builder', 'write', 'words'].includes(state.view))
      || (nav === 'games' && ['catcher', 'lanterns', 'mahjong'].includes(state.view))
      || (nav === 'lessons' && state.view === 'lesson')
      || (nav === 'profile' && state.view === 'faq');
    button.classList.toggle('on', active);
  });
  const map = {
    study: renderStudy,
    review: renderReview,
    quiz: renderQuiz,
    builder: renderBuilder,
    write: () => renderHandwriting(state.write, { esc, pyHtml }),
    games: renderGamesLobby,
    catcher: () => renderCatcher(state.game, { esc, pyHtml }),
    lanterns: () => renderLanterns(state.lanterns, { esc, pyHtml }),
    mahjong: () => renderMahjong(state.mahjong, { esc, pyHtml }),
    words: renderWords,
    lessons: renderLessons,
    lesson: renderLesson,
    profile: renderProfile,
    faq: renderFaq,
  };
  view.innerHTML = (map[state.view] || renderStudy)();
  updateBadge();
  if (state.view === 'words' || (state.view === 'study' && state.studyPane === 'words')) bindWords();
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
      onHud: () => {
        if (!refreshCatcherHud(state.game, { esc, pyHtml })) render();
      },
      onOver: () => render(),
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
      onHud: () => {
        if (!refreshLanternHud(state.lanterns, { esc, pyHtml })) render();
      },
      onOver: () => render(),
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
      onHud: () => {
        if (!refreshMahjongHud(state.mahjong, { esc, pyHtml })) render();
      },
      onOver: () => render(),
    });
  });
}

function startWrite() {
  const items = practiceItems(state.cards, state.dictionary).slice(0, 16);
  state.write = {
    items,
    index: 0,
    charIndex: 0,
    level: state.write?.level || 'easy',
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
  state.game = withMute(createCatcherSession(state.cards, state.dictionary, state.game?.promptMode || 'ru'));
  dismissPraise();
  state.view = 'catcher';
  render();
}

function openLanterns() {
  state.lanterns = withMute(createLanternSession(state.cards, state.dictionary, state.lanterns?.promptMode || 'ru'));
  dismissPraise();
  state.view = 'lanterns';
  render();
}

function openMahjong() {
  state.mahjong = withMute(createMahjongSession(state.cards, state.dictionary, state.mahjong?.matchMode || 'ru'));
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
}

function openSheet(title, body, bind) {
  sheetRoot.hidden = false;
  sheetRoot.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <div class="handle"></div>
      <h3>${esc(title)}</h3>
      ${body}
    </div>`;
  sheetRoot.onclick = (event) => {
    if (event.target === sheetRoot) closeSheet();
  };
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
  if (state.cards.length >= 4) {
    return state.cards.map((card) => ({
      hanzi: card.hanzi,
      pinyin: card.pinyin,
      translation: card.translation,
    }));
  }
  return state.dictionary.slice(0, 40).map((word) => ({
    hanzi: word.hanzi,
    pinyin: word.pinyin,
    translation: word.ru,
  }));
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
    questions.push({ type, card, correct, options: shuffle(options) });
  }
  return questions;
}

function startQuiz() {
  const questions = buildQuiz();
  if (questions.length < 4) {
    toast('Для квиза нужно хотя бы несколько слов');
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
  if (lessonId && lessonId !== 'open') {
    return data.lessons.find((lesson) => lesson.id === lessonId)?.sentences || [];
  }
  const openThrough = data.openThrough || 1;
  return data.lessons
    .filter((lesson) => lesson.number <= openThrough + 1 || data.completed.includes(lesson.id))
    .flatMap((lesson) => lesson.sentences);
}

function dealSentence(lessonId, previousId) {
  const list = availableSentences(lessonId);
  const choices = list.filter((item) => item.id !== previousId);
  const sentence = (choices.length ? choices : list)[Math.floor(Math.random() * (choices.length || list.length))] || null;
  if (!sentence) return null;
  const tiles = sentence.tiles.map((tile, index) => ({ ...tile, uid: `${sentence.id}-${index}` }));
  let pool = shuffle(tiles);
  if (tiles.length > 1 && pool.map((tile) => tile.zh).join('') === sentence.zh) pool = shuffle(tiles);
  return {
    lessonId: lessonId || 'open',
    sentence,
    pool,
    placed: [],
    hint: state.builder?.hint || false,
    result: '',
    ok: false,
  };
}

async function startBuilder(lessonId = 'open') {
  if (!state.sentences) state.sentences = await api('/api/sentences');
  state.builder = dealSentence(lessonId);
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
    } else if (rating === 'good' || rating === 'easy') {
      session.goodStreak += 1;
    } else {
      session.goodStreak = 0;
    }
    haptic(rating === 'again' ? 'warning' : 'light');
    let praised = false;
    if (session.goodStreak >= 3 && session.goodStreak % 3 === 0) {
      praise('streak');
      praised = true;
    }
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
  const correct = option === question.correct;
  if (correct) {
    quiz.score += 1;
    quiz.streak += 1;
    haptic('success');
  } else {
    quiz.streak = 0;
    quiz.misses.push(question.card);
    haptic('error');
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
  const answer = b.placed.map((tile) => tile.zh).join('');
  if (answer === b.sentence.zh) {
    b.ok = true;
    b.result = b.sentence.explain;
    haptic('success');
    praise('sentence');
    play(b.sentence.zh, 1);
  } else {
    b.ok = false;
    b.result = 'Порядок пока другой. Можно поправить плитки и проверить ещё раз.';
    haptic('error');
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
    state.view = 'study';
    render();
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
    state.view = 'study';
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
  if (target.dataset.action === 'toggle-lesson' && state.lesson) {
    try {
      const completed = !state.lesson.completed;
      const data = await api(`/api/lessons/${state.lesson.id}/complete`, { method: 'POST', body: { completed } });
      state.lesson.completed = data.completed;
      state.stats = data.stats;
      const listItem = state.lessons.find((item) => item.id === state.lesson.id);
      if (listItem) listItem.completed = data.completed;
      state.sentences = null;
      if (data.completed) praise('lesson');
      render();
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
  const button = event.target.closest('[data-action="share-app"]');
  if (!button) return;
  shareApp();
});

document.querySelector('.tabbar').addEventListener('click', (event) => {
  const button = event.target.closest('[data-nav]');
  if (!button) return;
  closeSheet();
  closeTour();
  dismissPraise();
  leavePractice();
  const nav = button.getAttribute('data-nav');
  if (nav === 'study') state.studyPane = state.studyPane || 'practice';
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
      if (['study', 'words', 'games', 'lessons', 'profile'].includes(state.view)) render();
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
