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
import { SHARE_CONFIG } from '../public/js/config.js';
import { scoreShareText } from '../public/js/share.js';
import {
  applyHearts,
  buildMahjongBoard,
  buildWaveItems,
  catcherCatchResult,
  catcherMissResult,
  gamePool,
  lanternEscapeResult,
  lanternTapResult,
  mahjongMatch,
  mahjongPairCount,
  pickTarget,
  waveContainsTarget,
} from '../shared/arcade.js';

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
  assert.ok(dictionary.length >= 300);
  assert.equal(lessons.filter((lesson) => (lesson.hskLevel || 1) === 1).length, 19);
  assert.equal(lessons.filter((lesson) => lesson.hskLevel === 2).length, 19);
  const ma = suggestWords(dictionary, 'ma', 5).map((word) => word.hanzi);
  assert.equal(ma.length, 5);
  assert.ok(ma.includes('妈') || ma.includes('马') || ma.includes('吗'));
  assert.equal(suggestWords(dictionary, 'nihao', 1)[0].hanzi, '你好');
  assert.equal(numberedToMarked('ni3 hao3'), 'nǐ hǎo');
  const ids = new Set(dictionary.map((word) => word.id));
  for (const lesson of lessons) {
    for (const id of lesson.vocab) assert.ok(ids.has(id), `${lesson.id} missing ${id}`);
    assert.ok(lesson.sentences.length >= 3);
  }
});

test('arcade waves always include the target and ignore missed distractors', () => {
  const pool = gamePool([], dictionary);
  assert.ok(pool.length >= 4);
  let previous = null;
  for (let i = 0; i < 80; i += 1) {
    const target = pickTarget(pool, previous, () => (i * 0.17) % 1);
    previous = target;
    for (const size of [3, 4, 5]) {
      const wave = buildWaveItems(pool, target, size, () => ((i + size) * 0.31) % 1);
      assert.equal(waveContainsTarget(wave, target.hanzi), true);
      assert.equal(wave.filter((item) => item.hanzi === target.hanzi).length, 1);
      assert.ok(wave.length >= 3 && wave.length <= 5);
    }
    const missDistractor = catcherMissResult(target.hanzi, 'другой');
    assert.equal(missDistractor.heartsDelta, 0);
    assert.equal(missDistractor.nextWave, false);
    const missTarget = catcherMissResult(target.hanzi, target.hanzi);
    assert.equal(missTarget.heartsDelta, -1);
    const wrong = catcherCatchResult(target.hanzi, 'чужой');
    assert.equal(wrong.heartsDelta, -1);
    const hit = catcherCatchResult(target.hanzi, target.hanzi);
    assert.equal(hit.heartsDelta, 0);
    assert.equal(hit.nextWave, true);
    assert.equal(lanternEscapeResult(target.hanzi, 'мимо').heartsDelta, 0);
    assert.equal(lanternTapResult(target.hanzi, target.hanzi).kind, 'hit');
    assert.equal(applyHearts(3, missDistractor.heartsDelta), 3);
  }
});

test('mahjong board keeps matching pairs for translation and pinyin', () => {
  const pool = gamePool([], dictionary);
  const pairs = mahjongPairCount(pool.length, 390);
  assert.equal(pairs, 4);
  const board = buildMahjongBoard(pool, { pairs, mode: 'ru', rng: () => 0.42 });
  assert.equal(board.length, 8);
  const hanzi = board.filter((tile) => tile.side === 'hanzi');
  const gloss = board.filter((tile) => tile.side === 'gloss');
  assert.equal(hanzi.length, 4);
  assert.equal(gloss.length, 4);
  for (const tile of hanzi) {
    const mate = gloss.find((item) => item.pairId === tile.pairId);
    assert.ok(mate);
    assert.equal(mahjongMatch(tile, mate), true);
    assert.equal(mate.label, tile.translation);
  }
  const pinyinBoard = buildMahjongBoard(pool, { pairs: 4, mode: 'pinyin', rng: () => 0.2 });
  const sample = pinyinBoard.find((tile) => tile.side === 'gloss');
  assert.equal(sample.label, sample.pinyin);
});

test('share config and score text stay editable and grammatical', () => {
  assert.equal(SHARE_CONFIG.title, 'Лаоша — китайский с нуля');
  assert.equal(SHARE_CONFIG.text, 'Учу китайский с нуля в «Лаоше» — карточки, прописи пальцем и мини-игры бесплатно!');
  assert.equal(SHARE_CONFIG.url, '');
  assert.equal(scoreShareText(1), 'Набрал 1 очко в «Лаоше»! Попробуй побить мой рекорд:');
  assert.equal(scoreShareText(2), 'Набрал 2 очка в «Лаоше»! Попробуй побить мой рекорд:');
  assert.equal(scoreShareText(140), 'Набрал 140 очков в «Лаоше»! Попробуй побить мой рекорд:');
});

test('sm-2 again returns in ten minutes and good grows the interval', () => {
  const now = new Date('2026-12-19T00:00:00.000Z');
  const again = schedule({ ease: 2.5, repetitions: 2, interval_days: 6, lapses: 0 }, 'again', now);
  assert.equal(again.repetitions, 0);
  assert.equal(new Date(again.due_at).getTime() - now.getTime(), 10 * 60 * 1000);
  const good = schedule({ ease: 2.5, repetitions: 0, interval_days: 0, lapses: 0 }, 'good', now);
  assert.equal(good.interval_days, 1);
  const later = schedule({ ease: good.ease, repetitions: good.repetitions, interval_days: good.interval_days, lapses: 0 }, 'good', now);
  assert.equal(later.interval_days, 3);
});

test('guest deck, review, notes, lesson import and email sync', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-'));
  const app = await createApp({ dataPath: path.join(dir, 'test.sqlite'), botToken: BOT });
  const { server, port } = await listen(app);
  try {
    const health = await call(port, '/api/health');
    assert.equal(health.data.name, 'Лаоша');
    assert.equal(health.data.storage, 'sqlite');

    const guest = await call(port, '/api/auth/guest', { method: 'POST', body: {} });
    assert.equal(guest.status, 200);
    const token = guest.data.token;
    const empty = await call(port, '/api/cards', { token });
    assert.equal(empty.data.cards.length, 0);
    const starter = await call(port, '/api/cards/starter', { method: 'POST', token, body: {} });
    assert.ok(starter.data.added >= 10);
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
    assert.equal(registered.data.user.email, null);
    assert.equal(registered.data.user.hasEmail, true);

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
    assert.match(telegram.data.user.telegramId, /^anon_[0-9a-f]{64}$/);
    assert.equal(telegram.data.user.hasTelegram, true);
    assert.equal(telegram.data.user.displayName, null);
    assert.equal(telegram.data.user.telegramUsername, null);

    const page = await fetch(`http://127.0.0.1:${port}/`);
    const html = await page.text();
    assert.match(html, /<title>Лаоша<\/title>/);
    assert.doesNotMatch(html, /<script[^>]+src="https:\/\/telegram\.org/);
    assert.doesNotMatch(html, /^\s*<link[^>]+fonts\.googleapis/m);
    const platformJs = await (await fetch('http://127.0.0.1:' + port + '/js/platform.js')).text();
    assert.match(platformJs, /telegram\.org\/js\/telegram-web-app\.js/);
    assert.match(platformJs, /st\.max\.ru\/js\/max-web-app\.js/);
    assert.match(html, /laosha-tea\.png/);
    assert.match(html, /laosha-happy\.png/);
    assert.match(html, /Manrope:wght@400;500;600;700;800/);
    assert.match(html, /Noto\+Sans\+SC:wght@400;500;700/);
    assert.match(html, /laosha\.theme/);
    assert.match(html, /id="tour"/);
    assert.match(html, /rel="manifest"/);
    assert.match(html, /apple-touch-icon\.png/);
    assert.match(html, /apple-mobile-web-app-status-bar-style/);
    assert.match(html, /data-nav="today"/);
    assert.match(html, /data-nav="games"/);
    assert.match(html, /data-nav="lessons"/);
    assert.match(html, /data-nav="practice"/);
    assert.match(html, /data-nav="profile"/);
    assert.match(html, />Сегодня</);
    assert.match(html, />Практика</);
    assert.match(html, />Игры</);
    assert.doesNotMatch(html, /aria-label="Поделиться приложением"/);
    assert.match(html, /aria-label="Чашка-оберег"/);
    assert.match(html, /aria-label="Серия дней"/);
    assert.doesNotMatch(html, /TELEGRAM_BOT_TOKEN/);
    assert.doesNotMatch(html, /data-nav="words"/);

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

    const arcade = await fetch(`http://127.0.0.1:${port}/shared/arcade.js`);
    assert.equal(arcade.status, 200);
    assert.match(await arcade.text(), /buildWaveItems/);

    const configJs = await fetch(`http://127.0.0.1:${port}/js/config.js`);
    assert.equal(configJs.status, 200);
    const configBody = await configJs.text();
    assert.match(configBody, /export const SHARE_CONFIG/);
    assert.match(configBody, /Лаоша — китайский с нуля/);
    assert.match(configBody, /Учу китайский с нуля в «Лаоше»/);

    const shareJs = await fetch(`http://127.0.0.1:${port}/js/share.js`);
    assert.equal(shareJs.status, 200);
    const shareBody = await shareJs.text();
    assert.match(shareBody, /export async function shareApp/);
    assert.match(shareBody, /navigator\.share/);
    assert.match(shareBody, /navigator\.canShare/);
    assert.match(shareBody, /t\.me\/share\/url/);
    assert.match(shareBody, /wa\.me\/\?text=/);
    assert.match(shareBody, /vk\.com\/share\.php/);
    assert.match(shareBody, /openShareSheet/);
    assert.match(shareBody, /inFlight/);
    assert.match(shareBody, /Поделиться «Лаошей»/);
    assert.match(shareBody, /Ссылка скопирована — можно отправить другу!/);

    const sw = await fetch(`http://127.0.0.1:${port}/sw.js`);
    const swBody = await sw.text();
    assert.match(swBody, /laosha-shell-v28/);
    assert.match(swBody, /\/img\/laosha-tea\.png/);
    assert.match(swBody, /\/img\/game-tones\.svg/);
    assert.match(swBody, /\/js\/icons\.js/);
    assert.match(swBody, /\/shared\/today\.js/);
    assert.match(swBody, /\/shared\/onboarding\.js/);
    assert.match(swBody, /\/shared\/quiz\.js/);
    assert.match(swBody, /\/shared\/study\.js/);
    assert.match(swBody, /\/js\/share\.js/);
    assert.match(swBody, /\/shared\/sentences\.js/);

    const css = await fetch(`http://127.0.0.1:${port}/css/app.css`);
    assert.equal(css.status, 200);
    const cssBody = await css.text();
    assert.match(cssBody, /\.share-sheet/);
    assert.match(cssBody, /\.share-url/);
    assert.match(cssBody, /\.share-messenger/);

    const badHanzi = await call(port, '/api/hanzi/abc');
    assert.equal(badHanzi.status, 400);
  } finally {
    server.close();
    app.close();
  }
});

test('hanzi stroke data loads for a common character', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-hanzi-'));
  const app = await createApp({ dataPath: path.join(dir, 'test.sqlite') });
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
