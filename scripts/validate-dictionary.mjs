#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { plainPinyin, splitPinyinSyllables, toneOfSyllable } from '../shared/pinyin.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'data/dictionary-extended.json');
const TONE_MARK = /[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜńňǹ]/;
const REQUIRED = ['hanzi', 'pinyin', 'ru', 'hsk', 'freq', 'layer', 'example_zh', 'example_py', 'example_ru', 'needs_review', 'source'];

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

const pack = JSON.parse(fs.readFileSync(FILE, 'utf8'));
const entries = pack.entries || [];
if (!entries.length) fail('dictionary-extended.json has no entries');

const hanzi = new Set();
for (const [index, entry] of entries.entries()) {
  for (const field of REQUIRED) {
    if (!(field in entry)) fail(`entry ${index} missing ${field}`);
  }
  if (!entry.hanzi || !entry.pinyin || !entry.ru) fail(`entry ${index} has empty required text`);
  if (!/[А-Яа-яЁё]/.test(entry.ru)) fail(`${entry.hanzi}: ru must contain Russian`);
  if (hanzi.has(entry.hanzi)) fail(`duplicate hanzi ${entry.hanzi}`);
  hanzi.add(entry.hanzi);
  if (entry.layer !== 'curated' && entry.layer !== 'extended') fail(`${entry.hanzi}: bad layer`);
  if (entry.hsk != null && ![1, 2, 3, 4].includes(Number(entry.hsk))) fail(`${entry.hanzi}: bad hsk`);
  const syllables = String(entry.pinyin).trim().split(/\s+/).filter(Boolean);
  if (!syllables.length) fail(`${entry.hanzi}: empty pinyin`);
  for (const syllable of syllables) {
    const tone = toneOfSyllable(syllable);
    if (tone > 0 && !TONE_MARK.test(syllable) && !/[1-5]/.test(syllable)) {
      fail(`${entry.hanzi}: tone ${tone} without mark in ${syllable}`);
    }
  }
  if ([...entry.hanzi].length > 1 && !splitPinyinSyllables(entry.pinyin) && !['哪儿', '一点儿', '这儿'].includes(entry.hanzi)) {
    // erhua and a few classroom phrases can stay unsplittable, but report them
    if (!/r$/.test(plainPinyin(entry.pinyin))) {
      console.warn(`note: ${entry.hanzi} pinyin ${entry.pinyin} is not split per character`);
    }
  }
}

if (process.exitCode) {
  console.error(`validation failed for ${FILE}`);
} else {
  const byLayer = entries.reduce((acc, entry) => {
    acc[entry.layer] = (acc[entry.layer] || 0) + 1;
    return acc;
  }, {});
  console.log(`ok ${entries.length} entries`, byLayer);
}
