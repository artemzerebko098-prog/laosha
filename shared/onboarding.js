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
  { id: 'goal', title: 'Зачем ты пришёл в Лаошу?' },
  { id: 'word', title: 'Первое слово' },
];

export const STUDY_GOALS = [
  { id: 'zero', label: '🌱 Хочу учить китайский с нуля', hint: 'На главной будет следующий урок' },
  { id: 'learning', label: '📚 Уже учу китайский', hint: 'Быстро добавить слово и повторить колоду' },
  { id: 'custom', label: '🧠 Хочу запоминать свои слова', hint: 'Сначала свои карточки и повторение' },
];

export function normalizeStudyGoal(value) {
  if (value === 'custom' || value === 'learning' || value === 'zero') return value;
  if (value === 'course') return 'zero';
  return null;
}

export function isSelfStudyGoal(value) {
  const goal = normalizeStudyGoal(value);
  return goal === 'custom' || goal === 'learning';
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
  if (patch.studyGoal === 'course') next.studyGoal = 'zero';
  if (patch.firstWordLearned) next.firstWordLearned = true;
  return next;
}

export function onboardingComplete(prefs = {}) {
  return Boolean(prefs.onboardingDone);
}
