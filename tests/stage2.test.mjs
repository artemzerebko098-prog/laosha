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
  dailyPlanDone,
  resolveTodayState,
  todayCopy,
  todayRoute,
} from '../shared/today.js';
import {
  FIRST_WORD,
  isFirstWordCorrect,
  saveOnboardingPrefs,
  shuffledFirstWordOptions,
} from '../shared/onboarding.js';
import {
  createLessonFlow,
  groupLessonsByChapter,
  lessonVisualState,
  lessonVocabPages,
  nextLessonStep,
} from '../shared/lesson-flow.js';
import { filterDictionaryCards } from '../shared/dictionary-filters.js';
import {
  applyGameHit,
  applyGameMiss,
  cardsForGameSource,
  gameDoesNotMasterOnLuckyHit,
  summarizeGameRound,
} from '../shared/games-setup.js';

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

test('dynamic Today resolves four real user states', () => {
  assert.equal(resolveTodayState({ lessonsCompleted: 0, daily: {} }), 1);
  assert.equal(resolveTodayState({ lessonsCompleted: 1, daily: { cards: 0, writes: 0, games: 0 } }), 2);
  assert.equal(resolveTodayState({ lessonsCompleted: 3, daily: { cards: 1, writes: 0, games: 0 } }), 3);
  assert.equal(resolveTodayState({
    lessonsCompleted: 2,
    daily: { cards: 5, writes: 2, games: 1 },
    dailyGoal: 5,
  }), 4);
  assert.equal(todayCopy(1).cta, 'Начать первый урок');
  assert.match(todayCopy(1, { lessonMinutes: 9 }).title, /Тоны и пиньинь/);
  assert.match(todayCopy(1, { lessonMinutes: 9 }).title, /9 мин/);
  assert.doesNotMatch(todayCopy(1, { lessonMinutes: 9 }).title, /~5/);
  assert.equal(todayCopy(2, { wordCount: 9 }).cta, 'Закрепить слова');
  assert.equal(todayCopy(4).title, 'На сегодня всё готово');
  const route = todayRoute({ state: 2, daily: { cards: 0, writes: 0, games: 0 } });
  assert.equal(route[0].done, true);
  assert.match(route[1].title, /Закрепить 5 слов/);
  assert.equal(dailyPlanDone({ cards: 5, writes: 2, games: 1 }, 5), true);
});

test('step-by-step lesson flow keeps cheat-sheet content and chapter grouping', () => {
  const chapters = groupLessonsByChapter(lessons.filter((lesson) => (lesson.hskLevel || 1) === 1), 1);
  assert.deepEqual(chapters.map((chapter) => chapter.title), ['Первые шаги', 'Знакомство', 'Каждый день', 'В городе', 'Место и дела', 'О себе']);
  assert.equal(chapters[0].lessons.length, 2);
  const lesson1 = { ...lessons[0], vocabWords: lessons[0].vocab.map((id) => dictionaryById.get(id)) };
  const flow = createLessonFlow(lesson1);
  assert.equal(flow.stage, 'explain');
  const listen = nextLessonStep(flow, lesson1);
  assert.equal(listen.stage, 'listen');
  const check = nextLessonStep(listen, lesson1);
  assert.equal(check.stage, 'check');
  assert.deepEqual(lessonVocabPages(lesson1).map((page) => page.length), [3, 3, 3]);
  assert.equal(lessonVisualState({ completed: true }), 'completed');
  assert.equal(lessonVisualState({ id: 'tones', opened: true }, { currentId: 'tones' }), 'current');
  assert.ok(lessons[0].sections.length > 8);
});

test('dictionary filters split new, learning, hard, mastered, favorites and custom words', () => {
  const now = Date.parse('2026-12-21');
  const cards = [
    { hanzi: '你', repetitions: 0, intervalDays: 0, dueAt: '2026-12-20', dictId: 'ni', favorite: false, lapses: 0 },
    { hanzi: '好', repetitions: 1, intervalDays: 1, dueAt: '2026-12-22', dictId: 'hao', favorite: true, lapses: 0 },
    { hanzi: '我', repetitions: 3, intervalDays: 8, dueAt: '2026-12-30', dictId: 'wo', favorite: false, lapses: 0 },
    { hanzi: '谢谢你', repetitions: 0, intervalDays: 0, dueAt: '2026-12-20', dictId: null, favorite: false, lapses: 2 },
  ];
  assert.equal(filterDictionaryCards(cards, 'all', now).length, 4);
  assert.equal(filterDictionaryCards(cards, 'new', now).length, 0);
  assert.equal(filterDictionaryCards(cards, 'learning', now).map((card) => card.hanzi).sort().join(), '你,谢谢你');
  assert.equal(filterDictionaryCards(cards, 'reinforcing', now).map((card) => card.hanzi).join(), '好');
  assert.equal(filterDictionaryCards(cards, 'mastered', now).map((card) => card.hanzi).join(), '我');
  assert.equal(filterDictionaryCards(cards, 'favorites', now).map((card) => card.hanzi).join(), '好');
  assert.equal(filterDictionaryCards(cards, 'custom', now).map((card) => card.hanzi).join(), '谢谢你');
  assert.ok(filterDictionaryCards(cards, 'hard', now).some((card) => card.hanzi === '谢谢你'));
});

test('a lucky game hit does not master a word while a miss flags review', () => {
  const fresh = { hanzi: '妈', repetitions: 0, intervalDays: 0, lapses: 0 };
  const afterHit = applyGameHit(fresh);
  assert.equal(gameDoesNotMasterOnLuckyHit(fresh, afterHit), true);
  assert.equal(afterHit.repetitions, 0);
  assert.equal(afterHit.mastered, false);
  const afterMiss = applyGameMiss(fresh, new Date('2026-12-21T00:00:00.000Z'));
  assert.equal(afterMiss.needsReview, true);
  assert.equal(afterMiss.lapses, 1);
  const summary = summarizeGameRound({
    hits: 4,
    misses: 2,
    missedWords: [{ hanzi: '马' }, { hanzi: '马' }, { hanzi: '骂' }],
    score: 80,
    best: 40,
  });
  assert.equal(summary.correct, 4);
  assert.equal(summary.reviewWords.length, 2);
  assert.equal(summary.record, true);
  const lastLessonPool = cardsForGameSource(
    [{ hanzi: '妈', dictId: 'ma-mom', pinyin: 'mā', translation: 'мама' }],
    [...dictionaryById.values()],
    { source: 'last', lessons: [{ id: 'tones', number: 1, completed: true, vocab: lessons[0].vocab }] },
  );
  assert.equal(lastLessonPool[0].hanzi, '妈');
});

test('onboarding saves daily goal and first word, favorite and undo review work', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-stage2-'));
  const app = await createApp({ dataPath: path.join(dir, 'test.sqlite') });
  const { server, port } = await listen(app);
  try {
    const options = shuffledFirstWordOptions(() => 0.2);
    assert.equal(options.length, 3);
    assert.ok(options.includes('Привет'));
    assert.equal(isFirstWordCorrect('Привет'), true);
    assert.equal(FIRST_WORD.hanzi, '你好');
    const saved = saveOnboardingPrefs({}, { dailyGoal: 15, chineseLevel: 'zero', onboardingDone: true });
    assert.equal(saved.dailyGoal, 15);

    const guest = await call(port, '/api/auth/guest', { method: 'POST', body: {} });
    const token = guest.data.token;
    const onboard = await call(port, '/api/onboarding/complete', {
      method: 'POST',
      token,
      body: { chineseLevel: 'zero', dailyGoal: 10, firstWordLearned: true },
    });
    assert.equal(onboard.status, 200);
    assert.equal(onboard.data.user.prefs.dailyGoal, 10);
    assert.equal(onboard.data.user.prefs.onboardingDone, true);
    assert.ok(onboard.data.cards.some((card) => card.hanzi === '你好'));

    const patched = await call(port, '/api/me', {
      method: 'PATCH',
      token,
      body: { prefs: { dailyGoal: 15, audioSpeed: 0.65, theme: 'system' } },
    });
    assert.equal(patched.data.user.prefs.dailyGoal, 15);
    assert.equal(patched.data.user.prefs.audioSpeed, 0.65);

    const me = await call(port, '/api/me', { token });
    assert.equal(me.data.user.prefs.dailyGoal, 15);

    const card = onboard.data.cards.find((item) => item.hanzi === '你好');
    const fav = await call(port, `/api/cards/${card.id}`, {
      method: 'PATCH',
      token,
      body: { favorite: true },
    });
    assert.equal(fav.data.card.favorite, true);

    const reviewed = await call(port, `/api/cards/${card.id}/review`, {
      method: 'POST',
      token,
      body: { rating: 'good' },
    });
    assert.equal(reviewed.data.card.repetitions, 1);
    const undone = await call(port, `/api/cards/${card.id}/undo-review`, { method: 'POST', token, body: {} });
    assert.equal(undone.status, 200);
    assert.equal(undone.data.card.repetitions, 0);

    const calendar = await call(port, '/api/calendar?month=2026-12', { token });
    assert.equal(calendar.status, 200);
    assert.ok(Array.isArray(calendar.data.days));

    const game = await call(port, '/api/game/result', {
      method: 'POST',
      token,
      body: {
        game: 'catcher',
        score: 20,
        hits: [{ hanzi: '你好', pinyin: 'nǐ hǎo', translation: 'привет' }],
        misses: [{ hanzi: '你好', pinyin: 'nǐ hǎo', translation: 'привет' }],
      },
    });
    assert.equal(game.status, 200);
    const afterGame = await call(port, '/api/cards', { token });
    const nihao = afterGame.data.cards.find((item) => item.hanzi === '你好');
    assert.equal(nihao.repetitions, 0);
    assert.ok(!(nihao.repetitions >= 2 || nihao.intervalDays >= 6));
  } finally {
    server.close();
    await app.close();
  }
});
