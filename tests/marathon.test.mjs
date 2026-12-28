import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { dictionary } from '../data/dictionary.js';
import {
  MARATHON_LEVELS,
  buildMarathonQuestions,
  buildMarathonShareUrl,
  currentWarriorStage,
  defaultMarathonProgress,
  getMarathonLevel,
  recordMarathonRun,
} from '../shared/marathon.js';
import { MARATHON_ART } from '../server/marathon-art.js';

test('MARATHON_LEVELS has 10 progressive levels with decreasing timers and all art assets', () => {
  assert.equal(MARATHON_LEVELS.length, 10);
  for (let i = 1; i <= 10; i += 1) {
    const lvl = getMarathonLevel(i);
    assert.equal(lvl.level, i);
    assert.ok(lvl.rank.length > 3);
    assert.ok(MARATHON_ART[lvl.img], `missing art for ${lvl.img}`);
    assert.ok(Buffer.from(MARATHON_ART[lvl.img], 'base64').length > 5000);
  }
  assert.ok(getMarathonLevel(1).timerSec > getMarathonLevel(10).timerSec);
});

test('buildMarathonQuestions produces unique non-ambiguous options across levels 1..10', () => {
  for (let lvl = 1; lvl <= 10; lvl += 1) {
    const { level, questions } = buildMarathonQuestions(dictionary, lvl);
    assert.equal(questions.length, level.questions);
    for (const q of questions) {
      assert.equal(q.options.length, level.options);
      assert.equal(q.options.filter((o) => o.correct).length, 1);
      const keys = new Set(q.options.map((o) => o.key));
      assert.equal(keys.size, q.options.length);
    }
  }
});

test('recordMarathonRun unlocks next level on clear and builds share URL', () => {
  let p = defaultMarathonProgress();
  assert.equal(currentWarriorStage(p), 1);
  p = recordMarathonRun(p, { level: 1, cleared: true, correct: 14, total: 15, bestStreak: 8 });
  assert.equal(p.highestCleared, 1);
  assert.equal(p.highestUnlocked, 2);
  assert.equal(currentWarriorStage(p), 2);
  const url = buildMarathonShareUrl({ level: 7, score: 17, total: 18 });
  assert.equal(url, 'https://laosha-cn.ru/marathon/?level=7&score=17&total=18');
});

test('arcade.js includes 4th game Марафон воина with Продвинутая badge', () => {
  const arcade = fs.readFileSync(new URL('../public/js/arcade.js', import.meta.url), 'utf8');
  assert.match(arcade, /Марафон воина/);
  assert.match(arcade, /Продвинутая/);
});
