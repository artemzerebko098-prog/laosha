import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.js';
import { lessons } from '../data/lessons.js';
import { dictionary, dictionaryById } from '../data/dictionary.js';
import { HSK1_OFFICIAL, HSK2_OFFICIAL } from '../data/hsk-official.js';
import { courseNewWordCounts, lessonMetaLine, migrateProgressRows } from '../shared/course.js';
import { auditLessonAlignment, groupLessonsByChapter } from '../shared/lesson-flow.js';
import { todayCopy } from '../shared/today.js';
import {
  CHAPTER_CHECKPOINTS,
  LEVEL_TESTS,
  PLACEMENT_QUESTIONS,
  recommendPlacement,
  scoreAssessment,
} from '../shared/assessments.js';
import { DIALOGUES, dialogueComplete } from '../shared/dialogues.js';
import { cardsForLevel } from '../shared/hsk.js';

function listen(app) {
  const server = http.createServer(app.handle);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, port });
    });
  });
}

async function call(port, pathname, { method = 'GET', token, body } = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Local-Date': '2026-12-21',
      'X-Timezone-Offset': '-180',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

test('each lesson stays within 12 new words and HSK lists stay complete', () => {
  const counts = courseNewWordCounts(lessons);
  for (const row of counts) {
    assert.ok(row.newCount <= 12, `${row.id} has ${row.newCount} new words`);
  }
  const covered = new Set(lessons.flatMap((lesson) => lesson.vocab.map((id) => dictionaryById.get(id)?.hanzi)));
  for (const hanzi of HSK1_OFFICIAL) assert.ok(covered.has(hanzi), `HSK 1 ${hanzi}`);
  for (const hanzi of HSK2_OFFICIAL) assert.ok(covered.has(hanzi), `HSK 2 ${hanzi}`);
  const leisure = ['relatives', 'meeting', 'hobbies', 'weekend', 'kitchen', 'daily'];
  assert.ok(leisure.every((id) => lessons.some((lesson) => lesson.id === id)));
});

test('lesson duration is a single source for Today and the route', () => {
  const first = lessons.find((lesson) => lesson.id === 'tones');
  assert.equal(first.minutes, 9);
  assert.match(todayCopy(1, { lessonTitle: first.title, lessonMinutes: first.minutes }).title, /9 мин/);
  assert.equal(lessonMetaLine(first), '9 слов · 9 мин');
  const app = fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
  assert.match(app, /lessonMinutes: firstLesson\?\.minutes \|\| 9/);
  assert.match(app, /lessonMetaLine\(lesson\)/);
});

test('theory titles and quizzes stay aligned across HSK 1 and HSK 2', () => {
  const hydrated = lessons.map((lesson) => ({
    ...lesson,
    vocabWords: lesson.vocab.map((id) => dictionaryById.get(id)).filter(Boolean),
  }));
  assert.deepEqual(auditLessonAlignment(hydrated), []);
  const daily = lessons.find((lesson) => lesson.id === 'daily');
  const familyStep = (daily.steps || []).find((step) => /семь/i.test(step.title || ''));
  assert.equal(familyStep, undefined);
});

test('legacy lesson ids migrate without losing completed progress', () => {
  const migrated = migrateProgressRows([
    { lesson_id: 'life', completed: 1, opened: 1, theory_done: 1 },
    { lesson_id: 'leisure', completed: 1, opened: 1, theory_done: 1 },
  ]);
  const ids = migrated.map((row) => row.lesson_id).sort();
  assert.ok(ids.includes('aboutme'));
  assert.ok(ids.includes('weather'));
  assert.ok(ids.includes('transport'));
  assert.ok(ids.includes('relatives'));
  assert.ok(ids.includes('daily'));
  assert.ok(migrated.every((row) => row.completed));
});

test('checkpoints, level tests, placement and dialogues are playable', () => {
  assert.equal(PLACEMENT_QUESTIONS.length >= 6 && PLACEMENT_QUESTIONS.length <= 8, true);
  const placed = scoreAssessment(PLACEMENT_QUESTIONS, PLACEMENT_QUESTIONS.map((item) => item.correct));
  assert.equal(placed.pct, 100);
  assert.equal(recommendPlacement(placed).level, 2);
  for (const checkpoint of Object.values(CHAPTER_CHECKPOINTS)) {
    assert.ok(checkpoint.questions.length >= 5, checkpoint.id);
    const scored = scoreAssessment(checkpoint.questions, checkpoint.questions.map((item) => item.correct));
    assert.equal(scored.passed, true);
  }
  for (const level of [1, 2]) {
    const testDef = LEVEL_TESTS[level];
    const skills = new Set(testDef.questions.map((item) => item.skill));
    assert.deepEqual([...skills].sort(), ['grammar', 'hanzi', 'listening', 'vocab']);
    const scored = scoreAssessment(testDef.questions, testDef.questions.map((item) => item.correct));
    assert.equal(scored.skills.length, 4);
  }
  for (const dialogue of Object.values(DIALOGUES)) {
    assert.ok(dialogue.steps.length >= 3 && dialogue.steps.length <= 4, dialogue.id);
    assert.equal(dialogueComplete(dialogue, dialogue.steps.map((step) => step.correct)), true);
  }
  const chapters = [
    ...groupLessonsByChapter(lessons.filter((lesson) => lesson.hskLevel === 1), 1),
    ...groupLessonsByChapter(lessons.filter((lesson) => lesson.hskLevel === 2), 2),
  ];
  for (const chapter of chapters) assert.ok(CHAPTER_CHECKPOINTS[chapter.id], chapter.id);
});

test('after HSK 1 lesson 1 the personal dictionary keeps all 9 words including 骂 and 麻', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-audit3-'));
  const app = await createApp({ dataPath: path.join(dir, 'test.sqlite') });
  const { server, port } = await listen(app);
  try {
    const guest = await call(port, '/api/auth/guest', { method: 'POST', body: {} });
    const token = guest.data.token;
    const lesson = lessons.find((item) => item.id === 'tones');
    const passed = await call(port, '/api/lessons/tones/quiz', {
      method: 'POST',
      token,
      body: { answers: lesson.quiz.map((item) => item.correct) },
    });
    assert.equal(passed.data.passed, true);
    const cards = await call(port, '/api/cards', { token });
    assert.equal(cards.data.cards.length, 9);
    const hanzi = cards.data.cards.map((card) => card.hanzi);
    assert.ok(hanzi.includes('骂'));
    assert.ok(hanzi.includes('麻'));
    const filteredHsk1 = cardsForLevel(cards.data.cards, dictionary, 1);
    assert.equal(filteredHsk1.length, 9);

    await call(port, '/api/me', { method: 'PATCH', token, body: { prefs: { hskLevel: 2 } } });
    const lessonsHsk2 = await call(port, '/api/lessons?hsk=2', { token });
    assert.equal(lessonsHsk2.data.lessons.filter((item) => item.completed).length, 0);
    const still = await call(port, '/api/cards', { token });
    assert.equal(still.data.cards.length, 9);
    const today = await call(port, '/api/today', { token });
    assert.equal(today.data.stats.lessonsCompleted, 1);
    assert.equal(today.data.nextLesson.id, 'greetings');

    const listed = await call(port, '/api/lessons', { token });
    const tones = listed.data.lessons.find((item) => item.id === 'tones');
    assert.equal(tones.minutes, 9);
    assert.equal(tones.shortTitle, tones.title);
    assert.equal(tones.title, 'Тоны и пиньинь');

    const placement = await call(port, '/api/placement', {
      method: 'POST',
      token,
      body: { answers: PLACEMENT_QUESTIONS.map((item) => item.correct) },
    });
    assert.equal(placement.status, 200);
    assert.ok(placement.data.recommendation.lessonId);

    const checkpoint = CHAPTER_CHECKPOINTS['first-steps'];
    const check = await call(port, '/api/checkpoints/first-steps', {
      method: 'POST',
      token,
      body: { answers: checkpoint.questions.map((item) => item.correct) },
    });
    assert.equal(check.data.result.passed, true);

    const level = await call(port, '/api/level-test/1', {
      method: 'POST',
      token,
      body: { answers: LEVEL_TESTS[1].questions.map((item) => item.correct) },
    });
    assert.equal(level.data.result.skills.length, 4);
  } finally {
    server.close();
    await app.close();
  }
});
