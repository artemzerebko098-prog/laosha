import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

import { createApp } from '../server/index.js';
import { anonymizeMaxId, signMaxInitData, verifyMaxInitData } from '../server/max.js';
import { signInitData } from '../server/telegram.js';

const MAX_TOKEN = 'f9LHodD0cOKt-test-max-token';
const TG_TOKEN = '123456:TEST_TOKEN_LAOSHA';
const NOW = Math.floor(Date.now() / 1000);

function fields(overrides = {}) {
  return {
    auth_date: String(NOW),
    chat: JSON.stringify({ id: 12345, type: 'DIALOG' }),
    ip: '192.168.0.1',
    query_id: '4c0ab423-342b-4e45-aea4-2747dbc500cd',
    user: JSON.stringify({ id: 555001, first_name: 'Иван', last_name: 'Петров', username: 'ivan_p', language_code: 'ru', photo_url: null }),
    ...overrides,
  };
}

test('verifyMaxInitData accepts a correctly signed string (UTF-8 user JSON)', () => {
  const initData = signMaxInitData(fields(), MAX_TOKEN);
  const result = verifyMaxInitData(initData, MAX_TOKEN);
  assert.equal(result.ok, true);
  assert.equal(result.verified, true);
  assert.equal(result.user.id, 555001);
  assert.equal(result.user.first_name, 'Иван');
});

test('verifyMaxInitData follows the documented algorithm byte for byte', () => {
  // независимая реализация из документации dev.max.ru/docs/webapps/validation
  const f = fields();
  const launch = Object.keys(f).sort().map((k) => k + '=' + f[k]).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(MAX_TOKEN).digest();
  const hash = crypto.createHmac('sha256', secret).update(launch).digest('hex');
  const initData = Object.entries(f).map(([k, v]) => k + '=' + encodeURIComponent(v)).join('&') + '&hash=' + hash;
  assert.equal(verifyMaxInitData(initData, MAX_TOKEN).ok, true);
  assert.equal(signMaxInitData(f, MAX_TOKEN).endsWith('hash=' + hash), true);
});

test('verifyMaxInitData also understands the full URL fragment and the fully encoded value', () => {
  const initData = signMaxInitData(fields(), MAX_TOKEN);
  const fragment = '#WebAppData=' + encodeURIComponent(initData) + '&WebAppPlatform=web&WebAppVersion=26.2.8';
  assert.equal(verifyMaxInitData(fragment, MAX_TOKEN).ok, true);
  assert.equal(verifyMaxInitData(fragment.slice(1), MAX_TOKEN).ok, true);
  assert.equal(verifyMaxInitData(encodeURIComponent(initData), MAX_TOKEN).ok, true);
  const dupFragment = fragment + '&WebAppPlatform=ios';
  assert.equal(verifyMaxInitData(dupFragment, MAX_TOKEN).ok, false);
});

test('verifyMaxInitData rejects tampering, wrong token, duplicates and missing hash', () => {
  const initData = signMaxInitData(fields(), MAX_TOKEN);
  const tampered = initData.replace('ip=192.168.0.1', 'ip=10.0.0.1');
  assert.notEqual(tampered, initData);
  assert.equal(verifyMaxInitData(tampered, MAX_TOKEN).ok, false);
  const swapped = signMaxInitData(fields({ user: JSON.stringify({ id: 1 }) }), MAX_TOKEN)
    .replace(/user=[^&]+/, initData.match(/user=[^&]+/)[0]);
  assert.equal(verifyMaxInitData(swapped, MAX_TOKEN).ok, false);
  assert.equal(verifyMaxInitData(initData, 'another-token').ok, false);
  assert.equal(verifyMaxInitData(initData, '').ok, false);
  assert.equal(verifyMaxInitData(initData + '&ip=1.1.1.1', MAX_TOKEN).ok, false, 'duplicate key');
  const noHash = initData.replace(/&hash=[0-9a-f]+$/, '');
  assert.equal(verifyMaxInitData(noHash, MAX_TOKEN).ok, false);
  const hash = initData.match(/hash=([0-9a-f]+)$/)[1];
  assert.equal(verifyMaxInitData(initData + '&hash=' + hash, MAX_TOKEN).ok, false, 'hash twice');
  assert.equal(verifyMaxInitData(initData.replace(/hash=[0-9a-f]+$/, 'hash=abcd'), MAX_TOKEN).ok, false, 'short hash');
  assert.equal(verifyMaxInitData(initData.replace(/hash=[0-9a-f]+$/, 'hash=' + 'z'.repeat(64)), MAX_TOKEN).ok, false, 'non-hex hash');
  for (const junk of ['', '   ', 'abc', 'a=1&b', '%E0%A4%A', null, undefined, 'x'.repeat(40000)]) {
    assert.equal(verifyMaxInitData(junk, MAX_TOKEN).ok, false);
  }
});

test('verifyMaxInitData checks auth_date freshness', () => {
  const old = signMaxInitData(fields({ auth_date: String(NOW - 8 * 24 * 3600) }), MAX_TOKEN);
  const result = verifyMaxInitData(old, MAX_TOKEN);
  assert.equal(result.ok, false);
  assert.match(result.reason, /устарела/);
  assert.equal(verifyMaxInitData(old, MAX_TOKEN, { maxAgeSeconds: 30 * 24 * 3600 }).ok, true);
});

test('verifyMaxInitData handles plus signs and percent signs in values', () => {
  const plus = signMaxInitData(fields({ start_param: 'a+b c%d' }), MAX_TOKEN);
  assert.equal(verifyMaxInitData(plus, MAX_TOKEN).ok, true);
  // клиент закодировал пробел как «+»: подпись считается от значения с пробелом
  const f = fields({ start_param: 'a b' });
  const launch = Object.keys(f).sort().map((k) => k + '=' + f[k]).join('\n');
  const secret = crypto.createHmac('sha256', 'WebAppData').update(MAX_TOKEN).digest();
  const hash = crypto.createHmac('sha256', secret).update(launch).digest('hex');
  const withPlusSpace = Object.entries(f).map(([k, v]) => k + '=' + encodeURIComponent(v).replace(/%20/g, '+')).join('&') + '&hash=' + hash;
  assert.equal(verifyMaxInitData(withPlusSpace, MAX_TOKEN).ok, true);
});

test('verifyMaxInitData needs a user with an id', () => {
  const noUser = signMaxInitData({ auth_date: String(NOW), query_id: 'q' }, MAX_TOKEN);
  assert.equal(verifyMaxInitData(noUser, MAX_TOKEN).ok, false);
  const badUser = signMaxInitData({ auth_date: String(NOW), user: '{oops' }, MAX_TOKEN);
  assert.equal(verifyMaxInitData(badUser, MAX_TOKEN).ok, false);
});

test('anonymizeMaxId is namespaced, stable and never the raw id', () => {
  const a = anonymizeMaxId(555001, MAX_TOKEN);
  assert.match(a, /^anon_max_[0-9a-f]{64}$/);
  assert.equal(a, anonymizeMaxId('555001', MAX_TOKEN));
  assert.notEqual(a, anonymizeMaxId(555002, MAX_TOKEN));
  assert.notEqual(a, anonymizeMaxId(555001, 'other-token'));
  assert.equal(anonymizeMaxId('', MAX_TOKEN), null);
  assert.equal(anonymizeMaxId(a, MAX_TOKEN), a);
});

function listen(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app.handle);
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function call(port, pathname, { method = 'GET', token = '', body } = {}) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch('http://127.0.0.1:' + port + pathname, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}

test('POST /api/auth/max: 503 without MAX_BOT_TOKEN, 401 for bad data, 200 + anonymized row for good data', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-max-'));
  const off = await createApp({ dataPath: path.join(dir, 'off.db'), botToken: TG_TOKEN, maxBotToken: '' });
  const offServer = await listen(off);
  const disabled = await call(offServer.port, '/api/auth/max', { method: 'POST', body: { initData: 'x' } });
  assert.equal(disabled.status, 503);
  await new Promise((r) => offServer.server.close(r));
  await off.close();

  const dbFile = path.join(dir, 'on.db');
  const app = await createApp({ dataPath: dbFile, botToken: TG_TOKEN, maxBotToken: MAX_TOKEN });
  const { server, port } = await listen(app);
  try {
    const bogus = await call(port, '/api/auth/max', { method: 'POST', body: { initData: 'user=%7B%22id%22%3A1%7D&hash=' + '0'.repeat(64) } });
    assert.equal(bogus.status, 401);
    const empty = await call(port, '/api/auth/max', { method: 'POST', body: {} });
    assert.equal(empty.status, 401);
    const tgBogus = await call(port, '/api/auth/telegram', { method: 'POST', body: { initData: 'user=%7B%22id%22%3A1%7D&hash=' + '0'.repeat(64) } });
    assert.equal(tgBogus.status, 401);

    // гость делает прогресс, потом входит через MAX: тот же пользователь, прогресс остаётся
    const guest = await call(port, '/api/auth/guest', { method: 'POST', body: {} });
    const initData = signMaxInitData(fields(), MAX_TOKEN);
    const first = await call(port, '/api/auth/max', { method: 'POST', token: guest.data.token, body: { initData } });
    assert.equal(first.status, 200);
    assert.equal(first.data.maxVerified, true);
    assert.equal(first.data.user.hasMax, true);
    assert.equal(first.data.user.isGuest, false);
    assert.equal(first.data.user.hasTelegram, false);
    assert.equal(first.data.user.displayName, null);
    assert.equal(first.data.user.id, guest.data.user.id);
    assert.ok(first.data.token);
    assert.equal(JSON.stringify(first.data).includes('555001'), false, 'raw MAX id never leaves the server');

    // второй вход с чистой сессией: тот же пользователь
    const second = await call(port, '/api/auth/max', { method: 'POST', body: { initData: signMaxInitData(fields({ query_id: 'second' }), MAX_TOKEN) } });
    assert.equal(second.status, 200);
    assert.equal(second.data.user.id, first.data.user.id);
    const me = await call(port, '/api/me', { token: second.data.token });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.id, first.data.user.id);

    // тот же числовой ID в Telegram — другой пользователь
    const tgInit = signInitData({
      auth_date: String(NOW),
      query_id: 'AAH',
      user: JSON.stringify({ id: 555001, first_name: 'Иван', username: 'ivan_p' }),
    }, TG_TOKEN);
    const tg = await call(port, '/api/auth/telegram', { method: 'POST', body: { initData: tgInit } });
    assert.equal(tg.status, 200);
    assert.notEqual(tg.data.user.id, first.data.user.id);
    assert.equal(tg.data.user.hasMax, false);
  } finally {
    await new Promise((r) => server.close(r));
    await app.close();
  }

  const raw = new DatabaseSync(dbFile);
  const rows = raw.prepare('SELECT * FROM users').all();
  const maxRows = rows.filter((row) => row.max_id);
  assert.equal(maxRows.length, 1);
  assert.equal(maxRows[0].max_id, anonymizeMaxId(555001, MAX_TOKEN));
  assert.equal(maxRows[0].telegram_id, null);
  const dump = JSON.stringify(rows);
  for (const needle of ['555001', 'Иван', 'Петров', 'ivan_p', '192.168.0.1']) {
    assert.equal(dump.includes(needle), false, 'no raw personal data in users: ' + needle);
  }
  assert.equal(rows.filter((row) => row.telegram_id).length, 1);
  assert.notEqual(rows.find((row) => row.telegram_id).telegram_id, maxRows[0].max_id);
  const index = raw.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'idx_users_max_id'").get();
  assert.ok(index);
  raw.close();
});

test('max_id migration keeps existing databases intact', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-max-mig-'));
  const dbFile = path.join(dir, 'legacy.db');
  const legacy = new DatabaseSync(dbFile);
  legacy.exec('CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT UNIQUE, password_hash TEXT, telegram_id TEXT UNIQUE, telegram_username TEXT, display_name TEXT, is_guest INTEGER NOT NULL DEFAULT 1, prefs TEXT NOT NULL DEFAULT \'{}\', created_at TEXT NOT NULL, last_review_on TEXT, streak INTEGER NOT NULL DEFAULT 0)');
  legacy.prepare('INSERT INTO users (id, is_guest, created_at) VALUES (?, 1, ?)').run('u-old', new Date().toISOString());
  legacy.close();
  const app = await createApp({ dataPath: dbFile, botToken: TG_TOKEN, maxBotToken: MAX_TOKEN });
  await app.close();
  const raw = new DatabaseSync(dbFile);
  const row = raw.prepare('SELECT id, max_id FROM users WHERE id = ?').get('u-old');
  assert.equal(row.id, 'u-old');
  assert.equal(row.max_id, null);
  raw.close();
});
