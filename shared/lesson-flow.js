export const LESSON_CHAPTERS = [
  { id: 'first-steps', title: 'Первые шаги', lessonIds: ['tones', 'greetings'] },
  { id: 'intro', title: 'Знакомство', lessonIds: ['pronouns', 'numbers'] },
  { id: 'everyday', title: 'Каждый день', lessonIds: ['family', 'food'] },
  { id: 'city', title: 'В городе', lessonIds: ['time', 'questions'] },
];

export const LESSON_STAGES = ['intro', 'listen', 'check', 'vocab', 'quiz', 'complete'];

export function chapterForLesson(lessonId) {
  return LESSON_CHAPTERS.find((chapter) => chapter.lessonIds.includes(lessonId)) || LESSON_CHAPTERS[0];
}

export function groupLessonsByChapter(lessons = []) {
  return LESSON_CHAPTERS.map((chapter) => ({
    ...chapter,
    lessons: chapter.lessonIds
      .map((id) => lessons.find((lesson) => lesson.id === id))
      .filter(Boolean),
  })).filter((chapter) => chapter.lessons.length);
}

export function lessonVisualState(lesson = {}, { currentId } = {}) {
  if (lesson.completed) return 'completed';
  if (lesson.opened && !lesson.completed) {
    if (lesson.id === currentId) return lesson.theoryDone ? 'in-progress' : 'current';
    return 'in-progress';
  }
  if (lesson.id === currentId) return 'current';
  return 'upcoming';
}

export function introSentences(lesson = {}) {
  const lead = (lesson.sections || []).find((section) => section.type === 'lead')?.text || lesson.summary || '';
  const parts = String(lead).split(/(?<=[.!?])\s+/).filter(Boolean);
  if (parts.length >= 2) return parts.slice(0, 3);
  const extra = lesson.summary && lesson.summary !== lead ? lesson.summary : '';
  return [lead, extra].filter(Boolean).slice(0, 3);
}

export function listenItems(lesson = {}) {
  const items = [];
  for (const section of lesson.sections || []) {
    if (section.type === 'tones') {
      for (const item of section.items || []) items.push({ ...item, kind: 'tone' });
    }
    if (section.type === 'audio') {
      for (const item of section.items || []) items.push({ ...item, kind: 'audio' });
    }
  }
  if (!items.length) {
    for (const word of lesson.vocabWords || []) {
      items.push({ zh: word.hanzi, py: word.pinyin, ru: word.ru, kind: 'audio' });
    }
  }
  return items.slice(0, 8);
}

export function vocabPages(words = [], size = 4) {
  const pages = [];
  const list = [...words];
  const pageSize = Math.max(3, Math.min(5, size));
  for (let i = 0; i < list.length; i += pageSize) pages.push(list.slice(i, i + pageSize));
  return pages.length ? pages : [[]];
}

export function quickCheckForLesson(lesson = {}) {
  const first = (lesson.quiz || [])[0];
  if (first) {
    return {
      q: first.q,
      options: first.options,
      correct: first.correct,
      explanation: first.explanation,
      audioSamples: first.audioSamples || [],
    };
  }
  const word = (lesson.vocabWords || [])[0];
  return {
    q: word ? `Что означает ${word.hanzi}?` : 'Проверьте себя',
    options: [word?.ru || 'привет', 'спасибо', 'пока'],
    correct: word?.ru || 'привет',
    explanation: word ? `${word.hanzi} значит «${word.ru}».` : '',
    audioSamples: word ? [word.hanzi] : [],
  };
}

export function createLessonFlow(lesson = {}) {
  return {
    lessonId: lesson.id,
    stage: 'intro',
    vocabPage: 0,
    checkPicked: null,
    checkOk: null,
    cheatOpen: false,
  };
}

export function lessonStageIndex(stage) {
  const index = LESSON_STAGES.indexOf(stage);
  return index < 0 ? 0 : index;
}

export function lessonProgressRatio(flow = {}, lesson = {}) {
  if (flow.stage === 'complete') return 1;
  if (flow.stage === 'quiz') return 0.82;
  const pages = vocabPages(lesson.vocabWords || []).length;
  if (flow.stage === 'vocab') {
    return 0.55 + (0.2 * ((flow.vocabPage || 0) + 1)) / Math.max(pages, 1);
  }
  const base = { intro: 0.12, listen: 0.32, check: 0.5 };
  return base[flow.stage] || 0.1;
}

export function nextLessonStage(flow = {}, lesson = {}) {
  if (flow.stage === 'intro') return { ...flow, stage: 'listen' };
  if (flow.stage === 'listen') return { ...flow, stage: 'check', checkPicked: null, checkOk: null };
  if (flow.stage === 'check') return { ...flow, stage: 'vocab', vocabPage: 0 };
  if (flow.stage === 'vocab') {
    const pages = vocabPages(lesson.vocabWords || []);
    if ((flow.vocabPage || 0) + 1 < pages.length) {
      return { ...flow, vocabPage: (flow.vocabPage || 0) + 1 };
    }
    return { ...flow, stage: 'quiz' };
  }
  if (flow.stage === 'quiz') return { ...flow, stage: 'complete' };
  return flow;
}

export const TONE_CURVES = {
  1: 'M8 18 H88',
  2: 'M8 62 C 28 58, 52 28, 88 16',
  3: 'M8 28 C 24 28, 34 70, 50 74 C 66 70, 76 36, 88 22',
  4: 'M8 16 C 28 18, 52 48, 88 74',
  0: 'M28 48 H68',
};

export function toneCurvePath(tone) {
  return TONE_CURVES[tone] || TONE_CURVES[0];
}
