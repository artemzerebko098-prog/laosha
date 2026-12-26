import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { buildFlashcardQueue } from '../shared/study.js';
import { cardsForGameSource, GAME_SOURCES, lastCompletedLesson } from '../shared/games-setup.js';
import { dictionary } from '../data/dictionary.js';
import { SHARE_CONFIG } from '../public/js/config.js';
import { createApp } from '../server/index.js';

async function listen(app) {
  const server = http.createServer(app.handle);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { server, port: server.address().port };
}

test('bug 1: buildFlashcardQueue keeps full deck beyond 30 cards and startFlashcards has no 30-card cap', () => {
  const cards = Array.from({ length: 65 }, (_, i) => ({
    id: `c${i + 1}`,
    hanzi: `字${i + 1}`,
    pinyin: `zi${i + 1}`,
    translation: `слово ${i + 1}`,
  }));
  const queue = buildFlashcardQueue(cards, () => 0.42);
  assert.equal(queue.length, 65, 'must not drop cards beyond 30');
  assert.deepEqual(
    new Set(queue.map((c) => c.id)),
    new Set(cards.map((c) => c.id)),
    'every card from the deck must be present',
  );
  // Original array must not be mutated
  assert.equal(cards[0].id, 'c1');

  const appSrc = fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(appSrc, /startFlashcards\(\)\s*\{[\s\S]*?\.slice\(0,\s*30\)/);
  assert.match(appSrc, /startFlashcards\(\)\s*\{[\s\S]*?buildFlashcardQueue\(state\.cards\)/);
});

test('bug 2: lastCompletedLesson returns the most recently completed lesson and handles legacy null timestamps', () => {
  // Legacy rows without timestamps -> highest lesson number, not lesson 1
  const legacy = [
    { id: 'l1', number: 1, completed: true, completedAt: null, vocab: ['a'] },
    { id: 'l2', number: 2, completed: true, completedAt: null, vocab: ['b'] },
    { id: 'l3', number: 3, completed: false, completedAt: null, vocab: ['c'] },
  ];
  assert.equal(lastCompletedLesson(legacy).id, 'l2');

  // With timestamps -> latest completedAt wins even if lower lesson number was completed more recently
  const timed = [
    { id: 'l1', number: 1, completed: true, completedAt: '2026-12-26T12:00:00.000Z', vocab: ['a'] },
    { id: 'l2', number: 2, completed: true, completedAt: '2026-12-26T10:00:00.000Z', vocab: ['b'] },
  ];
  assert.equal(lastCompletedLesson(timed).id, 'l1');

  // Timestamped completion beats legacy row without timestamp
  const mixed = [
    { id: 'l1', number: 1, completed: true, completedAt: '2026-12-26T09:00:00.000Z', vocab: ['a'] },
    { id: 'l5', number: 5, completed: true, completedAt: null, vocab: ['e'] },
  ];
  assert.equal(lastCompletedLesson(mixed).id, 'l1');
});

test('bug 2 (API): GET /api/lessons returns completedAt and lastCompletedLesson picks latest completed lesson', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-audit5-'));
  const dbPath = path.join(dir, 'test.db');
  const app = await createApp({ dataPath: dbPath });
  const { server, port } = await listen(app);
  const base = `http://127.0.0.1:${port}`;
  try {
    const authRes = await fetch(`${base}/api/auth/guest`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    const { token } = await authRes.json();
    const headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };

    const list0 = await (await fetch(`${base}/api/lessons`, { headers })).json();
    const first = list0.lessons[0];
    const second = list0.lessons[1];

    await fetch(`${base}/api/lessons/${first.id}/complete`, { method: 'POST', headers, body: JSON.stringify({ completed: true }) });
    await new Promise((r) => setTimeout(r, 15));
    await fetch(`${base}/api/lessons/${second.id}/complete`, { method: 'POST', headers, body: JSON.stringify({ completed: true }) });

    const list1 = await (await fetch(`${base}/api/lessons`, { headers })).json();
    const l1 = list1.lessons.find((l) => l.id === first.id);
    const l2 = list1.lessons.find((l) => l.id === second.id);
    assert.ok(l1.completedAt, 'lesson 1 should expose completedAt');
    assert.ok(l2.completedAt, 'lesson 2 should expose completedAt');
    assert.ok(Date.parse(l2.completedAt) >= Date.parse(l1.completedAt));
    assert.equal(lastCompletedLesson(list1.lessons).id, second.id);
  } finally {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('bug 3: custom words are excluded from HSK 1 in games and available in Мои слова and Все изученные слова', () => {
  const hsk1Word = dictionary.find((w) => Number(w.hsk) === 1);
  const hsk2Word = dictionary.find((w) => Number(w.hsk) === 2);
  const cards = [
    { id: 'c1', hanzi: hsk1Word.hanzi, pinyin: hsk1Word.pinyin, translation: hsk1Word.ru, dictId: hsk1Word.id, origin: 'lesson' },
    { id: 'c2', hanzi: hsk2Word.hanzi, pinyin: hsk2Word.pinyin, translation: hsk2Word.ru, dictId: hsk2Word.id, origin: 'lesson' },
    { id: 'c3', hanzi: '奶茶', pinyin: 'nǎichá', translation: 'чай с молоком', dictId: null, origin: 'custom' },
    { id: 'c4', hanzi: '火锅', pinyin: 'huǒguō', translation: 'хого', dictId: null },
    { id: 'c5', hanzi: hsk1Word.hanzi, pinyin: hsk1Word.pinyin, translation: hsk1Word.ru, dictId: hsk1Word.id, origin: 'custom' },
  ];

  const hsk1Pool = cardsForGameSource(cards, dictionary, { source: 'hsk1' });
  assert.deepEqual(hsk1Pool.map((c) => c.id), ['c1'], 'HSK 1 game pool must exclude custom words');

  const hsk2Pool = cardsForGameSource(cards, dictionary, { source: 'hsk2' });
  assert.deepEqual(hsk2Pool.map((c) => c.id), ['c2']);

  const customPool = cardsForGameSource(cards, dictionary, { source: 'custom' });
  assert.deepEqual(customPool.map((c) => c.id), ['c3', 'c4', 'c5'], 'Мои слова game source returns all custom words');

  const studiedPool = cardsForGameSource(cards, dictionary, { source: 'studied' });
  assert.equal(studiedPool.length, 5, 'Все изученные слова keeps all user cards including custom');

  assert.ok(GAME_SOURCES.some((s) => s.id === 'custom' && s.label === 'Мои слова'));
});

test('bug 4: resolveShareUrl uses Telegram/MAX Mini App URLs in mini-apps and origin in standalone browser', async () => {
  const prevUrl = SHARE_CONFIG.url;
  const prevWindow = globalThis.window;
  try {
    SHARE_CONFIG.url = '';
    const share = await import(`../public/js/share.js?audit5=${Date.now()}`);

    // Standalone web browser -> current origin
    globalThis.window = { location: { origin: 'https://laosha-artemzerebko098.msk1.amvera.dev', hash: '', search: '' } };
    assert.equal(share.resolveShareUrl(), 'https://laosha-artemzerebko098.msk1.amvera.dev');

    // Telegram Mini App -> Telegram Mini App link
    globalThis.window = {
      location: { origin: 'https://laosha-artemzerebko098.msk1.amvera.dev', hash: '#tgWebAppData=user%3D1', search: '' },
      Telegram: { WebApp: { initData: 'user=1' } },
    };
    assert.equal(share.resolveShareUrl(), 'https://t.me/Laosha_cn_bot/app');

    // MAX Mini App -> MAX Mini App link
    globalThis.window = {
      location: { origin: 'https://laosha-artemzerebko098.msk1.amvera.dev', hash: '#WebAppData=user%3D1', search: '' },
      WebApp: { initData: 'user=1' },
    };
    assert.equal(share.resolveShareUrl(), 'https://max.ru/id280123631588_bot?startapp');

    // Explicit SHARE_CONFIG.url override still wins
    SHARE_CONFIG.url = 'https://custom.example/';
    assert.equal(share.resolveShareUrl(), 'https://custom.example/');
  } finally {
    SHARE_CONFIG.url = prevUrl;
    globalThis.window = prevWindow;
  }
});

test('sw.js cache version is bumped to laosha-shell-v24', () => {
  const sw = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.match(sw, /const CACHE = 'laosha-shell-v24'/);
});
