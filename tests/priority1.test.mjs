import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.js';
import { lessons } from '../data/lessons.js';
import { dictionaryById } from '../data/dictionary.js';
import {
  auditQuizSteps,
  buildLessonSteps,
  lessonVocabPages,
  metWordsPhrase,
} from '../shared/lesson-flow.js';
import { knowledgeProgress } from '../shared/study.js';
import { DICTIONARY_FILTERS } from '../shared/dictionary-filters.js';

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

test('every quiz question points to a mandatory step of the same lesson', () => {
  assert.deepEqual(auditQuizSteps(lessons), []);
  for (const lesson of lessons) {
    const steps = buildLessonSteps({
      ...lesson,
      vocabWords: lesson.vocab.map((id) => dictionaryById.get(id)).filter(Boolean),
    });
    const ids = new Set(steps.flatMap((step) => [step.id, step.baseId]));
    assert.ok(steps.length >= 4, lesson.id);
    assert.equal(steps.some((step) => step.id === 'cheat' || step.kind === 'cheat'), false);
    for (const question of lesson.quiz) {
      assert.ok(question.taughtInStep, question.id);
      assert.ok(ids.has(question.taughtInStep), `${question.id} -> ${question.taughtInStep}`);
      const step = steps.find((item) => item.id === question.taughtInStep || item.baseId === question.taughtInStep);
      assert.ok(step, question.id);
      assert.notEqual(step.kind, 'cheat');
    }
  }
  const lesson1 = lessons[0];
  const sandhi = buildLessonSteps(lesson1).find((step) => step.id === 'tones-sandhi');
  const breath = buildLessonSteps(lesson1).find((step) => step.id === 'tones-breath');
  assert.match(sandhi.paragraphs.join(' '), /nǐ hǎo/);
  assert.match(sandhi.paragraphs.join(' '), /hěn hǎo/);
  assert.match(breath.paragraphs.join(' '), /q/);
  assert.match(breath.paragraphs.join(' '), /j/);
});

test('lesson 1 words are split into even groups of three', () => {
  const lesson1 = {
    ...lessons[0],
    vocabWords: lessons[0].vocab.map((id) => dictionaryById.get(id)).filter(Boolean),
  };
  assert.equal(lesson1.vocabWords.length, 9);
  assert.deepEqual(lessonVocabPages(lesson1).map((page) => page.length), [3, 3, 3]);
});

test('word statuses and lesson completion copy stay consistent', () => {
  assert.equal(metWordsPhrase(1), 'Ты познакомился с 1 новым словом');
  assert.equal(metWordsPhrase(2), 'Ты познакомился с 2 новыми словами');
  assert.equal(metWordsPhrase(9), 'Ты познакомился с 9 новыми словами');
  assert.deepEqual(
    DICTIONARY_FILTERS.filter((item) => ['new', 'learning', 'reinforcing', 'mastered'].includes(item.id)).map((item) => item.label),
    ['Новые', 'Изучаю', 'Закрепляю', 'Выучено'],
  );
  assert.ok(DICTIONARY_FILTERS.some((item) => item.id === 'hsk1'));
  assert.ok(DICTIONARY_FILTERS.some((item) => item.id === 'custom' && item.label === 'Мои слова'));
  const knowledge = knowledgeProgress([
    { repetitions: 0, intervalDays: 0, dueAt: '2099-01-01' },
    { repetitions: 1, intervalDays: 1, dueAt: '2099-01-01' },
    { repetitions: 3, intervalDays: 8, dueAt: '2099-01-01' },
  ], Date.parse('2026-12-21'), { courseNew: 12 });
  assert.equal(knowledge.new, 12);
  assert.equal(knowledge.learning, 1);
  assert.equal(knowledge.reinforcing, 1);
  assert.equal(knowledge.mastered, 1);
  const app = fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
  assert.match(app, /metWordsPhrase/);
  assert.doesNotMatch(app, /Выучено слов/);
});

test('a lesson quiz miss enters the shared error queue and closes after a correct review', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-priority1-'));
  const app = await createApp({ dataPath: path.join(dir, 'test.sqlite') });
  const { server, port } = await listen(app);
  try {
    const guest = await call(port, '/api/auth/guest', { method: 'POST', body: {} });
    const token = guest.data.token;
    const lesson = lessons[0];
    const answers = lesson.quiz.map((question) => (
      question.id === 'tones-q2' ? 'q всегда звонкий' : question.correct
    ));
    const quiz = await call(port, `/api/lessons/${lesson.id}/quiz`, {
      method: 'POST',
      token,
      body: { answers },
    });
    assert.equal(quiz.status, 200);
    assert.equal(quiz.data.passed, true);
    assert.equal(quiz.data.score, 4);

    const queue = await call(port, '/api/errors', { token });
    assert.equal(queue.data.errors.length, 1);
    const miss = queue.data.errors[0];
    assert.equal(miss.questionId, 'tones-q2');
    assert.equal(miss.kind, 'pronunciation');
    assert.match(miss.explanation, /выдох/);
    assert.equal(miss.payload.taughtInStep, 'tones-breath');

    const wrong = await call(port, '/api/errors/resolve', {
      method: 'POST',
      token,
      body: { id: miss.id, picked: 'q всегда звонкий' },
    });
    assert.equal(wrong.data.resolved, false);
    const still = await call(port, '/api/errors', { token });
    assert.equal(still.data.errors.length, 1);

    const right = await call(port, '/api/errors/resolve', {
      method: 'POST',
      token,
      body: { id: miss.id, picked: 'q произносят с сильным придыханием' },
    });
    assert.equal(right.data.resolved, true);
    const cleared = await call(port, '/api/errors', { token });
    assert.equal(cleared.data.errors.length, 0);

    await call(port, '/api/lessons/tones/progress', {
      method: 'POST',
      token,
      body: { opened: true, stepIndex: 4 },
    });
    const resumed = await call(port, '/api/lessons/tones', { token });
    assert.equal(resumed.data.lesson.stepIndex, 4);
    assert.ok(resumed.data.lesson.steps.some((step) => step.id === 'tones-sandhi'));
  } finally {
    server.close();
    await app.close();
  }
});
