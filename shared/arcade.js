/** Shared arcade rules: word pool, guaranteed waves, hearts, mahjong boards. */

export const SCORE_KEYS = {
  tones: 'laosha.game.tones.highscore',
  catcher: 'laosha.game.catcher.highscore',
  lanterns: 'laosha.game.lanterns.highscore',
  mahjong: 'laosha.game.mahjong.highscore',
};

export const LEGACY_CATCHER_SCORE_KEY = 'laosha.game.highscore';
export const MUTE_KEY = 'laosha.game.muted';

export function shuffle(list, rng = Math.random) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function gamePool(cards = [], dictionary = [], { fallback = true, hskLevel = 1 } = {}) {
  const maxLevel = Number(hskLevel) === 2 ? 2 : 1;
  const levelWords = dictionary.filter((word) => {
    const level = Number(word.hsk);
    return level >= 1 && level <= maxLevel;
  });
  const useFallback = Boolean(fallback) && cards.length < 4;
  const source = (useFallback ? levelWords : cards)
    .map((entry) => ({
      hanzi: entry.hanzi,
      pinyin: entry.pinyin,
      translation: entry.translation || entry.ru,
    }))
    .filter((entry) => entry.hanzi && entry.translation);
  const unique = [];
  const seen = new Set();
  for (const item of source) {
    if (seen.has(item.hanzi)) continue;
    seen.add(item.hanzi);
    unique.push(item);
  }
  if (!fallback || unique.length >= 4) return unique;
  const fallbackWords = [];
  const fallbackSeen = new Set(unique.map((item) => item.hanzi));
  for (const word of levelWords) {
    if (!word.hanzi || !word.ru || fallbackSeen.has(word.hanzi)) continue;
    fallbackSeen.add(word.hanzi);
    fallbackWords.push({ hanzi: word.hanzi, pinyin: word.pinyin, translation: word.ru });
  }
  return unique.concat(fallbackWords);
}

/**
 * Cycle-bag shuffle: every word of the pool is used once (in random order)
 * before any word repeats. The bag is kept per pool array.
 */
const bags = new WeakMap();

export function createCycleBag(items = [], rng = Math.random) {
  let bag = [];
  let last = null;
  const keyOf = (item) => item?.hanzi ?? item;
  return {
    next() {
      if (!items.length) return null;
      if (!bag.length) {
        bag = shuffle(items, rng);
        // avoid the same word twice in a row across bag refills
        if (bag.length > 1 && last != null && keyOf(bag[bag.length - 1]) === keyOf(last)) {
          [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
        }
      }
      last = bag.pop();
      return last;
    },
    remaining() {
      return bag.length;
    },
  };
}

export function pickTarget(pool, previous, rng = Math.random) {
  if (!pool.length) return null;
  let entry = bags.get(pool);
  if (!entry || entry.size !== pool.length) {
    entry = { size: pool.length, bag: createCycleBag(pool, rng) };
    bags.set(pool, entry);
  }
  return entry.bag.next();
}

const TONELESS = {
  ā: 'a', á: 'a', ǎ: 'a', à: 'a', ē: 'e', é: 'e', ě: 'e', è: 'e', ī: 'i', í: 'i', ǐ: 'i', ì: 'i',
  ō: 'o', ó: 'o', ǒ: 'o', ò: 'o', ū: 'u', ú: 'u', ǔ: 'u', ù: 'u', ǖ: 'ü', ǘ: 'ü', ǚ: 'ü', ǜ: 'ü',
};

export function normalizePinyinKey(pinyin) {
  return String(pinyin || '')
    .toLowerCase()
    .replace(/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/g, (ch) => TONELESS[ch])
    .replace(/[1-5]/g, '')
    .replace(/u:/g, 'ü')
    .replace(/v/g, 'ü')
    .replace(/[^a-zü]/g, '');
}

export function translationKeys(translation) {
  return String(translation || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\([^)]*\)/g, ' ')
    .split(/[;,/]|\sили\s/)
    .map((part) => part.replace(/[^a-zа-я\s-]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** Two different words that a player could fairly mix up: same reading or an overlapping meaning. */
export function ambiguousPair(a, b) {
  if (!a || !b || a.hanzi === b.hanzi) return false;
  const pa = normalizePinyinKey(a.pinyin);
  if (pa && pa === normalizePinyinKey(b.pinyin)) return true;
  const ta = String(a.translation ?? a.ru ?? '');
  const tb = String(b.translation ?? b.ru ?? '');
  if (ta.trim() && ta.trim().toLowerCase() === tb.trim().toLowerCase()) return true;
  const keysA = new Set(translationKeys(ta));
  return translationKeys(tb).some((key) => keysA.has(key));
}

export function waveSize(kind, width = 390) {
  if (kind === 'catcher') return width < 420 ? 3 : 4;
  return width < 420 ? 4 : 5;
}

/**
 * Build a wave that ALWAYS contains the exact target once, never duplicates it,
 * and fills remaining slots with unique distractors.
 */
export function buildWaveItems(pool, target, size, rng = Math.random) {
  if (!target?.hanzi) throw new Error('wave needs a target');
  const wanted = Math.max(3, Math.min(5, size || 4));
  const others = pool.filter((item) => item.hanzi !== target.hanzi);
  const clear = [];
  const ambiguous = [];
  const need = Math.max(0, wanted - 1);
  for (const item of shuffle(others, rng)) {
    const clash = ambiguousPair(item, target) || clear.some((picked) => ambiguousPair(item, picked));
    (clash ? ambiguous : clear).push(item);
    if (clear.length >= need) break;
  }
  // prefer unambiguous distractors; fill with the rest only if the pool is too small
  const distractors = clear.concat(shuffle(ambiguous, rng)).slice(0, need);
  const items = shuffle([target, ...distractors], rng);
  const copies = items.filter((item) => item.hanzi === target.hanzi).length;
  if (copies !== 1) throw new Error('wave must contain the target exactly once');
  return items;
}

export function catcherCatchResult(targetHanzi, dropHanzi) {
  if (dropHanzi === targetHanzi) {
    return { kind: 'hit', heartsDelta: 0, comboReset: false, nextWave: true };
  }
  return { kind: 'wrong', heartsDelta: -1, comboReset: true, nextWave: false };
}

export function catcherMissResult(targetHanzi, dropHanzi) {
  if (dropHanzi === targetHanzi) {
    return { kind: 'miss-target', heartsDelta: -1, comboReset: true, nextWave: true };
  }
  return { kind: 'miss-distractor', heartsDelta: 0, comboReset: false, nextWave: false };
}

export function lanternTapResult(targetHanzi, lanternHanzi) {
  return catcherCatchResult(targetHanzi, lanternHanzi);
}

export function lanternEscapeResult(targetHanzi, lanternHanzi) {
  return catcherMissResult(targetHanzi, lanternHanzi);
}

export function applyHearts(hearts, delta) {
  return Math.max(0, hearts + delta);
}

export function pointsForHit(combo) {
  const streak = Math.max(1, combo);
  return 10 + Math.min(20, streak * 2);
}

export function mahjongPairCount(poolLength, width = 390) {
  if (poolLength < 4) return 0;
  const maxPairs = Math.min(6, poolLength);
  if (width < 420) return Math.min(4, maxPairs);
  return Math.min(6, maxPairs);
}

export function mahjongGloss(word, mode = 'ru') {
  return mode === 'pinyin' ? word.pinyin : word.translation;
}

export function buildMahjongBoard(pool, { pairs, mode = 'ru', rng = Math.random } = {}) {
  const count = pairs || mahjongPairCount(pool.length);
  if (count < 4) return [];
  const order = shuffle(pool, rng);
  const chosen = [];
  for (const word of order) {
    if (chosen.length >= count) break;
    if (chosen.some((picked) => ambiguousPair(word, picked))) continue;
    chosen.push(word);
  }
  for (const word of order) {
    if (chosen.length >= count) break;
    if (!chosen.includes(word)) chosen.push(word);
  }
  const tiles = [];
  chosen.forEach((word, index) => {
    const pairId = `p${index}-${word.hanzi}`;
    tiles.push({
      uid: `${pairId}-hanzi`,
      pairId,
      side: 'hanzi',
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      translation: word.translation,
      label: word.hanzi,
    });
    tiles.push({
      uid: `${pairId}-gloss`,
      pairId,
      side: 'gloss',
      hanzi: word.hanzi,
      pinyin: word.pinyin,
      translation: word.translation,
      label: mahjongGloss(word, mode),
    });
  });
  return shuffle(tiles, rng);
}

export function mahjongMatch(a, b) {
  if (!a || !b || a.uid === b.uid) return false;
  return a.pairId === b.pairId && a.side !== b.side;
}

/** 10 points per pair + combo bonus capped at +20, so long clean runs stay comparable. */
export function mahjongPoints(combo) {
  const streak = Math.max(1, Number(combo) || 1);
  return 10 + Math.min(20, streak * 2);
}

export const MAHJONG_MAX_BONUS_SECONDS = 15;

/** Clean board bonus: +3 s while the round has given less than 15 s of bonus in total. */
export function mahjongTimeBonus(timeLeft, bonusGiven = 0, { bonus = 3, maxBonus = MAHJONG_MAX_BONUS_SECONDS, cap = 90 } = {}) {
  const room = Math.max(0, maxBonus - bonusGiven);
  const add = Math.max(0, Math.min(bonus, room, cap - timeLeft));
  return { timeLeft: timeLeft + add, bonusGiven: bonusGiven + add, added: add };
}

/** Keeps one entry per unique missed word (by hanzi). */
export function uniqueMissedWords(missedWords = []) {
  const out = [];
  const seen = new Set();
  for (const word of missedWords) {
    const key = word?.hanzi;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(word);
  }
  return out;
}

export function readHighScore(gameId, storage = globalThis.localStorage) {
  try {
    const key = SCORE_KEYS[gameId];
    const current = Number(storage?.getItem(key) || 0) || 0;
    if (gameId === 'catcher') {
      const legacy = Number(storage?.getItem(LEGACY_CATCHER_SCORE_KEY) || 0) || 0;
      return Math.max(current, legacy);
    }
    return current;
  } catch {
    return 0;
  }
}

export function writeHighScore(gameId, score, storage = globalThis.localStorage) {
  const best = Math.max(readHighScore(gameId, storage), Number(score) || 0);
  try {
    storage?.setItem(SCORE_KEYS[gameId], String(best));
  } catch {
    /* private mode */
  }
  return best;
}

export function waveContainsTarget(items, targetHanzi) {
  return items.filter((item) => item.hanzi === targetHanzi).length === 1;
}
