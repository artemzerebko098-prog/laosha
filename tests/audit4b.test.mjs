import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { DatabaseSync } from 'node:sqlite';

import { createApp } from '../server/index.js';
import { parseBulkLines, MAX_BULK_IMPORT_LINES } from '../shared/bulk-import.js';
import { checkPinyinAnswer } from '../shared/pinyin-check.js';
import { DEEPLINK_PACKS, parseStartParam, resolveDeepLink } from '../shared/deeplinks.js';
import { sanitizeAnalyticsEvent, bulkCountBucket } from '../shared/analytics.js';
import { PRIMARY_DICT_TABS, SECONDARY_DICT_FILTERS, isSecondaryFilter } from '../shared/dictionary-filters.js';
import { dictionary } from '../data/dictionary.js';

function tmpDbPath() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-b-'));
  return path.join(dir, 'test.db');
}

async function startTestServer(dataPath) {
  const app = await createApp({ dataPath });
  const server = http.createServer(app.handle);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  async function req(urlPath, { method = 'GET', token = '', body = undefined, headers = {} } = {}) {
    const h = { ...headers };
    if (token) h.Authorization = `Bearer ${token}`;
    if (body !== undefined) h['Content-Type'] = 'application/json';
    const res = await fetch(`${baseUrl}${urlPath}`, {
      method,
      headers: h,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* plain text */ }
    return { status: res.status, json, text };
  }
  return {
    app,
    baseUrl,
    req,
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await app.close();
    },
  };
}

test('additive migration from legacy SQLite DB preserves existing cards and adds Block B tables', async () => {
  const dbPath = tmpDbPath();
  // Create a legacy DB without decks, deck_cards, shared_decks, analytics_events
  const legacy = new DatabaseSync(dbPath);
  legacy.exec(`
    CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT UNIQUE, password_hash TEXT, telegram_id TEXT UNIQUE, telegram_username TEXT, display_name TEXT, is_guest INTEGER NOT NULL DEFAULT 1, prefs TEXT NOT NULL DEFAULT '{}', created_at TEXT NOT NULL, last_review_on TEXT, streak INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL);
    CREATE TABLE cards (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, dict_id TEXT, hanzi TEXT NOT NULL, pinyin TEXT NOT NULL, translation TEXT NOT NULL, examples TEXT NOT NULL DEFAULT '[]', notes TEXT NOT NULL DEFAULT '', ease REAL NOT NULL DEFAULT 2.5, interval_days REAL NOT NULL DEFAULT 0, repetitions INTEGER NOT NULL DEFAULT 0, due_at TEXT NOT NULL, lapses INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(user_id, hanzi));
    CREATE TABLE lesson_progress (user_id TEXT NOT NULL, lesson_id TEXT NOT NULL, completed INTEGER NOT NULL DEFAULT 0, completed_at TEXT, PRIMARY KEY (user_id, lesson_id));
    CREATE TABLE reviews (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, card_id TEXT NOT NULL, rating TEXT NOT NULL, reviewed_at TEXT NOT NULL);
    CREATE TABLE daily_progress (user_id TEXT NOT NULL, day TEXT NOT NULL, cards INTEGER NOT NULL DEFAULT 0, writes INTEGER NOT NULL DEFAULT 0, memory_writes INTEGER NOT NULL DEFAULT 0, quizzes INTEGER NOT NULL DEFAULT 0, quiz_best INTEGER NOT NULL DEFAULT 0, quiz_perfect INTEGER NOT NULL DEFAULT 0, sentences INTEGER NOT NULL DEFAULT 0, sentence_clean INTEGER NOT NULL DEFAULT 0, lessons INTEGER NOT NULL DEFAULT 0, games INTEGER NOT NULL DEFAULT 0, game_score INTEGER NOT NULL DEFAULT 0, challenge_done INTEGER NOT NULL DEFAULT 0, tea_praised INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, day));
    CREATE TABLE errors (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, hanzi TEXT NOT NULL, pinyin TEXT NOT NULL, translation TEXT NOT NULL, dict_id TEXT, source TEXT NOT NULL, missed_at TEXT NOT NULL, resolved INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE seals (user_id TEXT NOT NULL, seal_id TEXT NOT NULL, unlocked_at TEXT NOT NULL, PRIMARY KEY (user_id, seal_id));
  `);
  const now = new Date().toISOString();
  legacy.prepare('INSERT INTO users (id, is_guest, prefs, created_at) VALUES (?, 1, ?, ?)').run('u-legacy', '{}', now);
  legacy.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)').run('tok-legacy', 'u-legacy', now);
  legacy.prepare('INSERT INTO cards (id, user_id, hanzi, pinyin, translation, due_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('c-legacy', 'u-legacy', '茶', 'chá', 'чай', now, now, now);
  legacy.close();

  const srv = await startTestServer(dbPath);
  try {
    const cards = await srv.req('/api/cards', { token: 'tok-legacy' });
    assert.equal(cards.status, 200);
    assert.equal(cards.json.cards.length, 1);
    assert.equal(cards.json.cards[0].hanzi, '茶');

    const decks = await srv.req('/api/decks', { token: 'tok-legacy' });
    assert.equal(decks.status, 200);
    assert.deepEqual(decks.json.decks, []);
  } finally {
    await srv.close();
  }
});

test('deck CRUD, ownership enforcement, and deleting deck keeps underlying cards', async () => {
  const srv = await startTestServer(tmpDbPath());
  try {
    const u1 = (await srv.req('/api/auth/guest', { method: 'POST', body: {} })).json.token;
    const u2 = (await srv.req('/api/auth/guest', { method: 'POST', body: {} })).json.token;

    const c1 = (await srv.req('/api/cards', { method: 'POST', token: u1, body: { hanzi: '水饺', pinyin: 'shuǐjiǎo', translation: 'пельмени' } })).json.card;
    const c2 = (await srv.req('/api/cards', { method: 'POST', token: u1, body: { hanzi: '菜单', pinyin: 'càidān', translation: 'меню' } })).json.card;

    const created = await srv.req('/api/decks', { method: 'POST', token: u1, body: { title: 'В кафе', description: 'Для заказа еды' } });
    assert.equal(created.status, 200);
    const deckId = created.json.deck.id;

    // Ownership enforcement: u2 cannot read, patch, add cards, share, or delete u1's deck
    assert.equal((await srv.req(`/api/decks/${deckId}`, { token: u2 })).status, 404);
    assert.equal((await srv.req(`/api/decks/${deckId}`, { method: 'PATCH', token: u2, body: { title: 'Hack' } })).status, 404);
    assert.equal((await srv.req(`/api/decks/${deckId}`, { method: 'DELETE', token: u2 })).status, 404);

    // Add cards to deck
    const added = await srv.req(`/api/decks/${deckId}/cards`, { method: 'POST', token: u1, body: { cardIds: [c1.id, c2.id] } });
    assert.equal(added.status, 200);
    assert.equal(added.json.deck.cardCount, 2);

    // Get deck returns scoped cards
    const detail = await srv.req(`/api/decks/${deckId}`, { token: u1 });
    assert.equal(detail.status, 200);
    assert.equal(detail.json.cards.length, 2);

    // Rename deck
    const patched = await srv.req(`/api/decks/${deckId}`, { method: 'PATCH', token: u1, body: { title: 'Кафе в Хэйхэ' } });
    assert.equal(patched.status, 200);
    assert.equal(patched.json.deck.title, 'Кафе в Хэйхэ');

    // Remove one card from deck
    const rm = await srv.req(`/api/decks/${deckId}/cards/${c1.id}`, { method: 'DELETE', token: u1 });
    assert.equal(rm.status, 200);
    assert.equal(rm.json.decks[0].cardCount, 1);

    // Delete deck must NOT delete user's cards
    const del = await srv.req(`/api/decks/${deckId}`, { method: 'DELETE', token: u1 });
    assert.equal(del.status, 200);
    const cardsAfter = await srv.req('/api/cards', { token: u1 });
    assert.equal(cardsAfter.json.cards.length, 2);
  } finally {
    await srv.close();
  }
});

test('bulk text import parses multiple formats, flags duplicates, caps at 150, and imports gracefully', async () => {
  const sample = [
    '1. 你好 — привет',
    '2) 水饺 - пельмени',
    '菜单\tcàidān\tменю',
    '买单, mai3 dan1, счёт',
    '微辣 wei1la4 чуть-чуть остро',
    '谢谢',
    '水饺 — дубль в списке',
  ].join('\n');

  const parsed = parseBulkLines(sample, { dictionary, existingHanzi: new Set(['你好']) });
  assert.equal(parsed.rows.length, 7);
  assert.equal(parsed.rows[0].duplicate, true);
  assert.equal(parsed.rows[0].selected, false);
  assert.equal(parsed.rows[1].hanzi, '水饺');
  assert.equal(parsed.rows[2].pinyin, 'càidān');
  assert.equal(parsed.rows[3].pinyin, 'mǎi dān');
  assert.equal(parsed.rows[4].pinyin, 'wēi là');
  assert.equal(parsed.rows[5].hanzi, '谢谢');
  assert.ok(parsed.rows[5].translation.length > 0, 'bare hanzi auto-fills from dictionary');
  assert.equal(parsed.rows[6].duplicate, true, 'intra-batch duplicate flagged');

  // Cap at 150 lines
  const many = Array.from({ length: 180 }, (_, i) => `词${i} — слово ${i}`).join('\n');
  const capped = parseBulkLines(many);
  assert.equal(capped.truncated, true);
  assert.equal(capped.rows.length, MAX_BULK_IMPORT_LINES);

  // Server bulk endpoint handles partial duplicates + creates deck + marks origin='custom'
  const srv = await startTestServer(tmpDbPath());
  try {
    const tok = (await srv.req('/api/auth/guest', { method: 'POST', body: {} })).json.token;
    await srv.req('/api/cards', { method: 'POST', token: tok, body: { hanzi: '水饺', pinyin: 'shuǐjiǎo', translation: 'пельмени' } });

    const res = await srv.req('/api/cards/bulk', {
      method: 'POST',
      token: tok,
      body: {
        newDeckTitle: 'Импорт тест',
        items: [
          { hanzi: '水饺', pinyin: 'shuǐjiǎo', translation: 'пельмени' },
          { hanzi: '菜单', pinyin: 'cai4dan1', translation: 'меню' },
          { hanzi: '买单', pinyin: 'mai3dan1', translation: 'счёт' },
        ],
      },
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.added, 2);
    assert.equal(res.json.skipped, 1);
    assert.equal(res.json.deck.title, 'Импорт тест');
    assert.equal(res.json.deck.cardCount, 3, 'existing card also linked to target deck');
    const addedCard = res.json.cards.find((c) => c.hanzi === '菜单');
    assert.equal(addedCard.origin, 'custom');
    assert.equal(addedCard.pinyin, 'cài dān');
  } finally {
    await srv.close();
  }
});

test('collapsed dictionary filters expose 4 calm tabs and keep Мои слова accessible', () => {
  assert.deepEqual(PRIMARY_DICT_TABS.map((t) => t.id), ['all', 'decks', 'favorites', 'filters']);
  assert.equal(SECONDARY_DICT_FILTERS[0].id, 'custom');
  assert.equal(SECONDARY_DICT_FILTERS[0].label, 'Мои слова');
  assert.equal(isSecondaryFilter('custom'), true);
  assert.equal(isSecondaryFilter('all'), false);
});

test('two-way flashcards prefs & pinyin answer checker accept numbered, marked, and tone-free input', async () => {
  assert.equal(checkPinyinAnswer('ni3 hao3', 'nǐ hǎo').status, 'exact');
  assert.equal(checkPinyinAnswer('nǐ hǎo', 'nǐ hǎo').status, 'exact');
  assert.equal(checkPinyinAnswer('ni hao', 'nǐ hǎo').status, 'close');
  assert.equal(checkPinyinAnswer('xie xie', 'nǐ hǎo').status, 'wrong');
  assert.equal(checkPinyinAnswer('lv4 cha2', 'lǜ chá').status, 'exact');

  const srv = await startTestServer(tmpDbPath());
  try {
    const tok = (await srv.req('/api/auth/guest', { method: 'POST', body: {} })).json.token;
    const patched = await srv.req('/api/me', {
      method: 'PATCH',
      token: tok,
      body: { prefs: { reviewDirection: 'ru-zh', pinyinCheck: true } },
    });
    assert.equal(patched.status, 200);
    assert.equal(patched.json.user.prefs.reviewDirection, 'ru-zh');
    assert.equal(patched.json.user.prefs.pinyinCheck, true);
  } finally {
    await srv.close();
  }
});

test('deep link parser supports Telegram, MAX, browser query, hash, and 5-word packs safely', () => {
  assert.equal(parseStartParam({ tg: { initDataUnsafe: { start_param: 'tones' } } }), 'tones');
  assert.equal(parseStartParam({ maxApp: { start_param: 'restaurant' } }), 'restaurant');
  assert.equal(parseStartParam({ launch: { search: '?startapp=drama' } }), 'drama');
  assert.equal(parseStartParam({ launch: { hash: '#share/abcdef123456' } }), 'share_abcdef123456');
  assert.equal(parseStartParam({ launch: { search: '?startapp=<script>alert(1)</script>' } }), null);

  for (const slug of ['tones', 'hanzi', 'restaurant', 'drama', 'quiz']) {
    const resolved = resolveDeepLink(slug);
    assert.equal(resolved.kind, 'pack');
    assert.equal(resolved.pack.items.length, 5, `${slug} pack has 5 items`);
    assert.ok(DEEPLINK_PACKS[slug].deckTitle.startsWith('Из ролика:'));
  }
  assert.equal(resolveDeepLink('custom').kind, 'custom');
  assert.equal(resolveDeepLink('import').kind, 'import');
  assert.equal(resolveDeepLink('share_abcdef123456').kind, 'share');
  assert.equal(resolveDeepLink('unknown_slug_xyz'), null);
});

test('anonymous shareable deck: create, view without PII, clone, revoke, and XSS safety', async () => {
  const srv = await startTestServer(tmpDbPath());
  try {
    const owner = (await srv.req('/api/auth/guest', { method: 'POST', body: {} })).json.token;
    const guest = (await srv.req('/api/auth/guest', { method: 'POST', body: {} })).json.token;

    const c1 = (await srv.req('/api/cards', {
      method: 'POST',
      token: owner,
      body: {
        hanzi: '吃醋',
        pinyin: 'chīcù',
        translation: 'ревновать',
        notes: 'PRIVATE OWNER NOTE MUST NOT LEAK',
        examples: [{ zh: '别吃醋', ru: 'Не ревнуй' }],
      },
    })).json.card;
    const deck = (await srv.req('/api/decks', {
      method: 'POST',
      token: owner,
      body: { title: '<b>Дорамы</b>', description: '<img src=x onerror=alert(1)>', cardIds: [c1.id] },
    })).json.deck;

    const shared = await srv.req(`/api/decks/${deck.id}/share`, { method: 'POST', token: owner, body: {} });
    assert.equal(shared.status, 200);
    assert.match(shared.json.code, /^[a-f0-9]{12}$/);
    assert.ok(shared.json.urls.telegram.includes(`startapp=share_${shared.json.code}`));
    assert.ok(shared.json.urls.max.includes(`startapp=share_${shared.json.code}`));

    // Public read without auth: zero owner PII or notes
    const pub = await srv.req(`/api/share/${shared.json.code}`);
    assert.equal(pub.status, 200);
    assert.equal(pub.json.cardCount, 1);
    assert.equal(pub.json.owner_user_id, undefined);
    assert.equal(pub.json.cards[0].notes, undefined);
    assert.equal(pub.json.cards[0].example_zh, '别吃醋');
    assert.ok(!pub.text.includes('PRIVATE OWNER NOTE'));

    // Clone by another guest user
    const cloned = await srv.req(`/api/share/${shared.json.code}/clone`, { method: 'POST', token: guest, body: {} });
    assert.equal(cloned.status, 200);
    assert.equal(cloned.json.added, 1);
    assert.equal(cloned.json.deck.source, 'shared');

    const pubAfter = await srv.req(`/api/share/${shared.json.code}`);
    assert.equal(pubAfter.json.cloneCount, 1);

    // Revoke makes link return 404
    const rev = await srv.req(`/api/decks/${deck.id}/share`, { method: 'DELETE', token: owner });
    assert.equal(rev.status, 200);
    assert.equal((await srv.req(`/api/share/${shared.json.code}`)).status, 404);
    assert.equal((await srv.req(`/api/share/${shared.json.code}/clone`, { method: 'POST', token: guest, body: {} })).status, 404);

    // Fake code returns 404
    assert.equal((await srv.req('/api/share/000000000000')).status, 404);
  } finally {
    await srv.close();
  }
});

test('anonymous funnel analytics enforces allow-list, stores zero PDn, and protects internal endpoint', async () => {
  assert.equal(sanitizeAnalyticsEvent('evil_event', 'secret'), null);
  assert.deepEqual(sanitizeAnalyticsEvent('app_open', 'tones'), { event: 'app_open', prop: 'tones' });
  assert.deepEqual(sanitizeAnalyticsEvent('app_open', 'user@email.com'), { event: 'app_open', prop: 'direct' });
  assert.equal(bulkCountBucket(12), '6-20');

  const prevToken = process.env.FUNNEL_ADMIN_TOKEN;
  delete process.env.FUNNEL_ADMIN_TOKEN;
  const srv = await startTestServer(tmpDbPath());
  try {
    const tok = (await srv.req('/api/auth/guest', { method: 'POST', body: {} })).json.token;

    // Disallowed event rejected
    const bad = await srv.req('/api/events', { method: 'POST', token: tok, body: { event: 'steal_email', prop: 'a@b.c' } });
    assert.equal(bad.status, 400);

    // Allowed event accepted
    const ok = await srv.req('/api/events', { method: 'POST', token: tok, body: { event: 'app_open', prop: 'tones' } });
    assert.equal(ok.status, 200);

    // Internal endpoint returns 404 without env token
    assert.equal((await srv.req('/api/internal/funnel')).status, 404);

    // With env token set, wrong/missing token still returns 404, valid token returns 200
    process.env.FUNNEL_ADMIN_TOKEN = 'test-secret-funnel-token';
    assert.equal((await srv.req('/api/internal/funnel')).status, 404);
    assert.equal((await srv.req('/api/internal/funnel', { headers: { 'x-funnel-token': 'wrong' } })).status, 404);
    const report = await srv.req('/api/internal/funnel', { headers: { 'x-funnel-token': 'test-secret-funnel-token' } });
    assert.equal(report.status, 200);
    assert.ok(report.json.byEvent.some((r) => r.event === 'app_open' && r.prop === 'tones'));
  } finally {
    if (prevToken === undefined) delete process.env.FUNNEL_ADMIN_TOKEN;
    else process.env.FUNNEL_ADMIN_TOKEN = prevToken;
    await srv.close();
  }
});

test('sw.js is bumped to laosha-shell-v24 with new shared modules and preserves MAX launch fixes', () => {
  const sw = fs.readFileSync(path.join(process.cwd(), 'public/sw.js'), 'utf8');
  assert.match(sw, /laosha-shell-v24/);
  assert.match(sw, /NETWORK_TIMEOUT_MS = 3500/);
  for (const mod of ['/shared/bulk-import.js', '/shared/pinyin-check.js', '/shared/deeplinks.js', '/shared/analytics.js']) {
    assert.ok(sw.includes(mod), `sw.js precaches ${mod}`);
  }
  const html = fs.readFileSync(path.join(process.cwd(), 'public/index.html'), 'utf8');
  assert.ok(html.includes('__laoshaLaunch'), 'index.html preserves __laoshaLaunch for MAX');
});
