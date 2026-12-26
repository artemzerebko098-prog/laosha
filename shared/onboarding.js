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
  { id: 'goal', title: 'С чего начнём' },
  { id: 'level', title: 'Уровень' },
  { id: 'rhythm', title: 'Ритм дня' },
  { id: 'word', title: 'Первое слово' },
];

export const STUDY_GOALS = [
  { id: 'course', label: 'Изучать китайский с нуля', hint: 'Уроки по порядку, слова из курса' },
  { id: 'custom', label: 'Учить свои слова', hint: 'Добавляй слова из учебника, тетради или уроков' },
];

export function normalizeStudyGoal(value) {
  return value === 'custom' ? 'custom' : value === 'course' ? 'course' : null;
}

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
  const goal = normalizeStudyGoal(patch.studyGoal);
  if (goal) next.studyGoal = goal;
  if (patch.firstWordLearned) next.firstWordLearned = true;
  return next;
}

export function onboardingComplete(prefs = {}) {
  return Boolean(prefs.onboardingDone);
}
