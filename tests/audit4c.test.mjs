import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { buildListeningSession } from '../shared/listening.js';
import {
  cramSummary,
  daysUntilTarget,
  formatTargetDateBadge,
  normalizeTargetDate,
  prioritizeCramCards,
  tomorrowDateIso,
} from '../shared/cram.js';
import {
  DEFAULT_REMINDER_PREFS,
  normalizeReminderPrefs,
} from '../shared/reminders.js';
import { DEFAULT_FEATURES, getEntitlements } from '../shared/entitlements.js';
import { buildDeckTestSession } from '../shared/deck-quiz.js';
import { isEditableTarget, resolveShortcut } from '../shared/shortcuts.js';
import { createApp } from '../server/index.js';

function fixedRng() {
  let seed = 42;
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

const SAMPLE_CARDS = [
  { id: 'c1', hanzi: '水饺', pinyin: 'shuǐjiǎo', translation: 'пельмени', repetitions: 0, lapses: 0, intervalDays: 0, ease: 2.5, dueAt: '2026-12-20T00:00:00Z' },
  { id: 'c2', hanzi: '睡觉', pinyin: 'shuìjiào', translation: 'спать', repetitions: 3, lapses: 0, intervalDays: 12, ease: 2.6, dueAt: '2027-01-10T00:00:00Z' },
  { id: 'c3', hanzi: '谢谢', pinyin: 'xièxie', translation: 'спасибо', repetitions: 1, lapses: 2, intervalDays: 1, ease: 2.1, dueAt: '2026-12-20T00:00:00Z' },
  { id: 'c4', hanzi: '茶', pinyin: 'chá', translation: 'чай', repetitions: 1, lapses: 0, intervalDays: 2, ease: 2.4, dueAt: '2026-12-22T00:00:00Z' },
];

const SAMPLE_DICT = [
  { hanzi: '咖啡', pinyin: 'kāfēi', translation: 'кофе' },
  { hanzi: '水', pinyin: 'shuǐ', translation: 'вода' },
  { hanzi: '米饭', pinyin: 'mǐfàn', translation: 'рис' },
];

test('B10 listening: hides hanzi/pinyin until reveal and handles empty deck', () => {
  const empty = buildListeningSession([], SAMPLE_DICT);
  assert.equal(empty.ok, false);
  assert.equal(empty.reason, 'empty');
  assert.equal(empty.questions.length, 0);

  const built = buildListeningSession(SAMPLE_CARDS, SAMPLE_DICT, { limit: 4, rng: fixedRng() });
  assert.equal(built.ok, true);
  assert.equal(built.questions.length, 4);
  for (const q of built.questions) {
    assert.equal(q.revealed, false);
    assert.ok(q.options.length >= 2 && q.options.length <= 4);
    const texts = q.options.map((o) => o.text);
    assert.equal(new Set(texts).size, texts.length, 'options must be unique');
    assert.ok(q.options.some((o) => o.id === q.correctId && o.text === q.correct));
  }
});

test('C1 cram: target date validation, badge formatting, and priority ordering', () => {
  assert.equal(normalizeTargetDate('2026-12-25'), '2026-12-25');
  assert.equal(normalizeTargetDate(''), null);
  assert.equal(normalizeTargetDate('2026-02-30'), null);
  assert.equal(normalizeTargetDate('not-a-date'), null);

  const baseNow = new Date(2026, 11, 24, 10, 0, 0);
  assert.equal(tomorrowDateIso(baseNow), '2026-12-25');
  assert.equal(daysUntilTarget('2026-12-24', baseNow), 0);
  assert.equal(daysUntilTarget('2026-12-25', baseNow), 1);
  assert.equal(formatTargetDateBadge('2026-12-24', baseNow), 'К сегодня');
  assert.equal(formatTargetDateBadge('2026-12-25', baseNow), 'К завтра');
  assert.equal(formatTargetDateBadge('2026-12-28', baseNow), 'Через 4 дн.');
  assert.equal(formatTargetDateBadge('2026-12-20', baseNow), 'Срок прошёл');

  const ordered = prioritizeCramCards(SAMPLE_CARDS, { now: new Date('2026-12-24T12:00:00Z').getTime() });
  assert.equal(ordered[0].id, 'c3', 'lapsed + due card comes first');
  assert.equal(ordered[1].id, 'c1', 'new unmastered card comes second');
  assert.equal(ordered[ordered.length - 1].id, 'c2', 'mastered future card comes last');

  const sumHard = cramSummary({ total: 4, reviewed: 4, hardCount: 2 });
  assert.match(sumHard.text, /2/);
  const sumClean = cramSummary({ total: 4, reviewed: 4, hardCount: 0 });
  assert.match(sumClean.title, /прогнан/i);
});

test('C3 reminders: strict validation with safe defaults', () => {
  const def = normalizeReminderPrefs();
  assert.deepEqual(def, DEFAULT_REMINDER_PREFS);
  assert.equal(def.reminderEnabled, false);

  const valid = normalizeReminderPrefs({
    reminderEnabled: true,
    reminderTime: '09:00',
    reminderTz: 'Asia/Yakutsk',
  });
  assert.deepEqual(valid, {
    reminderEnabled: true,
    reminderTime: '09:00',
    reminderTz: 'Asia/Yakutsk',
  });

  const bad = normalizeReminderPrefs(
    { reminderEnabled: 'yes', reminderTime: '25:99', reminderTz: '<script>' },
    valid,
  );
  assert.deepEqual(bad, valid, 'invalid fields must not overwrite valid state');
});

test('C4 entitlements: free plan with all features enabled by default', () => {
  const ent = getEntitlements({ id: 'u1' }, {});
  assert.equal(ent.plan, 'free');
  for (const key of Object.keys(DEFAULT_FEATURES)) {
    assert.equal(ent.features[key], true, `feature ${key} should default to true`);
  }

  const overridden = getEntitlements(null, { LAOSHA_FEATURE_OVERRIDES: '{"cramMode":false,"unknown":false}' });
  assert.equal(overridden.plan, 'free');
  assert.equal(overridden.features.cramMode, false);
  assert.equal(overridden.features.decks, true);
  assert.equal('unknown' in overridden.features, false);

  const broken = getEntitlements(null, { LAOSHA_FEATURE_OVERRIDES: '{bad json' });
  assert.equal(broken.features.cramMode, true);
});

test('C6 deck test prep: mixed question types using only real deck words and dictionary distractors', () => {
  const empty = buildDeckTestSession([], SAMPLE_CARDS, SAMPLE_DICT);
  assert.equal(empty.ok, false);

  const built = buildDeckTestSession(SAMPLE_CARDS, SAMPLE_CARDS, SAMPLE_DICT, { limit: 4, rng: fixedRng() });
  assert.equal(built.ok, true);
  assert.equal(built.questions.length, 4);
  const types = new Set(built.questions.map((q) => q.type));
  assert.ok(types.has('zh-to-ru'));
  assert.ok(types.has('ru-to-zh'));
  assert.ok(types.has('pinyin'));
  assert.ok(types.has('listen'));
  for (const q of built.questions) {
    assert.ok(SAMPLE_CARDS.some((c) => c.hanzi === q.hanzi), 'only real deck words allowed');
    assert.ok(q.options.some((o) => o.id === q.correctId && o.text === q.correct));
  }
});

test('C2 keyboard shortcuts: resolves keys and never hijacks editable inputs', () => {
  assert.equal(isEditableTarget({ tagName: 'TEXTAREA' }), true);
  assert.equal(isEditableTarget({ tagName: 'INPUT' }), true);
  assert.equal(isEditableTarget({ tagName: 'SELECT' }), true);
  assert.equal(isEditableTarget({ tagName: 'DIV', isContentEditable: true }), true);
  assert.equal(isEditableTarget({ tagName: 'BUTTON' }), false);

  assert.deepEqual(
    resolveShortcut({ key: 'k', ctrlKey: true, targetIsEditable: true }, { view: 'today' }),
    { action: 'focus-search' },
  );
  assert.deepEqual(
    resolveShortcut({ key: 'Enter', metaKey: true, targetIsEditable: true }, { view: 'words', sheetOpen: true }),
    { action: 'submit-sheet' },
  );
  assert.equal(
    resolveShortcut({ key: 'Enter', targetIsEditable: true }, { view: 'review', hasQueue: true }),
    null,
    'Enter inside textarea/input must not be hijacked',
  );
  assert.equal(
    resolveShortcut({ key: '1', targetIsEditable: true }, { view: 'review', hasQueue: true, reviewFlipped: true }),
    null,
    '1-4 inside input must not rate card',
  );
  assert.deepEqual(
    resolveShortcut({ key: 'Enter', targetIsEditable: false }, { view: 'review', hasQueue: true, reviewFlipped: false }),
    { action: 'flip-card' },
  );
  assert.deepEqual(
    resolveShortcut({ key: '3', targetIsEditable: false }, { view: 'review', hasQueue: true, reviewFlipped: true }),
    { action: 'rate', rating: 'good' },
  );
  assert.deepEqual(
    resolveShortcut({ key: '2', targetIsEditable: false }, { view: 'listening', answered: false }),
    { action: 'pick-option', index: 1 },
  );
  assert.deepEqual(
    resolveShortcut({ key: 'Enter', targetIsEditable: false }, { view: 'deckTest', answered: true }),
    { action: 'next-question' },
  );
});

test('Block C API integration: entitlements, reminder prefs, deck targetDate, and polish checks', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-c-'));
  const dbPath = path.join(dir, 'test.db');
  const app = await createApp({ dataPath: dbPath });
  const server = http.createServer(app.handle);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  async function req(urlPath, { method = 'GET', token = '', body } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(base + urlPath, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, data: await res.json() };
  }

  try {
    const guest = await req('/api/auth/guest', { method: 'POST', body: {} });
    assert.equal(guest.status, 200);
    const token = guest.data.token;

    const me = await req('/api/me', { token });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.plan, 'free');
    assert.equal(me.data.user.entitlements.listening, true);
    assert.equal(me.data.user.entitlements.cramMode, true);
    assert.equal(me.data.user.prefs.reminderEnabled, false);
    assert.equal(me.data.user.prefs.reminderTime, '19:00');

    const patched = await req('/api/me', {
      method: 'PATCH',
      token,
      body: { prefs: { reminderEnabled: true, reminderTime: '20:00', reminderTz: 'Europe/Warsaw' } },
    });
    assert.equal(patched.status, 200);
    assert.equal(patched.data.user.prefs.reminderEnabled, true);
    assert.equal(patched.data.user.prefs.reminderTime, '20:00');
    assert.equal(patched.data.user.prefs.reminderTz, 'Europe/Warsaw');

    const badPatch = await req('/api/me', {
      method: 'PATCH',
      token,
      body: { prefs: { reminderTime: '99:99' } },
    });
    assert.equal(badPatch.status, 200);
    assert.equal(badPatch.data.user.prefs.reminderTime, '20:00');

    const created = await req('/api/decks', {
      method: 'POST',
      token,
      body: { title: 'К экзамену', targetDate: '2026-12-25' },
    });
    assert.equal(created.status, 200);
    assert.equal(created.data.deck.targetDate, '2026-12-25');

    const cleared = await req(`/api/decks/${created.data.deck.id}`, {
      method: 'PATCH',
      token,
      body: { targetDate: null },
    });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.data.deck.targetDate, null);

    const ev = await req('/api/events', {
      method: 'POST',
      token,
      body: { event: 'workout_completed', prop: 'listening' },
    });
    assert.equal(ev.status, 200);

    // Polish regression checks
    const appSrc = fs.readFileSync(path.resolve('public/js/app.js'), 'utf8');
    assert.equal(appSrc.includes("icon('volume')"), false, 'must use icon(speaker), not missing icon(volume)');
    const decksFn = appSrc.slice(appSrc.indexOf('function renderDecksList()'), appSrc.indexOf('function renderDeckDetail('));
    assert.equal(decksFn.includes('data-action="bulk-import"'), false, 'renderDecksList must not duplicate Списком button');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await app.close?.();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
