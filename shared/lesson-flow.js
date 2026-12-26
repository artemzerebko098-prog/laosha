export const LESSON_CHAPTERS = [
  { id: 'first-steps', title: 'Первые шаги', lessonIds: ['tones', 'greetings'] },
  { id: 'intro', title: 'Знакомство', lessonIds: ['pronouns', 'numbers', 'counting'] },
  { id: 'everyday', title: 'Каждый день', lessonIds: ['family', 'food'] },
  { id: 'city', title: 'В городе', lessonIds: ['time', 'clock', 'questions'] },
  { id: 'places', title: 'Место и дела', lessonIds: ['places', 'directions', 'actions', 'routine'] },
  { id: 'about', title: 'О себе', lessonIds: ['describe', 'things', 'aboutme', 'weather', 'transport'] },
];

export const LESSON_CHAPTERS_HSK2 = [
  { id: 'hsk2-grammar', title: 'Новая грамматика', lessonIds: ['compare', 'experience', 'result'] },
  { id: 'hsk2-links', title: 'Связки и момент речи', lessonIds: ['because', 'progressive'] },
  { id: 'hsk2-travel', title: 'Путешествия', lessonIds: ['travel', 'transit'] },
  { id: 'hsk2-life', title: 'Город и дела', lessonIds: ['workstudy', 'classroom', 'shopping', 'colors'] },
  { id: 'hsk2-day', title: 'День и отдых', lessonIds: ['health', 'morning', 'relatives', 'meeting', 'hobbies', 'weekend', 'kitchen', 'daily'] },
];

export function chaptersForLevel(level = 1) {
  return Number(level) === 2 ? LESSON_CHAPTERS_HSK2 : LESSON_CHAPTERS;
}

export const LESSON_STAGES = ['intro', 'listen', 'check', 'vocab', 'quiz', 'complete'];

export const ERROR_KIND_LABELS = {
  word: 'Слова',
  tone: 'Тоны',
  pronunciation: 'Произношение',
  grammar: 'Грамматика',
  sentence: 'Предложения',
  quiz: 'Вопросы из зачётов',
};

export function chapterForLesson(lessonId) {
  return [...LESSON_CHAPTERS, ...LESSON_CHAPTERS_HSK2].find((chapter) => chapter.lessonIds.includes(lessonId))
    || LESSON_CHAPTERS[0];
}

export function groupLessonsByChapter(lessons = [], level = null) {
  const chapters = level == null
    ? [...LESSON_CHAPTERS, ...LESSON_CHAPTERS_HSK2]
    : chaptersForLevel(level);
  return chapters.map((chapter) => ({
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
  const parts = String(lead).replace(/([.!?])\s+/g, '$1\u0000').split('\u0000').map((part) => part.trim()).filter(Boolean);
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
  return items;
}

export function vocabPageSize(lesson = {}) {
  if (lesson.vocabPageSize) return lesson.vocabPageSize;
  if (lesson.id === 'tones' || lesson.id === 'greetings') return 3;
  return 4;
}

export function lessonMinutesLabel(lesson = {}) {
  const minutes = Number(lesson.minutes) || 8;
  return `${minutes} мин`;
}

export function vocabPages(words = [], size = 4) {
  const pages = [];
  const list = [...words];
  const pageSize = Math.max(1, Number(size) || 4);
  for (let i = 0; i < list.length; i += pageSize) pages.push(list.slice(i, i + pageSize));
  return pages.length ? pages : [[]];
}

export function lessonVocabPages(lesson = {}) {
  return vocabPages(lesson.vocabWords || [], vocabPageSize(lesson));
}

export function buildLessonSteps(lesson = {}) {
  const source = Array.isArray(lesson.steps) && lesson.steps.length
    ? lesson.steps
    : fallbackSteps(lesson);
  const steps = [];
  for (const step of source) {
    if (step.kind === 'vocab') {
      const pages = vocabPages(lesson.vocabWords || [], step.pageSize || vocabPageSize(lesson));
      pages.forEach((page, index) => {
        steps.push({
          ...step,
          id: pages.length === 1 ? step.id : `${step.id}-${index + 1}`,
          baseId: step.id,
          page,
          pageIndex: index,
          pageCount: pages.length,
        });
      });
    } else {
      steps.push({ ...step, baseId: step.id });
    }
  }
  return steps;
}

function fallbackSteps(lesson = {}) {
  return [
    { id: `${lesson.id || 'lesson'}-intro`, kind: 'explain', kicker: 'коротко о главном', title: lesson.title || 'Урок', paragraphs: introSentences(lesson) },
    { id: `${lesson.id || 'lesson'}-listen`, kind: 'listen', kicker: 'слушай и повторяй', title: 'Примеры', items: listenItems(lesson) },
    { id: `${lesson.id || 'lesson'}-words`, kind: 'vocab', kicker: 'слова урока', title: 'Слова', pageSize: vocabPageSize(lesson) },
  ];
}

export function stepCovers(steps = [], taughtInStep) {
  const wanted = String(taughtInStep || '');
  if (!wanted) return false;
  return steps.some((step) => step.id === wanted || step.baseId === wanted);
}

export function auditQuizSteps(lessons = []) {
  const problems = [];
  for (const lesson of lessons) {
    const steps = buildLessonSteps(lesson);
    const ids = new Set(steps.flatMap((step) => [step.id, step.baseId].filter(Boolean)));
    for (const question of lesson.quiz || []) {
      if (!question.taughtInStep) {
        problems.push(`${lesson.id}:${question.id} has no taughtInStep`);
        continue;
      }
      if (!ids.has(question.taughtInStep) || !stepCovers(steps, question.taughtInStep)) {
        problems.push(`${lesson.id}:${question.id} points to missing step ${question.taughtInStep}`);
      }
      if (question.taughtInStep === 'cheat' || question.taughtInStep === 'cheat-sheet') {
        problems.push(`${lesson.id}:${question.id} is tied to the cheat sheet`);
      }
    }
  }
  return problems;
}

function stepBlob(step = {}) {
  return [
    step.title,
    ...(step.paragraphs || []),
    ...(step.items || []).map((item) => `${item.zh || ''} ${item.ru || ''} ${item.py || ''}`),
    ...(step.samples || []).map((item) => `${item.zh || ''} ${item.ru || ''} ${item.py || ''}`),
    ...(step.page || []).map((item) => `${item.hanzi || ''} ${item.ru || ''}`),
  ].join(' ');
}

export function auditLessonAlignment(lessons = []) {
  const problems = [...auditQuizSteps(lessons)];
  for (const lesson of lessons) {
    const steps = buildLessonSteps({
      ...lesson,
      vocabWords: lesson.vocabWords || [],
    });
    for (const step of steps) {
      if (step.kicker === 'как это работает') {
        const title = String(step.title || '').trim();
        const body = stepBlob(step);
        if (!title) problems.push(`${lesson.id}:${step.id} empty how-it-works title`);
        const titleBits = title.split(/[^\p{L}\p{N}]+/u).filter((item) => item.length >= 2);
        const hit = titleBits.some((bit) => body.includes(bit)) || /[\u4e00-\u9fff]/.test(title);
        if (!hit) problems.push(`${lesson.id}:${step.id} title «${title}» is not reflected in the step text`);
      }
    }
    for (const question of lesson.quiz || []) {
      const step = steps.find((item) => item.id === question.taughtInStep || item.baseId === question.taughtInStep);
      if (!step) continue;
      const taught = `${stepBlob(step)} ${lesson.summary || ''} ${lesson.title || ''}`;
      const keys = [question.correct, ...(question.audioSamples || [])]
        .map((item) => String(item || '').trim())
        .filter((item) => item.length >= 1);
      const mentioned = keys.some((key) => taught.includes(key) || String(question.explanation || '').includes(key));
      if (!mentioned && keys.length) {
        problems.push(`${lesson.id}:${question.id} answer is not grounded in taught step ${question.taughtInStep}`);
      }
    }
  }
  return problems;
}

export function quickCheckForLesson(lesson = {}, step = null) {
  const questionId = step?.questionId;
  const linked = questionId ? (lesson.quiz || []).find((item) => item.id === questionId) : null;
  const first = linked || (lesson.quiz || [])[0];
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
    q: word ? `Что означает ${word.hanzi}?` : 'Проверь себя',
    options: [word?.ru || 'привет', 'спасибо', 'пока'],
    correct: word?.ru || 'привет',
    explanation: word ? `${word.hanzi} значит «${word.ru}».` : '',
    audioSamples: word ? [word.hanzi] : [],
  };
}

export function createLessonFlow(lesson = {}, stepIndex = 0) {
  const steps = buildLessonSteps(lesson);
  const raw = lesson.completed ? 0 : Math.max(0, Number(stepIndex) || 0);
  const index = Math.min(raw, steps.length);
  const step = steps[index] || null;
  return {
    lessonId: lesson.id,
    stepIndex: index,
    stage: index >= steps.length ? 'quiz' : (step?.kind || 'explain'),
    vocabPage: step?.pageIndex || 0,
    checkPicked: null,
    checkOk: null,
    cheatOpen: false,
  };
}

export function currentLessonStep(lesson = {}, flow = {}) {
  const steps = buildLessonSteps(lesson);
  const index = Math.max(0, Math.min(Number(flow.stepIndex) || 0, steps.length));
  return { steps, index, step: steps[index] || null, readyForQuiz: index >= steps.length };
}

export function lessonStageIndex(stage) {
  const index = LESSON_STAGES.indexOf(stage);
  return index < 0 ? 0 : index;
}

export function lessonProgressRatio(flow = {}, lesson = {}) {
  if (flow.stage === 'complete') return 1;
  const steps = buildLessonSteps(lesson);
  if (!steps.length) return 0.1;
  const index = Math.max(0, Number(flow.stepIndex) || 0);
  if (index >= steps.length) return 0.92;
  return Math.min(0.9, (index + 1) / (steps.length + 1));
}

export function nextLessonStep(flow = {}, lesson = {}) {
  const steps = buildLessonSteps(lesson);
  const nextIndex = (Number(flow.stepIndex) || 0) + 1;
  if (nextIndex >= steps.length) {
    return { ...flow, stepIndex: steps.length, stage: 'quiz', checkPicked: null, checkOk: null };
  }
  const step = steps[nextIndex];
  return {
    ...flow,
    stepIndex: nextIndex,
    stage: step?.kind || 'explain',
    vocabPage: step?.pageIndex || 0,
    checkPicked: null,
    checkOk: null,
  };
}

export function nextLessonStage(flow = {}, lesson = {}) {
  return nextLessonStep({ ...flow, stepIndex: flow.stepIndex ?? stageToIndex(flow, lesson) }, lesson);
}

function stageToIndex(flow = {}, lesson = {}) {
  const steps = buildLessonSteps(lesson);
  if (flow.stage === 'intro') return steps.findIndex((step) => step.kind === 'explain');
  if (flow.stage === 'listen') return steps.findIndex((step) => step.kind === 'listen');
  if (flow.stage === 'check') return steps.findIndex((step) => step.kind === 'check');
  if (flow.stage === 'vocab') {
    const vocabIndexes = steps.map((step, index) => (step.kind === 'vocab' ? index : -1)).filter((index) => index >= 0);
    return vocabIndexes[flow.vocabPage || 0] ?? vocabIndexes[0] ?? 0;
  }
  return Number(flow.stepIndex) || 0;
}

export function metWordsPhrase(count) {
  const n = Number(count) || 0;
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `Ты познакомился с ${n} новым словом`;
  return `Ты познакомился с ${n} новыми словами`;
}

export function errorKindLabel(kind) {
  return ERROR_KIND_LABELS[kind] || ERROR_KIND_LABELS.quiz;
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
