import { isHardCard } from './study.js';

export const GAME_SOURCES = [
  { id: 'studied', label: 'Все изученные слова' },
  { id: 'hsk1', label: 'HSK 1 · С нуля' },
  { id: 'hsk2', label: 'HSK 2 · Базовый' },
  { id: 'last', label: 'Слова последнего урока' },
  { id: 'hard', label: 'Сложные слова' },
  { id: 'favorites', label: 'Избранное' },
  { id: 'theme-food', label: 'Тема: еда' },
  { id: 'theme-travel', label: 'Тема: дорога' },
  { id: 'course', label: 'Все слова курса' },
];

const THEME_IDS = {
  'theme-food': ['chi', 'he', 'shui', 'cha', 'mifan', 'xihuan', 'xiang', 'yao', 'cai', 'pingguo', 'shuiguo', 'haochi', 'kafei', 'niunai', 'mian', 'jidan', 'yu', 'xigua', 'yangrou'],
  'theme-travel': ['piao', 'gongjiaoche', 'huochezhan', 'jichang', 'binguan', 'chu-out', 'jin-enter', 'cong', 'dao', 'li-away', 'wang', 'lu', 'zuobian', 'youbian', 'pangbian', 'zou', 'yuan', 'jin', 'chuzuche', 'feiji'],
};

export const GAME_MODES = [
  { id: 'calm', label: 'Спокойный', speed: 0.72, hearts: 4, duration: 90 },
  { id: 'normal', label: 'Обычный', speed: 1, hearts: 3, duration: 60 },
  { id: 'timed', label: 'На время', speed: 1.28, hearts: 3, duration: 45 },
];

export function gameModeById(id) {
  return GAME_MODES.find((item) => item.id === id) || GAME_MODES[1];
}

export function lastCompletedLesson(lessons = []) {
  const done = [...lessons].filter((lesson) => lesson.completed);
  return done[0] || lessons.find((lesson) => lesson.number === 1) || null;
}

export function cardsForGameSource(cards = [], dictionary = [], {
  source = 'studied',
  lessons = [],
  now = Date.now(),
  hskLevel = 1,
} = {}) {
  const dictById = new Map((dictionary || []).map((word) => [word.id, word]));
  const withLevel = (card) => {
    const word = dictById.get(card.dictId || card.dict_id);
    return Number(card.hsk || word?.hsk || 1);
  };
  if (source === 'course') {
    const maxLevel = Number(hskLevel) === 2 ? 2 : 1;
    return dictionary.filter((word) => Number(word.hsk) <= maxLevel).map((word) => ({
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      translation: word.ru || word.translation,
      dictId: word.id,
    }));
  }
  if (source === 'hsk1') return cards.filter((card) => withLevel(card) === 1);
  if (source === 'hsk2') return cards.filter((card) => withLevel(card) === 2);
  if (THEME_IDS[source]) {
    const ids = new Set(THEME_IDS[source]);
    const fromCards = cards.filter((card) => ids.has(card.dictId) || ids.has(card.dict_id));
    if (fromCards.length) return fromCards;
    return dictionary.filter((word) => ids.has(word.id)).map((word) => ({
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      translation: word.ru,
      dictId: word.id,
    }));
  }
  if (source === 'favorites') {
    return cards.filter((card) => card.favorite);
  }
  if (source === 'hard') {
    return cards.filter((card) => isHardCard(card, now) || Number(card.lapses) > 0);
  }
  if (source === 'last') {
    const lesson = lastCompletedLesson(lessons);
    const ids = new Set(lesson?.vocab || []);
    const fromCards = cards.filter((card) => ids.has(card.dictId) || ids.has(card.dict_id));
    if (fromCards.length) return fromCards;
    return dictionary.filter((word) => ids.has(word.id)).map((word) => ({
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      translation: word.ru,
      dictId: word.id,
    }));
  }
  return [...cards];
}

export function isMasteredCard(card) {
  return Number(card?.repetitions) >= 2 || Number(card?.intervalDays ?? card?.interval_days) >= 6;
}

export function applyGameHit(card = {}) {
  return {
    ...card,
    gameHits: (Number(card.gameHits) || 0) + 1,
    repetitions: Number(card.repetitions) || 0,
    intervalDays: Number(card.intervalDays ?? card.interval_days) || 0,
    mastered: isMasteredCard(card),
    reinforced: true,
  };
}

export function applyGameMiss(card = {}, now = new Date()) {
  return {
    ...card,
    lapses: (Number(card.lapses) || 0) + 1,
    dueAt: now.toISOString(),
    needsReview: true,
    mastered: false,
  };
}

export function gameDoesNotMasterOnLuckyHit(before, after) {
  if (isMasteredCard(before)) return isMasteredCard(after);
  return !isMasteredCard(after) && Number(after.repetitions) === Number(before.repetitions || 0);
}

export function summarizeGameRound({
  hits = 0,
  misses = 0,
  missedWords = [],
  score = 0,
  best = 0,
} = {}) {
  const uniqueMisses = [];
  const seen = new Set();
  for (const word of missedWords) {
    const key = word?.hanzi;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    uniqueMisses.push(word);
  }
  return {
    correct: hits,
    mistakes: misses,
    reviewWords: uniqueMisses,
    record: score > 0 && score >= best,
    score,
    best: Math.max(best, score),
  };
}
