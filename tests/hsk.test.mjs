import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.js';
import { dictionary } from '../data/dictionary.js';
import { lessons } from '../data/lessons.js';
import { HSK1_OFFICIAL, HSK2_OFFICIAL } from '../data/hsk-official.js';
import { auditQuizSteps, groupLessonsByChapter } from '../shared/lesson-flow.js';
import {
  cardsForLevel,
  lessonsForLevel,
  normalizeHskLevel,
  wordsForLevel,
} from '../shared/hsk.js';
import { plainPinyin, toneOfSyllable } from '../shared/pinyin.js';

const TONE_MARK = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜńňǹ]/;
const NEUTRAL = new Set([
  'ma', 'ne', 'de', 'le', 'ba', 'men', 'me', 'zi', 'hou', 'huan', 'sheng', 'jie',
  'liang', 'xi', 'fu', 'shi', 'qi', 'si', 'jing', 'yi', 'you', 'ba', 'guo', 'zhe',
  'shang', 'xia', 'tou', 'duo', 'li', 'bian', 'mian', 'hu', 'luo', 'sou', 'da',
  'ge', 'jie', 'mei', 'di', 'ba', 'ma', 'ye', 'er', 'tou', 'nü', 'nv',
]);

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

function syllables(pinyin) {
  return String(pinyin || '')
    .replace(/[，。？！、：:.,!?]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

test('official HSK 1 and HSK 2 lists are complete and uniquely leveled', () => {
  assert.equal(HSK1_OFFICIAL.length, 150);
  assert.equal(new Set(HSK1_OFFICIAL).size, 150);
  assert.equal(HSK2_OFFICIAL.length, 152);
  assert.equal(new Set(HSK2_OFFICIAL).size, 152);
  const byHanzi = new Map();
  for (const word of dictionary) {
    if (!byHanzi.has(word.hanzi)) byHanzi.set(word.hanzi, []);
    byHanzi.get(word.hanzi).push(word);
  }
  for (const hanzi of HSK1_OFFICIAL) {
    const found = byHanzi.get(hanzi) || [];
    assert.ok(found.length, `missing HSK 1 ${hanzi}`);
    assert.equal(found[0].hsk, 1, `${hanzi} should be HSK 1`);
  }
  for (const hanzi of HSK2_OFFICIAL) {
    const found = byHanzi.get(hanzi) || [];
    assert.ok(found.length, `missing HSK 2 ${hanzi}`);
    assert.equal(found[0].hsk, 2, `${hanzi} should be HSK 2`);
  }
  const ids = dictionary.map((word) => word.id);
  assert.equal(new Set(ids).size, ids.length);
  const official = new Set([...HSK1_OFFICIAL, ...HSK2_OFFICIAL]);
  const officialHanzi = dictionary.filter((word) => official.has(word.hanzi)).map((word) => word.hanzi);
  assert.equal(new Set(officialHanzi).size, officialHanzi.length);
});

test('dictionary pinyin, examples and plain keys stay consistent', () => {
  for (const word of dictionary) {
    assert.ok(word.hanzi && word.pinyin && word.ru, word.id);
    assert.ok(word.hsk === 1 || word.hsk === 2 || word.hsk === 3 || word.hsk == null, word.id);
    assert.equal(word.plain, plainPinyin(word.pinyin), word.id);
    assert.match(word.pinyin, /^[A-Za-zÉzüÜvāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜńňǹ'’\s-]+$/);
    for (const syllable of syllables(word.pinyin)) {
      const plain = plainPinyin(syllable);
      if (!plain) continue;
      const tone = toneOfSyllable(syllable);
      if (!TONE_MARK.test(syllable) && tone === 0) {
        assert.ok(NEUTRAL.has(plain) || plain.length <= 1 || word.layer === 'extended', `${word.id} unmarked syllable ${syllable}`);
      }
    }
    if (word.layer !== 'extended') {
      for (const example of word.examples) {
        assert.ok(example.zh && example.py && example.ru, word.id);
        assert.match(example.ru, /[А-Яа-яЁё]/);
      }
    }
  }
});

test('HSK 1 and HSK 2 lessons are complete and references resolve', () => {
  const ids = new Set(dictionary.map((word) => word.id));
  const hsk1 = lessonsForLevel(lessons, 1);
  const hsk2 = lessonsForLevel(lessons, 2);
  assert.equal(hsk1.length, 19);
  assert.equal(hsk2.length, 19);
  assert.deepEqual(auditQuizSteps(lessons), []);
  for (const lesson of lessons) {
    assert.ok(lesson.hskLevel === 1 || lesson.hskLevel === 2, lesson.id);
    assert.ok(lesson.title && lesson.summary && lesson.kicker, lesson.id);
    assert.ok(lesson.sections.length >= 4, lesson.id);
    assert.ok(lesson.sentences.length >= 3, `${lesson.id} sentences`);
    assert.ok(lesson.quiz.length >= 4, `${lesson.id} quiz`);
    assert.ok(lesson.steps.length >= 4, `${lesson.id} steps`);
    for (const id of lesson.vocab) assert.ok(ids.has(id), `${lesson.id} missing ${id}`);
    for (const question of lesson.quiz) {
      assert.ok(question.explanation && question.explanation.length > 20, question.id);
      assert.match(question.explanation, /[А-Яа-яЁё]/);
      assert.equal(question.options.includes(question.correct), true, question.id);
    }
  }
  const covered = new Set(lessons.flatMap((lesson) => lesson.vocab.map((id) => dictionary.find((word) => word.id === id)?.hanzi)));
  for (const hanzi of HSK1_OFFICIAL) assert.ok(covered.has(hanzi), `HSK 1 ${hanzi} is not in any lesson`);
  for (const hanzi of HSK2_OFFICIAL) assert.ok(covered.has(hanzi), `HSK 2 ${hanzi} is not in any lesson`);
  assert.equal(groupLessonsByChapter(hsk1, 1).length, 6);
  assert.equal(groupLessonsByChapter(hsk2, 2).length, 5);
});

test('level helpers keep HSK 2 cumulative and preserve custom cards', () => {
  assert.equal(normalizeHskLevel('2'), 2);
  assert.equal(normalizeHskLevel(3), 3);
  assert.equal(normalizeHskLevel('nope'), 1);
  const hsk1 = wordsForLevel(dictionary, 1);
  const hsk2 = wordsForLevel(dictionary, 2);
  assert.ok(hsk1.every((word) => word.hsk === 1));
  assert.ok(hsk2.some((word) => word.hsk === 1));
  assert.ok(hsk2.some((word) => word.hsk === 2));
  assert.ok(hsk2.length > hsk1.length);
  const cards = [
    { id: '1', dictId: 'ni', hanzi: '你' },
    { id: '2', dictId: 'bi', hanzi: '比' },
    { id: '3', dictId: null, hanzi: '自定义' },
  ];
  assert.deepEqual(cardsForLevel(cards, dictionary, 1).map((card) => card.hanzi), ['你', '自定义']);
  assert.deepEqual(cardsForLevel(cards, dictionary, 2).map((card) => card.hanzi), ['你', '比', '自定义']);
});

test('API filters lessons, dictionary and sentences by HSK level', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laosha-hsk-'));
  const app = await createApp({ dataPath: path.join(dir, 'test.sqlite') });
  const { server, port } = await listen(app);
  try {
    const health = await call(port, '/api/health');
    assert.equal(health.data.hsk1Official, 150);
    assert.equal(health.data.hsk2Official, 152);
    assert.equal(health.data.hsk1Lessons, 19);
    assert.equal(health.data.hsk2Lessons, 19);

    const allLessons = await call(port, '/api/lessons');
    const hsk1Lessons = await call(port, '/api/lessons?hsk=1');
    const hsk2Lessons = await call(port, '/api/lessons?hsk=2');
    assert.equal(allLessons.data.lessons.length, 38);
    assert.equal(hsk1Lessons.data.lessons.length, 19);
    assert.equal(hsk2Lessons.data.lessons.length, 19);
    assert.ok(hsk1Lessons.data.lessons.every((lesson) => lesson.hskLevel === 1));
    assert.ok(hsk2Lessons.data.lessons.every((lesson) => lesson.hskLevel === 2));
    assert.equal(hsk1Lessons.data.lessons[0].id, 'tones');
    assert.equal(hsk2Lessons.data.lessons[0].id, 'compare');

    const hsk1Words = await call(port, '/api/dictionary?hsk=1');
    const hsk2Words = await call(port, '/api/dictionary?hsk=2');
    assert.ok(hsk1Words.data.words.every((word) => word.hsk === 1));
    assert.ok(hsk2Words.data.words.some((word) => word.hanzi === '比'));
    assert.ok(hsk1Words.data.words.every((word) => word.hanzi !== '比'));

    const sentences = await call(port, '/api/sentences?hsk=2');
    assert.equal(sentences.data.lessons.length, 19);
    assert.ok(sentences.data.lessons.every((lesson) => lesson.hskLevel === 2));

    const guest = await call(port, '/api/auth/guest', { method: 'POST', body: {} });
    const patched = await call(port, '/api/me', {
      method: 'PATCH',
      token: guest.data.token,
      body: { prefs: { hskLevel: 2 } },
    });
    assert.equal(patched.data.user.prefs.hskLevel, 2);

    const tones = await call(port, '/api/lessons/tones', { token: guest.data.token });
    assert.equal(tones.status, 200);
    assert.equal(tones.data.lesson.id, 'tones');
    const compare = await call(port, '/api/lessons/compare', { token: guest.data.token });
    assert.equal(compare.status, 200);
    assert.equal(compare.data.lesson.hskLevel, 2);
  } finally {
    server.close();
    await app.close();
  }
});

test('HSK switcher is present in the shell and service worker caches the new helper', () => {
  const html = fs.readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
  const css = fs.readFileSync(new URL('../public/css/app.css', import.meta.url), 'utf8');
  const js = fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8');
  const sw = fs.readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.match(js, /data-hsk-level/);
  assert.match(js, /HSK 3/);
  assert.match(js, /Скоро/);
  assert.match(js, /С нуля/);
  assert.match(js, /Базовый/);
  assert.match(css, /\.hsk-switch/);
  assert.match(sw, /laosha-shell-v28/);
  assert.match(sw, /\/shared\/hsk\.js/);
  assert.match(html, /id="view"/);
});
