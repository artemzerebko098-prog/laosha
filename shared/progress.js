export const TEA_GOALS = {
  cards: 5,
  writes: 2,
  mini: 1,
};

export const SEALS = [
  { id: 'first-sip', title: 'Первый глоток', hint: 'Пройдите первый урок', glyph: '茶' },
  { id: 'tone-master', title: 'Мастер тонов', hint: 'Зачёт по уроку 1', glyph: '声' },
  { id: 'chars-25', title: 'Первые 25 иероглифов', hint: '25 знаков в колоде', glyph: '字' },
  { id: 'words-50', title: 'Первые 50 слов', hint: '50 слов в колоде', glyph: '词' },
  { id: 'calligrapher', title: 'Каллиграф', hint: '10 прописей по памяти', glyph: '书' },
  { id: 'days-5', title: '5 дней с Лаошей', hint: 'Пять дней подряд', glyph: '日' },
  { id: 'perfect-quiz', title: 'Без ошибок', hint: 'Идеальный квиз', glyph: '满' },
];

export const CHALLENGES = [
  { id: 'sentences-3', title: 'Собери 3 фразы без ошибки', kind: 'sentenceClean', goal: 3 },
  { id: 'memory-2', title: 'Напиши 2 знака по памяти', kind: 'memoryWrites', goal: 2 },
  { id: 'quiz-5', title: 'Пройди квиз на 5/5', kind: 'quizPerfect', goal: 5 },
  { id: 'game-100', title: 'Набери 100 очков в игре', kind: 'gameScore', goal: 100 },
];

export function emptyDaily() {
  return {
    cards: 0,
    writes: 0,
    memoryWrites: 0,
    quizzes: 0,
    quizBest: 0,
    quizPerfect: 0,
    sentences: 0,
    sentenceClean: 0,
    lessons: 0,
    games: 0,
    gameScore: 0,
    challengeDone: 0,
    teaPraised: 0,
  };
}

export function teaSteps(daily = emptyDaily()) {
  // Мини-раунд — отдельная практика дня: быстрый квиз, сборка фраз или игра.
  // Зачёт урока сюда не входит: он двигает прогресс курса, а не этот счётчик.
  const mini = (daily.quizzes || 0) + (daily.games || 0) + (daily.sentences || 0);
  return {
    cards: Math.min(TEA_GOALS.cards, daily.cards || 0),
    writes: Math.min(TEA_GOALS.writes, daily.writes || 0),
    mini: Math.min(TEA_GOALS.mini, mini),
    cardsGoal: TEA_GOALS.cards,
    writesGoal: TEA_GOALS.writes,
    miniGoal: TEA_GOALS.mini,
    filled: [
      (daily.cards || 0) >= TEA_GOALS.cards,
      (daily.writes || 0) >= TEA_GOALS.writes,
      mini >= TEA_GOALS.mini,
    ].filter(Boolean).length,
  };
}

export function dailyPlan(daily = emptyDaily(), challenge = null) {
  const tea = teaSteps(daily);
  const rows = [
    {
      id: 'cards',
      action: 'start-review',
      title: 'Карточки',
      detail: `${tea.cards}/${tea.cardsGoal}`,
      done: tea.cards >= tea.cardsGoal,
      hint: 'Повторите слова из колоды.',
    },
    {
      id: 'writes',
      action: 'start-write',
      title: 'Прописи',
      detail: `${tea.writes}/${tea.writesGoal}`,
      done: tea.writes >= tea.writesGoal,
      hint: 'Напишите знаки пальцем.',
    },
    {
      id: 'mini',
      action: 'start-quiz',
      title: 'Мини-практика',
      detail: `${tea.mini}/${tea.miniGoal}`,
      done: tea.mini >= tea.miniGoal,
      hint: 'Быстрый квиз, сборка фраз или игра. Зачёт урока этот пункт не закрывает.',
    },
  ];
  if (challenge) {
    rows.push({
      id: 'challenge',
      action: challengeAction(challenge.kind),
      title: 'Вызов дня',
      detail: challenge.done ? 'Готово' : `${challenge.current || 0}/${challenge.goal}`,
      done: Boolean(challenge.done),
      hint: challengeHint(challenge),
    });
  }
  return { tea, rows };
}

export function challengeAction(kind) {
  if (kind === 'sentenceClean') return 'start-builder';
  if (kind === 'memoryWrites') return 'start-write-memory';
  if (kind === 'quizPerfect') return 'start-quiz';
  if (kind === 'gameScore') return 'go-games';
  return 'start-quiz';
}

export function challengeHint(challenge) {
  if (!challenge) return '';
  if (challenge.kind === 'sentenceClean') return 'Счётчик растёт, когда фраза собрана без ошибки.';
  if (challenge.kind === 'memoryWrites') return 'Счётчик растёт после прописи по памяти.';
  if (challenge.kind === 'quizPerfect') return 'Нужен быстрый квиз без ошибок. Зачёт урока этот вызов не закрывает.';
  if (challenge.kind === 'gameScore') return 'Счётчик — лучший результат в любой мини-игре за сегодня.';
  return challenge.title || '';
}

export function challengeForDate(localDate) {
  const stamp = String(localDate || '2026-01-01');
  let hash = 0;
  for (const ch of stamp) hash = (hash * 33 + ch.charCodeAt(0)) >>> 0;
  return CHALLENGES[hash % CHALLENGES.length];
}

export function challengeProgress(challenge, daily = emptyDaily()) {
  if (!challenge) return { current: 0, goal: 1, done: false };
  const map = {
    sentenceClean: daily.sentenceClean || 0,
    memoryWrites: daily.memoryWrites || 0,
    quizPerfect: daily.quizPerfect || 0,
    gameScore: daily.gameScore || 0,
  };
  const current = map[challenge.kind] || 0;
  return {
    current,
    goal: challenge.goal,
    done: current >= challenge.goal || Boolean(daily.challengeDone),
  };
}

export function quizPassed(score, total) {
  const n = Number(total) || 0;
  const s = Number(score) || 0;
  if (n <= 0) return false;
  return s / n >= 0.75;
}

export function uniqueHanziCount(cards = []) {
  const seen = new Set();
  for (const card of cards) {
    for (const ch of String(card.hanzi || '')) {
      if (/\p{Script=Han}/u.test(ch)) seen.add(ch);
    }
  }
  return seen.size;
}

export function evaluateSeals({
  lessonsCompleted = 0,
  lesson1Passed = false,
  cards = [],
  memoryWrites = 0,
  streak = 0,
  perfectQuiz = false,
} = {}) {
  const unlocked = [];
  if (lessonsCompleted >= 1) unlocked.push('first-sip');
  if (lesson1Passed) unlocked.push('tone-master');
  if (uniqueHanziCount(cards) >= 25) unlocked.push('chars-25');
  if (cards.length >= 50) unlocked.push('words-50');
  if (memoryWrites >= 10) unlocked.push('calligrapher');
  if (streak >= 5) unlocked.push('days-5');
  if (perfectQuiz) unlocked.push('perfect-quiz');
  return unlocked;
}
