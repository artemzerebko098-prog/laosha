const HAN = /\p{Script=Han}/u;

export const PRACTICE_SCOPES = [
  { id: 'studied', label: 'Изученные слова' },
  { id: 'lesson', label: 'Слова текущего урока' },
  { id: 'hard', label: 'Сложные слова' },
  { id: 'free', label: 'Все слова курса (свободная практика)' },
];

export function hanChars(text) {
  return [...String(text || '')].filter((ch) => HAN.test(ch));
}

export function studiedWordSet(cards = []) {
  const words = new Set();
  const chars = new Set();
  for (const card of cards) {
    const hanzi = String(card.hanzi || '').trim();
    if (!hanzi) continue;
    words.add(hanzi);
    for (const ch of hanChars(hanzi)) chars.add(ch);
  }
  return { words, chars };
}

export function tileIsStudied(tile, studied) {
  const zh = String(tile?.zh || tile?.hanzi || '').trim();
  if (!zh) return false;
  if (studied.words.has(zh)) return true;
  const chars = hanChars(zh);
  return chars.length > 0 && chars.every((ch) => studied.chars.has(ch));
}

export function sentenceIsStudied(sentence, cards = []) {
  const studied = studiedWordSet(cards);
  const tiles = sentence?.tiles || [];
  return tiles.length > 0 && tiles.every((tile) => tileIsStudied(tile, studied));
}

export function filterSentencesByCards(sentences = [], cards = []) {
  return sentences.filter((sentence) => sentenceIsStudied(sentence, cards));
}

export function isDueCard(card, now = Date.now()) {
  return new Date(card?.dueAt || card?.due_at || 0).getTime() <= now;
}

export function isHardCard(card, now = Date.now()) {
  if (!card) return false;
  if (Number(card.lapses) > 0) return true;
  if (Number(card.repetitions) === 0) return true;
  return isDueCard(card, now);
}

export function cardsForScope(cards = [], dictionary = [], {
  scope = 'studied',
  lessonVocab = [],
  now = Date.now(),
} = {}) {
  if (scope === 'free') {
    const source = dictionary.length ? dictionary : cards;
    return source.map((entry) => ({
      hanzi: entry.hanzi,
      pinyin: entry.pinyin,
      translation: entry.translation || entry.ru,
      dictId: entry.id || entry.dictId || null,
      repetitions: entry.repetitions,
      lapses: entry.lapses,
      dueAt: entry.dueAt,
    })).filter((entry) => entry.hanzi && entry.translation);
  }
  if (scope === 'lesson') {
    const ids = new Set(lessonVocab);
    const fromCards = cards.filter((card) => ids.has(card.dictId) || ids.has(card.dict_id));
    if (fromCards.length) return fromCards;
    return dictionary.filter((word) => ids.has(word.id)).map((word) => ({
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      translation: word.ru,
      dictId: word.id,
    }));
  }
  if (scope === 'hard') {
    return cards.filter((card) => isHardCard(card, now));
  }
  return [...cards];
}

export function isMasteredWord(card) {
  return Number(card?.repetitions) >= 2 || Number(card?.intervalDays ?? card?.interval_days) >= 6;
}

export function wordStatus(card) {
  if (!card) return 'new';
  if (isMasteredWord(card)) return 'mastered';
  if (Number(card.repetitions) >= 1) return 'reinforcing';
  return 'learning';
}

export function knowledgeProgress(cards = [], now = Date.now(), { courseNew = 0 } = {}) {
  const due = cards.filter((card) => isDueCard(card, now)).length;
  const mastered = cards.filter((card) => isMasteredWord(card)).length;
  const learning = cards.filter((card) => wordStatus(card) === 'learning').length;
  const reinforcing = cards.filter((card) => wordStatus(card) === 'reinforcing').length;
  return {
    total: cards.length,
    new: Math.max(0, Number(courseNew) || 0),
    learning,
    reinforcing,
    mastered,
    due,
  };
}

export function lessonState(progress = {}) {
  if (progress.completed) {
    const total = Number(progress.quizTotal ?? progress.quiz_total) || 0;
    const score = Number(progress.quizScore ?? progress.quiz_score) || 0;
    if (total > 0 && score < total) return 'quiz_failed_with_errors';
    return 'completed';
  }
  if (progress.theoryDone || progress.theory_done) return 'theory_done';
  if (progress.opened) return 'in_progress';
  if (Number(progress.quizTotal ?? progress.quiz_total) > 0) return 'quiz_failed_with_errors';
  return 'not_started';
}

export function lessonButtonLabel(lesson, progress = {}) {
  const number = lesson?.number || '';
  const state = lessonState({ ...progress, completed: progress.completed || lesson?.completed });
  if (state === 'not_started') return `Начать урок ${number}`;
  if (state === 'in_progress') return `Продолжить урок ${number}`;
  if (state === 'theory_done') return 'Пройти зачёт';
  if (state === 'quiz_failed_with_errors') {
    return progress.completed || lesson?.completed ? 'Разобрать ошибки' : 'Повторить урок';
  }
  return 'Повторить урок';
}

export function todayPrimaryAction({
  lessons = [],
  cards = [],
  daily = {},
} = {}) {
  const completedCount = lessons.filter((lesson) => lesson.completed).length;
  const next = lessons.find((lesson) => !lesson.completed) || null;
  const lesson1 = lessons.find((lesson) => lesson.number === 1);
  const lesson1Cards = cards.filter((card) => {
    if (!lesson1) return false;
    return Number(card.repetitions) === 0;
  });
  const unpracticedNew = cards.filter((card) => Number(card.repetitions) === 0);
  const shouldConsolidate = Boolean(
    lesson1?.completed
    && next
    && next.number === 2
    && !next.opened
    && unpracticedNew.length > 0
    && (daily.cards || 0) === 0,
  );
  if (shouldConsolidate) {
    return {
      kind: 'consolidate',
      lesson: next,
      wordCount: unpracticedNew.length || lesson1Cards.length,
      primaryLabel: `Закрепить ${unpracticedNew.length} ${unpracticedNew.length === 1 ? 'слово' : unpracticedNew.length < 5 ? 'слова' : 'слов'} из урока 1`,
      secondaryLabel: lessonButtonLabel(next, next),
    };
  }
  if (!completedCount && next) {
    return {
      kind: 'lesson',
      lesson: next,
      primaryLabel: lessonButtonLabel(next, next),
    };
  }
  if (next) {
    return {
      kind: 'lesson',
      lesson: next,
      primaryLabel: lessonButtonLabel(next, next),
    };
  }
  const last = lessons[lessons.length - 1] || null;
  return {
    kind: 'review-course',
    lesson: last,
    primaryLabel: last ? `Повторить урок ${last.number}` : 'Повторить урок',
  };
}

export function emptyPracticeCopy(scope = 'studied') {
  if (scope === 'free') {
    return 'В свободной практике пока не нашлось подходящих слов. Попробуй другой режим.';
  }
  return 'Добавь свои слова или пройди урок 1 — слова попадут в колоду после зачёта. Можно также включить свободную практику со словами всего курса.';
}

/** Пустое состояние игры, когда слов меньше четырёх: оба пути — свои слова и урок 1. */
export function emptyGameCopy(scope = 'studied') {
  if (scope === 'free') return 'Для игры нужно хотя бы 4 слова. Добавь свои слова, а потом возвращайся.';
  return 'Для игры нужно хотя бы 4 слова. Добавь свои слова или пройди урок 1 — или включи свободную практику.';
}

export const QUIZ_PROMPTS = {
  'hanzi-ru': 'Выбери правильный перевод',
  'ru-hanzi': 'Выбери подходящее слово',
  'hanzi-py': 'Выбери правильный пиньинь',
};

/**
 * Итог тренировки карточек.
 * stoppedEarly — нажали «Завершить и сохранить», пока в очереди ещё были карточки.
 */
export function reviewSummary({ reviewed = 0, stoppedEarly = false, remaining = 0, mode = 'review' } = {}) {
  const left = Math.max(0, Number(remaining) || 0);
  const done = Math.max(0, Number(reviewed) || 0);
  if (stoppedEarly && left > 0) {
    return {
      kind: 'stopped',
      eyebrow: 'тренировка остановлена',
      title: `Тренировка остановлена · осталось ${left}`,
      text: done
        ? `Повторено ${done}. Оценки сохранены, остальные карточки подождут.`
        : 'Оценки пока не ставились — карточки остались в очереди.',
      primary: 'continue',
    };
  }
  if (done > 0) {
    return {
      kind: 'done',
      eyebrow: 'сессия закончена',
      title: mode === 'flashcards' ? 'Карточки пройдены' : 'Всё на сегодня повторено',
      text: `Повторено ${done}. Следующий срок уже записан.`,
      primary: 'back',
    };
  }
  return {
    kind: 'empty',
    eyebrow: 'повторение',
    title: 'Пока нечего повторять',
    text: 'Сейчас нет карточек к повторению.',
    primary: 'back',
  };
}

/** Текст пустого списка словаря: поиск/фильтр без совпадений или словарь пуст совсем. */
export function emptyDictionaryState({ query = '', filter = 'all', totalCards = 0, customCards = 0 } = {}) {
  const q = String(query || '').trim();
  if (q) return { kind: 'search', text: 'По этому запросу ничего не найдено', clear: true, add: true };
  if (filter === 'new') return { kind: 'filter', text: 'Все слова курса из открытых уроков уже в словаре', clear: false, add: false };
  if (totalCards <= 0) return { kind: 'empty', text: 'Пока нет слов — добавь первое', clear: false, add: true };
  if (filter === 'custom' && customCards <= 0) return { kind: 'filter', text: 'Своих слов пока нет — добавь первое', clear: false, add: true };
  if (filter && filter !== 'all') return { kind: 'filter', text: 'В этом разделе пока пусто', clear: true, add: false };
  return { kind: 'empty', text: 'Пока нет слов — добавь первое', clear: false, add: true };
}

/** Свободная тренировка карточек: вся колода целиком в перемешанном порядке (без искусственного лимита). */
export function buildFlashcardQueue(cards = [], rng = Math.random) {
  const arr = Array.isArray(cards) ? [...cards] : [];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
