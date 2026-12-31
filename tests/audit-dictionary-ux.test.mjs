import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { createApp } from '../server/index.js';
import { dictionary } from '../data/dictionary.js';
import { DEEPLINK_PACKS, SITE_DECKS } from '../shared/deeplinks.js';
import { numberedToMarked, suggestWords, suggestWordGroups } from '../shared/pinyin.js';
import { normalizeStudyGoal, saveOnboardingPrefs, STUDY_GOALS } from '../shared/onboarding.js';
import { resolveTodayState, TODAY_SELF_STUDY } from '../shared/today.js';
import { lessons } from '../data/lessons.js';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname);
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
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}

test('search ranking prefers whole Russian words and exact pinyin tones', () => {
  const tea = suggestWords(dictionary, 'чай', 8).map((word) => word.hanzi);
  assert.equal(tea[0], '茶');
  assert.equal(tea.includes('非常'), false);

  const water = suggestWords(dictionary, 'вода', 8).map((word) => word.hanzi);
  assert.equal(water[0], '水');
  assert.equal(water.includes('厂长'), false);

  const fallback = suggestWordGroups(dictionary, 'ычайн', 8);
  assert.equal(fallback.primary.length, 0);
  assert.ok(fallback.secondary.some((word) => word.hanzi === '非常'));

  for (const query of ['банк', '银行', 'метро', 'музыка', '拼音']) {
    const hit = suggestWords(dictionary, query, 5)[0];
    assert.ok(hit, `missing search hit for ${query}`);
  }
  assert.equal(suggestWords(dictionary, 'банк', 1)[0].hanzi, '银行');
  assert.equal(suggestWords(dictionary, 'метро', 1)[0].hanzi, '地铁');
  assert.equal(suggestWords(dictionary, 'музыка', 1)[0].hanzi, '音乐');
  assert.equal(suggestWords(dictionary, '拼音', 1)[0].hanzi, '拼音');

  assert.equal(suggestWords(dictionary, 'ma3', 1)[0].hanzi, '马');
  assert.equal(suggestWords(dictionary, numberedToMarked('ma3'), 1)[0].hanzi, '马');
  const cha2 = suggestWords(dictionary, 'cha2', 8);
  assert.equal(cha2[0].hanzi, '茶');
  assert.equal(cha2.every((word) => word.plain === 'cha' || word.syllables.includes('cha')), true);

  const toneless = suggestWords(dictionary, 'ma', 5);
  assert.ok(toneless.length >= 4);
  assert.equal(suggestWords(dictionary, 'nǐ hǎo', 1)[0].hanzi, '你好');
  assert.equal(suggestWords(dictionary, 'ni3 hao3', 1)[0].hanzi, '你好');
});

test('shared dictionary covers every word the app shows and stays near 1500 entries', () => {
  assert.ok(dictionary.length >= 1500);
  const hanzi = new Set(dictionary.map((word) => word.hanzi));
  assert.equal(hanzi.size, dictionary.length);
  for (const pack of Object.values(DEEPLINK_PACKS)) {
    for (const item of pack.items || []) assert.ok(hanzi.has(item.hanzi), `missing pack word ${item.hanzi}`);
  }
  for (const deck of Object.values(SITE_DECKS)) {
    for (const item of deck.words || []) assert.ok(hanzi.has(item.hanzi), `missing deck word ${item.hanzi}`);
  }
  const exported = JSON.parse(read('data/dictionary-extended.json'));
  assert.equal(exported.entries.length, dictionary.length);
  assert.ok(exported.entries.every((entry) => entry.hanzi && entry.pinyin && entry.ru && entry.layer && entry.source));
  assert.match(read('docs/DICTIONARY.md'), /CC BY-SA 4.0/);
  assert.match(read('docs/DICTIONARY.md'), /MIT/);
});

test('onboarding stores the three goals and home priority follows them', async () => {
  assert.equal(STUDY_GOALS.length, 3);
  assert.equal(normalizeStudyGoal('learning'), 'learning');
  assert.equal(saveOnboardingPrefs({}, { studyGoal: 'learning' }).studyGoal, 'learning');
  assert.equal(resolveTodayState({ lessonsCompleted: 0, studyGoal: 'zero' }), 1);
  assert.equal(resolveTodayState({ lessonsCompleted: 0, studyGoal: 'learning' }), TODAY_SELF_STUDY);
  assert.equal(resolveTodayState({ lessonsCompleted: 0, studyGoal: 'custom' }), TODAY_SELF_STUDY);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-goal-'));
  const app = await createApp({ dataPath: path.join(dir, 'test.sqlite') });
  const { server, port } = await listen(app);
  try {
    const guest = await call(port, '/api/auth/guest', { method: 'POST', body: {} });
    const token = guest.data.token;
    const done = await call(port, '/api/onboarding/complete', {
      method: 'POST',
      token,
      body: { studyGoal: 'learning', dailyGoal: 5, firstWordLearned: false },
    });
    assert.equal(done.data.user.prefs.studyGoal, 'learning');
    const patched = await call(port, '/api/me', { method: 'PATCH', token, body: { prefs: { studyGoal: 'zero' } } });
    assert.equal(patched.data.user.prefs.studyGoal, 'zero');
  } finally {
    server.close();
  }
});

test('lesson titles share one source and the start-test CTA stays inside the app', () => {
  const tones = lessons.find((lesson) => lesson.id === 'tones');
  assert.equal(tones.title, 'Тоны и пиньинь');
  assert.equal(tones.shortTitle, tones.title);
  assert.match(tones.outcome, /За \d+ минут/);
  assert.ok(lessons.every((lesson) => lesson.shortTitle === lesson.title && lesson.outcome));

  const app = read('public/js/app.js');
  assert.match(app, /Какое слово будем учить\?/);
  assert.match(app, /Напиши по-русски, иероглифами или пиньинем/);
  assert.match(app, /нет в словаре/);
  assert.match(app, /Повторить сегодня/);
  assert.match(app, /Учить карточки/);
  assert.match(app, /Мои слова/);
  assert.match(app, /Тренировать написание/);
  assert.match(app, /Начать учить китайский/);
  assert.doesNotMatch(app, /data-action="go-today">Открыть Лаошу/);
  assert.match(app, /minicheck-train-saved/);
  assert.match(app, /Повторить слова урока/);
  assert.match(app, /Разобрать сложные слова/);
  assert.match(read('public/js/tour.js'), /Зачем ты пришёл в Лаошу|STUDY_GOALS/);
  assert.match(read('public/sw.js'), /laosha-shell-v28/);
});
