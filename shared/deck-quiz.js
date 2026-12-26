import { shuffleList } from './sentences.js';

function clean(value) {
  return String(value || '').trim();
}

const QUESTION_TYPES = ['zh-to-ru', 'ru-to-zh', 'pinyin', 'listen'];

function uniqueValues(items, extractor, excludeValue) {
  const seen = new Set([clean(excludeValue).toLowerCase()]);
  const out = [];
  for (const item of items) {
    const val = clean(extractor(item));
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val);
  }
  return out;
}

export function buildDeckTestSession(
  deckCards = [],
  allCards = [],
  dictionary = [],
  { limit = 12, rng = Math.random } = {},
) {
  const valid = (deckCards || []).filter((c) => clean(c?.hanzi) && clean(c?.translation));
  if (!valid.length) {
    return { ok: false, reason: 'empty', questions: [], total: 0 };
  }

  const chosen = shuffleList(valid, rng).slice(0, Math.max(1, Math.min(limit, valid.length)));
  const fallbackPool = [...valid, ...(allCards || []), ...(dictionary || [])];

  const questions = chosen.map((card, index) => {
    const hasPinyin = Boolean(clean(card.pinyin));
    let type = QUESTION_TYPES[index % QUESTION_TYPES.length];
    if (type === 'pinyin' && !hasPinyin) type = 'zh-to-ru';

    let prompt = '';
    let correct = '';
    let distractorExtractor = (item) => item?.translation;

    if (type === 'zh-to-ru') {
      prompt = 'Выбери перевод';
      correct = clean(card.translation);
      distractorExtractor = (item) => item?.translation;
    } else if (type === 'ru-to-zh') {
      prompt = 'Найди нужный иероглиф';
      correct = clean(card.hanzi);
      distractorExtractor = (item) => item?.hanzi;
    } else if (type === 'pinyin') {
      prompt = 'Выбери правильный пиньинь';
      correct = clean(card.pinyin);
      distractorExtractor = (item) => item?.pinyin;
    } else {
      prompt = 'Послушай слово и выбери перевод';
      correct = clean(card.translation);
      distractorExtractor = (item) => item?.translation;
    }

    const distractors = shuffleList(
      uniqueValues(fallbackPool, distractorExtractor, correct),
      rng,
    ).slice(0, 3);

    const options = shuffleList([correct, ...distractors], rng).map((text, optIdx) => ({
      id: `dt-${index}-${optIdx}`,
      text,
    }));
    const correctOpt = options.find((o) => o.text === correct) || options[0];

    return {
      id: `dt-${index}-${card.id || card.hanzi}`,
      type,
      cardId: card.id || null,
      hanzi: clean(card.hanzi),
      pinyin: clean(card.pinyin),
      translation: clean(card.translation),
      prompt,
      options,
      correctId: correctOpt.id,
      correct,
      revealed: type !== 'listen',
    };
  });

  return { ok: true, reason: null, questions, total: questions.length };
}
