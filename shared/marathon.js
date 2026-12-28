/**
 * Shared engine for «Марафон китайского воина» (10-level vocabulary marathon).
 * Works in browser and Node (tests / SSR).
 */

export const MARATHON_STORAGE_KEY = 'laosha.marathon.v1';

export const MARATHON_LEVELS = [
  {
    level: 1,
    rank: 'Чахлый новичок',
    shortRank: 'Новичок',
    subtitle: 'Едва держит верёвку на поясе. Пора выучить первые базовые слова!',
    evolutionNote: 'Лаоша снял старую верёвку и надел первую тунику ученика!',
    questions: 15,
    timerSec: 12,
    options: 3,
    lives: 3,
    pool: 'hsk1_core',
    modes: ['hanzi_pinyin_to_ru', 'ru_to_hanzi_pinyin'],
    lookalikes: false,
    img: '/img/warrior-1.webp',
  },
  {
    level: 2,
    rank: 'Ученик в повязке',
    shortRank: 'Ученик',
    subtitle: 'Нашёл льняную тунику и повязал ленту. Спина уже выпрямляется!',
    evolutionNote: 'Лаоша получил халат додзё и деревянный тренировочный шест!',
    questions: 15,
    timerSec: 12,
    options: 4,
    lives: 3,
    pool: 'hsk1_basic',
    modes: ['hanzi_pinyin_to_ru', 'ru_to_hanzi_pinyin'],
    lookalikes: false,
    img: '/img/warrior-2.webp',
  },
  {
    level: 3,
    rank: 'Послушник с шестом',
    shortRank: 'Послушник',
    subtitle: 'Взял в крыло деревянный шест — теперь и пиньинь без опоры по плечу.',
    evolutionNote: 'Лаоша надел форму подмастерья, наручи и взял боевой свиток!',
    questions: 16,
    timerSec: 10,
    options: 4,
    lives: 3,
    pool: 'hsk1',
    modes: ['hanzi_pinyin_to_ru', 'ru_to_hanzi_pinyin', 'pinyin_to_ru', 'ru_to_hanzi'],
    lookalikes: false,
    img: '/img/warrior-3.webp',
  },
  {
    level: 4,
    rank: 'Подмастерье додзё',
    shortRank: 'Подмастерье',
    subtitle: 'Свиток за поясом, наручи на месте — начинается серьёзная тренировка.',
    evolutionNote: 'Лаоша примерил первый нагрудник и взял в крылья меч цзянь!',
    questions: 16,
    timerSec: 10,
    options: 4,
    lives: 3,
    pool: 'hsk1',
    modes: ['hanzi_pinyin_to_ru', 'pinyin_to_ru', 'ru_to_hanzi', 'hanzi_to_ru'],
    lookalikes: false,
    img: '/img/warrior-4.webp',
  },
  {
    level: 5,
    rank: 'Боец с цзянем',
    shortRank: 'Боец',
    subtitle: 'Первый нагрудник и меч. Подключаются слова из HSK 2!',
    evolutionNote: 'Лаоша надел бронзовые наплечники и красный пояс стража!',
    questions: 18,
    timerSec: 9,
    options: 4,
    lives: 3,
    pool: 'hsk1_plus_2a',
    modes: ['hanzi_pinyin_to_ru', 'pinyin_to_ru', 'ru_to_hanzi', 'hanzi_to_ru'],
    lookalikes: false,
    img: '/img/warrior-5.webp',
  },
  {
    level: 6,
    rank: 'Страж заставы',
    shortRank: 'Страж',
    subtitle: 'Бронзовые наплечники и гордая осанка. Чистые иероглифы без пиньиня!',
    evolutionNote: 'Лаоша облачился в алую ламеллярную броню и взял копьё!',
    questions: 18,
    timerSec: 9,
    options: 4,
    lives: 3,
    pool: 'hsk12',
    modes: ['hanzi_to_ru', 'ru_to_hanzi', 'pinyin_to_ru'],
    lookalikes: false,
    img: '/img/warrior-6.webp',
  },
  {
    level: 7,
    rank: 'Алый воин',
    shortRank: 'Алый воин',
    subtitle: 'Алые доспехи и копьё с кистью. Времени меньше, слова сложнее.',
    evolutionNote: 'Лаоша выковал тяжёлые доспехи ветерана и накинул алый плащ!',
    questions: 18,
    timerSec: 8,
    options: 4,
    lives: 3,
    pool: 'hsk12_weighted',
    modes: ['hanzi_to_ru', 'ru_to_hanzi', 'pinyin_to_ru'],
    lookalikes: false,
    img: '/img/warrior-7.webp',
  },
  {
    level: 8,
    rank: 'Ветеран Поднебесной',
    shortRank: 'Ветеран',
    subtitle: 'Тяжёлые доспехи и алый плащ. Весь словарь в деле — без поблажек!',
    evolutionNote: 'Лаоша стал императорским генералом в шлеме с алым плюмажем!',
    questions: 20,
    timerSec: 8,
    options: 4,
    lives: 3,
    pool: 'all_hsk2_heavy',
    modes: ['hanzi_to_ru', 'ru_to_hanzi', 'pinyin_to_ru'],
    lookalikes: true,
    img: '/img/warrior-8.webp',
  },
  {
    level: 9,
    rank: 'Императорский генерал',
    shortRank: 'Генерал',
    subtitle: 'Золотые драконы на броне, 7 секунд на ответ и хитрые варианты-ловушки.',
    evolutionNote: 'Лаоша достиг вершины — Легендарный воин Поднебесной в золотой ауре!',
    questions: 20,
    timerSec: 7,
    options: 4,
    lives: 3,
    pool: 'all_hsk2_heavy',
    modes: ['hanzi_to_ru', 'ru_to_hanzi', 'pinyin_to_ru'],
    lookalikes: true,
    img: '/img/warrior-9.webp',
  },
  {
    level: 10,
    rank: 'Легендарный воин Поднебесной',
    shortRank: 'Легенда',
    subtitle: 'Золотая аура, драконьи наплечники и 6 секунд на слово. Финал для мастеров!',
    evolutionNote: 'Ты прошёл весь Марафон китайского воина! Лаоша непобедим!',
    questions: 20,
    timerSec: 6,
    options: 4,
    lives: 3,
    pool: 'all_hsk2_heavy',
    modes: ['hanzi_to_ru', 'ru_to_hanzi'],
    lookalikes: true,
    img: '/img/warrior-10.webp',
  },
];

export function getMarathonLevel(levelNum) {
  const n = Math.max(1, Math.min(10, Math.round(Number(levelNum) || 1)));
  return MARATHON_LEVELS[n - 1];
}

const TONELESS = {
  ā: 'a', á: 'a', ǎ: 'a', à: 'a', ē: 'e', é: 'e', ě: 'e', è: 'e',
  ī: 'i', í: 'i', ǐ: 'i', ì: 'i', ō: 'o', ó: 'o', ǒ: 'o', ò: 'o',
  ū: 'u', ú: 'u', ǔ: 'u', ù: 'u', ǖ: 'ü', ǘ: 'ü', ǚ: 'ü', ǜ: 'ü',
};

function normPinyin(p) {
  return String(p || '')
    .toLowerCase()
    .replace(/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/g, (c) => TONELESS[c] || c)
    .replace(/[1-5]/g, '')
    .replace(/u:|v/g, 'ü')
    .replace(/[^a-zü]/g, '');
}

function ruKeys(ru) {
  return String(ru || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\([^)]*\)/g, ' ')
    .split(/[;,/]|\sили\s/)
    .map((s) => s.replace(/[^a-zа-я\s-]/g, ' ').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function isAmbiguous(a, b) {
  if (!a || !b || a.hanzi === b.hanzi) return true;
  const pa = normPinyin(a.pinyin);
  const pb = normPinyin(b.pinyin);
  if (pa && pb && pa === pb) return true;
  const ka = ruKeys(a.ru);
  const kb = new Set(ruKeys(b.ru));
  if (ka.some((k) => kb.has(k))) return true;
  return false;
}

function shortRu(ru) {
  const s = String(ru || '').trim();
  // Keep concise readable meaning (first two clauses max if very long)
  if (s.length <= 42) return s;
  const parts = s.split(/[;]/).map((p) => p.trim()).filter(Boolean);
  return parts[0] || s.slice(0, 42);
}

function shuffle(list, rng = Math.random) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function normalizeMarathonWords(rawWords = []) {
  const out = [];
  const seen = new Set();
  for (const w of rawWords || []) {
    const hanzi = String(w?.hanzi || '').trim();
    const pinyin = String(w?.pinyin || '').trim();
    const ru = String(w?.ru || w?.translation || '').trim();
    const hsk = Number(w?.hsk) || 1;
    if (!hanzi || !ru || seen.has(hanzi)) continue;
    seen.add(hanzi);
    out.push({ hanzi, pinyin, ru, shortRu: shortRu(ru), hsk });
  }
  return out;
}

function selectPool(words, poolKey) {
  const hsk1 = words.filter((w) => w.hsk <= 1);
  const hsk2 = words.filter((w) => w.hsk >= 2);
  if (hsk1.length < 15) return words;
  switch (poolKey) {
    case 'hsk1_core':
      return hsk1.slice(0, Math.min(80, hsk1.length));
    case 'hsk1_basic':
      return hsk1.slice(0, Math.min(140, hsk1.length));
    case 'hsk1':
      return hsk1;
    case 'hsk1_plus_2a':
      return hsk1.concat(hsk2.slice(0, Math.ceil(hsk2.length * 0.5)));
    case 'hsk12':
    case 'hsk12_weighted':
    case 'all_hsk2_heavy':
    default:
      return words;
  }
}

function pickTargets(pool, allWords, levelCfg, rng) {
  const count = Math.min(levelCfg.questions, allWords.length);
  if (levelCfg.pool === 'hsk12_weighted' || levelCfg.pool === 'all_hsk2_heavy') {
    const hsk2Ratio = levelCfg.pool === 'all_hsk2_heavy' ? 0.7 : 0.6;
    const hsk2 = shuffle(pool.filter((w) => w.hsk >= 2), rng);
    const hsk1 = shuffle(pool.filter((w) => w.hsk <= 1), rng);
    const want2 = Math.min(hsk2.length, Math.round(count * hsk2Ratio));
    const chosen = hsk2.slice(0, want2).concat(hsk1.slice(0, count - want2));
    if (chosen.length < count) {
      const used = new Set(chosen.map((w) => w.hanzi));
      for (const w of shuffle(allWords, rng)) {
        if (used.has(w.hanzi)) continue;
        chosen.push(w);
        used.add(w.hanzi);
        if (chosen.length >= count) break;
      }
    }
    return shuffle(chosen, rng);
  }
  const shuffled = shuffle(pool, rng);
  if (shuffled.length >= count) return shuffled.slice(0, count);
  const used = new Set(shuffled.map((w) => w.hanzi));
  for (const w of shuffle(allWords, rng)) {
    if (used.has(w.hanzi)) continue;
    shuffled.push(w);
    used.add(w.hanzi);
    if (shuffled.length >= count) break;
  }
  return shuffled;
}

function pickDistractors(target, pool, allWords, needed, lookalikes, rng) {
  const candidates = [];
  const seenHanzi = new Set([target.hanzi]);
  const seenRu = new Set([target.shortRu.toLowerCase()]);

  const scan = (list) => {
    for (const w of list) {
      if (seenHanzi.has(w.hanzi)) continue;
      if (isAmbiguous(target, w)) continue;
      const ruLow = w.shortRu.toLowerCase();
      if (seenRu.has(ruLow)) continue;
      seenHanzi.add(w.hanzi);
      seenRu.add(ruLow);
      let score = rng();
      if (lookalikes) {
        if (w.hanzi.length === target.hanzi.length) score += 1.4;
        if (w.hsk === target.hsk) score += 0.9;
        const p1 = normPinyin(target.pinyin);
        const p2 = normPinyin(w.pinyin);
        if (p1 && p2 && p1[0] === p2[0]) score += 1.1;
      }
      candidates.push({ w, score });
    }
  };

  scan(shuffle(pool, rng));
  if (candidates.length < needed) scan(shuffle(allWords, rng));
  if (lookalikes) candidates.sort((a, b) => b.score - a.score);
  return candidates.slice(0, needed).map((c) => c.w);
}

function formatOption(word, mode) {
  if (mode === 'hanzi_pinyin_to_ru' || mode === 'hanzi_to_ru' || mode === 'pinyin_to_ru') {
    return {
      key: word.hanzi,
      primary: word.shortRu,
      secondary: '',
      isHanzi: false,
    };
  }
  if (mode === 'ru_to_hanzi_pinyin') {
    return {
      key: word.hanzi,
      primary: word.hanzi,
      secondary: word.pinyin,
      isHanzi: true,
    };
  }
  // ru_to_hanzi
  return {
    key: word.hanzi,
    primary: word.hanzi,
    secondary: '',
    isHanzi: true,
  };
}

function formatPrompt(word, mode) {
  switch (mode) {
    case 'hanzi_pinyin_to_ru':
      return {
        label: 'Как переводится?',
        main: word.hanzi,
        sub: word.pinyin,
        mainKind: 'hanzi',
      };
    case 'hanzi_to_ru':
      return {
        label: 'Узнай иероглиф без пиньиня',
        main: word.hanzi,
        sub: '',
        mainKind: 'hanzi',
      };
    case 'pinyin_to_ru':
      return {
        label: 'Что значит этот пиньинь?',
        main: word.pinyin,
        sub: '',
        mainKind: 'pinyin',
      };
    case 'ru_to_hanzi_pinyin':
      return {
        label: 'Выбери перевод на китайский',
        main: word.shortRu,
        sub: '',
        mainKind: 'ru',
      };
    case 'ru_to_hanzi':
    default:
      return {
        label: 'Найди правильный иероглиф',
        main: word.shortRu,
        sub: '',
        mainKind: 'ru',
      };
  }
}

export function buildMarathonQuestions(rawWords, levelNum = 1, rng = Math.random) {
  const level = getMarathonLevel(levelNum);
  const allWords = normalizeMarathonWords(rawWords);
  if (allWords.length < 4) {
    return { level, questions: [] };
  }
  const pool = selectPool(allWords, level.pool);
  const targets = pickTargets(pool, allWords, level, rng);
  const questions = targets.map((target, idx) => {
    const mode = level.modes[idx % level.modes.length];
    const distractors = pickDistractors(target, pool, allWords, level.options - 1, level.lookalikes, rng);
    const options = shuffle([target, ...distractors], rng).map((w) => ({
      ...formatOption(w, mode),
      correct: w.hanzi === target.hanzi,
    }));
    return {
      index: idx,
      mode,
      target,
      prompt: formatPrompt(target, mode),
      options,
      timerSec: level.timerSec,
    };
  });
  return { level, questions };
}

export function defaultMarathonProgress() {
  return {
    highestUnlocked: 1,
    highestCleared: 0,
    bestByLevel: {},
    totalAnswered: 0,
    totalCorrect: 0,
  };
}

export function loadMarathonProgress(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  const base = defaultMarathonProgress();
  if (!storage) return base;
  try {
    const raw = storage.getItem(MARATHON_STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw);
    const highestCleared = Math.max(0, Math.min(10, Number(parsed?.highestCleared) || 0));
    const highestUnlocked = Math.max(1, Math.min(10, Math.max(Number(parsed?.highestUnlocked) || 1, Math.min(10, highestCleared + 1))));
    return {
      highestUnlocked,
      highestCleared,
      bestByLevel: parsed?.bestByLevel && typeof parsed.bestByLevel === 'object' ? parsed.bestByLevel : {},
      totalAnswered: Number(parsed?.totalAnswered) || 0,
      totalCorrect: Number(parsed?.totalCorrect) || 0,
    };
  } catch {
    return base;
  }
}

export function saveMarathonProgress(progress, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
  if (!storage) return progress;
  try {
    storage.setItem(MARATHON_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // ignore quota errors
  }
  return progress;
}

export function recordMarathonRun(progress, { level, cleared, correct, total, bestStreak }) {
  const lvl = Math.max(1, Math.min(10, Number(level) || 1));
  const next = {
    highestUnlocked: progress?.highestUnlocked || 1,
    highestCleared: progress?.highestCleared || 0,
    bestByLevel: { ...(progress?.bestByLevel || {}) },
    totalAnswered: (progress?.totalAnswered || 0) + (Number(total) || 0),
    totalCorrect: (progress?.totalCorrect || 0) + (Number(correct) || 0),
  };
  const prevBest = next.bestByLevel[lvl] || { correct: 0, total: total || 0, bestStreak: 0, cleared: false };
  next.bestByLevel[lvl] = {
    correct: Math.max(prevBest.correct || 0, Number(correct) || 0),
    total: Number(total) || prevBest.total || 0,
    bestStreak: Math.max(prevBest.bestStreak || 0, Number(bestStreak) || 0),
    cleared: Boolean(prevBest.cleared || cleared),
  };
  if (cleared) {
    next.highestCleared = Math.max(next.highestCleared, lvl);
    next.highestUnlocked = Math.max(next.highestUnlocked, Math.min(10, lvl + 1));
  }
  return next;
}

export function currentWarriorStage(progress) {
  const cleared = Math.max(0, Math.min(10, Number(progress?.highestCleared) || 0));
  return Math.max(1, Math.min(10, cleared === 0 ? 1 : Math.min(10, cleared + 1)));
}

export function buildMarathonShareUrl({ level, score, total, origin = 'https://laosha-cn.ru' } = {}) {
  const lvl = Math.max(1, Math.min(10, Math.round(Number(level) || 1)));
  const u = new URL('/marathon/', origin);
  u.searchParams.set('level', String(lvl));
  if (Number.isFinite(Number(score)) && Number(score) > 0) {
    u.searchParams.set('score', String(Math.round(Number(score))));
  }
  if (Number.isFinite(Number(total)) && Number(total) > 0) {
    u.searchParams.set('total', String(Math.round(Number(total))));
  }
  return u.toString();
}
