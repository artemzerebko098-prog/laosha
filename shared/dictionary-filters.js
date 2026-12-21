import { isDueCard, isHardCard, isMasteredWord, knowledgeProgress, wordStatus } from './study.js';

export const DICTIONARY_FILTERS = [
  { id: 'all', label: 'Все слова' },
  { id: 'new', label: 'Новые' },
  { id: 'learning', label: 'Изучаю' },
  { id: 'reinforcing', label: 'Закрепляю' },
  { id: 'hard', label: 'Сложные' },
  { id: 'mastered', label: 'Выучено' },
  { id: 'favorites', label: 'Избранное' },
  { id: 'custom', label: 'Добавленные мной' },
];

export function isCustomCard(card) {
  return !card?.dictId && !card?.dict_id;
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

export function filterDictionaryCards(cards = [], filter = 'all', now = Date.now()) {
  return cards.filter((card) => {
    if (filter === 'new') return false;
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
