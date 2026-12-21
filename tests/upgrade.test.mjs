import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.js';
import { schedule } from '../shared/srs.js';
import { applyActivity, displayStreak } from '../shared/streak.js';
import { checkSentence, dealTiles, sentenceSignature } from '../shared/sentences.js';
import { quizPassed } from '../shared/progress.js';
import { lessons } from '../data/lessons.js';
import { dictionaryById } from '../data/dictionary.js';
import { CONTACTS } from '../public/js/config.js';
import { SCHEMA_SQL, storageKindFromEnv, toPostgresSql } from '../server/db.js';

function listen(app) {
  const server = http.createServer(app.handle);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, port });
    });
  });
}

async function call(port, pathname, { method = 'GET', token, body, headers = {} } = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'X-Local-Date': '2026-12-21',
      'X-Timezone-Offset': '-180',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

test('hard and good never share the same interval on a new card', () => {
  const now = new Date('2026-12-21T00:00:00.000Z');
  const fresh = { ease: 2.5, repetitions: 0, interval_days: 0, lapses: 0 };
  const hard = schedule(fresh, 'hard', now);
  const good = schedule(fresh, 'good', now);
  const easy = schedule(fresh, 'easy', now);
  const again = schedule(fresh, 'again', now);
  assert.equal(again.label, '10 мин');
  assert.equal(hard.interval_days, 0.5);
  assert.equal(hard.label, '12 ч');
  assert.equal(good.interval_days, 1);
  assert.equal(easy.interval_days, 4);
  assert.notEqual(hard.interval_days, good.interval_days);
  assert.ok(hard.ease < good.ease);
});

test('local streak stays honest and a tea freeze covers one missed day', () => {
  const stale = displayStreak({
    lastOn: '2026-12-16',
    streak: 4,
    freezes: 1,
    today: '2026-12-21',
  });
  assert.equal(stale.streak, 0);
  assert.equal(stale.active, false);
  assert.equal(stale.welcomeBack, true);

  const protectedDay = displayStreak({
    lastOn: '2026-12-19',
    streak: 4,
    freezes: 1,
    today: '2026-12-21',
  });
  assert.equal(protectedDay.active, true);
  assert.equal(protectedDay.protected, true);
  assert.equal(protectedDay.streak, 4);

  const continued = applyActivity({
    lastOn: '2026-12-20',
    streak: 4,
    freezes: 1,
    today: '2026-12-21',
  });
  assert.equal(continued.streak, 5);
  assert.equal(continued.awardedFreeze, true);
  assert.equal(continued.freezes, 2);

  const frozen = applyActivity({
    lastOn: '2026-12-19',
    streak: 4,
    freezes: 1,
    today: '2026-12-21',
  });
  assert.equal(frozen.usedFreeze, true);
  assert.equal(frozen.streak, 5);
  assert.equal(frozen.freezes, 1);
});

test('sentence builder checks zh+py pairs and never deals the answer order', () => {
  const mama = lessons[0].sentences.find((item) => item.id === 'tones-3');
  assert.equal(mama.tiles.length >= 3, true);
  assert.equal(checkSentence(mama.tiles, mama), true);
  assert.equal(checkSentence([
    { zh: '妈', py: 'ma' },
    { zh: '妈', py: 'mā' },
    { zh: '你', py: 'nǐ' },
    { zh: '好', py: 'hǎo' },
  ], mama), false);

  for (const lesson of lessons) {
    for (const sentence of lesson.sentences) {
      assert.ok(sentence.tiles.length >= 3 && sentence.tiles.length <= 5, sentence.id);
      const dealt = dealTiles(sentence, () => 0.99);
      assert.notEqual(sentenceSignature(dealt), sentenceSignature(sentence.tiles));
    }
  }
});

test('lesson 1 phonetics, dictionary examples and contacts are corrected', () => {
  const tones = lessons[0];
  const blob = JSON.stringify(tones);
  assert.equal(blob.includes('без грубого придыхания'), false);
  assert.match(blob, /сильн.+придыхан/);
  assert.match(blob, /ní hǎo/);
  assert.match(blob, /hén hǎo/);
  assert.match(blob, /"j","q"/);
  const nian = dictionaryById.get('nian');
  const cuo = dictionaryById.get('cuo');
  const yi = dictionaryById.get('yi');
  const zuotian = dictionaryById.get('zuotian');
  assert.ok(nian.examples.every((item) => item.zh.includes('年')));
  assert.ok(cuo.examples.every((item) => item.zh.includes('错')));
  assert.ok(yi.examples.every((item) => item.zh.includes('一')));
  assert.ok(zuotian.examples.every((item) => item.zh.includes('昨天')));
  assert.equal(CONTACTS.email, 'artemzerebko098@gmail.com');
  assert.equal(CONTACTS.telegram, 'target_dom');
  assert.equal(CONTACTS.telegramUrl, 'https://t.me/target_dom');
  assert.equal(quizPassed(3, 4), true);
  assert.equal(quizPassed(2, 4), false);
});

test('postgres adapter SQL stays dialect-safe and schema covers new tables', () => {
  assert.equal(storageKindFromEnv({}), 'sqlite');
  assert.equal(storageKindFromEnv({ DATABASE_URL: 'postgres://example' }), 'postgres');
  assert.equal(toPostgresSql('SELECT * FROM users WHERE id = ? AND email = ?'), 'SELECT * FROM users WHERE id = $1 AND email = $2');
  for (const table of ['users', 'cards', 'daily_progress', 'errors', 'seals', 'lesson_progress']) {
    assert.match(SCHEMA_SQL, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  }
  assert.match(SCHEMA_SQL, /opened INTEGER NOT NULL DEFAULT 0/);
  assert.match(SCHEMA_SQL, /favorite INTEGER NOT NULL DEFAULT 0/);
  assert.match(SCHEMA_SQL, /theory_done INTEGER NOT NULL DEFAULT 0/);
  assert.match(SCHEMA_SQL, /streak_freezes/);
});

test('errors, lesson quiz unlock and local activity work on sqlite', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-upgrade-'));
  const app = await createApp({ dataPath: path.join(dir, 'test.sqlite') });
  const { server, port } = await listen(app);
  try {
    const guest = await call(port, '/api/auth/guest', { method: 'POST', body: {} });
    const token = guest.data.token;
    const me = await call(port, '/api/me', { token });
    assert.equal(me.data.stats.cards, 0);
    assert.equal(me.data.stats.lessonsCompleted, 0);
    assert.equal(me.data.user.streakFreezes, 1);

    const missed = await call(port, '/api/errors', {
      method: 'POST',
      token,
      body: { hanzi: '你', pinyin: 'nǐ', translation: 'ты', source: 'quiz' },
    });
    assert.equal(missed.status, 200);
    const queue = await call(port, '/api/errors', { token });
    assert.equal(queue.data.errors.length, 1);
    assert.equal(queue.data.errors[0].hanzi, '你');

    const lesson = lessons[0];
    const answers = lesson.quiz.map((item) => item.correct);
    const passed = await call(port, `/api/lessons/${lesson.id}/quiz`, {
      method: 'POST',
      token,
      body: { answers },
    });
    assert.equal(passed.data.passed, true);
    assert.ok(passed.data.imported.added >= 1);
    assert.ok(passed.data.cards.length >= 1);
    assert.equal(passed.data.stats.lessonsCompleted, 1);
    assert.ok(passed.data.stats.seals.includes('first-sip'));
    assert.ok(passed.data.stats.seals.includes('tone-master'));

    const failed = await call(port, '/api/lessons/greetings/quiz', {
      method: 'POST',
      token,
      body: { answers: ['нет', 'нет', 'нет', 'нет'] },
    });
    assert.equal(failed.data.passed, false);
    assert.equal(failed.data.stats.lessonsCompleted, 1);

    const activity = await call(port, '/api/activity', {
      method: 'POST',
      token,
      body: { kind: 'write', count: 2, memory: true, localDate: '2026-12-21', tzOffset: -180 },
    });
    assert.equal(activity.data.daily.writes, 2);
    assert.equal(activity.data.stats.streakActive, true);

    const staleUser = await call(port, '/api/me', {
      token,
      headers: { 'X-Local-Date': '2026-12-28', 'X-Timezone-Offset': '-180' },
    });
    assert.equal(staleUser.data.stats.streak, 0);
    assert.equal(staleUser.data.stats.welcomeBack, true);
  } finally {
    server.close();
    await app.close();
  }
});
