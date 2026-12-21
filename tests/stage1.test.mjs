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
  answersInOriginalOrder,
  correctIndexes,
  isCorrectPick,
  prepareQuiz,
  scoreAnswers,
} from '../shared/quiz.js';
import {
  filterSentencesByCards,
  knowledgeProgress,
  lessonButtonLabel,
  sentenceIsStudied,
  todayPrimaryAction,
} from '../shared/study.js';
import { dailyPlan, teaSteps } from '../shared/progress.js';
import { gamePool } from '../shared/arcade.js';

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

function lesson1Cards() {
  return lessons[0].vocab.map((id) => {
    const word = dictionaryById.get(id);
    return { hanzi: word.hanzi, pinyin: word.pinyin, translation: word.ru, dictId: word.id, repetitions: 0 };
  });
}

test('quiz options shuffle and scoring follows id, not visual index', () => {
  const quiz = lessons[0].quiz;
  assert.equal(quiz.length, 5);
  const seenOrders = new Set();
  let allFirst = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    let n = seed;
    const rng = () => {
      n = (n * 16807) % 2147483647;
      return (n % 1000) / 1000;
    };
    const prepared = prepareQuiz(quiz, { shuffleQuestions: true, rng });
    seenOrders.add(prepared.map((question) => question.options.map((option) => option.id).join(',')).join('|'));
    const indexes = correctIndexes(prepared);
    if (indexes.every((index) => index === 0)) allFirst += 1;
    for (const question of prepared) {
      const correct = question.options.find((option) => option.id === question.correctId);
      assert.ok(correct);
      assert.equal(isCorrectPick(question, correct.id), true);
      assert.equal(isCorrectPick(question, correct.text), true);
      const wrong = question.options.find((option) => option.id !== question.correctId);
      assert.equal(isCorrectPick(question, wrong.id), false);
    }
    const answersById = Object.fromEntries(prepared.map((question) => [question.id, question.correctId]));
    const submitted = answersInOriginalOrder(quiz, answersById);
    const scored = scoreAnswers(quiz, submitted);
    assert.equal(scored.score, quiz.length);
  }
  assert.ok(seenOrders.size > 1, 'option order should change across shuffles');
  assert.ok(allFirst < 40, 'a 5-question quiz should not keep every correct answer in position 0');
});

test('every lesson quiz question has a Russian explanation', () => {
  for (const lesson of lessons) {
    for (const question of lesson.quiz) {
      assert.ok(question.id, `${lesson.id} question id`);
      assert.ok(question.explanation && question.explanation.length > 20, question.id);
      assert.match(question.explanation, /[А-Яа-яЁё]/);
    }
  }
  assert.match(lessons[0].quiz[1].explanation, /выдох/);
});

test('lesson 1 sentences stay inside lesson 1 vocabulary', () => {
  const cards = lesson1Cards();
  assert.equal(cards.length, 9);
  const lesson1 = lessons[0].sentences;
  assert.ok(lesson1.length >= 6);
  for (const sentence of lesson1) {
    assert.equal(sentenceIsStudied(sentence, cards), true, sentence.id);
  }
  const greet = lessons[1].sentences[0];
  assert.equal(sentenceIsStudied(greet, cards), false);
  const filtered = filterSentencesByCards(lessons.flatMap((lesson) => lesson.sentences), cards);
  assert.ok(filtered.length >= 6);
  assert.equal(filtered.some((sentence) => sentence.tiles.some((tile) => tile.zh === '您' || tile.zh === '老师')), false);
});

test('default game pool does not fall back to the whole course', () => {
  const empty = gamePool([], [{ hanzi: '你', pinyin: 'nǐ', ru: 'ты', hsk: 1 }], { fallback: false });
  assert.equal(empty.length, 0);
  const studied = gamePool(lesson1Cards(), [], { fallback: false });
  assert.equal(studied.length, 9);
  assert.equal(studied.some((item) => item.hanzi === '您' || item.hanzi === '老师'), false);
});

test('lesson buttons stay honest and lesson 2 is not continue before open', () => {
  assert.equal(lessonButtonLabel({ number: 2 }, { opened: false }), 'Начать урок 2');
  assert.equal(lessonButtonLabel({ number: 2 }, { opened: true }), 'Продолжить урок 2');
  assert.equal(lessonButtonLabel({ number: 1 }, { opened: true, theoryDone: true }), 'Пройти зачёт');
  assert.equal(lessonButtonLabel({ number: 1, completed: true }, { completed: true, quizScore: 5, quizTotal: 5 }), 'Повторить урок');
  assert.equal(lessonButtonLabel({ number: 1, completed: true }, { completed: true, quizScore: 4, quizTotal: 5 }), 'Разобрать ошибки');
  const action = todayPrimaryAction({
    lessons: [
      { id: 'tones', number: 1, completed: true, opened: true },
      { id: 'greetings', number: 2, completed: false, opened: false },
    ],
    cards: lesson1Cards(),
    daily: { cards: 0 },
  });
  assert.equal(action.kind, 'consolidate');
  assert.match(action.primaryLabel, /Закрепить 9/);
  assert.equal(action.secondaryLabel, 'Начать урок 2');
});

test('daily mini-round ignores lesson completion and knowledge splits new vs due', () => {
  const tea = teaSteps({ cards: 0, writes: 0, quizzes: 0, lessons: 1, games: 0, sentences: 0 });
  assert.equal(tea.mini, 0);
  const afterQuiz = teaSteps({ quizzes: 1, lessons: 1 });
  assert.equal(afterQuiz.mini, 1);
  const plan = dailyPlan({ cards: 0, writes: 0 }, { kind: 'quizPerfect', title: 'Пройди квиз на 5/5', current: 0, goal: 5, done: false });
  assert.equal(plan.rows.every((row) => row.action), true);
  const knowledge = knowledgeProgress([
    { repetitions: 0, intervalDays: 0, dueAt: '2020-01-01' },
    { repetitions: 1, intervalDays: 1, dueAt: '2099-01-01' },
    { repetitions: 3, intervalDays: 8, dueAt: '2099-01-01' },
  ], Date.parse('2026-12-21'));
  assert.equal(knowledge.new, 0);
  assert.equal(knowledge.learning, 1);
  assert.equal(knowledge.reinforcing, 1);
  assert.equal(knowledge.mastered, 1);
  assert.equal(knowledge.due, 1);
});

test('lesson open state, quiz scoring and lesson quiz do not fill daily quiz counter', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-stage1-'));
  const app = await createApp({ dataPath: path.join(dir, 'test.sqlite') });
  const { server, port } = await listen(app);
  try {
    const guest = await call(port, '/api/auth/guest', { method: 'POST', body: {} });
    const token = guest.data.token;
    const before = await call(port, '/api/lessons', { token });
    assert.equal(before.data.lessons[1].status, 'not_started');
    assert.equal(before.data.lessons[1].opened, false);

    const opened = await call(port, '/api/lessons/tones', { token });
    assert.equal(opened.data.lesson.opened, true);
    const listed = await call(port, '/api/lessons', { token });
    assert.equal(listed.data.lessons[0].opened, true);
    assert.equal(listed.data.lessons[1].opened, false);

    const lesson = lessons[0];
    const prepared = prepareQuiz(lesson.quiz, { shuffleQuestions: true, rng: () => 0.91 });
    const answersById = Object.fromEntries(prepared.map((question) => [question.id, question.correctId]));
    const passed = await call(port, `/api/lessons/${lesson.id}/quiz`, {
      method: 'POST',
      token,
      body: { answers: answersInOriginalOrder(lesson.quiz, answersById) },
    });
    assert.equal(passed.data.passed, true);
    assert.equal(passed.data.stats.lessonsCompleted, 1);
    assert.equal(passed.data.stats.daily.lessons, 1);
    assert.equal(passed.data.stats.daily.quizzes, 0);
    assert.equal(passed.data.stats.tea.mini, 0);
    assert.equal(passed.data.stats.knowledge.learning, 9);
    assert.equal(passed.data.stats.knowledge.mastered, 0);

    const after = await call(port, '/api/lessons', { token });
    assert.equal(after.data.lessons[0].completed, true);
    assert.equal(after.data.lessons[1].status, 'not_started');
  } finally {
    server.close();
    await app.close();
  }
});
