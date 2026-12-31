export const HSK_LEVELS = [
  { id: 1, label: 'HSK 1', subtitle: 'С нуля', ready: true },
  { id: 2, label: 'HSK 2', subtitle: 'Базовый', ready: true },
  { id: 3, label: 'HSK 3', subtitle: 'Продолжающий', ready: false },
];

export const HSK_STORAGE_KEY = 'laosha.hskLevel';
export const HSK_EXPLAINED_KEY = 'laosha.hskExplained';

export function normalizeHskLevel(value, { allowComingSoon = true } = {}) {
  const level = Number(value);
  if (level === 1 || level === 2) return level;
  if (allowComingSoon && level === 3) return 3;
  return 1;
}

export function isHskReady(level) {
  return normalizeHskLevel(level) !== 3;
}

export function hskLevelMeta(level) {
  const id = normalizeHskLevel(level);
  return HSK_LEVELS.find((item) => item.id === id) || HSK_LEVELS[0];
}

export function hskLevelCaption(level) {
  const meta = hskLevelMeta(level);
  return `${meta.label} · ${meta.subtitle}`;
}

export function wordHskLevel(word) {
  const level = Number(word?.hsk ?? word?.hskLevel);
  if (level === 1 || level === 2 || level === 3 || level === 4) return level;
  return 0;
}

export function lessonHskLevel(lesson) {
  const level = Number(lesson?.hskLevel ?? lesson?.hsk);
  return level === 2 ? 2 : 1;
}

export function wordsForLevel(dictionary = [], level = 1, { cumulative = true } = {}) {
  const selected = normalizeHskLevel(level, { allowComingSoon: false });
  return dictionary.filter((word) => {
    const hsk = wordHskLevel(word);
    if (hsk < 1) return false;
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
    text: 'Следующий выпуск — HSK 3, уровень «Продолжающий». Сейчас можно спокойно пройти HSK 1 «С нуля» и HSK 2 «Базовый»: слова, уроки и тренировка уже на месте.',
    action: 'Вернуться к HSK 2',
  };
}

export function hskExplainCopy() {
  return {
    title: 'Что такое HSK?',
    text: 'HSK — это международные уровни китайского языка. В Лаоше они подписаны простыми словами, чтобы не гадать по аббревиатуре.',
    levels: [
      { id: 1, title: 'HSK 1 · С нуля', text: 'Первые звуки, фразы и слова. Можно начинать без подготовки.' },
      { id: 2, title: 'HSK 2 · Базовый', text: 'Более длинные бытовые разговоры: сравнение, опыт, дорога, магазин.' },
      { id: 3, title: 'HSK 3 · Продолжающий', text: 'Следующий выпуск. Пока спокойно закрываем HSK 1 и HSK 2.' },
    ],
    note: 'Переключатель уровня живёт в разделе «Уроки». Словарь, практика и игры смотрят на все уже изученные слова.',
  };
}
