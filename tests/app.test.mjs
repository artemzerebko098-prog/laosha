import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.js';
import { dictionary } from '../data/dictionary.js';
import { lessons } from '../data/lessons.js';
import { numberedToMarked, suggestWords } from '../shared/pinyin.js';
import { schedule } from '../shared/srs.js';
import { signInitData, verifyInitData } from '../server/telegram.js';

const BOT = '123456:TESTTOKEN';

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
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

test('dictionary, pinyin and lessons are ready', () => {
  assert.ok(dictionary.length >= 200);
  assert.equal(lessons.length, 8);
  const ma = suggestWords(dictionary, 'ma', 5).map((word) => word.hanzi);
  assert.deepEqual(ma, ['妈', '麻', '马', '骂', '吗']);
  assert.equal(suggestWords(dictionary, 'nihao', 1)[0].hanzi, '你好');
  assert.equal(numberedToMarked('ni3 hao3'), 'nǐ hǎo');
  const ids = new Set(dictionary.map((word) => word.id));
  for (const lesson of lessons) {
    for (const id of lesson.vocab) assert.ok(ids.has(id), `${lesson.id} missing ${id}`);
    assert.ok(lesson.sentences.length >= 3);
  }
});

test('sm-2 again returns in ten minutes and good grows the interval', () => {
  const now = new Date('2026-12-19T00:00:00.000Z');
  const again = schedule({ ease: 2.5, repetitions: 2, interval_days: 6, lapses: 0 }, 'again', now);
  assert.equal(again.repetitions, 0);
  assert.equal(new Date(again.due_at).getTime() - now.getTime(), 10 * 60 * 1000);
  const good = schedule({ ease: 2.5, repetitions: 0, interval_days: 0, lapses: 0 }, 'good', now);
  assert.equal(good.interval_days, 1);
  const later = schedule({ ease: good.ease, repetitions: good.repetitions, interval_days: good.interval_days, lapses: 0 }, 'good', now);
  assert.equal(later.interval_days, 6);
});

test('guest deck, review, notes, lesson import and email sync', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-'));
  const app = createApp({ dataPath: path.join(dir, 'test.sqlite'), botToken: BOT });
  const { server, port } = await listen(app);
  try {
    const health = await call(port, '/api/health');
    assert.equal(health.data.name, 'Лаоша');

    const guest = await call(port, '/api/auth/guest', { method: 'POST', body: {} });
    assert.equal(guest.status, 200);
    const token = guest.data.token;
    const cards = await call(port, '/api/cards', { token });
    assert.ok(cards.data.cards.length >= 10);
    const first = cards.data.cards[0];

    const reviewed = await call(port, `/api/cards/${first.id}/review`, {
      method: 'POST',
      token,
      body: { rating: 'good' },
    });
    assert.equal(reviewed.status, 200);
    assert.equal(reviewed.data.card.repetitions, 1);
    assert.ok(new Date(reviewed.data.card.dueAt).getTime() > Date.now());

    const noted = await call(port, `/api/cards/${first.id}`, {
      method: 'PATCH',
      token,
      body: { notes: 'повторить вечером' },
    });
    assert.equal(noted.data.card.notes, 'повторить вечером');

    const imported = await call(port, '/api/cards/import', {
      method: 'POST',
      token,
      body: { lessonId: 'tones' },
    });
    assert.ok(imported.data.added >= 1);
    const again = await call(port, '/api/cards/import', {
      method: 'POST',
      token,
      body: { lessonId: 'tones' },
    });
    assert.equal(again.data.added, 0);

    const custom = await call(port, '/api/cards', {
      method: 'POST',
      token,
      body: { hanzi: '谢谢你', pinyin: 'xièxie nǐ', translation: 'спасибо тебе', examples: [], notes: '' },
    });
    assert.equal(custom.status, 200);

    const registered = await call(port, '/api/auth/register', {
      method: 'POST',
      token,
      body: { email: 'anna@example.com', password: 'secret1' },
    });
    assert.equal(registered.status, 200);
    assert.equal(registered.data.user.email, 'anna@example.com');

    const other = await call(port, '/api/auth/guest', { method: 'POST', body: {} });
    const login = await call(port, '/api/auth/login', {
      method: 'POST',
      token: other.data.token,
      body: { email: 'anna@example.com', password: 'secret1' },
    });
    assert.equal(login.status, 200);
    const synced = await call(port, '/api/cards', { token: login.data.token });
    const syncedCard = synced.data.cards.find((card) => card.id === first.id) || synced.data.cards.find((card) => card.hanzi === first.hanzi);
    assert.equal(syncedCard.notes, 'повторить вечером');
    assert.equal(syncedCard.repetitions, 1);
    assert.ok(synced.data.cards.some((card) => card.hanzi === '谢谢你'));

    const bad = await call(port, '/api/auth/login', {
      method: 'POST',
      body: { email: 'anna@example.com', password: 'nope' },
    });
    assert.equal(bad.status, 401);

    const initData = signInitData({
      auth_date: String(Math.floor(Date.now() / 1000)),
      user: JSON.stringify({ id: 4242, first_name: 'Анна', username: 'anna' }),
    }, BOT);
    assert.equal(verifyInitData(initData, BOT).ok, true);
    assert.equal(verifyInitData(initData, 'wrong').ok, false);
    const telegram = await call(port, '/api/auth/telegram', {
      method: 'POST',
      body: { initData },
    });
    assert.equal(telegram.status, 200);
    assert.equal(telegram.data.telegramVerified, true);
    assert.equal(telegram.data.user.telegramId, '4242');

    const page = await fetch(`http://127.0.0.1:${port}/`);
    const html = await page.text();
    assert.match(html, /<title>Лаоша<\/title>/);
    assert.match(html, /telegram-web-app\.js/);
    assert.match(html, /laosha-avatar\.jpg/);
    assert.match(html, /laosha-praise\.jpg/);
    assert.match(html, /laosha\.theme/);
    assert.match(html, /id="tour"/);
    assert.match(html, /rel="manifest"/);
    assert.match(html, /apple-touch-icon\.png/);
    assert.match(html, /apple-mobile-web-app-status-bar-style/);

    for (const pathname of [
      '/manifest.webmanifest',
      '/icons/icon-192.png',
      '/icons/icon-512.png',
      '/icons/apple-touch-icon.png',
      '/sw.js',
    ]) {
      const asset = await fetch(`http://127.0.0.1:${port}${pathname}`);
      assert.equal(asset.status, 200, pathname);
    }
    const manifest = await fetch(`http://127.0.0.1:${port}/manifest.webmanifest`);
    assert.match(manifest.headers.get('content-type') || '', /manifest\+json|json/);
    const manifestBody = await manifest.json();
    assert.equal(manifestBody.name, 'Лаоша — китайский язык');
    assert.equal(manifestBody.short_name, 'Лаоша');
    assert.equal(manifestBody.display, 'standalone');
    assert.equal(manifestBody.start_url, '/');

    const vendor = await fetch(`http://127.0.0.1:${port}/vendor/hanzi-writer.js`);
    assert.equal(vendor.status, 200);
    assert.match(await vendor.text(), /HanziWriter/);

    const badHanzi = await call(port, '/api/hanzi/abc');
    assert.equal(badHanzi.status, 400);
  } finally {
    server.close();
    app.close();
  }
});

test('hanzi stroke data loads for a common character', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-hanzi-'));
  const app = createApp({ dataPath: path.join(dir, 'test.sqlite') });
  const { server, port } = await listen(app);
  try {
    const data = await call(port, `/api/hanzi/${encodeURIComponent('你')}`);
    if (data.status === 200) {
      assert.ok(Array.isArray(data.data.strokes));
      assert.ok(data.data.strokes.length >= 1);
    } else {
      assert.equal(data.status, 502);
    }
  } finally {
    server.close();
    app.close();
  }
});
