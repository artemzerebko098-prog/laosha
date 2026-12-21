import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';

import { createApp } from '../server/index.js';
import { signInitData, anonymizeTelegramId, anonymizeEmail } from '../server/telegram.js';

const BOT = '123456:TEST_TOKEN_LAOSHA';

function listen(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app.handle);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, port });
    });
  });
}

async function call(port, pathname, { method = 'GET', token = '', body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}

test('telegram auth preserves progress across sessions without storing PII in sqlite', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-privacy-'));
  const dbPath = path.join(dir, 'test.sqlite');
  const app = await createApp({ dataPath: dbPath, botToken: BOT });
  const { server, port } = await listen(app);
  try {
    const initData = signInitData({
      auth_date: String(Math.floor(Date.now() / 1000)),
      user: JSON.stringify({ id: 777001, first_name: 'Артём', last_name: 'Жеребко', username: 'target_dom' }),
    }, BOT);

    const first = await call(port, '/api/auth/telegram', { method: 'POST', body: { initData } });
    assert.equal(first.status, 200);
    assert.equal(first.data.telegramVerified, true);
    assert.equal(first.data.user.displayName, null);
    assert.equal(first.data.user.telegramUsername, null);
    assert.equal(first.data.user.email, null);
    assert.equal(first.data.user.hasTelegram, true);
    assert.match(first.data.user.telegramId, /^anon_[0-9a-f]{64}$/);
    assert.notEqual(first.data.user.telegramId, '777001');

    // Add a card & try to PATCH displayName
    const added = await call(port, '/api/cards', {
      method: 'POST',
      token: first.data.token,
      body: { hanzi: '茶', pinyin: 'chá', translation: 'чай', examples: [], notes: '' },
    });
    assert.equal(added.status, 200);

    const patched = await call(port, '/api/me', {
      method: 'PATCH',
      token: first.data.token,
      body: { displayName: 'Секретное Имя', prefs: { dailyGoal: 10 } },
    });
    assert.equal(patched.status, 200);
    assert.equal(patched.data.user.displayName, null);
    assert.equal(patched.data.user.prefs.dailyGoal, 10);

    // Re-authenticate with the same Telegram account and verify progress persists
    const second = await call(port, '/api/auth/telegram', { method: 'POST', body: { initData } });
    assert.equal(second.status, 200);
    assert.equal(second.data.user.id, first.data.user.id);
    const cards = await call(port, '/api/cards', { token: second.data.token });
    assert.ok(cards.data.cards.some((c) => c.hanzi === '茶'));

    // Inspect raw SQLite file directly for zero PII
    const rawDb = new DatabaseSync(dbPath);
    const rows = rawDb.prepare('SELECT id, email, telegram_id, telegram_username, display_name FROM users').all();
    rawDb.close();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].display_name, null);
    assert.equal(rows[0].telegram_username, null);
    assert.equal(rows[0].email, null);
    assert.equal(rows[0].telegram_id, anonymizeTelegramId('777001', BOT));
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('startup migration anonymizes legacy PII rows and preserves user progress', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-migrate-'));
  const dbPath = path.join(dir, 'legacy.sqlite');

  // Create a legacy DB with raw PII
  const seed = new DatabaseSync(dbPath);
  seed.exec(`
    CREATE TABLE users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE,
      password_hash TEXT,
      telegram_id TEXT UNIQUE,
      telegram_username TEXT,
      display_name TEXT,
      is_guest INTEGER NOT NULL DEFAULT 1,
      prefs TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      last_review_on TEXT,
      streak INTEGER NOT NULL DEFAULT 0,
      streak_freezes INTEGER NOT NULL DEFAULT 1,
      memory_writes INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE cards (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      dict_id TEXT,
      hanzi TEXT NOT NULL,
      pinyin TEXT NOT NULL,
      translation TEXT NOT NULL,
      examples TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '',
      ease REAL NOT NULL DEFAULT 2.5,
      interval_days REAL NOT NULL DEFAULT 0,
      repetitions INTEGER NOT NULL DEFAULT 0,
      due_at TEXT NOT NULL,
      lapses INTEGER NOT NULL DEFAULT 0,
      favorite INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, hanzi),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `);
  const now = new Date().toISOString();
  seed.prepare(
    'INSERT INTO users (id, email, password_hash, telegram_id, telegram_username, display_name, is_guest, prefs, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?)'
  ).run('u-legacy', 'legacy@example.com', 'salt:hash', '998877', 'legacy_user', 'Legacy Name', '{}', now);
  seed.prepare(
    'INSERT INTO cards (id, user_id, hanzi, pinyin, translation, due_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
  ).run('c-legacy', 'u-legacy', '你好', 'nǐ hǎo', 'привет', now, now, now);
  seed.close();

  const app = await createApp({ dataPath: dbPath, botToken: BOT });
  const { server, port } = await listen(app);
  try {
    const rawDb = new DatabaseSync(dbPath);
    const row = rawDb.prepare('SELECT id, email, telegram_id, telegram_username, display_name FROM users WHERE id = ?').get('u-legacy');
    rawDb.close();
    assert.equal(row.display_name, null);
    assert.equal(row.telegram_username, null);
    assert.equal(row.telegram_id, anonymizeTelegramId('998877', BOT));
    assert.equal(row.email, anonymizeEmail('legacy@example.com', BOT));

    // User logs in via Telegram and still gets their existing progress
    const initData = signInitData({
      auth_date: String(Math.floor(Date.now() / 1000)),
      user: JSON.stringify({ id: 998877, first_name: 'Legacy' }),
    }, BOT);
    const login = await call(port, '/api/auth/telegram', { method: 'POST', body: { initData } });
    assert.equal(login.status, 200);
    assert.equal(login.data.user.id, 'u-legacy');
    const cards = await call(port, '/api/cards', { token: login.data.token });
    assert.equal(cards.data.cards.length, 1);
    assert.equal(cards.data.cards[0].hanzi, '你好');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await app.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('profile ships quiet legal info block and reads Telegram first_name only in memory', () => {
  const appJs = fs.readFileSync(path.resolve('public/js/app.js'), 'utf8');
  const css = fs.readFileSync(path.resolve('public/css/app.css'), 'utf8');

  assert.match(appJs, /<details class="legal-info">/);
  assert.match(appJs, /<summary>Правовая информация<\/summary>/);
  assert.match(appJs, /интерактивный тренажёр для самостоятельной практики китайского языка/);
  assert.match(appJs, /использованием автоматизированных инструментов/);
  assert.match(appJs, /Chinese Testing International \(CTI\) \/ Hanban/);
  assert.match(appJs, /ИП Жеребко/);
  assert.match(appJs, /initDataUnsafe\?\.user\?\.first_name/);
  assert.match(css, /\.legal-info/);
});
