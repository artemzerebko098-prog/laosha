import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dictionary } from '../data/dictionary.js';
import {
  ambiguousPair,
  buildMahjongBoard,
  buildWaveItems,
  createCycleBag,
  mahjongPoints,
  mahjongTimeBonus,
  normalizePinyinKey,
  pickTarget,
  uniqueMissedWords,
} from '../shared/arcade.js';
import {
  cardsForGameSource,
  defaultGameSource,
  GAME_SOURCES,
  isRandomSource,
} from '../shared/games-setup.js';

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');

test('random pool scopes: HSK 1 / HSK 1–2 / Всё (shared dictionary)', () => {
  assert.ok(dictionary.length >= 1500);
  assert.equal(cardsForGameSource([], dictionary, { source: 'random-hsk1', hskLevel: 1 }).length, dictionary.filter((w) => Number(w.hsk) === 1).length);
  assert.equal(cardsForGameSource([], dictionary, { source: 'random-hsk12', hskLevel: 1 }).length, dictionary.filter((w) => Number(w.hsk) === 1 || Number(w.hsk) === 2).length);
  assert.equal(cardsForGameSource([], dictionary, { source: 'random-all', hskLevel: 1 }).length, dictionary.length);
  assert.equal(cardsForGameSource([], dictionary, { source: 'random', hskLevel: 1 }).length, dictionary.length);
  // legacy «Все слова курса» still respects the user's level
  assert.equal(cardsForGameSource([], dictionary, { source: 'course', hskLevel: 1 }).length, dictionary.filter((w) => Number(w.hsk) === 1).length);
  assert.equal(GAME_SOURCES[1].id, 'random');
  assert.equal(GAME_SOURCES[1].label, 'Случайные слова');
  assert.ok(isRandomSource('random-all'));
  assert.equal(defaultGameSource(0), 'random');
  assert.equal(defaultGameSource(3), 'random');
  assert.equal(defaultGameSource(4), 'studied');
});

test('cycle-bag shuffle uses every word once before repeating', () => {
  const items = Array.from({ length: 12 }, (_, i) => ({ hanzi: String(i) }));
  let seed = 7;
  const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const bag = createCycleBag(items, rng);
  for (let cycle = 0; cycle < 5; cycle += 1) {
    const seen = new Set();
    for (let i = 0; i < items.length; i += 1) seen.add(bag.next().hanzi);
    assert.equal(seen.size, items.length);
  }
  const pool = items.map((x) => ({ ...x }));
  const drawn = [];
  for (let i = 0; i < 24; i += 1) drawn.push(pickTarget(pool, drawn[drawn.length - 1]).hanzi);
  assert.equal(new Set(drawn.slice(0, 12)).size, 12);
  assert.equal(new Set(drawn.slice(12)).size, 12);
  assert.notEqual(drawn[11], drawn[12]);
});

test('ambiguous distractors (same pinyin or overlapping translation) are kept out of waves and boards', () => {
  const w = (hanzi, pinyin, translation) => ({ hanzi, pinyin, translation });
  assert.ok(ambiguousPair(w('哪儿', 'nǎr', 'где; куда'), w('哪里', 'nǎlǐ', 'где; куда')));
  assert.ok(ambiguousPair(w('他', 'tā', 'он'), w('她', 'tā', 'она')));
  assert.ok(ambiguousPair(w('妈', 'mā', 'мама'), w('妈妈', 'māma', 'мама')));
  assert.ok(!ambiguousPair(w('吃', 'chī', 'есть; кушать'), w('喝', 'hē', 'пить')));
  assert.equal(normalizePinyinKey('Tā '), 'ta');
  assert.equal(normalizePinyinKey('nǚ3'), 'nü');

  const pool = dictionary.map((d) => ({ hanzi: d.hanzi, pinyin: d.pinyin, translation: d.ru }));
  let clashes = 0;
  for (let i = 0; i < 400; i += 1) {
    const target = pool[Math.floor(Math.random() * pool.length)];
    const wave = buildWaveItems(pool, target, 5);
    assert.equal(wave.filter((x) => x.hanzi === target.hanzi).length, 1);
    for (const item of wave) {
      if (item.hanzi !== target.hanzi && ambiguousPair(item, target)) clashes += 1;
    }
  }
  assert.equal(clashes, 0);

  let boardClashes = 0;
  for (let i = 0; i < 300; i += 1) {
    const board = buildMahjongBoard(pool, { pairs: 6, mode: 'ru' });
    const words = board.filter((t) => t.side === 'hanzi');
    assert.equal(words.length, 6);
    for (let a = 0; a < words.length; a += 1) {
      for (let b = a + 1; b < words.length; b += 1) if (ambiguousPair(words[a], words[b])) boardClashes += 1;
    }
  }
  assert.equal(boardClashes, 0);
});

test('mahjong score and time bonus are capped; missed words deduplicated', () => {
  assert.equal(mahjongPoints(1), 12);
  assert.equal(mahjongPoints(10), 30);
  assert.equal(mahjongPoints(160), 30);
  let total = 0;
  for (let combo = 1; combo <= 160; combo += 1) total += mahjongPoints(combo);
  assert.ok(total <= 160 * 30);

  let timeLeft = 60;
  let given = 0;
  for (let board = 0; board < 20; board += 1) {
    const r = mahjongTimeBonus(timeLeft, given);
    timeLeft = r.timeLeft;
    given = r.bonusGiven;
  }
  assert.equal(given, 15);
  assert.equal(timeLeft, 75);
  assert.equal(mahjongTimeBonus(89, 0, { cap: 90 }).added, 1);

  const unique = uniqueMissedWords([{ hanzi: '慢' }, { hanzi: '写' }, { hanzi: '慢' }, null, { hanzi: '写' }]);
  assert.deepEqual(unique.map((x) => x.hanzi), ['慢', '写']);

  const mj = read('../public/js/mahjong.js');
  assert.ok(mj.includes('Найди пару: иероглиф и перевод'));
  assert.ok(!mj.includes('Открой иероглиф'));
  assert.ok(mj.includes('clearTimers()'));
  const app = read('../public/js/app.js');
  assert.ok(app.includes('flushMahjongErrors'));
  assert.ok(app.includes('onMistake: () => {},'));
});

test('lanterns: one penalty per wrong lantern, shorter wave pause, no pinyin spoiler', () => {
  const src = read('../public/js/lanterns.js');
  assert.ok(src.includes('if (lantern.wrongTapped) return;'));
  assert.ok(src.includes('lantern.wrongTapped = true;'));
  assert.ok(src.includes('LANTERN_WAVE_PAUSE_MS = 160'));
  assert.ok(!src.includes("promptMode === 'ru' ? `<div class=\"meta\">"));
  assert.ok(src.includes("promptMode === 'listen'"));
  assert.ok(src.includes('hooks.speak?.(state.target?.hanzi, 1)'));
});

test('mute silences speech as well as sfx; speech unlocked on gesture', () => {
  const audio = read('../public/js/audio.js');
  assert.ok(audio.includes("reason: 'muted'"));
  assert.ok(audio.includes('MUTE_KEY'));
  const sfx = read('../public/js/sfx.js');
  assert.ok(sfx.includes('speechSynthesis?.cancel()'));
  assert.ok(sfx.includes('createBuffer(1, 1, 22050)'));
  const app = read('../public/js/app.js');
  assert.ok(app.includes('unlockSpeech()'));
  assert.ok(app.includes('if (muted) cancelSpeech();'));
  assert.ok(audio.includes('На этом устройстве нет китайского голоса для озвучки'));
});

test('empty game state button switches to random dictionary words', () => {
  const app = read('../public/js/app.js');
  assert.ok(app.includes("target.dataset.action === 'game-random-source'"));
  for (const f of ['tones', 'lanterns', 'mahjong']) {
    const src = read('../public/js/' + f + '.js');
    assert.ok(src.includes('data-action="game-random-source"'), f);
    assert.ok(!src.includes('data-practice-scope="free"'), f);
  }
});

test('俄罗斯 pinyin is capitalized and suggestion hanzi stays on one line', () => {
  const word = dictionary.find((d) => d.hanzi === '俄罗斯');
  assert.equal(word.pinyin, 'Éluósī');
  assert.ok(!read('../data/dictionary.js').includes('"éluósī"'));
  const css = read('../public/css/app.css');
  assert.match(css, /\.suggest \.hz \{[^}]*white-space: nowrap/);
  assert.ok(css.includes('max-width: 640px'));
  assert.ok(read('../public/sw.js').includes('laosha-shell-v28'));
});
