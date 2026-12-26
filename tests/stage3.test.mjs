import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

test('stage 3 ships transparent mascot emotions and illustrated game covers', () => {
  const assets = [
    'public/img/laosha-tea.png',
    'public/img/laosha-happy.png',
    'public/img/laosha-support.png',
    'public/img/laosha-write.png',
    'public/img/laosha-teach.png',
    'public/img/game-tones.svg',
    'public/img/game-lanterns.jpg',
    'public/img/game-mahjong.jpg',
  ];
  for (const rel of assets) {
    const file = path.join(ROOT, rel);
    assert.equal(fs.existsSync(file), true, rel);
    assert.ok(fs.statSync(file).size > 1000, rel);
  }
});

test('stage 3 palette, typography, cache and icon wiring match the audit', () => {
  const css = read('public/css/app.css');
  const html = read('public/index.html');
  const sw = read('public/sw.js');
  const app = read('public/js/app.js');
  const arcade = read('public/js/arcade.js');
  const practice = app.slice(app.indexOf('function renderPractice'), app.indexOf('function renderStudy'));

  assert.match(css, /--bg: #F8F6F0/);
  assert.match(css, /--bg: #111318/);
  assert.match(css, /--accent: #C83F32/);
  assert.match(css, /--accent: #EF6250/);
  assert.match(css, /--error: #B42318/);
  assert.match(css, /--error-soft: #FEF3F2/);
  assert.match(css, /--error: #F87171/);
  assert.match(css, /--error-soft: #2C191C/);
  assert.match(css, /Noto Sans SC/);
  assert.match(html, /Manrope:wght@400;500;600;700;800/);
  assert.match(html, /Noto\+Sans\+SC:wght@400;500;700/);
  assert.match(sw, /laosha-shell-v24/);
  assert.match(sw, /\/img\/laosha-write\.png/);
  assert.match(sw, /\/img\/game-mahjong\.jpg/);
  assert.match(arcade, /game-tones\.svg/);
  assert.match(arcade, /game-lanterns\.jpg/);
  assert.match(arcade, /game-mahjong\.jpg/);
  assert.doesNotMatch(arcade, /🏮|✨|🀄/);
  assert.match(practice, /class="\$\{primary \? 'primary' : 'secondary'\}"/);
  assert.doesNotMatch(html, /🔥|☕/);
  assert.doesNotMatch(app, /🔁|🃏|📘|✍️|🧩|⚡|🛠️|🔊|✅/);
});
