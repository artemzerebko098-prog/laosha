/** Shared arcade rules: word pool, guaranteed waves, hearts, mahjong boards. */

export const SCORE_KEYS = {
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
  const levelWords = dictionary.filter((word) => Number(word.hsk) <= maxLevel);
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

export function pickTarget(pool, previous, rng = Math.random) {
  if (!pool.length) return null;
  const choices = pool.filter((item) => item.hanzi !== previous?.hanzi);
  const list = choices.length ? choices : pool;
  return list[Math.floor(rng() * list.length)];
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
  const distractors = shuffle(
    pool.filter((item) => item.hanzi !== target.hanzi),
    rng,
  ).slice(0, Math.max(0, wanted - 1));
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
  const chosen = shuffle(pool, rng).slice(0, count);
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

export function mahjongPoints(combo) {
  return 10 * Math.max(1, combo);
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
