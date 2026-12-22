function listenItems(lesson) {
  const items = [];
  for (const section of lesson.sections || []) {
    if (section.type === 'audio' || section.type === 'tones') {
      for (const item of section.items || []) items.push(item);
    }
  }
  return items.slice(0, 8);
}

function grammarSection(lesson) {
  return (lesson.sections || []).find((section) => section.type === 'h') || null;
}

function grammarParagraph(lesson) {
  const sections = lesson.sections || [];
  const headingIndex = sections.findIndex((section) => section.type === 'h');
  if (headingIndex < 0) return lesson.summary;
  const next = sections.slice(headingIndex + 1).find((section) => section.type === 'p' || section.type === 'formula' || section.type === 'callout');
  if (!next) return lesson.summary;
  return next.text || lesson.summary;
}

export function buildExtraLessonSteps(lesson) {
  const listen = listenItems(lesson);
  const firstQuiz = lesson.quiz?.[0];
  return [
    {
      id: `${lesson.id}-intro`,
      kind: 'explain',
      kicker: 'коротко о главном',
      title: lesson.title,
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
    {
      id: `${lesson.id}-grammar`,
      kind: 'explain',
      kicker: 'как это работает',
      title: grammarSection(lesson)?.text || 'Главное правило',
      paragraphs: [grammarParagraph(lesson)],
      samples: listen.slice(0, 3),
    },
    {
      id: `${lesson.id}-words`,
      kind: 'vocab',
      kicker: 'слова урока',
      title: 'Слова урока',
      pageSize: 4,
    },
  ];
}

export function extraQuizLinks(lesson) {
  const links = {};
  for (const question of lesson.quiz || []) {
    const taughtInStep = question.id === lesson.quiz[0]?.id ? `${lesson.id}-check` : `${lesson.id}-grammar`;
    links[question.id] = { taughtInStep, kind: 'grammar' };
  }
  if (lesson.quiz?.[0]) links[lesson.quiz[0].id] = { taughtInStep: `${lesson.id}-listen`, kind: 'grammar' };
  return links;
}
