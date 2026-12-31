import { lessonHskLevel, lessonsForLevel } from './hsk.js';

export const MAX_NEW_WORDS = 12;

export const LEGACY_LESSON_MAP = {
  numbers: ['numbers', 'counting'],
  time: ['time', 'clock'],
  places: ['places', 'directions'],
  actions: ['actions', 'routine'],
  describe: ['describe', 'things'],
  life: ['aboutme', 'weather', 'transport'],
  travel: ['travel', 'transit'],
  workstudy: ['workstudy', 'classroom'],
  shopping: ['shopping', 'colors'],
  health: ['health', 'morning'],
  leisure: ['relatives', 'meeting', 'hobbies', 'weekend', 'kitchen', 'daily'],
};

export function lessonMinutes(lesson = {}) {
  const minutes = Number(lesson.minutes);
  return Number.isFinite(minutes) && minutes > 0 ? minutes : 8;
}

export function lessonShortTitle(lesson = {}) {
  return lesson.title || lesson.shortTitle || 'Урок';
}

export function lessonOutcome(lesson = {}) {
  if (lesson.outcome) return lesson.outcome;
  const minutes = lessonMinutes(lesson);
  const title = lesson.title || 'этот урок';
  return `За ${minutes} минут разберёшь тему «${title}»`;
}

export function lessonWordCount(lesson = {}) {
  if (Number(lesson.vocabCount) > 0) return Number(lesson.vocabCount);
  return Array.isArray(lesson.vocab) ? lesson.vocab.length : 0;
}

export function lessonMetaLine(lesson = {}) {
  const words = lessonWordCount(lesson);
  const minutes = lessonMinutes(lesson);
  const wordLabel = words === 1 ? 'слово' : words < 5 ? 'слова' : 'слов';
  return `${words} ${wordLabel} · ${minutes} мин`;
}

export function expandLegacyLessonId(lessonId) {
  const id = String(lessonId || '');
  return LEGACY_LESSON_MAP[id] ? [...LEGACY_LESSON_MAP[id]] : [id];
}

export function migrateProgressRows(rows = []) {
  const byId = new Map();
  for (const row of rows) {
    const ids = expandLegacyLessonId(row.lesson_id || row.lessonId);
    for (const lessonId of ids) {
      const prev = byId.get(lessonId) || {};
      byId.set(lessonId, {
        ...prev,
        ...row,
        lesson_id: lessonId,
        completed: Number(prev.completed) || Number(row.completed) ? 1 : 0,
        opened: Number(prev.opened) || Number(row.opened) || Number(row.completed) ? 1 : 0,
        theory_done: Number(prev.theory_done) || Number(row.theory_done) || Number(row.completed) ? 1 : 0,
        quiz_score: row.quiz_score ?? prev.quiz_score ?? null,
        quiz_total: row.quiz_total ?? prev.quiz_total ?? null,
        step_index: Math.max(Number(prev.step_index) || 0, Number(row.step_index) || 0),
      });
    }
  }
  return [...byId.values()];
}

export function newWordsInLesson(lesson = {}, seen = new Set()) {
  const fresh = [];
  for (const id of lesson.vocab || []) {
    if (seen.has(id)) continue;
    seen.add(id);
    fresh.push(id);
  }
  return fresh;
}

export function courseNewWordCounts(lessons = []) {
  const seen = new Set();
  return lessons.map((lesson) => ({
    id: lesson.id,
    newCount: newWordsInLesson(lesson, seen).length,
    vocabCount: (lesson.vocab || []).length,
  }));
}

export function nextCourseLesson(lessons = []) {
  return lessons.find((lesson) => !lesson.completed) || null;
}

export function completedLessonCount(lessons = []) {
  return lessons.filter((lesson) => lesson.completed).length;
}

export function levelProgress(lessons = [], level = 1) {
  const list = lessonsForLevel(lessons, level);
  return {
    level,
    completed: completedLessonCount(list),
    total: list.length,
    next: nextCourseLesson(list),
  };
}

export function studiedWordIdsFromLessons(lessons = []) {
  const ids = new Set();
  for (const lesson of lessons) {
    if (!lesson.completed) continue;
    for (const id of lesson.vocab || []) ids.add(id);
  }
  return ids;
}

export function lessonOrderIndex(lessons = [], lessonId) {
  return lessons.findIndex((lesson) => lesson.id === lessonId);
}

export function sortLessonsByCourse(lessons = []) {
  return [...lessons].sort((a, b) => {
    const level = lessonHskLevel(a) - lessonHskLevel(b);
    if (level) return level;
    return (Number(a.number) || 0) - (Number(b.number) || 0);
  });
}
