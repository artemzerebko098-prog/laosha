import { shuffleList } from './sentences.js';

function clean(value) {
  return String(value || '').trim();
}

export function buildListeningSession(cards = [], dictionary = [], { limit = 10, rng = Math.random } = {}) {
  const valid = (cards || []).filter((c) => clean(c?.hanzi) && clean(c?.translation));
  if (!valid.length) {
    return { ok: false, reason: 'empty', questions: [] };
  }

  const pool = shuffleList(valid, rng).slice(0, Math.max(1, Math.min(limit, valid.length)));
  const distractorPool = [];
  const seenTranslations = new Set();

  for (const item of [...valid, ...(dictionary || [])]) {
    const tr = clean(item?.translation);
    if (!tr) continue;
    const key = tr.toLowerCase();
    if (seenTranslations.has(key)) continue;
    seenTranslations.add(key);
    distractorPool.push(tr);
  }

  const questions = pool.map((card, index) => {
    const correct = clean(card.translation);
    const others = shuffleList(
      distractorPool.filter((tr) => tr.toLowerCase() !== correct.toLowerCase()),
      rng,
    ).slice(0, 3);
    const rawOptions = shuffleList([correct, ...others], rng).map((text, optIdx) => ({
      id: `l-${index}-${optIdx}`,
      text,
    }));
    const correctOpt = rawOptions.find((o) => o.text === correct) || rawOptions[0];
    return {
      id: `listen-${index}-${card.id || card.hanzi}`,
      cardId: card.id || null,
      hanzi: clean(card.hanzi),
      pinyin: clean(card.pinyin),
      translation: correct,
      options: rawOptions,
      correctId: correctOpt.id,
      correct,
      revealed: false,
    };
  });

  return { ok: true, reason: null, questions };
}
