import { shuffle } from './arcade.js';
import { normalizeDailyGoal } from './today.js';

export const ONBOARDING_KEY = 'laosha.tour.done';

export const FIRST_WORD = {
  id: 'nihao',
  hanzi: '你好',
  pinyin: 'nǐ hǎo',
  translation: 'Привет',
  ru: 'привет; здравствуйте',
};

export const FIRST_WORD_OPTIONS = ['Спасибо', 'Привет', 'До свидания'];

export const ONBOARDING_STEPS = [
  { id: 'hello', title: 'Знакомство' },
  { id: 'level', title: 'Уровень' },
  { id: 'rhythm', title: 'Ритм дня' },
  { id: 'word', title: 'Первое слово' },
];

export const LEVEL_CHOICES = [
  { id: 'zero', label: 'Начинаю с нуля' },
  { id: 'familiar', label: 'Уже изучал китайский' },
  { id: 'placement', label: 'Хочу определить свой уровень' },
];

export function shuffledFirstWordOptions(rng = Math.random) {
  return shuffle(FIRST_WORD_OPTIONS, rng);
}

export function isFirstWordCorrect(answer) {
  return String(answer || '').trim() === FIRST_WORD.translation;
}

export function saveOnboardingPrefs(prefs = {}, patch = {}) {
  const next = { ...prefs };
  if (patch.chineseLevel === 'zero' || patch.chineseLevel === 'familiar' || patch.chineseLevel === 'placement') {
    next.chineseLevel = patch.chineseLevel;
  }
  if (patch.placementLessonId) next.placementLessonId = patch.placementLessonId;
  if (patch.placementLevel === 1 || patch.placementLevel === 2) next.placementLevel = patch.placementLevel;
  if (patch.placementDone) next.placementDone = true;
  if (patch.dailyGoal != null) next.dailyGoal = normalizeDailyGoal(patch.dailyGoal);
  if (patch.onboardingDone) next.onboardingDone = true;
  if (patch.firstWordLearned) next.firstWordLearned = true;
  return next;
}

export function onboardingComplete(prefs = {}) {
  return Boolean(prefs.onboardingDone);
}
