import { isDueCard, isHardCard, isMasteredWord, knowledgeProgress, wordStatus } from './study.js';

export const DICTIONARY_FILTERS = [
  { id: 'all', label: 'Все слова' },
  { id: 'hsk1', label: 'HSK 1' },
  { id: 'hsk2', label: 'HSK 2' },
  { id: 'new', label: 'Новые' },
  { id: 'learning', label: 'Изучаю' },
  { id: 'reinforcing', label: 'Закрепляю' },
  { id: 'hard', label: 'Сложные' },
  { id: 'mastered', label: 'Выучено' },
  { id: 'favorites', label: 'Избранное' },
  { id: 'custom', label: 'Мои слова' },
];

export const DICTIONARY_LEVEL_FILTERS = [
  { id: 'all', label: 'Все' },
  { id: 'hsk1', label: 'HSK 1' },
  { id: 'hsk2', label: 'HSK 2' },
  { id: 'custom', label: 'Мои слова' },
];

/**
 * «Мои слова» — всё, что человек добавил сам: и набранное вручную, и выбранное из подсказок словаря.
 * У таких карточек origin = 'custom' (даже если есть dictId для связи со словарём).
 * Старые записи без origin считаем своими, только если у них нет dictId.
 */
export function isCustomCard(card) {
  if (!card) return false;
  const origin = card.origin || null;
  if (origin === 'custom') return true;
  if (origin) return false;
  return !card.dictId && !card.dict_id;
}

export function isFavoriteCard(card) {
  return Boolean(card?.favorite);
}

export function isMasteredCard(card) {
  return isMasteredWord(card);
}

export function isLearningCard(card) {
  return wordStatus(card) === 'learning';
}

export function isReinforcingCard(card) {
  return wordStatus(card) === 'reinforcing';
}

export function cardHskLevel(card, dictionaryById = null) {
  if (isCustomCard(card)) return 0;
  const direct = Number(card?.hsk ?? card?.hskLevel);
  if (direct === 1 || direct === 2 || direct === 3 || direct === 4) return direct;
  const dictId = card?.dictId || card?.dict_id;
  const word = dictId && dictionaryById?.get ? dictionaryById.get(dictId) : null;
  const level = Number(word?.hsk);
  if (level === 1 || level === 2 || level === 3 || level === 4) return level;
  return 0;
}

export function filterDictionaryCards(cards = [], filter = 'all', now = Date.now(), dictionaryById = null) {
  return cards.filter((card) => {
    if (filter === 'new') return false;
    if (filter === 'hsk1') return cardHskLevel(card, dictionaryById) === 1;
    if (filter === 'hsk2') return cardHskLevel(card, dictionaryById) === 2;
    if (filter === 'learning') return isLearningCard(card);
    if (filter === 'reinforcing') return isReinforcingCard(card);
    if (filter === 'hard') return isHardCard(card, now) || Number(card.lapses) > 0;
    if (filter === 'mastered') return isMasteredCard(card);
    if (filter === 'favorites') return isFavoriteCard(card);
    if (filter === 'custom') return isCustomCard(card);
    if (filter === 'due') return isDueCard(card, now);
    return true;
  });
}

export function dictionaryCounts(cards = [], now = Date.now()) {
  const knowledge = knowledgeProgress(cards, now);
  return {
    all: cards.length,
    new: filterDictionaryCards(cards, 'new', now).length,
    learning: filterDictionaryCards(cards, 'learning', now).length,
    reinforcing: filterDictionaryCards(cards, 'reinforcing', now).length,
    hard: filterDictionaryCards(cards, 'hard', now).length,
    mastered: filterDictionaryCards(cards, 'mastered', now).length,
    favorites: filterDictionaryCards(cards, 'favorites', now).length,
    custom: filterDictionaryCards(cards, 'custom', now).length,
    due: knowledge.due,
  };
}

export const PRIMARY_DICT_TABS = [
  { id: 'all', label: 'Все' },
  { id: 'decks', label: 'Наборы' },
  { id: 'favorites', label: 'Избранное' },
  { id: 'filters', label: 'Фильтры' },
];

export const SECONDARY_DICT_FILTERS = [
  { id: 'custom', label: 'Мои слова', group: 'source' },
  { id: 'due', label: 'К повторению', group: 'status' },
  { id: 'learning', label: 'Учу', group: 'status' },
  { id: 'reinforcing', label: 'Закрепляю', group: 'status' },
  { id: 'hard', label: 'Сложные', group: 'status' },
  { id: 'mastered', label: 'Знаю', group: 'status' },
  { id: 'hsk1', label: 'HSK 1', group: 'level' },
  { id: 'hsk2', label: 'HSK 2', group: 'level' },
  { id: 'new', label: 'Ещё не открывал', group: 'level' },
];

export function isSecondaryFilter(filter) {
  return SECONDARY_DICT_FILTERS.some((item) => item.id === filter);
}
