import { createCycleBag, gamePool } from './arcade.js';
import { toneOfSyllable } from './pinyin.js';

export const TONE_META = [
  { tone: 1, label: '1-й тон', sub: 'ровный', mark: 'ˉ', key: '1' },
  { tone: 2, label: '2-й тон', sub: 'вверх', mark: 'ˊ', key: '2' },
  { tone: 3, label: '3-й тон', sub: 'вниз-вверх', mark: 'ˇ', key: '3' },
  { tone: 4, label: '4-й тон', sub: 'резко вниз', mark: 'ˋ', key: '4' },
];

export const TONES_MODES = {
  calm: { id: 'calm', label: 'Спокойный', totalQuestions: 10, hearts: 0, timed: false, duration: 0 },
  normal: { id: 'normal', label: 'Обычный', totalQuestions: 15, hearts: 3, timed: false, duration: 0 },
  timed: { id: 'timed', label: 'На время', totalQuestions: 0, hearts: 0, timed: true, duration: 60 },
};

export function tonesModeConfig(modeId) {
  return TONES_MODES[modeId] || TONES_MODES.normal;
}

const MARK_TO_BASE = {
  ā: 'a', á: 'a', ǎ: 'a', à: 'a',
  ē: 'e', é: 'e', ě: 'e', è: 'e',
  ī: 'i', í: 'i', ǐ: 'i', ì: 'i',
  ō: 'o', ó: 'o', ǒ: 'o', ò: 'o',
  ū: 'u', ú: 'u', ǔ: 'u', ù: 'u',
  ǖ: 'ü', ǘ: 'ü', ǚ: 'ü', ǜ: 'ü',
  ń: 'n', ň: 'n', ǹ: 'n',
};

/** Remove tone marks while keeping ü readable for learners (e.g. Éluósī -> eluosi, nǚ -> nü). */
export function tonelessPinyin(input) {
  const lower = String(input || '').toLowerCase();
  let out = '';
  for (const ch of lower) {
    if (MARK_TO_BASE[ch]) out += MARK_TO_BASE[ch];
    else if (ch >= '1' && ch <= '5') continue;
    else out += ch;
  }
  return out.replace(/u:/g, 'ü').replace(/v/g, 'ü').trim();
}

function normalizeChunkForSplit(chunk) {
  const lower = String(chunk || '').toLowerCase();
  let plain = '';
  for (const ch of lower) {
    if (MARK_TO_BASE[ch]) plain += MARK_TO_BASE[ch] === 'ü' ? 'v' : MARK_TO_BASE[ch];
    else if (ch === 'ü') plain += 'v';
    else plain += ch;
  }
  return plain;
}

// Greedy Mandarin syllable matcher (zero lookbehind regexes for iOS WebView safety).
const INITIALS = '(?:zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?';
const FINALS = '(?:iang|iong|uang|ueng|iao|ian|ing|ang|eng|ong|uai|uan|van|ia|ie|io|iu|in|ua|uo|ui|un|ue|ve|vn|ai|ei|ao|ou|an|en|er|a|o|e|i|u|v)';
const SYLLABLE_RE = new RegExp('^(' + INITIALS + FINALS + ')[1-5]?');
const VOWEL_START_RE = /^[aeiouv]/;

/**
 * Splits marked or numbered pinyin into individual syllables, preserving original tone marks
 * and capitalization (handles both spaced "nǐ hǎo" and contiguous "Éluósī", "shuǐguǒ", "yìdiǎnr").
 */
export function splitPinyinSyllables(pinyin) {
  const raw = String(pinyin || '').trim();
  if (!raw) return [];
  const chunks = raw.split(/[\s'’-]+/).filter(Boolean);
  const result = [];

  for (const chunk of chunks) {
    const plain = normalizeChunkForSplit(chunk);
    let pos = 0;
    while (pos < plain.length) {
      const rest = plain.slice(pos);
      const match = rest.match(SYLLABLE_RE);
      if (!match) {
        pos += 1;
        continue;
      }
      let len = match[0].length;
      const body = match[1];
      // Prevent stealing an 'n' or 'g' that actually starts the next syllable (e.g. fangan -> fang + an, jinai -> ji + nai / jin + ai)
      // Specifically if a syllable ends in 'n' or 'g' and the immediately following char is a vowel,
      // check whether dropping the trailing consonant still leaves a valid syllable + next starts with consonant+vowel.
      if (len > 1 && pos + len < plain.length) {
        const nextChar = plain[pos + len];
        const lastChar = body[body.length - 1];
        if ((lastChar === 'n' || lastChar === 'g') && VOWEL_START_RE.test(nextChar)) {
          const shorter = body.slice(0, -1);
          if (shorter.match(new RegExp('^' + INITIALS + FINALS + '$'))) {
            // Only shrink if the remainder with that consonant forms a valid syllable
            const nextRest = plain.slice(pos + len - 1);
            if (nextRest.match(SYLLABLE_RE)) {
              len -= 1;
            }
          }
        }
      }
      // Attach trailing erhua 'r' when it's not starting a syllable like "ren" / "ri"
      if (pos + len < plain.length && plain[pos + len] === 'r') {
        const afterR = plain[pos + len + 1] || '';
        if (!afterR || !VOWEL_START_RE.test(afterR)) {
          len += 1;
        }
      }
      result.push(chunk.slice(pos, pos + len));
      pos += len;
    }
  }
  return result;
}

/**
 * Returns true if the word has known Mandarin tone sandhi that makes spoken tone
 * differ from its lexical tone mark:
 *  - contains 一 or 不 (variable tone sandhi)
 *  - contains two adjacent 3rd-tone syllables (3+3 -> 2+3 in speech, e.g. 你好, 水果, 可以, 所以, 很好)
 */
export function isSandhiTricky(hanzi, tones = []) {
  const h = String(hanzi || '');
  if (h.includes('一') || h.includes('不')) return true;
  for (let i = 0; i < tones.length - 1; i += 1) {
    if (tones[i] === 3 && tones[i + 1] === 3) return true;
  }
  return false;
}

/**
 * Converts a word into an unambiguous tone-game target, or returns null if it has
 * neutral tone only, sandhi ambiguity, or unparseable pinyin.
 */
export function extractToneItem(word) {
  if (!word?.hanzi || !word?.pinyin) return null;
  const hanzi = String(word.hanzi).trim();
  const pinyin = String(word.pinyin).trim();
  const translation = String(word.translation || word.ru || '').trim();
  if (!hanzi || !pinyin) return null;

  const syllables = splitPinyinSyllables(pinyin);
  if (!syllables.length) return null;
  const tones = syllables.map((syl) => toneOfSyllable(syl));

  if (isSandhiTricky(hanzi, tones)) return null;

  const isMulti = syllables.length > 1;
  if (!isMulti) {
    const tone = tones[0];
    if (tone < 1 || tone > 4) return null;
    return {
      hanzi,
      pinyin,
      translation,
      syllables,
      tones,
      targetIndex: 0,
      targetTone: tone,
      targetSyllable: syllables[0],
      syllableLabel: '',
      tonelessTarget: tonelessPinyin(syllables[0]),
      tonelessFull: tonelessPinyin(syllables[0]),
      isMulti: false,
    };
  }

  // Multi-syllable fallback: pick first syllable with tone 1..4
  const targetIndex = tones.findIndex((t) => t >= 1 && t <= 4);
  if (targetIndex < 0) return null;
  return {
    hanzi,
    pinyin,
    translation,
    syllables,
    tones,
    targetIndex,
    targetTone: tones[targetIndex],
    targetSyllable: syllables[targetIndex],
    syllableLabel: `${targetIndex + 1}-й слог`,
    tonelessTarget: tonelessPinyin(syllables[targetIndex]),
    tonelessFull: syllables.map((s) => tonelessPinyin(s)).join(' '),
    isMulti: true,
  };
}

/**
 * Builds the tone game pool from cards + dictionary.
 * Prefers unambiguous single-syllable words (tones 1-4).
 * If fewer than 4 single-syllable words are available (e.g. a small deck or theme),
 * smoothly adds unambiguous multi-syllable words from the same pool.
 */
export function buildTonePool(cards = [], dictionary = [], options = {}) {
  const raw = gamePool(cards, dictionary, options);
  const singles = [];
  const multis = [];
  const seen = new Set();

  for (const word of raw) {
    if (!word?.hanzi || seen.has(word.hanzi)) continue;
    const item = extractToneItem(word);
    if (!item) continue;
    seen.add(item.hanzi);
    if (item.isMulti) multis.push(item);
    else singles.push(item);
  }

  if (singles.length >= 4) return singles;
  return singles.concat(multis);
}

/** Cycle-bag picker for tone items (no repeats until exhausted, no back-to-back across refills). */
export function createToneDeck(pool = [], rng = Math.random) {
  return createCycleBag(pool, rng);
}

/** 10 points per correct tone + combo bonus capped at +20 (max 30 per answer). */
export function tonesPoints(combo) {
  const streak = Math.max(1, Number(combo) || 1);
  return 10 + Math.min(20, streak * 2);
}

/**
 * Pure answer evaluator for a tone round.
 * Mutates session counters cleanly and returns { correct, expectedTone, points, roundOver }.
 */
export function evaluateToneAnswer(session, chosenTone) {
  const item = session?.current;
  const tone = Number(chosenTone);
  if (!item || !session || session.over || session.locked) {
    return { ignored: true, correct: false, expectedTone: item?.targetTone || 0, points: 0, roundOver: Boolean(session?.over) };
  }
  const mode = tonesModeConfig(session.modeId);
  const correct = tone === item.targetTone;
  session.answered = (session.answered || 0) + 1;
  let points = 0;

  if (correct) {
    session.hits = (session.hits || 0) + 1;
    session.combo = (session.combo || 0) + 1;
    session.maxCombo = Math.max(session.maxCombo || 0, session.combo);
    points = tonesPoints(session.combo);
    session.score = (session.score || 0) + points;
    session.hitWords = session.hitWords || [];
    session.hitWords.push({ hanzi: item.hanzi, pinyin: item.pinyin, translation: item.translation });
  } else {
    session.misses = (session.misses || 0) + 1;
    session.combo = 0;
    const missedEntry = { hanzi: item.hanzi, pinyin: item.pinyin, translation: item.translation };
    session.missedWords = session.missedWords || [];
    session.missedWords.push(missedEntry);
    session.pendingErrors = session.pendingErrors || [];
    session.pendingErrors.push(missedEntry);
    if (mode.hearts > 0) {
      session.hearts = Math.max(0, (session.hearts ?? mode.hearts) - 1);
    }
  }

  let roundOver = false;
  if (mode.hearts > 0 && session.hearts <= 0) roundOver = true;
  if (mode.totalQuestions > 0 && session.answered >= mode.totalQuestions) roundOver = true;
  if (mode.timed && (session.timeLeft ?? 1) <= 0) roundOver = true;

  return {
    ignored: false,
    correct,
    expectedTone: item.targetTone,
    points,
    roundOver,
  };
}
