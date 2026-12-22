import { dialogueForLesson } from '../shared/dialogues.js';

function listenItems(lesson) {
  const items = [];
  for (const section of lesson.sections || []) {
    if (section.type === 'audio' || section.type === 'tones') {
      for (const item of section.items || []) items.push(item);
    }
  }
  return items.slice(0, 8);
}

function headingBlocks(lesson) {
  const sections = lesson.sections || [];
  const blocks = [];
  for (let i = 0; i < sections.length; i += 1) {
    if (sections[i].type !== 'h') continue;
    const chunk = [];
    for (let j = i + 1; j < sections.length && sections[j].type !== 'h'; j += 1) {
      chunk.push(sections[j]);
    }
    const paragraphs = chunk
      .filter((section) => section.type === 'p' || section.type === 'formula' || section.type === 'callout' || section.type === 'lead')
      .map((section) => section.text || section.title)
      .filter(Boolean);
    const samples = chunk
      .filter((section) => section.type === 'audio')
      .flatMap((section) => section.items || [])
      .slice(0, 4);
    blocks.push({
      title: sections[i].text,
      paragraphs: paragraphs.length ? paragraphs : [lesson.summary],
      samples,
    });
  }
  return blocks;
}

function tokens(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((item) => item.length >= 2);
}

function overlapScore(question, step) {
  const hay = tokens([step.title, ...(step.paragraphs || []), ...(step.samples || []).map((item) => `${item.zh} ${item.ru}`)].join(' '));
  const needle = tokens([question.q, question.correct, question.explanation].join(' '));
  return needle.filter((item) => hay.includes(item)).length;
}

export function buildExtraLessonSteps(lesson) {
  const listen = listenItems(lesson);
  const firstQuiz = lesson.quiz?.[0];
  const blocks = headingBlocks(lesson);
  const steps = [
    {
      id: `${lesson.id}-intro`,
      kind: 'explain',
      kicker: 'коротко о главном',
      title: lesson.shortTitle || lesson.title,
      paragraphs: [lesson.sections?.find((section) => section.type === 'lead')?.text || lesson.summary],
    },
    {
      id: `${lesson.id}-listen`,
      kind: 'listen',
      kicker: 'слушай и повторяй',
      title: 'Примеры урока',
      items: listen.length ? listen : (lesson.vocab || []).slice(0, 6).map((id) => ({ zh: id, py: '', ru: '' })),
    },
    {
      id: `${lesson.id}-check`,
      kind: 'check',
      kicker: 'быстрая проверка',
      title: firstQuiz?.q || 'Проверь себя',
      questionId: firstQuiz?.id,
    },
  ];
  blocks.forEach((block, index) => {
    steps.push({
      id: `${lesson.id}-rule-${index + 1}`,
      kind: 'explain',
      kicker: 'как это работает',
      title: block.title,
      paragraphs: block.paragraphs,
      samples: block.samples,
    });
  });
  if (!blocks.length) {
    steps.push({
      id: `${lesson.id}-grammar`,
      kind: 'explain',
      kicker: 'как это работает',
      title: lesson.title,
      paragraphs: [lesson.summary],
      samples: listen.slice(0, 3),
    });
  }
  const dialogue = dialogueForLesson(lesson.id);
  if (dialogue) {
    steps.push({
      id: `${lesson.id}-dialogue`,
      kind: 'dialogue',
      kicker: 'живая ситуация',
      title: dialogue.title,
      dialogueId: dialogue.id,
    });
  }
  steps.push({
    id: `${lesson.id}-words`,
    kind: 'vocab',
    kicker: 'слова урока',
    title: 'Слова урока',
    pageSize: 4,
  });
  return steps;
}

export function extraQuizLinks(lesson) {
  const steps = lesson.steps?.length ? lesson.steps : buildExtraLessonSteps(lesson);
  const teachable = steps.filter((step) => step.kind === 'explain' || step.kind === 'listen' || step.kind === 'dialogue');
  const links = {};
  for (const question of lesson.quiz || []) {
    if (question.taughtInStep) {
      links[question.id] = { taughtInStep: question.taughtInStep, kind: question.kind || 'grammar' };
      continue;
    }
    let best = teachable[0];
    let bestScore = -1;
    for (const step of teachable) {
      const score = overlapScore(question, step);
      if (score > bestScore) {
        best = step;
        bestScore = score;
      }
    }
    links[question.id] = { taughtInStep: best?.id || `${lesson.id}-listen`, kind: question.kind || 'grammar' };
  }
  return links;
}
