import { teaSteps } from './progress.js';

export const DAILY_GOALS = {
  5: { minutes: 5, cards: 5, writes: 2, games: 1, label: '5 минут' },
  10: { minutes: 10, cards: 8, writes: 3, games: 1, label: '10 минут — оптимальный темп' },
  15: { minutes: 15, cards: 12, writes: 4, games: 2, label: '15 минут — активное обучение' },
};

export function normalizeDailyGoal(value) {
  const n = Number(value);
  if (n === 10 || n === 15) return n;
  return 5;
}

export function dailyGoalPlan(goal = 5) {
  return DAILY_GOALS[normalizeDailyGoal(goal)];
}

export function greetingForHour(hour = new Date().getHours()) {
  if (hour < 12) return 'Доброе утро';
  if (hour < 18) return 'Добрый день';
  return 'Добрый вечер';
}

export function dailyPlanDone(daily = {}, goal = 5) {
  const plan = dailyGoalPlan(goal);
  const tea = teaSteps(daily);
  const cardsDone = (daily.cards || 0) >= plan.cards || tea.cards >= tea.cardsGoal;
  const writesDone = (daily.writes || 0) >= plan.writes || tea.writes >= tea.writesGoal;
  const gamesDone = (daily.games || 0) >= plan.games || tea.mini >= tea.miniGoal;
  return cardsDone && writesDone && gamesDone;
}

export function remainingMinutes({ daily = {}, goal = 5, due = 0, hasLesson = false } = {}) {
  const plan = dailyGoalPlan(goal);
  let minutes = 0;
  if ((daily.cards || 0) < plan.cards) minutes += Math.max(2, Math.ceil(Math.max(due, plan.cards - (daily.cards || 0)) * 0.4));
  if (hasLesson && (daily.lessons || 0) < 1) minutes += 9;
  if ((daily.writes || 0) < plan.writes) minutes += 2;
  if ((daily.games || 0) < plan.games) minutes += 2;
  return Math.max(1, Math.min(plan.minutes + 4, minutes || 1));
}

/**
 * Состояния главной:
 * 1 — новичок без уроков и без своих слов (зовём в первый урок),
 * 2 — пройден ровно один урок, 3 — обычный день, 4 — план дня закрыт,
 * 5 — уроков ещё нет, но человек учит свои слова (есть слова в колоде или выбрана цель «Учить свои слова»).
 */
export const TODAY_SELF_STUDY = 5;

export function resolveTodayState({
  lessonsCompleted = 0,
  daily = {},
  dailyGoal = 5,
  customCount = 0,
  studyGoal = null,
} = {}) {
  const completed = Number(lessonsCompleted) || 0;
  if (completed <= 0) {
    // Слово 你好 из знакомства и слова уроков не считаются: смотрим только на слова, добавленные самим человеком.
    if ((Number(customCount) || 0) > 0 || studyGoal === 'custom' || studyGoal === 'learning') return TODAY_SELF_STUDY;
    return 1;
  }
  if (dailyPlanDone(daily, dailyGoal)) return 4;
  if (completed === 1) return 2;
  return 3;
}

export function todayRoute({
  state,
  due = 0,
  daily = {},
  dailyGoal = 5,
  nextLesson = null,
  lesson1Words = 9,
} = {}) {
  const plan = dailyGoalPlan(dailyGoal);
  if (state === 2) {
    return [
      { id: 'lesson', title: 'Первый урок', detail: 'Выполнено', done: true, action: null },
      {
        id: 'cards',
        title: `Закрепить ${Math.min(5, plan.cards)} слов`,
        detail: (daily.cards || 0) >= Math.min(5, plan.cards) ? 'Выполнено' : 'Дальше',
        done: (daily.cards || 0) >= Math.min(5, plan.cards),
        action: 'start-review',
      },
      {
        id: 'writes',
        title: 'Написать 2 иероглифа',
        detail: (daily.writes || 0) >= 2 ? 'Выполнено' : 'Дальше',
        done: (daily.writes || 0) >= 2,
        action: 'start-write',
      },
      {
        id: 'game',
        title: 'Сыграть один раунд',
        detail: (daily.games || 0) >= 1 ? 'Выполнено' : 'Дальше',
        done: (daily.games || 0) >= 1,
        action: 'go-games',
      },
    ];
  }
  const rows = [];
  if (due > 0 || (daily.cards || 0) < plan.cards) {
    rows.push({
      id: 'reviews',
      title: due ? `Повторить ${due} ${due === 1 ? 'слово' : due < 5 ? 'слова' : 'слов'}` : 'Повторить слова',
      detail: (daily.cards || 0) >= plan.cards ? 'Выполнено' : 'Дальше',
      done: (daily.cards || 0) >= plan.cards && due === 0,
      action: 'start-review',
    });
  }
  if (nextLesson && !nextLesson.completed) {
    rows.push({
      id: 'lesson',
      title: nextLesson.opened ? `Продолжить урок ${nextLesson.number}` : `Урок ${nextLesson.number}: ${nextLesson.title}`,
      detail: (daily.lessons || 0) >= 1 ? 'Выполнено' : 'Дальше',
      done: Boolean(nextLesson.completed) || (daily.lessons || 0) >= 1,
      action: 'open-lesson',
      lessonId: nextLesson.id,
    });
  }
  rows.push({
    id: 'writes',
    title: `Написать ${plan.writes} ${plan.writes === 1 ? 'иероглиф' : plan.writes < 5 ? 'иероглифа' : 'иероглифов'}`,
    detail: (daily.writes || 0) >= plan.writes ? 'Выполнено' : 'Дальше',
    done: (daily.writes || 0) >= plan.writes,
    action: 'start-write',
  });
  rows.push({
    id: 'game',
    title: 'Сыграть один раунд',
    detail: (daily.games || 0) >= plan.games ? 'Выполнено' : 'Дальше',
    done: (daily.games || 0) >= plan.games,
    action: 'go-games',
  });
  return rows;
}

export function nextUnfinishedStep(route = []) {
  return route.find((row) => !row.done && row.action) || null;
}

export function todayCopy(state, { wordCount = 9, greeting = 'Добрый день', remaining = 8, lessonTitle = 'Тоны и пиньинь', lessonMinutes = 9 } = {}) {
  if (state === 1) {
    return {
      kicker: 'первый шаг',
      title: `Твой первый урок: ${lessonTitle} · ${lessonMinutes} мин`,
      cta: 'Начать первый урок',
      bullets: ['Различать китайские тоны', 'Произносить первые слова', 'Читать пиньинь'],
    };
  }
  if (state === 2) {
    return {
      kicker: 'отличное начало',
      title: `Отличное начало — ты познакомился с ${wordCount} новыми словами`,
      cta: 'Закрепить слова',
    };
  }
  if (state === 4) {
    return {
      kicker: 'день закрыт',
      title: 'На сегодня всё готово',
      cta: 'Увидимся завтра',
    };
  }
  return {
    kicker: greeting,
    title: `${greeting}. Осталось около ${remaining} мин`,
    cta: 'Начать занятие',
  };
}

function wordsLabel(n) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return 'слово';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'слова';
  return 'слов';
}

/** Тексты и кнопки главной для самостоятельных занятий (состояние 5). */
export function selfStudyHome({ cardCount = 0, due = 0 } = {}) {
  const cards = Number(cardCount) || 0;
  const waiting = Number(due) || 0;
  if (cards <= 0) {
    return {
      kicker: 'свои слова',
      title: 'Добавь первое слово',
      lede: 'Пиши пиньинь без тонов — Лаоша подскажет иероглиф и перевод.',
      primary: { action: 'add-word', label: '＋ Добавить первое слово' },
      secondary: [],
      lessonLink: 'или начать урок 1',
    };
  }
  if (waiting > 0) {
    return {
      kicker: 'свои слова',
      title: `К повторению: ${waiting} ${wordsLabel(waiting)}`,
      lede: `В колоде ${cards} ${wordsLabel(cards)}. Повтори то, что пора освежить, или добавь новое слово.`,
      primary: { action: 'start-review', label: 'Начать повторение' },
      secondary: [{ action: 'add-word', label: '＋ Добавить слово' }],
      lessonLink: 'Хочешь пройти курс — начни урок 1',
    };
  }
  return {
    kicker: 'свои слова',
    title: 'На сегодня всё повторено',
    lede: `В колоде ${cards} ${wordsLabel(cards)}. Можно добавить новое слово или потренироваться.`,
    primary: { action: 'add-word', label: '＋ Добавить слово' },
    secondary: [{ action: 'start-flashcards', label: 'Повторить карточки' }],
    lessonLink: 'Хочешь пройти курс — начни урок 1',
  };
}
