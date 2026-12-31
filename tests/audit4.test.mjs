import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createApp } from '../server/index.js';
import { dictionary } from '../data/dictionary.js';
import { filterDictionaryCards, isCustomCard } from '../shared/dictionary-filters.js';
import { resolveTodayState, selfStudyHome, TODAY_SELF_STUDY } from '../shared/today.js';
import {
  emptyDictionaryState,
  emptyGameCopy,
  emptyPracticeCopy,
  QUIZ_PROMPTS,
  reviewSummary,
} from '../shared/study.js';
import { pinyinForCharacter, pinyinPerCharacter, splitPinyinSyllables } from '../shared/pinyin.js';
import { normalizeStudyGoal, ONBOARDING_STEPS, saveOnboardingPrefs, STUDY_GOALS } from '../shared/onboarding.js';

const ROOT = new URL('..', import.meta.url).pathname;
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function listen(app) {
  const server = http.createServer(app.handle);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }));
  });
}

async function call(port, pathname, { method = 'GET', token, body } = {}) {
  const res = await fetch(`http://127.0.0.1:${port}${pathname}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}

test('bug 1: add-word sheet drops the picked dictionary id on close, reopen and manual edits', () => {
  const app = read('public/js/app.js');
  const close = app.slice(app.indexOf('function closeSheet()'), app.indexOf('function openSheet('));
  assert.match(close, /delete sheetRoot\.dataset\.dictId/);
  const open = app.slice(app.indexOf('function openSheet('), app.indexOf('function exampleSheet('));
  assert.match(open, /delete sheetRoot\.dataset\.dictId/);
  const sheet = app.slice(app.indexOf('function wordSheet('), app.indexOf('function bindAddExample('));
  assert.match(sheet, /const syncDictLink = \(\) =>/);
  assert.match(sheet, /addEventListener\('input', syncDictLink\)/);
  assert.match(sheet, /save-word-more/);
});

test('bug 1: «Мои слова» includes every word the user added, typed or picked from suggestions', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-a4-'));
  const app = await createApp({ dataPath: path.join(dir, 'test.sqlite') });
  const { server, port } = await listen(app);
  try {
    const guest = await call(port, '/api/auth/guest', { method: 'POST', body: {} });
    const token = guest.data.token;
    await call(port, '/api/cards/import', { method: 'POST', token, body: { lessonId: 'tones' } });
    const nihao = dictionary.find((word) => word.hanzi === '你好');
    const picked = await call(port, '/api/cards', {
      method: 'POST', token,
      body: { hanzi: nihao.hanzi, pinyin: nihao.pinyin, translation: nihao.ru, dictId: nihao.id },
    });
    assert.equal(picked.status, 200);
    assert.equal(picked.data.card.origin, 'custom');
    assert.equal(picked.data.card.dictId, nihao.id);
    const manual = await call(port, '/api/cards', {
      method: 'POST', token,
      body: { hanzi: '谢谢你', pinyin: 'xièxie nǐ', translation: 'спасибо тебе' },
    });
    assert.equal(manual.data.card.origin, 'custom');
    const dup = await call(port, '/api/cards', {
      method: 'POST', token,
      body: { hanzi: nihao.hanzi, pinyin: nihao.pinyin, translation: nihao.ru, dictId: nihao.id },
    });
    assert.equal(dup.status, 409);
    const all = await call(port, '/api/cards', { token });
    const lessonCards = all.data.cards.filter((card) => card.origin === 'lesson');
    assert.ok(lessonCards.length >= 1, 'lesson words are marked as lesson');
    const mine = filterDictionaryCards(all.data.cards, 'custom').map((card) => card.hanzi).sort();
    assert.deepEqual(mine, ['你好', '谢谢你'].sort());
    // слово из урока, которое потом добавили сами, не дублируется и остаётся словарным
    const lessonWord = lessonCards[0];
    const clash = await call(port, '/api/cards', {
      method: 'POST', token,
      body: { hanzi: lessonWord.hanzi, pinyin: lessonWord.pinyin, translation: lessonWord.translation },
    });
    assert.equal(clash.status, 409);
  } finally {
    server.close();
  }
});

test('bug 1: legacy rows keep old behaviour and migration is additive', async () => {
  assert.equal(isCustomCard({ dictId: null }), true);
  assert.equal(isCustomCard({ dictId: 'ni' }), false);
  assert.equal(isCustomCard({ dictId: 'ni', origin: 'custom' }), true);
  assert.equal(isCustomCard({ dictId: 'ni', origin: 'lesson' }), false);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-a4-old-'));
  const dbPath = path.join(dir, 'old.sqlite');
  const old = new DatabaseSync(dbPath);
  old.exec(`CREATE TABLE cards (
    id TEXT PRIMARY KEY, user_id TEXT NOT NULL, dict_id TEXT, hanzi TEXT NOT NULL, pinyin TEXT NOT NULL,
    translation TEXT NOT NULL, examples TEXT NOT NULL DEFAULT '[]', notes TEXT NOT NULL DEFAULT '',
    ease REAL NOT NULL DEFAULT 2.5, interval_days REAL NOT NULL DEFAULT 0, repetitions INTEGER NOT NULL DEFAULT 0,
    due_at TEXT NOT NULL, lapses INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
    UNIQUE(user_id, hanzi));`);
  old.exec(`INSERT INTO cards (id, user_id, dict_id, hanzi, pinyin, translation, due_at, created_at, updated_at)
    VALUES ('c1', 'u1', NULL, '谢谢你', 'xièxie nǐ', 'спасибо', '2026-01-01', '2026-01-01', '2026-01-01'),
           ('c2', 'u1', 'ni', '你', 'nǐ', 'ты', '2026-01-01', '2026-01-01', '2026-01-01');`);
  old.close();
  const app = await createApp({ dataPath: dbPath });
  await app.close?.();
  const db = new DatabaseSync(dbPath);
  const cols = db.prepare('PRAGMA table_info(cards)').all().map((col) => col.name);
  assert.ok(cols.includes('origin'));
  const rows = db.prepare('SELECT id, dict_id, origin FROM cards ORDER BY id').all();
  assert.equal(rows.length, 2);
  assert.equal(rows[0].origin, null);
  assert.equal(isCustomCard({ dictId: rows[0].dict_id, origin: rows[0].origin }), true);
  assert.equal(isCustomCard({ dictId: rows[1].dict_id, origin: rows[1].origin }), false);
  db.close();
});

test('bug 2: home sees self-study when there are no lessons but there are words or the custom goal', () => {
  assert.equal(resolveTodayState({ lessonsCompleted: 0 }), 1);
  assert.equal(resolveTodayState({ lessonsCompleted: 0, customCount: 0, studyGoal: 'course' }), 1);
  assert.equal(resolveTodayState({ lessonsCompleted: 0, customCount: 3 }), TODAY_SELF_STUDY);
  assert.equal(resolveTodayState({ lessonsCompleted: 0, customCount: 0, studyGoal: 'custom' }), TODAY_SELF_STUDY);
  assert.equal(resolveTodayState({ lessonsCompleted: 1, customCount: 3 }), 2);
  assert.equal(resolveTodayState({ lessonsCompleted: 0, customCount: 0, cardCount: 1 }), 1);
  assert.equal(resolveTodayState({ lessonsCompleted: 3, daily: { cards: 1 } }), 3);

  const empty = selfStudyHome({ cardCount: 0, due: 0 });
  assert.equal(empty.primary.action, 'add-word');
  assert.match(empty.primary.label, /Добавить первое слово/);
  assert.match(empty.lessonLink, /урок 1/);
  const due = selfStudyHome({ cardCount: 5, due: 3 });
  assert.equal(due.title, 'К повторению: 3 слова');
  assert.equal(due.primary.action, 'start-review');
  assert.ok(due.secondary.some((item) => item.action === 'add-word'));
  assert.equal(selfStudyHome({ cardCount: 21, due: 21 }).title, 'К повторению: 21 слово');
  const rested = selfStudyHome({ cardCount: 2, due: 0 });
  assert.equal(rested.primary.action, 'add-word');
  for (const home of [empty, due, rested]) assert.doesNotMatch(home.title, /первый урок/i);
});

test('bug 3: review summary separates finished, stopped early and undo back to zero', () => {
  const done = reviewSummary({ reviewed: 4, stoppedEarly: false, remaining: 0 });
  assert.equal(done.kind, 'done');
  assert.equal(done.title, 'Всё на сегодня повторено');
  const stopped = reviewSummary({ reviewed: 2, stoppedEarly: true, remaining: 5 });
  assert.equal(stopped.kind, 'stopped');
  assert.equal(stopped.title, 'Тренировка остановлена · осталось 5');
  assert.equal(stopped.primary, 'continue');
  const stoppedZero = reviewSummary({ reviewed: 0, stoppedEarly: true, remaining: 6 });
  assert.equal(stoppedZero.kind, 'stopped');
  assert.doesNotMatch(stoppedZero.title + stoppedZero.text, /нечего повторять/);
  const empty = reviewSummary({ reviewed: 0, stoppedEarly: false, remaining: 0 });
  assert.equal(empty.kind, 'empty');
  assert.equal(reviewSummary({ reviewed: 1, stoppedEarly: true, remaining: 0 }).kind, 'done');
  const app = read('public/js/app.js');
  assert.match(app, /parked: \[\.\.\.\(session\.queue \|\| \[\]\)\]/);
  assert.match(app, /data-action="continue-review"/);
});

test('bug 4: empty practice and games offer adding own words as well as lesson 1', () => {
  assert.match(emptyPracticeCopy('studied'), /Добавь свои слова или пройди урок 1/);
  assert.match(emptyGameCopy('studied'), /Добавь свои слова или пройди урок 1/);
  for (const file of ['public/js/lanterns.js', 'public/js/tones.js', 'public/js/mahjong.js', 'public/js/handwriting.js']) {
    const src = read(file);
    assert.doesNotMatch(src, /Пройди урок 1 или включи свободную практику/);
    assert.match(src, /data-action="add-word">Добавить слово/);
  }
  assert.match(read('public/js/app.js'), /<button class="primary" type="button" data-action="add-word">Добавить слово<\/button>/);
});

test('bug 5: quiz prompts, per-character pinyin, search empty state and lanterns copy', () => {
  assert.equal(QUIZ_PROMPTS['hanzi-ru'], 'Выбери правильный перевод');
  for (const text of Object.values(QUIZ_PROMPTS)) assert.doesNotMatch(text, /этот иероглиф/);
  assert.doesNotMatch(read('public/js/app.js'), /этот иероглиф\?/);

  assert.deepEqual(pinyinPerCharacter('图书馆', 'túshūguǎn'), ['tú', 'shū', 'guǎn']);
  assert.deepEqual(pinyinPerCharacter('你好', 'nǐ hǎo'), ['nǐ', 'hǎo']);
  assert.deepEqual(pinyinPerCharacter('东西', 'dōngxi'), ['dōng', 'xi']);
  assert.deepEqual(pinyinPerCharacter('企鹅', "qǐ'é"), ['qǐ', 'é']);
  assert.deepEqual(pinyinPerCharacter('女儿', 'nǚ’ér'), ['nǚ', 'ér']);
  assert.deepEqual(splitPinyinSyllables('nǎr'), ['nǎr']);
  assert.equal(pinyinPerCharacter('一点儿', 'yìdiǎnr'), null);
  assert.equal(pinyinForCharacter('一点儿', 'yìdiǎnr', 1), 'yìdiǎnr');
  assert.equal(pinyinForCharacter('图书馆', 'túshūguǎn', 2), 'guǎn');
  const han = /\p{Script=Han}/u;
  const bad = dictionary.filter((word) => {
    const count = [...word.hanzi].filter((ch) => han.test(ch)).length;
    if (count < 2) return false;
    return !pinyinPerCharacter(word.hanzi, word.pinyin);
  }).map((word) => word.hanzi);
  assert.ok(bad.includes('哪儿') && bad.includes('一点儿') && bad.includes('这儿'));
  assert.ok(bad.every((hanzi) => hanzi.endsWith('儿') || ['哪儿', '这儿', '那儿', '玩儿'].includes(hanzi)));
  assert.match(read('public/js/handwriting.js'), /pinyinForCharacter\(entry\.hanzi, entry\.pinyin, charIndex\)/);

  assert.equal(emptyDictionaryState({ query: 'zzz', totalCards: 5 }).text, 'По этому запросу ничего не найдено');
  assert.equal(emptyDictionaryState({ query: '', totalCards: 0 }).text, 'Пока нет слов — добавь первое');
  assert.equal(emptyDictionaryState({ query: '', filter: 'custom', totalCards: 3, customCards: 0 }).kind, 'filter');
  assert.doesNotMatch(read('public/js/app.js'), /Здесь пока пусто\. Добавь слово/);

  for (const file of ['public/js/lanterns.js']) assert.doesNotMatch(read(file), /Большой палец/);
});

test('onboarding goal fork: two goals, persisted preference, returning users untouched', async () => {
  assert.deepEqual(STUDY_GOALS.map((goal) => goal.id), ['zero', 'learning', 'custom']);
  assert.equal(ONBOARDING_STEPS[0].id, 'goal');
  assert.equal(normalizeStudyGoal('custom'), 'custom');
  assert.equal(normalizeStudyGoal('course'), 'zero');
  assert.equal(normalizeStudyGoal('weird'), null);
  assert.equal(saveOnboardingPrefs({}, { studyGoal: 'custom' }).studyGoal, 'custom');
  assert.equal(saveOnboardingPrefs({ studyGoal: 'custom' }, { studyGoal: 'nope' }).studyGoal, 'custom');
  const tour = read('public/js/tour.js');
  assert.match(tour, /data-study-goal/);
  assert.match(tour, /shouldShowTour/);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-a4-goal-'));
  const app = await createApp({ dataPath: path.join(dir, 'test.sqlite') });
  const { server, port } = await listen(app);
  try {
    const guest = await call(port, '/api/auth/guest', { method: 'POST', body: {} });
    const token = guest.data.token;
    const done = await call(port, '/api/onboarding/complete', {
      method: 'POST', token, body: { studyGoal: 'custom', dailyGoal: 5, firstWordLearned: false },
    });
    assert.equal(done.status, 200);
    assert.equal(done.data.user.prefs.studyGoal, 'custom');
    assert.equal(done.data.user.prefs.onboardingDone, true);
    const patched = await call(port, '/api/me', { method: 'PATCH', token, body: { prefs: { studyGoal: 'zero' } } });
    assert.equal(patched.data.user.prefs.studyGoal, 'zero');
    const me = await call(port, '/api/me', { token });
    assert.equal(me.data.user.prefs.studyGoal, 'zero');
  } finally {
    server.close();
  }
});

test('audit 4 block A keeps MAX launch fixes and bumps the shell cache', () => {
  const sw = read('public/sw.js');
  assert.match(sw, /laosha-shell-v28/);
  assert.match(sw, /NETWORK_TIMEOUT_MS = 3500/);
  assert.ok(fs.existsSync(path.join(ROOT, 'public/js/platform.js')));
  assert.ok(fs.existsSync(path.join(ROOT, 'public/js/storage.js')));
  assert.ok(fs.existsSync(path.join(ROOT, 'server/max.js')));
  const index = read('public/index.html');
  assert.match(index, /__laoshaLaunch/);
});
