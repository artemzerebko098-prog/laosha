export const HSK_LEVELS = [
  { id: 1, label: 'HSK 1', ready: true },
  { id: 2, label: 'HSK 2', ready: true },
  { id: 3, label: 'HSK 3', ready: false },
];

export const HSK_STORAGE_KEY = 'laosha.hskLevel';

export function normalizeHskLevel(value, { allowComingSoon = true } = {}) {
  const level = Number(value);
  if (level === 1 || level === 2) return level;
  if (allowComingSoon && level === 3) return 3;
  return 1;
}

export function isHskReady(level) {
  return normalizeHskLevel(level) !== 3;
}

export function wordHskLevel(word) {
  const level = Number(word?.hsk ?? word?.hskLevel);
  return level === 2 ? 2 : 1;
}

export function lessonHskLevel(lesson) {
  const level = Number(lesson?.hskLevel ?? lesson?.hsk);
  return level === 2 ? 2 : 1;
}

export function wordsForLevel(dictionary = [], level = 1, { cumulative = true } = {}) {
  const selected = normalizeHskLevel(level, { allowComingSoon: false });
  return dictionary.filter((word) => {
    const hsk = wordHskLevel(word);
    return cumulative ? hsk <= selected : hsk === selected;
  });
}

export function lessonsForLevel(lessons = [], level = 1) {
  const selected = normalizeHskLevel(level, { allowComingSoon: false });
  return lessons.filter((lesson) => lessonHskLevel(lesson) === selected);
}

export function cardsForLevel(cards = [], dictionary = [], level = 1) {
  const allowed = new Set(wordsForLevel(dictionary, level).map((word) => word.id));
  return cards.filter((card) => {
    const dictId = card?.dictId || card?.dict_id;
    if (!dictId) return true;
    return allowed.has(dictId);
  });
}

export function parseHskQuery(value) {
  if (value == null || value === '') return null;
  const level = Number(value);
  if (level === 1 || level === 2) return level;
  return null;
}

export function hskComingSoonCopy() {
  return {
    title: 'HSK 3 скоро',
    text: 'Следующий выпуск — HSK 3. Сейчас можно спокойно пройти HSK 1 и HSK 2: слова, уроки и тренировка уже на месте.',
    action: 'Вернуться к HSK 2',
  };
}
