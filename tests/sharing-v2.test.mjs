import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

import { createApp } from '../server/index.js';
import { dictionary } from '../data/dictionary.js';
import { sharePreviewText, defaultListTitle } from '../shared/share-preview.js';
import { parseStartParam, resolveDeepLink } from '../shared/deeplinks.js';
import { absoluteShareUrls } from '../public/js/share.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function tmpDbPath() {
  return path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-share2-')), 'test.db');
}

async function startTestServer(dataPath) {
  const app = await createApp({ dataPath });
  const server = http.createServer(app.handle);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  async function req(urlPath, { method = 'GET', token = '', body = undefined } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* plain */ }
    return { status: res.status, json, text };
  }
  return {
    req,
    async guest() { return (await req('/api/auth/guest', { method: 'POST', body: {} })).json.token; },
    async close() {
      await new Promise((resolve) => server.close(resolve));
      await app.close();
    },
  };
}

test('single built-in dictionary word: share by dictId, retrieve, dedupe, clone for guest and existing user', async () => {
  const srv = await startTestServer(tmpDbPath());
  try {
    const owner = await srv.guest();
    const word = dictionary.find((w) => w.hanzi === '你好') || dictionary[0];
    const created = await srv.req('/api/shares', { method: 'POST', token: owner, body: { kind: 'word', dictId: word.id } });
    assert.equal(created.status, 200, created.text);
    assert.equal(created.json.kind, 'word');
    assert.match(created.json.code, /^[a-f0-9]{12}$/);
    assert.equal(created.json.cardCount, 1);
    assert.equal(created.json.cards[0].hanzi, word.hanzi);
    assert.equal(created.json.urls.web, `/#share/${created.json.code}`);
    assert.equal(created.json.urls.telegram, `https://t.me/Laosha_cn_bot/app?startapp=share_${created.json.code}`);
    assert.equal(created.json.urls.max, `https://max.ru/id280123631588_bot?startapp=share_${created.json.code}`);
    assert.ok(created.json.previewText.includes(word.hanzi));
    assert.ok(created.json.previewText.endsWith('(в Лаоше)'));

    const again = await srv.req('/api/shares', { method: 'POST', token: owner, body: { dictId: word.id } });
    assert.equal(again.json.code, created.json.code, 'identical single-word share is reused');
    assert.equal(again.json.reused, true);

    const pub = await srv.req(`/api/share/${created.json.code}`);
    assert.equal(pub.status, 200);
    assert.equal(pub.json.kind, 'word');
    assert.equal(pub.json.cards.length, 1);
    assert.equal(pub.json.cards[0].translation, word.ru);

    const guest = await srv.guest();
    const clone = await srv.req(`/api/share/${created.json.code}/clone`, { method: 'POST', token: guest, body: {} });
    assert.equal(clone.status, 200, clone.text);
    assert.equal(clone.json.kind, 'word');
    assert.equal(clone.json.added, 1);
    assert.equal(clone.json.deck, null, 'single word does not create a useless deck');
    assert.ok(clone.json.cards.some((c) => c.hanzi === word.hanzi));
    assert.equal((clone.json.decks || []).length, 0);

    const twice = await srv.req(`/api/share/${created.json.code}/clone`, { method: 'POST', token: guest, body: {} });
    assert.equal(twice.json.added, 0);
    assert.equal(twice.json.alreadyHad, true);

    const existing = await srv.guest();
    await srv.req('/api/cards', { method: 'POST', token: existing, body: { hanzi: word.hanzi, pinyin: word.pinyin, translation: word.ru } });
    const dup = await srv.req(`/api/share/${created.json.code}/clone`, { method: 'POST', token: existing, body: {} });
    assert.equal(dup.status, 200);
    assert.equal(dup.json.skipped, 1);
    assert.equal(dup.json.cards.filter((c) => c.hanzi === word.hanzi).length, 1);
  } finally {
    await srv.close();
  }
});

test('custom word outside the dictionary: share own card, notes never leak, clone keeps the word', async () => {
  const srv = await startTestServer(tmpDbPath());
  try {
    const owner = await srv.guest();
    const card = (await srv.req('/api/cards', {
      method: 'POST',
      token: owner,
      body: { hanzi: '摆烂', pinyin: 'bǎi làn', translation: 'забить на всё', notes: 'СЕКРЕТНАЯ ЗАМЕТКА', examples: [{ zh: '别摆烂了', ru: 'Хватит забивать' }] },
    })).json.card;
    const created = await srv.req('/api/shares', { method: 'POST', token: owner, body: { kind: 'word', cardId: card.id } });
    assert.equal(created.status, 200, created.text);
    assert.equal(created.json.kind, 'word');
    const pub = await srv.req(`/api/share/${created.json.code}`);
    assert.equal(pub.json.kind, 'word');
    assert.equal(pub.json.cards[0].hanzi, '摆烂');
    assert.equal(pub.json.cards[0].example_zh, '别摆烂了');
    assert.ok(!pub.text.includes('СЕКРЕТНАЯ'));

    const stranger = await srv.guest();
    const stolen = await srv.req('/api/shares', { method: 'POST', token: stranger, body: { cardId: card.id } });
    assert.equal(stolen.status, 400, 'cannot share someone else card by id');

    const clone = await srv.req(`/api/share/${created.json.code}/clone`, { method: 'POST', token: stranger, body: {} });
    assert.equal(clone.json.added, 1);
    const saved = clone.json.cards.find((c) => c.hanzi === '摆烂');
    assert.equal(saved.translation, 'забить на всё');
    assert.equal(saved.notes || '', '');

    const anon = await srv.req('/api/shares', { method: 'POST', body: { dictId: dictionary[0].id } });
    assert.equal(anon.status, 401);

    const revoked = await srv.req(`/api/shares/${created.json.code}`, { method: 'DELETE', token: owner });
    assert.equal(revoked.status, 200);
    assert.equal((await srv.req(`/api/share/${created.json.code}`)).status, 404);
  } finally {
    await srv.close();
  }
});

test('ad-hoc list share: validation, cap, sanitize, retrieve and clone into a deck', async () => {
  const srv = await startTestServer(tmpDbPath());
  try {
    const owner = await srv.guest();
    const a = (await srv.req('/api/cards', { method: 'POST', token: owner, body: { hanzi: '米饭', pinyin: 'mǐfàn', translation: 'рис', notes: 'ЛИЧНОЕ' } })).json.card;
    const b = dictionary.find((w) => w.hanzi === '茶') || dictionary[1];
    const created = await srv.req('/api/shares', {
      method: 'POST',
      token: owner,
      body: {
        kind: 'list',
        cardIds: [a.id],
        dictIds: [b.id],
        cards: [{ hanzi: '<b>面条</b>', pinyin: 'miàntiáo', translation: 'лапша' }, { hanzi: '米饭', pinyin: 'mǐfàn', translation: 'рис' }],
      },
    });
    assert.equal(created.status, 200, created.text);
    assert.equal(created.json.kind, 'list');
    assert.equal(created.json.cardCount, 3, 'duplicates by hanzi are merged');
    assert.equal(created.json.title, 'Подборка · 3 слова');
    assert.ok(created.json.cards.every((c) => !/[<>]/.test(c.hanzi)));
    assert.ok(!created.text.includes('ЛИЧНОЕ'));

    const pub = await srv.req(`/api/share/${created.json.code}`);
    assert.equal(pub.json.kind, 'list');
    assert.equal(pub.json.cardCount, 3);

    const guest = await srv.guest();
    await srv.req('/api/cards', { method: 'POST', token: guest, body: { hanzi: '米饭', pinyin: 'mǐfàn', translation: 'рис' } });
    const clone = await srv.req(`/api/share/${created.json.code}/clone`, { method: 'POST', token: guest, body: {} });
    assert.equal(clone.status, 200, clone.text);
    assert.equal(clone.json.kind, 'list');
    assert.equal(clone.json.added, 2);
    assert.equal(clone.json.skipped, 1);
    assert.equal(clone.json.deck.source, 'shared');
    assert.equal(clone.json.deck.cardCount, 3);

    const one = await srv.req('/api/shares', { method: 'POST', token: owner, body: { kind: 'list', cardIds: [a.id] } });
    assert.equal(one.json.kind, 'word', 'a list of one word opens as a word');

    const tooMany = Array.from({ length: 151 }, (_, i) => ({ hanzi: `字${i}`, pinyin: 'zì', translation: `слово ${i}` }));
    const capped = await srv.req('/api/shares', { method: 'POST', token: owner, body: { kind: 'list', cards: tooMany } });
    assert.equal(capped.status, 400);

    const empty = await srv.req('/api/shares', { method: 'POST', token: owner, body: { kind: 'list', cards: [{ hanzi: '', translation: '' }] } });
    assert.equal(empty.status, 400);
    const nothing = await srv.req('/api/shares', { method: 'POST', token: owner, body: {} });
    assert.equal(nothing.status, 400);
  } finally {
    await srv.close();
  }
});

test('existing deck share endpoints stay backward compatible and report kind deck', async () => {
  const srv = await startTestServer(tmpDbPath());
  try {
    const owner = await srv.guest();
    const c1 = (await srv.req('/api/cards', { method: 'POST', token: owner, body: { hanzi: '机场', pinyin: 'jīchǎng', translation: 'аэропорт' } })).json.card;
    const deck = (await srv.req('/api/decks', { method: 'POST', token: owner, body: { title: 'Поездка', cardIds: [c1.id] } })).json.deck;
    const shared = await srv.req(`/api/decks/${deck.id}/share`, { method: 'POST', token: owner, body: {} });
    assert.equal(shared.status, 200);
    assert.match(shared.json.code, /^[a-f0-9]{12}$/);
    assert.ok(shared.json.urls.telegram.includes(`startapp=share_${shared.json.code}`));
    const again = await srv.req(`/api/decks/${deck.id}/share`, { method: 'POST', token: owner, body: {} });
    assert.equal(again.json.code, shared.json.code);

    const pub = await srv.req(`/api/share/${shared.json.code}`);
    assert.equal(pub.json.kind, 'deck');
    assert.equal(pub.json.title, 'Поездка');
    assert.equal(pub.json.cardCount, 1);

    const guest = await srv.guest();
    const clone = await srv.req(`/api/share/${shared.json.code}/clone`, { method: 'POST', token: guest, body: {} });
    assert.equal(clone.status, 200);
    assert.equal(clone.json.deck.source, 'shared');
    assert.equal(clone.json.added, 1);

    assert.equal((await srv.req(`/api/decks/${deck.id}/share`, { method: 'DELETE', token: owner })).status, 200);
    assert.equal((await srv.req(`/api/share/${shared.json.code}`)).status, 404);
  } finally {
    await srv.close();
  }
});

test('share links, preview text, startapp parsing, no hardcoded amvera host, no lookbehinds', () => {
  assert.equal(sharePreviewText({ kind: 'word', cards: [{ hanzi: '你好', pinyin: 'nǐ hǎo', translation: 'Привет' }] }), '你好 · nǐ hǎo — Привет (в Лаоше)');
  assert.equal(sharePreviewText({ kind: 'deck', title: 'Еда', cards: new Array(12).fill({}) }), 'Набор «Еда» · 12 слов в Лаоше');
  assert.equal(defaultListTitle(5), 'Подборка · 5 слов');
  assert.equal(defaultListTitle(1), 'Подборка · 1 слово');

  const urls = absoluteShareUrls({ web: '/#share/abc123def456', telegram: 'https://t.me/x', max: 'https://max.ru/y' }, 'https://example.test');
  assert.equal(urls.web, 'https://example.test/#share/abc123def456');

  assert.equal(parseStartParam({ launch: { hash: '#share/abc123def456' } }), 'share_abc123def456');
  const link = resolveDeepLink('share_abc123def456');
  assert.equal(link.kind, 'share');
  assert.equal(link.code, 'abc123def456');
  const tg = parseStartParam({ tg: { initDataUnsafe: { start_param: 'share_abc123def456' } }, launch: { hash: '#tgWebAppData=user%3D1' } });
  const mx = parseStartParam({ maxApp: { initDataUnsafe: { start_param: 'share_abc123def456' } }, launch: { hash: '#WebAppData=x' } });
  assert.equal(resolveDeepLink(mx)?.code, 'abc123def456');
  assert.equal(resolveDeepLink(tg)?.kind, 'share');

  const files = [];
  for (const dir of ['public/js', 'shared', 'server']) {
    for (const file of fs.readdirSync(path.join(ROOT, dir))) {
      if (file.endsWith('.js')) files.push(path.join(dir, file));
    }
  }
  for (const file of files) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    assert.ok(!src.includes('amvera.tech'), `amvera.tech hardcoded in ${file}`);
    if (file.startsWith('public/js') || file.startsWith('shared')) {
      assert.ok(!/\(\?<[=!]/.test(src), `lookbehind in ${file}`);
    }
  }
  const sw = fs.readFileSync(path.join(ROOT, 'public/sw.js'), 'utf8');
  assert.match(sw, /laosha-shell-v24/);
  assert.ok(sw.includes('/shared/share-preview.js'));
});
