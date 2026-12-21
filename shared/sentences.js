export function tileKey(tile) {
  return `${tile?.zh || ''}\t${tile?.py || ''}`;
}

export function sentenceSignature(tiles = []) {
  return tiles.map(tileKey).join('|');
}

export function shuffleList(list, rng = Math.random) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function distinctTileCount(tiles = []) {
  return new Set(tiles.map(tileKey)).size;
}

export function shuffleTiles(tiles, rng = Math.random) {
  const source = tiles.map((tile, index) => ({ ...tile, uid: tile.uid || `tile-${index}` }));
  if (source.length < 2 || distinctTileCount(source) < 2) return source;
  const correct = sentenceSignature(source);
  for (let attempt = 0; attempt < 48; attempt += 1) {
    const next = shuffleList(source, rng);
    if (sentenceSignature(next) !== correct) return next;
  }
  const swapped = [...source];
  const first = tileKey(swapped[0]);
  const other = swapped.findIndex((tile, index) => index > 0 && tileKey(tile) !== first);
  if (other > 0) {
    [swapped[0], swapped[other]] = [swapped[other], swapped[0]];
  }
  return swapped;
}

export function checkSentence(placed, sentence) {
  const expected = sentence?.tiles || [];
  if (!Array.isArray(placed) || placed.length !== expected.length) return false;
  return placed.every((tile, index) => (
    tile?.zh === expected[index].zh && tile?.py === expected[index].py
  ));
}

export function dealTiles(sentence, rng = Math.random) {
  const tiles = (sentence?.tiles || []).map((tile, index) => ({
    ...tile,
    uid: `${sentence.id || 's'}-${index}`,
  }));
  return shuffleTiles(tiles, rng);
}
