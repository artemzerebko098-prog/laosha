const MARKS = {
  ā: ['a', 1], á: ['a', 2], ǎ: ['a', 3], à: ['a', 4],
  ē: ['e', 1], é: ['e', 2], ě: ['e', 3], è: ['e', 4],
  ī: ['i', 1], í: ['i', 2], ǐ: ['i', 3], ì: ['i', 4],
  ō: ['o', 1], ó: ['o', 2], ǒ: ['o', 3], ò: ['o', 4],
  ū: ['u', 1], ú: ['u', 2], ǔ: ['u', 3], ù: ['u', 4],
  ǖ: ['v', 1], ǘ: ['v', 2], ǚ: ['v', 3], ǜ: ['v', 4],
  ü: ['v', 0],
  ń: ['n', 2], ň: ['n', 3], ǹ: ['n', 4],
};

const TONE_VOWELS = {
  a: ['a', 'ā', 'á', 'ǎ', 'à'],
  e: ['e', 'ē', 'é', 'ě', 'è'],
  i: ['i', 'ī', 'í', 'ǐ', 'ì'],
  o: ['o', 'ō', 'ó', 'ǒ', 'ò'],
  u: ['u', 'ū', 'ú', 'ǔ', 'ù'],
  v: ['ü', 'ǖ', 'ǘ', 'ǚ', 'ǜ'],
};

export function plainPinyin(input) {
  return String(input || '')
    .toLowerCase()
    .replace(/ü/g, 'v')
    .replace(/[1-5]/g, '')
    .split('')
    .map((ch) => (MARKS[ch] ? MARKS[ch][0] : ch))
    .join('')
    .replace(/[^a-z]/g, '');
}

export function toneOfSyllable(syllable) {
  const s = String(syllable || '').toLowerCase();
  for (const ch of s) {
    if (MARKS[ch] && MARKS[ch][1]) return MARKS[ch][1];
  }
  const m = s.match(/[1-5]$/);
  if (m) return m[0] === '5' ? 0 : Number(m[0]);
  return 0;
}

function stripMarks(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/u:/g, 'v')
    .replace(/ü/g, 'v')
    .split('')
    .map((ch) => (MARKS[ch] ? MARKS[ch][0] : ch))
    .join('');
}

function applyToneToSyllable(raw, tone) {
  const chars = stripMarks(raw).split('');
  if (!tone || tone === 5) return chars.join('').replace(/v/g, 'ü');
  const joined = chars.join('');
  let idx = -1;
  if (joined.includes('a')) idx = chars.indexOf('a');
  else if (joined.includes('e')) idx = chars.indexOf('e');
  else if (joined.includes('ou')) idx = chars.indexOf('o');
  else {
    for (let i = chars.length - 1; i >= 0; i -= 1) {
      if ('aeiouv'.includes(chars[i])) {
        idx = i;
        break;
      }
    }
  }
  if (idx < 0) return chars.join('').replace(/v/g, 'ü');
  const marked = TONE_VOWELS[chars[idx]]?.[tone];
  if (marked) chars[idx] = marked;
  return chars.join('').replace(/v/g, 'ü');
}

export function numberedToMarked(input) {
  const text = String(input || '').trim().toLowerCase();
  if (!text) return '';
  const parts = [];
  const re = /([a-züv:]+)([1-5])|([a-züv:]+)|(\s+)|([^a-züv:\s1-5]+)/gi;
  let match;
  let lastWasSyllable = false;
  while ((match = re.exec(text))) {
    if (match[1]) {
      if (lastWasSyllable) parts.push(' ');
      parts.push(applyToneToSyllable(match[1], Number(match[2])));
      lastWasSyllable = true;
    } else if (match[3]) {
      if (lastWasSyllable) parts.push(' ');
      parts.push(match[3].replace(/v/g, 'ü').replace(/u:/g, 'ü'));
      lastWasSyllable = true;
    } else if (match[4]) {
      lastWasSyllable = false;
      if (parts.length && parts[parts.length - 1] !== ' ') parts.push(' ');
    } else if (match[5]) {
      parts.push(match[5]);
      lastWasSyllable = false;
    }
  }
  return parts.join('').replace(/\s+/g, ' ').trim();
}

export function syllablesOf(pinyin) {
  return String(pinyin || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => plainPinyin(part));
}

function toneKey(word) {
  const first = String(word.pinyin || '').trim().split(/\s+/)[0] || '';
  const tone = toneOfSyllable(first);
  return tone === 0 ? 5 : tone;
}

export function suggestWords(dictionary, query, limit = 8) {
  const raw = String(query || '').trim();
  if (!raw) return [];
  const cyr = /[а-яё]/i.test(raw);
  const han = /[\u4e00-\u9fff]/.test(raw);
  const q = plainPinyin(raw);
  const scored = [];

  for (const word of dictionary) {
    let score = 0;
    if (han && word.hanzi.includes(raw)) {
      score = word.hanzi === raw ? 1200 : word.hanzi.startsWith(raw) ? 1000 : 800;
    } else if (cyr) {
      const ru = word.ru.toLowerCase();
      const needle = raw.toLowerCase();
      if (ru === needle) score = 1100;
      else if (ru.startsWith(needle)) score = 900;
      else if (ru.includes(needle)) score = 600;
    } else if (q) {
      const syl = word.syllables;
      if (word.plain === q) score = 1100;
      else if (syl.length === 1 && syl[0] === q) score = 1000;
      else if (syl[0] === q) score = 820;
      else if (word.plain.startsWith(q)) score = 700;
      else if (syl.some((s) => s === q)) score = 640;
      else if (q.length >= 2 && word.plain.includes(q)) score = 400;
    }
    if (score) scored.push({ word, score, len: word.plain.length, hsk: word.hsk, tone: toneKey(word) });
  }

  scored.sort((a, b) => (
    b.score - a.score
    || a.len - b.len
    || a.tone - b.tone
    || a.hsk - b.hsk
    || a.word.hanzi.localeCompare(b.word.hanzi, 'zh')
  ));
  return scored.slice(0, limit).map((item) => item.word);
}
