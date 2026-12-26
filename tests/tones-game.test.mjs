import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dictionary } from '../data/dictionary.js';
import { uniqueMissedWords } from '../shared/arcade.js';
import {
  TONE_META,
  TONES_MODES,
  buildTonePool,
  createToneDeck,
  evaluateToneAnswer,
  extractToneItem,
  isSandhiTricky,
  splitPinyinSyllables,
  tonelessPinyin,
  tonesModeConfig,
  tonesPoints,
} from '../shared/tones-game.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('splitPinyinSyllables and extractToneItem handle all 407 dictionary words including Éluósī', () => {
  assert.equal(dictionary.length, 407);
  assert.equal(TONE_META.length, 4);

  const russia = dictionary.find((w) => w.hanzi === '俄罗斯');
  assert.ok(russia, '俄罗斯 exists in dictionary');
  assert.deepEqual(splitPinyinSyllables(russia.pinyin), ['É', 'luó', 'sī']);
  assert.equal(tonelessPinyin(russia.pinyin), 'eluosi');
  const russiaItem = extractToneItem(russia);
  assert.ok(russiaItem);
  assert.equal(russiaItem.targetTone, 2);
  assert.equal(russiaItem.targetIndex, 0);
  assert.equal(russiaItem.tonelessTarget, 'e');
  assert.equal(russiaItem.tonelessFull, 'e luo si');
  assert.equal(russiaItem.isMulti, true);

  const fullPool = buildTonePool([], dictionary, { fallback: true, hskLevel: 2 });
  assert.ok(fullPool.length >= 150, `expected >= 150 single-syllable tone words, got ${fullPool.length}`);
  for (const item of fullPool) {
    assert.ok(item.targetTone >= 1 && item.targetTone <= 4, `invalid tone for ${item.hanzi}`);
    assert.equal(item.isMulti, false, `expected single-syllable preference for full dict, got ${item.hanzi}`);
    assert.ok(item.tonelessTarget.length > 0, `empty toneless pinyin for ${item.hanzi}`);
  }

  // All 4 tones must be well represented
  const counts = { 1: 0, 2: 0, 3: 0, 4: 0 };
  for (const item of fullPool) counts[item.targetTone] += 1;
  for (const t of [1, 2, 3, 4]) {
    assert.ok(counts[t] >= 25, `tone ${t} has enough words (${counts[t]})`);
  }
});

test('neutral tones and sandhi-tricky words (一, 不, 3+3) are strictly excluded', () => {
  const excluded = [
    { hanzi: '吗', pinyin: 'ma', ru: 'вопрос' },
    { hanzi: '的', pinyin: 'de', ru: 'притяжательная частица' },
    { hanzi: '了', pinyin: 'le', ru: 'частица' },
    { hanzi: '一', pinyin: 'yī', ru: 'один' },
    { hanzi: '不', pinyin: 'bù', ru: 'не' },
    { hanzi: '一起', pinyin: 'yìqǐ', ru: 'вместе' },
    { hanzi: '不客气', pinyin: 'bú kèqi', ru: 'пожалуйста' },
    { hanzi: '你好', pinyin: 'nǐ hǎo', ru: 'привет' },
    { hanzi: '水果', pinyin: 'shuǐguǒ', ru: 'фрукты' },
    { hanzi: '可以', pinyin: 'kěyǐ', ru: 'можно' },
    { hanzi: '所以', pinyin: 'suǒyǐ', ru: 'поэтому' },
    { hanzi: '很好', pinyin: 'hěnhǎo', ru: 'очень хорошо' },
  ];
  for (const w of excluded) {
    assert.equal(extractToneItem(w), null, `expected ${w.hanzi} (${w.pinyin}) to be excluded`);
  }
  assert.equal(isSandhiTricky('你好', [3, 3]), true);
  assert.equal(isSandhiTricky('老师', [3, 1]), false);

  // Verify zero ambiguous items exist in dictionary-wide extraction
  for (const w of dictionary) {
    const item = extractToneItem(w);
    if (!item) continue;
    assert.ok(!item.hanzi.includes('一') && !item.hanzi.includes('不'));
    assert.ok(item.targetTone >= 1 && item.targetTone <= 4);
    for (let i = 0; i < item.tones.length - 1; i += 1) {
      assert.ok(!(item.tones[i] === 3 && item.tones[i + 1] === 3), `3+3 sandhi leaked: ${item.hanzi}`);
    }
  }
});

test('multi-syllable fallback works cleanly for tiny custom decks', () => {
  const tinyDeck = [
    { hanzi: '老师', pinyin: 'lǎoshī', translation: 'учитель' },
    { hanzi: '学生', pinyin: 'xuéshēng', translation: 'студент' },
    { hanzi: '中国', pinyin: 'Zhōngguó', translation: 'Китай' },
    { hanzi: '朋友', pinyin: 'péngyou', translation: 'друг' },
    { hanzi: '你好', pinyin: 'nǐ hǎo', translation: 'привет' }, // 3+3 excluded
    { hanzi: '吗', pinyin: 'ma', translation: 'частица' }, // neutral excluded
  ];
  const pool = buildTonePool(tinyDeck, dictionary, { fallback: false });
  assert.equal(pool.length, 4);
  for (const item of pool) {
    assert.equal(item.isMulti, true);
    assert.equal(item.syllableLabel, '1-й слог');
    assert.ok(item.targetTone >= 1 && item.targetTone <= 4);
  }

  // Deck with < 4 usable items returns < 4 so UI shows empty state
  const tooSmall = buildTonePool(tinyDeck.slice(0, 2), dictionary, { fallback: false });
  assert.ok(tooSmall.length < 4);
});

test('cycle-bag tone deck uses every word once before repeating and never repeats back-to-back', () => {
  const pool = buildTonePool([], dictionary, { fallback: true, hskLevel: 1 }).slice(0, 10);
  let seed = 42;
  const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const deck = createToneDeck(pool, rng);
  let prev = null;
  for (let cycle = 0; cycle < 4; cycle += 1) {
    const seen = new Set();
    for (let i = 0; i < pool.length; i += 1) {
      const next = deck.next();
      assert.notEqual(next.hanzi, prev, 'no back-to-back repeat across refill');
      seen.add(next.hanzi);
      prev = next.hanzi;
    }
    assert.equal(seen.size, pool.length);
  }
});

test('scoring cap, Calm/Normal/Timed completion rules, and unique error batching', () => {
  assert.equal(tonesPoints(1), 12);
  assert.equal(tonesPoints(5), 20);
  assert.equal(tonesPoints(10), 30);
  assert.equal(tonesPoints(99), 30);

  // Calm: 10 questions, unlimited hearts
  assert.equal(TONES_MODES.calm.totalQuestions, 10);
  assert.equal(TONES_MODES.calm.hearts, 0);
  const calm = { modeId: 'calm', hearts: 0, answered: 0, score: 0, combo: 0, maxCombo: 0, hits: 0, misses: 0, hitWords: [], missedWords: [], pendingErrors: [], current: extractToneItem({ hanzi: '马', pinyin: 'mǎ', ru: 'лошадь' }) };
  for (let i = 0; i < 9; i += 1) {
    const r = evaluateToneAnswer(calm, 1); // wrong, but unlimited lives
    assert.equal(r.correct, false);
    assert.equal(r.roundOver, false);
  }
  const calmLast = evaluateToneAnswer(calm, 3);
  assert.equal(calmLast.correct, true);
  assert.equal(calmLast.roundOver, true);
  // 9 misses of same word deduplicate to 1 unique error
  assert.equal(uniqueMissedWords(calm.pendingErrors).length, 1);

  // Normal: 15 questions, 3 hearts
  assert.equal(tonesModeConfig('normal').totalQuestions, 15);
  assert.equal(tonesModeConfig('normal').hearts, 3);
  const normal = { modeId: 'normal', hearts: 3, answered: 0, score: 0, combo: 0, maxCombo: 0, hits: 0, misses: 0, hitWords: [], missedWords: [], pendingErrors: [], current: extractToneItem({ hanzi: '妈', pinyin: 'mā', ru: 'мама' }) };
  assert.equal(evaluateToneAnswer(normal, 2).roundOver, false);
  assert.equal(normal.hearts, 2);
  assert.equal(evaluateToneAnswer(normal, 2).roundOver, false);
  assert.equal(normal.hearts, 1);
  assert.equal(evaluateToneAnswer(normal, 2).roundOver, true);
  assert.equal(normal.hearts, 0);

  // Timed: 60s, ends when timeLeft <= 0
  assert.equal(tonesModeConfig('timed').timed, true);
  assert.equal(tonesModeConfig('timed').duration, 60);
});

test('no regex lookbehinds in public/js or shared, catcher.js removed, and sw.js SHELL is consistent', () => {
  assert.equal(fs.existsSync(path.join(ROOT, 'public/js/catcher.js')), false, 'catcher.js should be removed');
  assert.equal(fs.existsSync(path.join(ROOT, 'public/js/tones.js')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'shared/tones-game.js')), true);
  assert.equal(fs.existsSync(path.join(ROOT, 'public/img/game-tones.svg')), true);

  const sw = read('public/sw.js');
  assert.match(sw, /const CACHE = 'laosha-shell-v24'/);
  assert.ok(sw.includes("'/js/tones.js'"));
  assert.ok(sw.includes("'/shared/tones-game.js'"));
  assert.ok(sw.includes("'/img/game-tones.svg'"));
  assert.ok(!sw.includes("'/js/catcher.js'"));

  for (const dir of ['public/js', 'shared']) {
    for (const file of fs.readdirSync(path.join(ROOT, dir)).filter((f) => f.endsWith('.js'))) {
      const body = read(path.join(dir, file));
      assert.doesNotMatch(body, /\(\?<[=!]/, `regex lookbehind found in ${dir}/${file}`);
    }
  }
});
