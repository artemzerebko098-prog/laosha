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

function russianTokens(text) {
  return String(text || '')
    .toLowerCase()
    .split(/[^а-яё]+/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

function russianGlosses(ru) {
  return String(ru || '')
    .toLowerCase()
    .split(/[;/,]| — | - /)
    .map((part) => part.trim())
    .filter(Boolean);
}

function queryToneList(raw) {
  const marked = /[1-5]/.test(raw) ? numberedToMarked(raw) : raw;
  const parts = String(marked || '')
    .trim()
    .split(/[\s']+/)
    .filter(Boolean);
  if (!parts.length) return { marked, tones: [], toned: false };
  const tones = parts.map((part) => toneOfSyllable(part));
  const toned = /[1-5]/.test(raw) || parts.some((part) => toneOfSyllable(part) > 0);
  return { marked, tones, toned };
}

function wordToneList(word) {
  return String(word.pinyin || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => toneOfSyllable(part));
}

function freqRank(word) {
  const freq = Number(word.freq);
  if (Number.isFinite(freq) && freq > 0) return freq;
  const hsk = Number(word.hsk);
  if (hsk >= 1 && hsk <= 6) return 1000 + hsk * 100;
  return 5000;
}

function hskRank(word) {
  const hsk = Number(word.hsk);
  return hsk >= 1 && hsk <= 6 ? hsk : 9;
}

export function suggestWordGroups(dictionary, query, limit = 8) {
  const raw = String(query || '').trim();
  if (!raw) return { primary: [], secondary: [] };
  const cyr = /[а-яё]/i.test(raw);
  const han = /[\u4e00-\u9fff]/.test(raw);
  const toneInfo = queryToneList(raw);
  const q = plainPinyin(toneInfo.marked || raw);
  const needle = raw.toLowerCase();
  const primary = [];
  const secondary = [];

  for (const word of dictionary) {
    let score = 0;
    let group = 'primary';
    if (han && word.hanzi.includes(raw)) {
      score = word.hanzi === raw ? 1200 : word.hanzi.startsWith(raw) ? 1000 : 800;
    } else if (cyr) {
      const ru = String(word.ru || '').toLowerCase();
      const glosses = russianGlosses(ru);
      const tokens = russianTokens(ru);
      if (ru === needle || glosses.includes(needle)) score = 1200;
      else if (tokens.includes(needle)) score = 1100;
      else if (glosses.some((gloss) => gloss.startsWith(needle)) || tokens.some((token) => token.startsWith(needle))) score = 900;
      else if (ru.includes(needle)) {
        score = 400;
        group = 'secondary';
      }
    } else if (q) {
      const syl = word.syllables || syllablesOf(word.pinyin);
      const plains = syl.length ? syl : [word.plain];
      const wordTones = wordToneList(word);
      const plainU = word.plain.replace(/v/g, 'u');
      const qU = q.replace(/v/g, 'u');
      const exactPlain = word.plain === q || plainU === qU;
      const firstPlain = plains[0] === q || plains[0] === qU;
      const anyPlain = plains.includes(q) || plains.includes(qU);
      if (toneInfo.toned) {
        const tonesMatch = toneInfo.tones.length === wordTones.length
          && toneInfo.tones.every((tone, index) => tone === 0 || tone === wordTones[index]);
        const firstToneMatch = toneInfo.tones[0] > 0 && toneInfo.tones[0] === wordTones[0];
        if (exactPlain && tonesMatch) score = 1400;
        else if (firstPlain && firstToneMatch && plains.length === 1) score = 1300;
        else if (exactPlain) score = 1100;
        else if (firstPlain && firstToneMatch) score = 1000;
        else if (firstPlain || anyPlain) score = 820;
      } else if (exactPlain) score = 1200;
      else if (firstPlain && plains.length === 1) score = 1100;
      else if (firstPlain) score = 900;
      else if (word.plain.startsWith(q) || plainU.startsWith(qU)) score = 760;
      else if (anyPlain) score = 700;
      else if (q.length >= 2 && (word.plain.includes(q) || plainU.includes(qU))) score = 420;
    }
    if (!score) continue;
    const item = {
      word,
      score,
      len: word.plain.length,
      freq: freqRank(word),
      hsk: hskRank(word),
      tone: toneKey(word),
    };
    if (group === 'secondary') secondary.push(item);
    else primary.push(item);
  }

  const rank = (a, b) => (
    b.score - a.score
    || a.freq - b.freq
    || a.hsk - b.hsk
    || a.len - b.len
    || a.tone - b.tone
    || a.word.hanzi.localeCompare(b.word.hanzi, 'zh')
  );
  primary.sort(rank);
  secondary.sort(rank);
  const primaryWords = primary.slice(0, limit).map((item) => item.word);
  const secondaryWords = primaryWords.length ? [] : secondary.slice(0, limit).map((item) => item.word);
  return { primary: primaryWords, secondary: secondaryWords };
}

export function suggestWords(dictionary, query, limit = 8) {
  const groups = suggestWordGroups(dictionary, query, limit);
  return groups.primary.length ? groups.primary : groups.secondary;
}

/* Разбивка пиньиня слова на слоги, чтобы в прописях под каждым знаком стоял его собственный слог. */
const SYLLABLE_INITIALS = ['zh', 'ch', 'sh', 'b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'j', 'q', 'x', 'r', 'z', 'c', 's', 'y', 'w'];
const SYLLABLE_FINALS = ['a', 'o', 'e', 'ai', 'ei', 'ao', 'ou', 'an', 'en', 'ang', 'eng', 'ong', 'i', 'ia', 'ie', 'iao', 'iu', 'ian', 'in', 'iang', 'ing', 'iong', 'u', 'ua', 'uo', 'uai', 'ui', 'uan', 'un', 'uang', 'ueng', 'v', 've', 'van', 'vn', 'ue', 'er', 'ng', 'm'];
const VALID_SYLLABLES = new Set(SYLLABLE_FINALS);
for (const initial of SYLLABLE_INITIALS) for (const final of SYLLABLE_FINALS) VALID_SYLLABLES.add(initial + final);
for (const extra of ['yo', 'lo', 'dia', 'rua']) VALID_SYLLABLES.add(extra);
const SYLLABLE_LETTER = /[a-zA-ZüÜĀÁǍÀĒÉĚÈĪÍǏÌŌÓǑÒŪÚǓÙǕǗǙǛāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜńňǹḿêếề]/u;
const SYLLABLE_SEPARATOR = /[\s'\u2019\u02bc\-\u2010\u2011\u2013·,.;:!?，。？！、0-9]/u;

function plainSyllableChar(ch) {
  const lower = ch.toLowerCase();
  return MARKS[lower] ? MARKS[lower][0] : lower;
}

export function splitPinyinSyllables(pinyin) {
  const src = String(pinyin || '').normalize('NFC');
  const spans = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (SYLLABLE_SEPARATOR.test(ch)) { i += 1; continue; }
    if (!SYLLABLE_LETTER.test(ch)) { i += 1; continue; }
    let best = -1;
    let plain = '';
    for (let j = i; j < src.length && SYLLABLE_LETTER.test(src[j]); j += 1) {
      plain += plainSyllableChar(src[j]);
      if (VALID_SYLLABLES.has(plain)) best = j;
    }
    if (best < 0) return null;
    const after = src[best + 1];
    if ((after === 'r' || after === 'R') && (!src[best + 2] || !SYLLABLE_LETTER.test(src[best + 2]))) best += 1;
    spans.push(src.slice(i, best + 1));
    i = best + 1;
  }
  return spans;
}

/** Пиньинь по знакам: массив слогов той же длины, что и число иероглифов, либо null (тогда показываем пиньинь слова целиком). */
export function pinyinPerCharacter(hanzi, pinyin) {
  const chars = [...String(hanzi || '')].filter((ch) => /\p{Script=Han}/u.test(ch));
  if (!chars.length) return null;
  const syllables = splitPinyinSyllables(pinyin);
  if (!syllables || syllables.length !== chars.length) return null;
  return syllables;
}

export function pinyinForCharacter(hanzi, pinyin, charIndex = 0) {
  const perChar = pinyinPerCharacter(hanzi, pinyin);
  return perChar ? perChar[charIndex] || perChar[0] : String(pinyin || '');
}
