import { numberedToMarked, plainPinyin } from './pinyin.js';

function normalizeSpaced(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/u:/g, 'ü')
    .replace(/v/g, 'ü')
    .replace(/[’'`.,!?()\[\]—–-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactMarked(value) {
  return normalizeSpaced(numberedToMarked(value)).replace(/\s+/g, '');
}

function compactPlain(value) {
  return plainPinyin(normalizeSpaced(value)).replace(/[^a-zü]/g, '');
}

export function checkPinyinAnswer(input, expectedPinyin) {
  const rawInput = String(input || '').trim();
  const expectedMarked = String(expectedPinyin || '').trim();
  if (!rawInput) {
    return {
      status: 'empty',
      normalizedInput: '',
      expectedMarked,
      hint: 'Введи пиньинь, например ni3 hao3 или nǐ hǎo.',
    };
  }
  const gotMarked = compactMarked(rawInput);
  const wantMarked = compactMarked(expectedMarked);
  const gotPlain = compactPlain(rawInput);
  const wantPlain = compactPlain(expectedMarked);

  if (gotMarked && wantMarked && gotMarked === wantMarked) {
    return {
      status: 'exact',
      normalizedInput: numberedToMarked(rawInput),
      expectedMarked,
      hint: 'Точно! И слоги, и тоны совпали.',
    };
  }

  if (gotPlain && wantPlain && gotPlain === wantPlain) {
    return {
      status: 'close',
      normalizedInput: numberedToMarked(rawInput),
      expectedMarked,
      hint: `Почти! Слоги верные, уточни тоны: ${expectedMarked}`,
    };
  }

  return {
    status: 'wrong',
    normalizedInput: numberedToMarked(rawInput),
    expectedMarked,
    hint: `Не совпало. Правильный пиньинь: ${expectedMarked}`,
  };
}
