import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dictionary, dictionaryById, STARTER_IDS } from '../data/dictionary.js';
import { lessons, lessonsById } from '../data/lessons.js';
import { HSK1_OFFICIAL, HSK2_OFFICIAL } from '../data/hsk-official.js';
import { lessonsForLevel, parseHskQuery, wordsForLevel } from '../shared/hsk.js';
import { expandLegacyLessonId, migrateProgressRows, nextCourseLesson } from '../shared/course.js';
import {
  checkpointById,
  levelTestByLevel,
  PLACEMENT_QUESTIONS,
  recommendPlacement,
  scoreAssessment,
} from '../shared/assessments.js';
import { suggestWords, numberedToMarked } from '../shared/pinyin.js';
import { schedule, RATINGS } from '../shared/srs.js';
import { readClientClock, startOfLocalDayIso } from '../shared/clock.js';
import { applyActivity, displayStreak, STARTING_FREEZES } from '../shared/streak.js';
import {
  challengeForDate,
  challengeProgress,
  emptyDaily,
  evaluateSeals,
  quizPassed,
  SEALS,
  teaSteps,
} from '../shared/progress.js';
import { isCorrectPick, scoreAnswers } from '../shared/quiz.js';
import { knowledgeProgress, lessonState } from '../shared/study.js';
import { saveOnboardingPrefs } from '../shared/onboarding.js';
import { normalizeDailyGoal } from '../shared/today.js';
import { applyGameHit, applyGameMiss } from '../shared/games-setup.js';
import { anonymizeEmail, anonymizeTelegramId, verifyInitData } from './telegram.js';
import { openStorage } from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
function resolveDbPath() {
  const raw = process.env.DB_PATH || process.env.DATA_PATH;
  if (!raw) return path.join(ROOT, 'data', 'laosha.db');
  return path.isAbsolute(raw) ? raw : path.resolve(ROOT, raw);
}

const DATA_PATH = resolveDbPath();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
};

const HANZI_CHAR = /^\p{Script=Han}$/u;
const hanziCache = new Map();

async function loadHanziData(char) {
  if (hanziCache.has(char)) return hanziCache.get(char);
  const url = `https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0/${encodeURIComponent(char)}.json`;
  const response = await fetch(url);
  if (response.status === 404) {
    hanziCache.set(char, null);
    return null;
  }
  if (!response.ok) {
    throw Object.assign(new Error('Не удалось загрузить порядок черт'), { status: 502 });
  }
  const data = await response.json();
  hanziCache.set(char, data);
  return data;
}

function nowIso() {
  return new Date().toISOString();
}

function id() {
  return crypto.randomUUID();
}

function token() {
  return crypto.randomBytes(24).toString('hex');
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 32).toString('hex');
  return `${salt}:${hash}`;
}

function checkPassword(password, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, hash] = stored.split(':');
  const next = crypto.scryptSync(password, salt, 32);
  const prev = Buffer.from(hash, 'hex');
  return prev.length === next.length && crypto.timingSafeEqual(prev, next);
}

function publicUser(row) {
  let prefs = {};
  try { prefs = JSON.parse(row.prefs || '{}'); } catch { prefs = {}; }
  return {
    id: row.id,
    email: null,
    hasEmail: Boolean(row.email),
    telegramId: row.telegram_id,
    hasTelegram: Boolean(row.telegram_id),
    telegramUsername: null,
    displayName: null,
    isGuest: Boolean(row.is_guest),
    prefs: {
      front: 'both',
      dailyGoal: 5,
      audioSpeed: 1,
      pinyinDefault: 'both',
      sfx: true,
      theme: 'dark',
      chineseLevel: 'zero',
      hskLevel: 1,
      onboardingDone: false,
      firstWordLearned: false,
      ...prefs,
    },
    streak: row.streak || 0,
    streakFreezes: row.streak_freezes ?? STARTING_FREEZES,
    createdAt: row.created_at,
  };
}

function publicCard(row) {
  let examples = [];
  try { examples = JSON.parse(row.examples || '[]'); } catch { examples = []; }
  return {
    id: row.id,
    dictId: row.dict_id,
    hsk: dictionaryById.get(row.dict_id)?.hsk || null,
    hanzi: row.hanzi,
    pinyin: row.pinyin,
    translation: row.translation,
    examples,
    notes: row.notes || '',
    ease: Number(row.ease),
    intervalDays: Number(row.interval_days),
    repetitions: Number(row.repetitions),
    dueAt: row.due_at,
    lapses: Number(row.lapses),
    favorite: Boolean(row.favorite),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function publicDaily(row) {
  const daily = emptyDaily();
  if (!row) return daily;
  return {
    cards: Number(row.cards) || 0,
    writes: Number(row.writes) || 0,
    memoryWrites: Number(row.memory_writes) || 0,
    quizzes: Number(row.quizzes) || 0,
    quizBest: Number(row.quiz_best) || 0,
    quizPerfect: Number(row.quiz_perfect) || 0,
    sentences: Number(row.sentences) || 0,
    sentenceClean: Number(row.sentence_clean) || 0,
    lessons: Number(row.lessons) || 0,
    games: Number(row.games) || 0,
    gameScore: Number(row.game_score) || 0,
    challengeDone: Number(row.challenge_done) || 0,
    teaPraised: Number(row.tea_praised) || 0,
  };
}

function send(res, status, body, headers = {}) {
  const payload = typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(payload);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 1_000_000) {
        reject(Object.assign(new Error('Слишком большой запрос'), { status: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(Object.assign(new Error('Некорректный JSON'), { status: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function bearer(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return '';
}

function clockFrom(req, body = {}) {
  return readClientClock({
    localDate: body.localDate || req.headers['x-local-date'],
    tzOffset: body.tzOffset ?? req.headers['x-timezone-offset'],
  });
}

export async function createApp({
  dataPath,
  botToken = process.env.TELEGRAM_BOT_TOKEN || '',
  databaseUrl,
} = {}) {
  const resolvedPath = dataPath || DATA_PATH;
  const resolvedUrl = databaseUrl !== undefined
    ? databaseUrl
    : (dataPath ? '' : (process.env.DATABASE_URL || ''));
  const db = await openStorage({ dataPath: resolvedPath, databaseUrl: resolvedUrl, botToken });

  async function createSession(userId) {
    const value = token();
    await db.run('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)', [value, userId, nowIso()]);
    return value;
  }

  async function insertWordCard(userId, word, stamp = nowIso()) {
    if (!word) return false;
    const existing = await db.get('SELECT id FROM cards WHERE user_id = ? AND hanzi = ?', [userId, word.hanzi]);
    if (existing) return false;
    await db.run(
      `INSERT INTO cards
        (id, user_id, dict_id, hanzi, pinyin, translation, examples, notes, ease, interval_days, repetitions, due_at, lapses, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 2.5, 0, 0, ?, 0, ?, ?)`,
      [
        id(), userId, word.id || word.dictId || null, word.hanzi, word.pinyin, word.ru || word.translation,
        JSON.stringify(word.examples || []), '', stamp, stamp, stamp,
      ],
    );
    return true;
  }

  async function seedStarter(userId) {
    const stamp = nowIso();
    let added = 0;
    for (const dictId of STARTER_IDS) {
      const word = dictionaryById.get(dictId);
      if (await insertWordCard(userId, word, stamp)) added += 1;
    }
    return added;
  }

  async function createGuest() {
    const userId = id();
    await db.run(
      `INSERT INTO users (id, email, password_hash, telegram_id, telegram_username, display_name, is_guest, prefs, created_at, streak, streak_freezes, memory_writes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0)`,
      [userId, null, null, null, null, null, 1, JSON.stringify({ front: 'both' }), nowIso(), STARTING_FREEZES],
    );
    return { user: await db.get('SELECT * FROM users WHERE id = ?', [userId]), token: await createSession(userId) };
  }

  async function authUser(req) {
    const value = bearer(req);
    if (!value) return null;
    const session = await db.get('SELECT * FROM sessions WHERE token = ?', [value]);
    if (!session) return null;
    return db.get('SELECT * FROM users WHERE id = ?', [session.user_id]);
  }

  async function requireUser(req, res) {
    const user = await authUser(req);
    if (!user) {
      send(res, 401, { error: 'Нужно войти заново' });
      return null;
    }
    return user;
  }

  async function mergeInto(fromId, toId) {
    if (!fromId || !toId || fromId === toId) return;
    const cards = await db.all('SELECT * FROM cards WHERE user_id = ? ORDER BY created_at DESC', [fromId]);
    const stamp = nowIso();
    for (const card of cards) {
      const exists = await db.get('SELECT * FROM cards WHERE user_id = ? AND hanzi = ?', [toId, card.hanzi]);
      if (exists) continue;
      await db.run(
        `INSERT INTO cards
          (id, user_id, dict_id, hanzi, pinyin, translation, examples, notes, ease, interval_days, repetitions, due_at, lapses, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id(), toId, card.dict_id, card.hanzi, card.pinyin, card.translation,
          card.examples, card.notes, card.ease, card.interval_days, card.repetitions,
          card.due_at, card.lapses, stamp, stamp,
        ],
      );
    }
    for (const row of await db.all('SELECT * FROM lesson_progress WHERE user_id = ?', [fromId])) {
      if (!row.completed) continue;
      const existing = await db.get('SELECT * FROM lesson_progress WHERE user_id = ? AND lesson_id = ?', [toId, row.lesson_id]);
      if (existing?.completed) continue;
      await db.run(
        `INSERT INTO lesson_progress (user_id, lesson_id, completed, completed_at, quiz_score, quiz_total)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id, lesson_id) DO UPDATE SET completed = excluded.completed, completed_at = excluded.completed_at,
           quiz_score = excluded.quiz_score, quiz_total = excluded.quiz_total`,
        [toId, row.lesson_id, 1, row.completed_at || stamp, row.quiz_score, row.quiz_total],
      );
    }
    for (const row of await db.all('SELECT * FROM errors WHERE user_id = ?', [fromId])) {
      const errorKey = row.error_key || `word:${row.hanzi}`;
      const existing = await db.get('SELECT * FROM errors WHERE user_id = ? AND error_key = ?', [toId, errorKey]);
      if (existing) continue;
      await db.run(
        `INSERT INTO errors (id, user_id, hanzi, pinyin, translation, dict_id, source, missed_at, resolved, kind, question_id, lesson_id, prompt, explanation, payload, error_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id(), toId, row.hanzi, row.pinyin, row.translation, row.dict_id, row.source, row.missed_at, row.resolved,
          row.kind || 'word', row.question_id || null, row.lesson_id || null, row.prompt || '', row.explanation || '', row.payload || '', errorKey,
        ],
      );
    }
    for (const row of await db.all('SELECT * FROM seals WHERE user_id = ?', [fromId])) {
      await db.run(
        `INSERT INTO seals (user_id, seal_id, unlocked_at) VALUES (?, ?, ?)
         ON CONFLICT(user_id, seal_id) DO NOTHING`,
        [toId, row.seal_id, row.unlocked_at],
      );
    }
  }

  async function ensureDaily(userId, day) {
    const row = await db.get('SELECT * FROM daily_progress WHERE user_id = ? AND day = ?', [userId, day]);
    if (row) return row;
    await db.run(
      `INSERT INTO daily_progress (user_id, day) VALUES (?, ?)
       ON CONFLICT(user_id, day) DO NOTHING`,
      [userId, day],
    );
    return db.get('SELECT * FROM daily_progress WHERE user_id = ? AND day = ?', [userId, day]);
  }

  async function bumpActivity(user, clock) {
    const fresh = await db.get('SELECT * FROM users WHERE id = ?', [user.id]);
    const next = applyActivity({
      lastOn: fresh.last_review_on,
      streak: fresh.streak || 0,
      freezes: fresh.streak_freezes ?? STARTING_FREEZES,
      today: clock.localDate,
    });
    await db.run(
      'UPDATE users SET last_review_on = ?, streak = ?, streak_freezes = ? WHERE id = ?',
      [next.lastOn, next.streak, next.freezes, user.id],
    );
    return next;
  }

  async function addDaily(userId, day, patch) {
    await ensureDaily(userId, day);
    const fields = {
      cards: 'cards',
      writes: 'writes',
      memoryWrites: 'memory_writes',
      quizzes: 'quizzes',
      quizPerfect: 'quiz_perfect',
      sentences: 'sentences',
      sentenceClean: 'sentence_clean',
      lessons: 'lessons',
      games: 'games',
    };
    for (const [key, column] of Object.entries(fields)) {
      if (!patch[key]) continue;
      await db.run(
        `UPDATE daily_progress SET ${column} = ${column} + ? WHERE user_id = ? AND day = ?`,
        [Number(patch[key]) || 0, userId, day],
      );
    }
    if (patch.quizBest != null) {
      await db.run(
        'UPDATE daily_progress SET quiz_best = CASE WHEN quiz_best > ? THEN quiz_best ELSE ? END WHERE user_id = ? AND day = ?',
        [patch.quizBest, patch.quizBest, userId, day],
      );
    }
    if (patch.gameScore != null) {
      await db.run(
        'UPDATE daily_progress SET game_score = CASE WHEN game_score > ? THEN game_score ELSE ? END WHERE user_id = ? AND day = ?',
        [patch.gameScore, patch.gameScore, userId, day],
      );
    }
    if (patch.challengeDone) {
      await db.run('UPDATE daily_progress SET challenge_done = 1 WHERE user_id = ? AND day = ?', [userId, day]);
    }
    if (patch.teaPraised) {
      await db.run('UPDATE daily_progress SET tea_praised = 1 WHERE user_id = ? AND day = ?', [userId, day]);
    }
    return publicDaily(await db.get('SELECT * FROM daily_progress WHERE user_id = ? AND day = ?', [userId, day]));
  }

  async function persistMigratedProgress(userId) {
    const rows = await db.all('SELECT * FROM lesson_progress WHERE user_id = ?', [userId]);
    const migrated = migrateProgressRows(rows);
    const known = new Set(rows.map((row) => row.lesson_id));
    for (const row of migrated) {
      if (known.has(row.lesson_id)) continue;
      await db.run(
        `INSERT INTO lesson_progress (user_id, lesson_id, completed, completed_at, quiz_score, quiz_total, opened, theory_done, opened_at, step_index)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          userId,
          row.lesson_id,
          Number(row.completed) ? 1 : 0,
          row.completed_at || null,
          row.quiz_score ?? null,
          row.quiz_total ?? null,
          Number(row.opened) || Number(row.completed) ? 1 : 0,
          Number(row.theory_done) || Number(row.completed) ? 1 : 0,
          row.opened_at || null,
          Number(row.step_index) || 0,
        ],
      );
    }
    return migrated;
  }

  async function unlockSeals(userId, clock) {
    const user = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
    const cards = await db.all('SELECT * FROM cards WHERE user_id = ?', [userId]);
    const progress = migrateProgressRows(await db.all('SELECT * FROM lesson_progress WHERE user_id = ?', [userId]));
    const completed = progress.filter((row) => row.completed);
    const lesson1 = progress.find((row) => row.lesson_id === 'tones');
    const dailyRows = await db.all('SELECT * FROM daily_progress WHERE user_id = ?', [userId]);
    const perfectQuiz = dailyRows.some((row) => Number(row.quiz_perfect) > 0);
    const shown = displayStreak({
      lastOn: user.last_review_on,
      streak: user.streak,
      freezes: user.streak_freezes,
      today: clock.localDate,
    });
    const ids = evaluateSeals({
      lessonsCompleted: completed.length,
      lesson1Passed: Boolean(lesson1?.completed),
      cards,
      memoryWrites: Number(user.memory_writes) || 0,
      streak: shown.active ? shown.streak : (user.streak || 0),
      perfectQuiz,
    });
    const stamp = nowIso();
    const fresh = [];
    for (const sealId of ids) {
      const existing = await db.get('SELECT * FROM seals WHERE user_id = ? AND seal_id = ?', [userId, sealId]);
      if (existing) continue;
      await db.run('INSERT INTO seals (user_id, seal_id, unlocked_at) VALUES (?, ?, ?)', [userId, sealId, stamp]);
      fresh.push(sealId);
    }
    return fresh;
  }

  function errorKeyFor(payload) {
    const explicit = String(payload.errorKey || payload.error_key || '').trim();
    if (explicit) return explicit.slice(0, 120);
    const questionId = String(payload.questionId || payload.question_id || '').trim();
    if (questionId) return `quiz:${questionId}`.slice(0, 120);
    const hanzi = String(payload.hanzi || '').trim();
    if (!hanzi) return '';
    return `word:${hanzi}`.slice(0, 120);
  }

  function publicError(row) {
    let payload = {};
    try { payload = row.payload ? JSON.parse(row.payload) : {}; } catch { payload = {}; }
    return {
      id: row.id,
      hanzi: row.hanzi,
      pinyin: row.pinyin,
      translation: row.translation,
      dictId: row.dict_id,
      source: row.source,
      missedAt: row.missed_at,
      kind: row.kind || 'word',
      questionId: row.question_id || '',
      lessonId: row.lesson_id || '',
      prompt: row.prompt || '',
      explanation: row.explanation || '',
      payload,
      errorKey: row.error_key,
    };
  }

  async function recordError(user, payload, clock) {
    const hanzi = String(payload.hanzi || '').trim();
    const questionId = String(payload.questionId || payload.question_id || '').trim();
    const errorKey = errorKeyFor(payload);
    if (!errorKey) return null;
    const pinyin = String(payload.pinyin || '').trim();
    const translation = String(payload.translation || payload.ru || payload.explanation || '').trim();
    const dictId = payload.dictId || payload.dict_id || null;
    const source = String(payload.source || 'practice').slice(0, 40);
    const kind = String(payload.kind || (questionId ? 'quiz' : 'word')).slice(0, 24);
    const lessonId = String(payload.lessonId || payload.lesson_id || '').trim() || null;
    const prompt = String(payload.prompt || payload.q || '').trim();
    const explanation = String(payload.explanation || '').trim();
    const storedPayload = JSON.stringify(payload.payload && typeof payload.payload === 'object' ? payload.payload : {
      q: prompt,
      options: payload.options || [],
      correct: payload.correct || '',
      correctId: payload.correctId || '',
      explanation,
      audioSamples: payload.audioSamples || [],
      taughtInStep: payload.taughtInStep || '',
    });
    const stamp = nowIso();
    const existing = await db.get('SELECT * FROM errors WHERE user_id = ? AND error_key = ?', [user.id, errorKey]);
    if (existing) {
      await db.run(
        `UPDATE errors SET hanzi = ?, pinyin = ?, translation = ?, dict_id = COALESCE(?, dict_id), source = ?, missed_at = ?, resolved = 0,
          kind = ?, question_id = ?, lesson_id = ?, prompt = ?, explanation = ?, payload = ?
         WHERE id = ?`,
        [
          hanzi || existing.hanzi, pinyin || existing.pinyin, translation || existing.translation, dictId, source, stamp,
          kind, questionId || existing.question_id, lessonId || existing.lesson_id, prompt || existing.prompt, explanation || existing.explanation, storedPayload,
          existing.id,
        ],
      );
    } else {
      await db.run(
        `INSERT INTO errors (id, user_id, hanzi, pinyin, translation, dict_id, source, missed_at, resolved, kind, question_id, lesson_id, prompt, explanation, payload, error_key)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?)`,
        [id(), user.id, hanzi, pinyin, translation, dictId, source, stamp, kind, questionId || null, lessonId, prompt, explanation, storedPayload, errorKey],
      );
    }
    const card = hanzi && (kind === 'word' || kind === 'sentence')
      ? await db.get('SELECT * FROM cards WHERE user_id = ? AND hanzi = ?', [user.id, hanzi])
      : null;
    if (card) {
      await db.run(
        'UPDATE cards SET due_at = ?, ease = ?, lapses = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        [stamp, Math.max(1.3, Number(card.ease) - 0.15), Number(card.lapses) + 1, stamp, card.id, user.id],
      );
    }
    await bumpActivity(user, clock);
    return db.get('SELECT * FROM errors WHERE user_id = ? AND error_key = ?', [user.id, errorKey]);
  }

  async function recordQuizMiss(user, lesson, question, clock) {
    const sample = (question.audioSamples || []).find((item) => /\p{Script=Han}/u.test(String(item))) || '';
    return recordError(user, {
      hanzi: sample,
      pinyin: '',
      translation: question.explanation || question.q || '',
      source: 'lesson-quiz',
      kind: question.kind || 'quiz',
      questionId: question.id,
      lessonId: lesson.id,
      prompt: question.q,
      explanation: question.explanation || '',
      payload: {
        q: question.q,
        options: question.options || [],
        correct: question.correct || '',
        explanation: question.explanation || '',
        audioSamples: question.audioSamples || [],
        taughtInStep: question.taughtInStep || '',
        kind: question.kind || 'quiz',
      },
    }, clock);
  }

  async function statsFor(userId, clock) {
    const cards = await db.all('SELECT * FROM cards WHERE user_id = ?', [userId]);
    const now = Date.now();
    const due = cards.filter((card) => new Date(card.due_at).getTime() <= now).length;
    const learned = cards.filter((card) => Number(card.repetitions) >= 2 || Number(card.interval_days) >= 6).length;
    const owned = new Set(cards.map((card) => card.dict_id).filter(Boolean));
    const courseIds = new Set(lessons.flatMap((lesson) => lesson.vocab));
    const courseNew = [...courseIds].filter((dictId) => !owned.has(dictId)).length;
    const knowledge = knowledgeProgress(cards.map((card) => ({
      repetitions: card.repetitions,
      intervalDays: card.interval_days,
      dueAt: card.due_at,
    })), Date.now(), { courseNew });
    const startIso = startOfLocalDayIso(clock.localDate, clock.tzOffset);
    const reviewsTodayRow = await db.get(
      'SELECT COUNT(*) AS n FROM reviews WHERE user_id = ? AND reviewed_at >= ?',
      [userId, startIso],
    );
    const completed = migrateProgressRows(await db.all('SELECT * FROM lesson_progress WHERE user_id = ?', [userId]))
      .filter((row) => row.completed).length;
    const fresh = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
    const shown = displayStreak({
      lastOn: fresh.last_review_on,
      streak: fresh.streak,
      freezes: fresh.streak_freezes,
      today: clock.localDate,
    });
    const errors = (await db.all('SELECT * FROM errors WHERE user_id = ? AND resolved = 0', [userId])).length;
    const daily = publicDaily(await db.get('SELECT * FROM daily_progress WHERE user_id = ? AND day = ?', [userId, clock.localDate]));
    const challenge = challengeForDate(clock.localDate);
    const seals = await db.all('SELECT * FROM seals WHERE user_id = ?', [userId]);
    return {
      cards: cards.length,
      due,
      learned,
      knowledge,
      reviewsToday: Number(reviewsTodayRow?.n) || 0,
      lessonsCompleted: completed,
      lessonsTotal: lessons.length,
      hsk1Completed: migrateProgressRows(await db.all('SELECT * FROM lesson_progress WHERE user_id = ?', [userId]))
        .filter((row) => row.completed && lessonsForLevel(lessons, 1).some((lesson) => lesson.id === row.lesson_id)).length,
      hsk2Completed: migrateProgressRows(await db.all('SELECT * FROM lesson_progress WHERE user_id = ?', [userId]))
        .filter((row) => row.completed && lessonsForLevel(lessons, 2).some((lesson) => lesson.id === row.lesson_id)).length,
      hsk1Total: lessonsForLevel(lessons, 1).length,
      hsk2Total: lessonsForLevel(lessons, 2).length,
      streak: shown.streak,
      streakActive: shown.active,
      streakProtected: shown.protected,
      streakFreezes: Number(fresh.streak_freezes) || 0,
      welcomeBack: shown.welcomeBack,
      lastActivityOn: fresh.last_review_on,
      errors,
      daily,
      tea: teaSteps(daily),
      challenge: { ...challenge, ...challengeProgress(challenge, daily) },
      seals: seals.map((row) => row.seal_id),
      memoryWrites: Number(fresh.memory_writes) || 0,
      writesTotal: dailyRowsWrites(await db.all('SELECT writes FROM daily_progress WHERE user_id = ?', [userId])),
      activityDays: (await db.all('SELECT day, cards, writes, lessons, games, quizzes FROM daily_progress WHERE user_id = ?', [userId]))
        .filter((row) => (Number(row.cards) + Number(row.writes) + Number(row.lessons) + Number(row.games) + Number(row.quizzes)) > 0)
        .map((row) => row.day),
    };
  }

  function dailyRowsWrites(rows) {
    return rows.reduce((sum, row) => sum + (Number(row.writes) || 0), 0);
  }

  function normalizeExamples(examples) {
    if (!Array.isArray(examples)) return [];
    return examples
      .map((item) => ({
        zh: String(item?.zh || '').trim(),
        py: String(item?.py || '').trim(),
        ru: String(item?.ru || '').trim(),
      }))
      .filter((item) => item.zh || item.ru)
      .slice(0, 8);
  }

  async function importLessonWords(userId, lesson) {
    let added = 0;
    let skipped = 0;
    const stamp = nowIso();
    for (const dictId of lesson.vocab) {
      const word = dictionaryById.get(dictId);
      if (!word) { skipped += 1; continue; }
      if (await insertWordCard(userId, word, stamp)) added += 1;
      else skipped += 1;
    }
    return { added, skipped };
  }

  async function handleApi(req, res, url) {
    const method = req.method || 'GET';
    const pathname = url.pathname;
    const clock = clockFrom(req);

    if (method === 'GET' && pathname === '/api/health') {
      return send(res, 200, {
        ok: true,
        name: 'Лаоша',
        words: dictionary.length,
        lessons: lessons.length,
        hsk1Words: wordsForLevel(dictionary, 1, { cumulative: false }).length,
        hsk2Words: wordsForLevel(dictionary, 2, { cumulative: false }).length,
        hsk1Official: HSK1_OFFICIAL.length,
        hsk2Official: HSK2_OFFICIAL.length,
        hsk1Lessons: lessonsForLevel(lessons, 1).length,
        hsk2Lessons: lessonsForLevel(lessons, 2).length,
        storage: db.kind,
      });
    }

    const hanziMatch = pathname.match(/^\/api\/hanzi\/(.+)$/);
    if (method === 'GET' && hanziMatch) {
      const char = decodeURIComponent(hanziMatch[1]);
      if (!HANZI_CHAR.test(char)) return send(res, 400, { error: 'Нужен один китайский иероглиф' });
      try {
        const data = await loadHanziData(char);
        if (!data) return send(res, 404, { error: 'Для этого знака нет данных о чертах' });
        return send(res, 200, data);
      } catch (error) {
        return send(res, error.status || 502, { error: error.message || 'Не удалось загрузить порядок черт' });
      }
    }

    if (method === 'GET' && pathname === '/api/dictionary') {
      const query = url.searchParams.get('q') || '';
      const limit = Math.min(20, Number(url.searchParams.get('limit') || 8));
      const hsk = parseHskQuery(url.searchParams.get('hsk'));
      const source = hsk ? wordsForLevel(dictionary, hsk) : dictionary;
      if (!query) return send(res, 200, { words: source, count: source.length, hsk: hsk || null });
      const marked = /[1-5]/.test(query) ? numberedToMarked(query) : query;
      return send(res, 200, { words: suggestWords(source, marked, limit), query: marked, hsk: hsk || null });
    }

    if (method === 'GET' && pathname === '/api/lessons') {
      const user = await authUser(req);
      const progress = user ? await persistMigratedProgress(user.id) : [];
      const byId = new Map(progress.map((row) => [row.lesson_id, row]));
      const hsk = parseHskQuery(url.searchParams.get('hsk'));
      const source = hsk ? lessonsForLevel(lessons, hsk) : lessons;
      return send(res, 200, {
        hsk: hsk || null,
        lessons: source.map((lesson) => {
          const row = byId.get(lesson.id) || {};
          const completed = Boolean(row.completed);
          return {
            id: lesson.id,
            number: lesson.number,
            hskLevel: lesson.hskLevel || 1,
            title: lesson.title,
            shortTitle: lesson.shortTitle || lesson.title,
            kicker: lesson.kicker,
            minutes: lesson.minutes,
            summary: lesson.summary,
            vocabCount: lesson.vocab.length,
            vocab: lesson.vocab,
            sentenceCount: lesson.sentences.length,
            completed,
            opened: Boolean(row.opened) || completed,
            theoryDone: Boolean(row.theory_done) || completed,
            quizScore: row.quiz_score ?? null,
            quizTotal: row.quiz_total ?? null,
            stepIndex: Number(row.step_index) || 0,
            status: lessonState({
              completed,
              opened: Boolean(row.opened) || completed,
              theoryDone: Boolean(row.theory_done) || completed,
              quizScore: row.quiz_score,
              quizTotal: row.quiz_total,
            }),
          };
        }),
      });
    }

    const lessonMatch = pathname.match(/^\/api\/lessons\/([a-z0-9-]+)$/);
    if (method === 'GET' && lessonMatch) {
      const lesson = lessonsById.get(lessonMatch[1]) || lessonsById.get(expandLegacyLessonId(lessonMatch[1])[0]);
      if (!lesson) return send(res, 404, { error: 'Урок не найден' });
      const user = await authUser(req);
      if (user) {
        await db.run(
          `INSERT INTO lesson_progress (user_id, lesson_id, completed, opened, opened_at)
           VALUES (?, ?, 0, 1, ?)
           ON CONFLICT(user_id, lesson_id) DO UPDATE SET
             opened = 1,
             opened_at = COALESCE(lesson_progress.opened_at, excluded.opened_at)`,
          [user.id, lesson.id, nowIso()],
        );
      }
      const migrated = user ? await persistMigratedProgress(user.id) : [];
      const row = user
        ? (migrated.find((item) => item.lesson_id === lesson.id)
          || await db.get('SELECT * FROM lesson_progress WHERE user_id = ? AND lesson_id = ?', [user.id, lesson.id]))
        : null;
      const completed = Boolean(row?.completed);
      return send(res, 200, {
        lesson: {
          ...lesson,
          vocabWords: lesson.vocab.map((dictId) => dictionaryById.get(dictId)).filter(Boolean),
          completed,
          opened: Boolean(row?.opened) || completed,
          theoryDone: Boolean(row?.theory_done) || completed,
          quizScore: row?.quiz_score ?? null,
          quizTotal: row?.quiz_total ?? null,
          stepIndex: Number(row?.step_index) || 0,
          status: lessonState({
            completed,
            opened: Boolean(row?.opened) || completed,
            theoryDone: Boolean(row?.theory_done) || completed,
            quizScore: row?.quiz_score,
            quizTotal: row?.quiz_total,
          }),
        },
      });
    }

    if (method === 'POST' && pathname === '/api/auth/guest') {
      const created = await createGuest();
      return send(res, 200, { token: created.token, user: publicUser(created.user) });
    }

    if (method === 'POST' && pathname === '/api/auth/register') {
      const body = await readBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'Введи почту целиком' });
      if (password.length < 6) return send(res, 400, { error: 'Пароль должен быть не короче 6 символов' });
      const emailKey = anonymizeEmail(email, botToken);
      if (await db.get('SELECT * FROM users WHERE email = ?', [emailKey])) {
        return send(res, 409, { error: 'Эта почта уже занята. Войди с ней.' });
      }

      const current = await authUser(req);
      if (current && !current.email) {
        await db.run(
          'UPDATE users SET email = ?, password_hash = ?, is_guest = 0, display_name = NULL WHERE id = ?',
          [emailKey, hashPassword(password), current.id],
        );
        const user = await db.get('SELECT * FROM users WHERE id = ?', [current.id]);
        return send(res, 200, { token: bearer(req), user: publicUser(user) });
      }

      const userId = id();
      await db.run(
        `INSERT INTO users (id, email, password_hash, telegram_id, telegram_username, display_name, is_guest, prefs, created_at, streak, streak_freezes, memory_writes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0)`,
        [userId, emailKey, hashPassword(password), null, null, null, 0, JSON.stringify({ front: 'both' }), nowIso(), STARTING_FREEZES],
      );
      if (current?.is_guest) await mergeInto(current.id, userId);
      return send(res, 200, { token: await createSession(userId), user: publicUser(await db.get('SELECT * FROM users WHERE id = ?', [userId])) });
    }

    if (method === 'POST' && pathname === '/api/auth/login') {
      const body = await readBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const emailKey = anonymizeEmail(email, botToken);
      const user = emailKey ? await db.get('SELECT * FROM users WHERE email = ?', [emailKey]) : null;
      if (!user || !checkPassword(password, user.password_hash)) {
        return send(res, 401, { error: 'Почта или пароль не подошли' });
      }
      const current = await authUser(req);
      if (current && current.id !== user.id) {
        if (current.telegram_id && current.telegram_id !== user.telegram_id) {
          return send(res, 409, { error: 'Этот Telegram уже связан с другим прогрессом. Задай почту в профиле текущего аккаунта.' });
        }
        if (current.is_guest || !current.email) await mergeInto(current.id, user.id);
      }
      return send(res, 200, { token: await createSession(user.id), user: publicUser(await db.get('SELECT * FROM users WHERE id = ?', [user.id])) });
    }

    if (method === 'POST' && pathname === '/api/auth/telegram') {
      const body = await readBody(req);
      const checked = verifyInitData(body.initData, botToken);
      if (!checked.ok) return send(res, 401, { error: checked.reason || 'Не удалось проверить Telegram' });
      const tgUser = checked.user;
      const telegramKey = anonymizeTelegramId(tgUser.id, botToken);
      const current = await authUser(req);
      let user = await db.get('SELECT * FROM users WHERE telegram_id = ?', [telegramKey]);

      if (!user && current && !current.telegram_id) {
        await db.run(
          'UPDATE users SET telegram_id = ?, telegram_username = NULL, display_name = NULL, is_guest = 0 WHERE id = ?',
          [telegramKey, current.id],
        );
        user = await db.get('SELECT * FROM users WHERE id = ?', [current.id]);
      } else if (!user) {
        const userId = id();
        await db.run(
          `INSERT INTO users (id, email, password_hash, telegram_id, telegram_username, display_name, is_guest, prefs, created_at, streak, streak_freezes, memory_writes)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 0)`,
          [userId, null, null, telegramKey, null, null, 0, JSON.stringify({ front: 'both' }), nowIso(), STARTING_FREEZES],
        );
        user = await db.get('SELECT * FROM users WHERE id = ?', [userId]);
      } else {
        await db.run(
          'UPDATE users SET telegram_username = NULL, display_name = NULL WHERE id = ?',
          [user.id],
        );
        user = await db.get('SELECT * FROM users WHERE id = ?', [user.id]);
      }

      if (current && current.id !== user.id && (current.is_guest || !current.email)) {
        await mergeInto(current.id, user.id);
      }

      return send(res, 200, {
        token: await createSession(user.id),
        user: publicUser(await db.get('SELECT * FROM users WHERE id = ?', [user.id])),
        telegramVerified: Boolean(checked.verified),
      });
    }

    if (method === 'POST' && pathname === '/api/auth/logout') {
      const value = bearer(req);
      if (value) await db.run('DELETE FROM sessions WHERE token = ?', [value]);
      return send(res, 200, { ok: true });
    }

    if (method === 'GET' && pathname === '/api/me') {
      const user = await requireUser(req, res);
      if (!user) return;
      await unlockSeals(user.id, clock);
      return send(res, 200, {
        user: publicUser(await db.get('SELECT * FROM users WHERE id = ?', [user.id])),
        stats: await statsFor(user.id, clock),
        telegramVerification: botToken ? 'on' : 'off',
      });
    }

    if (method === 'PATCH' && pathname === '/api/me') {
      const user = await requireUser(req, res);
      if (!user) return;
      const body = await readBody(req);
      let prefs = {};
      try { prefs = JSON.parse(user.prefs || '{}'); } catch { prefs = {}; }
      if (body.prefs && typeof body.prefs === 'object') {
        if (body.prefs.front === 'both' || body.prefs.front === 'hanzi') prefs.front = body.prefs.front;
        if (body.prefs.pinyinDefault === 'both' || body.prefs.pinyinDefault === 'hanzi') {
          prefs.pinyinDefault = body.prefs.pinyinDefault;
          prefs.front = body.prefs.pinyinDefault;
        }
        if (body.prefs.dailyGoal != null) prefs.dailyGoal = normalizeDailyGoal(body.prefs.dailyGoal);
        if (body.prefs.audioSpeed === 1 || body.prefs.audioSpeed === 0.65) prefs.audioSpeed = body.prefs.audioSpeed;
        if (typeof body.prefs.sfx === 'boolean') prefs.sfx = body.prefs.sfx;
        if (body.prefs.theme === 'light' || body.prefs.theme === 'dark' || body.prefs.theme === 'system') {
          prefs.theme = body.prefs.theme;
        }
        if (body.prefs.hskLevel === 1 || body.prefs.hskLevel === 2 || body.prefs.hskLevel === 3) {
          prefs.hskLevel = body.prefs.hskLevel;
        }
        prefs = saveOnboardingPrefs(prefs, body.prefs);
      }
      await db.run('UPDATE users SET prefs = ?, display_name = NULL WHERE id = ?', [JSON.stringify(prefs), user.id]);
      return send(res, 200, { user: publicUser(await db.get('SELECT * FROM users WHERE id = ?', [user.id])) });
    }

    if (method === 'GET' && pathname === '/api/today') {
      const user = await requireUser(req, res);
      if (!user) return;
      const stats = await statsFor(user.id, clock);
      const progress = migrateProgressRows(await db.all('SELECT * FROM lesson_progress WHERE user_id = ?', [user.id]));
      const done = new Set(progress.filter((row) => row.completed).map((row) => row.lesson_id));
      const recommended = nextCourseLesson(lessons.map((lesson) => ({ ...lesson, completed: done.has(lesson.id) }))) || lessons[lessons.length - 1];
      return send(res, 200, {
        stats,
        nextLesson: recommended ? {
          id: recommended.id,
          number: recommended.number,
          title: recommended.title,
          minutes: recommended.minutes,
        } : null,
        seals: SEALS.map((seal) => ({ ...seal, unlocked: stats.seals.includes(seal.id) })),
      });
    }

    if (method === 'GET' && pathname === '/api/cards') {
      const user = await requireUser(req, res);
      if (!user) return;
      const cards = await db.all('SELECT * FROM cards WHERE user_id = ? ORDER BY created_at DESC', [user.id]);
      return send(res, 200, { cards: cards.map(publicCard) });
    }

    if (method === 'POST' && pathname === '/api/cards') {
      const user = await requireUser(req, res);
      if (!user) return;
      const body = await readBody(req);
      const hanzi = String(body.hanzi || '').trim();
      const pinyin = String(body.pinyin || '').trim();
      const translation = String(body.translation || '').trim();
      if (!hanzi || !translation) return send(res, 400, { error: 'Нужны иероглиф и перевод' });
      if (await db.get('SELECT id FROM cards WHERE user_id = ? AND hanzi = ?', [user.id, hanzi])) {
        return send(res, 409, { error: 'Такое слово уже есть в колоде' });
      }
      const stamp = nowIso();
      const cardId = id();
      await db.run(
        `INSERT INTO cards
          (id, user_id, dict_id, hanzi, pinyin, translation, examples, notes, ease, interval_days, repetitions, due_at, lapses, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, 2.5, 0, 0, ?, 0, ?, ?)`,
        [
          cardId, user.id, body.dictId || null, hanzi, pinyin || '—', translation,
          JSON.stringify(normalizeExamples(body.examples)), String(body.notes || '').slice(0, 2000),
          stamp, stamp, stamp,
        ],
      );
      await unlockSeals(user.id, clockFrom(req, body));
      return send(res, 200, { card: publicCard(await db.get('SELECT * FROM cards WHERE id = ? AND user_id = ?', [cardId, user.id])) });
    }

    if (method === 'POST' && pathname === '/api/cards/starter') {
      const user = await requireUser(req, res);
      if (!user) return;
      const added = await seedStarter(user.id);
      const cards = await db.all('SELECT * FROM cards WHERE user_id = ? ORDER BY created_at DESC', [user.id]);
      await unlockSeals(user.id, clock);
      return send(res, 200, { added, cards: cards.map(publicCard), stats: await statsFor(user.id, clock) });
    }

    if (method === 'POST' && pathname === '/api/cards/import') {
      const user = await requireUser(req, res);
      if (!user) return;
      const body = await readBody(req);
      let ids = Array.isArray(body.dictIds) ? body.dictIds : [];
      if (body.lessonId) {
        const lesson = lessonsById.get(body.lessonId);
        if (!lesson) return send(res, 404, { error: 'Урок не найден' });
        ids = lesson.vocab;
      }
      let added = 0;
      let skipped = 0;
      const stamp = nowIso();
      for (const dictId of ids) {
        const word = dictionaryById.get(dictId);
        if (!word) { skipped += 1; continue; }
        if (await insertWordCard(user.id, word, stamp)) added += 1;
        else skipped += 1;
      }
      const cards = await db.all('SELECT * FROM cards WHERE user_id = ? ORDER BY created_at DESC', [user.id]);
      await unlockSeals(user.id, clockFrom(req, body));
      return send(res, 200, { added, skipped, cards: cards.map(publicCard) });
    }

    const cardMatch = pathname.match(/^\/api\/cards\/([^/]+)$/);
    if (cardMatch && method === 'PATCH') {
      const user = await requireUser(req, res);
      if (!user) return;
      const card = await db.get('SELECT * FROM cards WHERE id = ? AND user_id = ?', [cardMatch[1], user.id]);
      if (!card) return send(res, 404, { error: 'Карточка не найдена' });
      const body = await readBody(req);
      const hanzi = body.hanzi != null ? String(body.hanzi).trim() : card.hanzi;
      const pinyin = body.pinyin != null ? String(body.pinyin).trim() : card.pinyin;
      const translation = body.translation != null ? String(body.translation).trim() : card.translation;
      const notes = body.notes != null ? String(body.notes).slice(0, 2000) : card.notes;
      const examples = body.examples != null ? normalizeExamples(body.examples) : JSON.parse(card.examples || '[]');
      const favorite = body.favorite != null ? (body.favorite ? 1 : 0) : (card.favorite ? 1 : 0);
      if (!hanzi || !translation) return send(res, 400, { error: 'Нужны иероглиф и перевод' });
      const clash = await db.get('SELECT * FROM cards WHERE user_id = ? AND hanzi = ?', [user.id, hanzi]);
      if (clash && clash.id !== card.id) return send(res, 409, { error: 'Такое слово уже есть в колоде' });
      await db.run(
        'UPDATE cards SET hanzi = ?, pinyin = ?, translation = ?, examples = ?, notes = ?, favorite = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        [hanzi, pinyin, translation, JSON.stringify(examples), notes, favorite, nowIso(), card.id, user.id],
      );
      return send(res, 200, { card: publicCard(await db.get('SELECT * FROM cards WHERE id = ? AND user_id = ?', [card.id, user.id])) });
    }

    if (cardMatch && method === 'DELETE') {
      const user = await requireUser(req, res);
      if (!user) return;
      const card = await db.get('SELECT * FROM cards WHERE id = ? AND user_id = ?', [cardMatch[1], user.id]);
      if (!card) return send(res, 404, { error: 'Карточка не найдена' });
      await db.run('DELETE FROM cards WHERE id = ? AND user_id = ?', [card.id, user.id]);
      return send(res, 200, { ok: true });
    }

    const undoMatch = pathname.match(/^\/api\/cards\/([^/]+)\/undo-review$/);
    if (undoMatch && method === 'POST') {
      const user = await requireUser(req, res);
      if (!user) return;
      const card = await db.get('SELECT * FROM cards WHERE id = ? AND user_id = ?', [undoMatch[1], user.id]);
      if (!card) return send(res, 404, { error: 'Карточка не найдена' });
      const last = await db.get(
        'SELECT * FROM reviews WHERE user_id = ? AND card_id = ? ORDER BY reviewed_at DESC LIMIT 1',
        [user.id, card.id],
      );
      if (!last || last.prev_due_at == null) return send(res, 400, { error: 'Нечего отменять' });
      await db.run(
        'UPDATE cards SET ease = ?, interval_days = ?, repetitions = ?, due_at = ?, lapses = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        [last.prev_ease, last.prev_interval_days, last.prev_repetitions, last.prev_due_at, last.prev_lapses, nowIso(), card.id, user.id],
      );
      await db.run('DELETE FROM reviews WHERE id = ? AND user_id = ?', [last.id, user.id]);
      const local = clockFrom(req);
      return send(res, 200, {
        card: publicCard(await db.get('SELECT * FROM cards WHERE id = ? AND user_id = ?', [card.id, user.id])),
        stats: await statsFor(user.id, local),
      });
    }

    const reviewMatch = pathname.match(/^\/api\/cards\/([^/]+)\/review$/);
    if (reviewMatch && method === 'POST') {
      const user = await requireUser(req, res);
      if (!user) return;
      const card = await db.get('SELECT * FROM cards WHERE id = ? AND user_id = ?', [reviewMatch[1], user.id]);
      if (!card) return send(res, 404, { error: 'Карточка не найдена' });
      const body = await readBody(req);
      const rating = String(body.rating || '');
      if (!RATINGS.includes(rating)) return send(res, 400, { error: 'Неизвестная оценка' });
      const next = schedule({
        ease: card.ease,
        repetitions: card.repetitions,
        interval_days: card.interval_days,
        lapses: card.lapses,
      }, rating);
      const stamp = nowIso();
      await db.run(
        'UPDATE cards SET ease = ?, interval_days = ?, repetitions = ?, due_at = ?, lapses = ?, updated_at = ? WHERE id = ? AND user_id = ?',
        [next.ease, next.interval_days, next.repetitions, next.due_at, next.lapses, stamp, card.id, user.id],
      );
      await db.run(
        `INSERT INTO reviews (id, user_id, card_id, rating, reviewed_at, prev_ease, prev_interval_days, prev_repetitions, prev_due_at, prev_lapses)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id(), user.id, card.id, rating, stamp, card.ease, card.interval_days, card.repetitions, card.due_at, card.lapses],
      );
      const local = clockFrom(req, body);
      await bumpActivity(user, local);
      await addDaily(user.id, local.localDate, { cards: 1 });
      if (rating !== 'again') {
        await db.run(
          `UPDATE errors SET resolved = 1 WHERE user_id = ? AND hanzi = ? AND kind IN ('word', 'sentence')`,
          [user.id, card.hanzi],
        );
      }
      await unlockSeals(user.id, local);
      return send(res, 200, {
        card: publicCard(await db.get('SELECT * FROM cards WHERE id = ? AND user_id = ?', [card.id, user.id])),
        intervalLabel: next.label,
        stats: await statsFor(user.id, local),
      });
    }

    const progressMatch = pathname.match(/^\/api\/lessons\/([a-z0-9-]+)\/progress$/);
    if (progressMatch && method === 'POST') {
      const user = await requireUser(req, res);
      if (!user) return;
      const lesson = lessonsById.get(progressMatch[1]) || lessonsById.get(expandLegacyLessonId(progressMatch[1])[0]);
      if (!lesson) return send(res, 404, { error: 'Урок не найден' });
      const body = await readBody(req);
      const opened = body.opened !== false;
      const theoryDone = Boolean(body.theoryDone);
      const stepIndex = Math.max(0, Number(body.stepIndex) || 0);
      await db.run(
        `INSERT INTO lesson_progress (user_id, lesson_id, completed, opened, theory_done, opened_at, step_index)
         VALUES (?, ?, 0, ?, ?, ?, ?)
         ON CONFLICT(user_id, lesson_id) DO UPDATE SET
           opened = CASE WHEN excluded.opened = 1 THEN 1 ELSE lesson_progress.opened END,
           theory_done = CASE WHEN excluded.theory_done = 1 THEN 1 ELSE lesson_progress.theory_done END,
           opened_at = COALESCE(lesson_progress.opened_at, excluded.opened_at),
           step_index = CASE WHEN excluded.step_index > 0 THEN excluded.step_index ELSE lesson_progress.step_index END`,
        [user.id, lesson.id, opened ? 1 : 0, theoryDone ? 1 : 0, nowIso(), stepIndex],
      );
      return send(res, 200, { ok: true, stats: await statsFor(user.id, clockFrom(req, body)) });
    }

    const completeMatch = pathname.match(/^\/api\/lessons\/([a-z0-9-]+)\/complete$/);
    if (completeMatch && method === 'POST') {
      const user = await requireUser(req, res);
      if (!user) return;
      const lesson = lessonsById.get(completeMatch[1]) || lessonsById.get(expandLegacyLessonId(completeMatch[1])[0]);
      if (!lesson) return send(res, 404, { error: 'Урок не найден' });
      const body = await readBody(req);
      const completed = body.completed !== false;
      await db.run(
        `INSERT INTO lesson_progress (user_id, lesson_id, completed, completed_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(user_id, lesson_id) DO UPDATE SET completed = excluded.completed, completed_at = excluded.completed_at`,
        [user.id, lesson.id, completed ? 1 : 0, completed ? nowIso() : null],
      );
      const local = clockFrom(req, body);
      if (completed) {
        await bumpActivity(user, local);
        await addDaily(user.id, local.localDate, { lessons: 1 });
      }
      await unlockSeals(user.id, local);
      return send(res, 200, { completed, stats: await statsFor(user.id, local) });
    }

    const quizMatch = pathname.match(/^\/api\/lessons\/([a-z0-9-]+)\/quiz$/);
    if (quizMatch && method === 'POST') {
      const user = await requireUser(req, res);
      if (!user) return;
      const lesson = lessonsById.get(quizMatch[1]) || lessonsById.get(expandLegacyLessonId(quizMatch[1])[0]);
      if (!lesson) return send(res, 404, { error: 'Урок не найден' });
      const body = await readBody(req);
      const questions = lesson.quiz || [];
      const answers = Array.isArray(body.answers) ? body.answers : (body.answersById || []);
      const scored = scoreAnswers(questions, answers);
      const score = scored.score;
      const total = questions.length || Number(body.total) || 0;
      const passed = quizPassed(score, total);
      const local = clockFrom(req, body);
      await db.run(
        `INSERT INTO lesson_progress (user_id, lesson_id, completed, completed_at, quiz_score, quiz_total, opened, theory_done)
         VALUES (?, ?, ?, ?, ?, ?, 1, 1)
         ON CONFLICT(user_id, lesson_id) DO UPDATE SET
           completed = CASE WHEN excluded.completed = 1 THEN 1 ELSE lesson_progress.completed END,
           completed_at = CASE WHEN excluded.completed = 1 THEN excluded.completed_at ELSE lesson_progress.completed_at END,
           quiz_score = excluded.quiz_score,
           quiz_total = excluded.quiz_total,
           opened = 1,
           theory_done = 1`,
        [user.id, lesson.id, passed ? 1 : 0, passed ? nowIso() : null, score, total],
      );
      const missedIds = new Set(scored.misses.map((question) => question.id));
      for (const question of questions) {
        if (missedIds.has(question.id)) await recordQuizMiss(user, lesson, question, local);
        else if (question.id) {
          await db.run(
            'UPDATE errors SET resolved = 1 WHERE user_id = ? AND error_key = ?',
            [user.id, `quiz:${question.id}`],
          );
        }
      }
      let imported = { added: 0, skipped: 0 };
      if (passed) {
        imported = await importLessonWords(user.id, lesson);
        await bumpActivity(user, local);
        await addDaily(user.id, local.localDate, { lessons: 1 });
      } else {
        await bumpActivity(user, local);
      }
      const seals = await unlockSeals(user.id, local);
      const cards = await db.all('SELECT * FROM cards WHERE user_id = ? ORDER BY created_at DESC', [user.id]);
      return send(res, 200, {
        score,
        total,
        passed,
        imported,
        seals,
        cards: cards.map(publicCard),
        stats: await statsFor(user.id, local),
      });
    }

    if (method === 'POST' && pathname === '/api/activity') {
      const user = await requireUser(req, res);
      if (!user) return;
      const body = await readBody(req);
      const local = clockFrom(req, body);
      const kind = String(body.kind || '');
      const patch = {};
      if (kind === 'cards') patch.cards = Number(body.count) || 1;
      if (kind === 'write') {
        patch.writes = Number(body.count) || 1;
        if (body.memory) {
          patch.memoryWrites = Number(body.count) || 1;
          await db.run('UPDATE users SET memory_writes = memory_writes + ? WHERE id = ?', [Number(body.count) || 1, user.id]);
        }
      }
      if (kind === 'quiz') {
        patch.quizzes = 1;
        patch.quizBest = Number(body.score) || 0;
        if (body.perfect) patch.quizPerfect = 1;
      }
      if (kind === 'sentence') {
        patch.sentences = 1;
        if (body.clean) patch.sentenceClean = 1;
      }
      if (kind === 'lesson') patch.lessons = 1;
      if (kind === 'game') {
        patch.games = 1;
        patch.gameScore = Number(body.score) || 0;
      }
      if (kind === 'tea') patch.teaPraised = 1;
      const streak = await bumpActivity(user, local);
      let daily = await addDaily(user.id, local.localDate, patch);
      const challenge = challengeForDate(local.localDate);
      const progress = challengeProgress(challenge, daily);
      if (progress.done && !daily.challengeDone) {
        daily = await addDaily(user.id, local.localDate, { challengeDone: 1 });
      }
      const seals = await unlockSeals(user.id, local);
      return send(res, 200, {
        daily,
        tea: teaSteps(daily),
        challenge: { ...challenge, ...challengeProgress(challenge, daily) },
        streak,
        seals,
        stats: await statsFor(user.id, local),
      });
    }

    if (method === 'GET' && pathname === '/api/errors') {
      const user = await requireUser(req, res);
      if (!user) return;
      const rows = await db.all(
        'SELECT * FROM errors WHERE user_id = ? AND resolved = 0 ORDER BY missed_at DESC',
        [user.id],
      );
      return send(res, 200, {
        errors: rows.map(publicError),
      });
    }

    if (method === 'POST' && pathname === '/api/errors') {
      const user = await requireUser(req, res);
      if (!user) return;
      const body = await readBody(req);
      const local = clockFrom(req, body);
      const row = await recordError(user, body, local);
      if (!row) return send(res, 400, { error: 'Нужен иероглиф или вопрос' });
      const cards = await db.all('SELECT * FROM cards WHERE user_id = ? ORDER BY created_at DESC', [user.id]);
      return send(res, 200, {
        error: publicError(row),
        cards: cards.map(publicCard),
        stats: await statsFor(user.id, local),
      });
    }

    if (method === 'POST' && pathname === '/api/errors/resolve') {
      const user = await requireUser(req, res);
      if (!user) return;
      const body = await readBody(req);
      const hanzi = String(body.hanzi || '').trim();
      const picked = body.picked;
      if (body.id && picked != null && body.check !== false) {
        const row = await db.get('SELECT * FROM errors WHERE user_id = ? AND id = ?', [user.id, body.id]);
        if (!row) return send(res, 404, { error: 'Ошибка уже закрыта' });
        const stored = publicError(row);
        const question = stored.payload?.q ? stored.payload : { correct: row.translation, options: [row.translation] };
        const ok = isCorrectPick(question, picked) || String(picked) === String(question.correct || row.translation || '');
        if (!ok) {
          return send(res, 200, {
            ok: false,
            resolved: false,
            explanation: stored.explanation || row.explanation || '',
            stats: await statsFor(user.id, clockFrom(req, body)),
          });
        }
        await db.run('UPDATE errors SET resolved = 1 WHERE user_id = ? AND id = ?', [user.id, body.id]);
        return send(res, 200, { ok: true, resolved: true, stats: await statsFor(user.id, clockFrom(req, body)) });
      }
      if (hanzi) {
        await db.run(
          `UPDATE errors SET resolved = 1 WHERE user_id = ? AND hanzi = ? AND kind IN ('word', 'sentence')`,
          [user.id, hanzi],
        );
      } else if (body.id) await db.run('UPDATE errors SET resolved = 1 WHERE user_id = ? AND id = ?', [user.id, body.id]);
      return send(res, 200, { ok: true, resolved: true, stats: await statsFor(user.id, clockFrom(req, body)) });
    }

    if (method === 'GET' && pathname === '/api/stats') {
      const user = await requireUser(req, res);
      if (!user) return;
      return send(res, 200, { stats: await statsFor(user.id, clock) });
    }

    if (method === 'GET' && pathname === '/api/calendar') {
      const user = await requireUser(req, res);
      if (!user) return;
      const month = String(url.searchParams.get('month') || clock.localDate.slice(0, 7));
      const rows = await db.all(
        'SELECT * FROM daily_progress WHERE user_id = ? AND day LIKE ? ORDER BY day',
        [user.id, `${month}%`],
      );
      return send(res, 200, {
        month,
        days: rows.map((row) => ({
          day: row.day,
          cards: Number(row.cards) || 0,
          writes: Number(row.writes) || 0,
          lessons: Number(row.lessons) || 0,
          games: Number(row.games) || 0,
          active: (Number(row.cards) + Number(row.writes) + Number(row.lessons) + Number(row.games) + Number(row.quizzes)) > 0,
        })),
      });
    }

    if (method === 'POST' && pathname === '/api/onboarding/complete') {
      const user = await requireUser(req, res);
      if (!user) return;
      const body = await readBody(req);
      let prefs = {};
      try { prefs = JSON.parse(user.prefs || '{}'); } catch { prefs = {}; }
      prefs = saveOnboardingPrefs(prefs, {
        chineseLevel: body.chineseLevel,
        dailyGoal: body.dailyGoal,
        onboardingDone: true,
        firstWordLearned: Boolean(body.firstWordLearned),
      });
      await db.run('UPDATE users SET prefs = ? WHERE id = ?', [JSON.stringify(prefs), user.id]);
      if (body.firstWordLearned) {
        const word = dictionaryById.get('nihao');
        if (word) await insertWordCard(user.id, word);
      }
      const cards = await db.all('SELECT * FROM cards WHERE user_id = ? ORDER BY created_at DESC', [user.id]);
      return send(res, 200, {
        user: publicUser(await db.get('SELECT * FROM users WHERE id = ?', [user.id])),
        cards: cards.map(publicCard),
        stats: await statsFor(user.id, clockFrom(req, body)),
      });
    }

    if (method === 'POST' && pathname === '/api/game/result') {
      const user = await requireUser(req, res);
      if (!user) return;
      const body = await readBody(req);
      const local = clockFrom(req, body);
      const hits = Array.isArray(body.hits) ? body.hits : [];
      const misses = Array.isArray(body.misses) ? body.misses : [];
      for (const item of misses) {
        if (item?.hanzi) await recordError(user, { ...item, source: body.game || 'game' }, local);
      }
      for (const item of hits) {
        const card = item?.hanzi
          ? await db.get('SELECT * FROM cards WHERE user_id = ? AND hanzi = ?', [user.id, item.hanzi])
          : null;
        if (!card) continue;
        const next = applyGameHit({
          repetitions: card.repetitions,
          intervalDays: card.interval_days,
        });
        if (next.repetitions !== Number(card.repetitions) || next.mastered && !((Number(card.repetitions) >= 2) || Number(card.interval_days) >= 6)) {
          /* a lucky hit never rewrites mastery fields */
        }
      }
      await bumpActivity(user, local);
      await addDaily(user.id, local.localDate, { games: 1, gameScore: Number(body.score) || 0 });
      return send(res, 200, {
        stats: await statsFor(user.id, local),
        guarded: hits.map((item) => applyGameHit(item)),
        flagged: misses.map((item) => applyGameMiss(item)),
      });
    }

    if (method === 'GET' && pathname === '/api/sentences') {
      const user = await authUser(req);
      const progress = user ? migrateProgressRows(await db.all('SELECT * FROM lesson_progress WHERE user_id = ?', [user.id])) : [];
      const completed = new Set(progress.filter((row) => row.completed).map((row) => row.lesson_id));
      const hsk = parseHskQuery(url.searchParams.get('hsk'));
      const source = hsk ? lessonsForLevel(lessons, hsk) : lessons;
      const openIds = new Set();
      let unlockNext = true;
      for (const lesson of lessons) {
        if (unlockNext || completed.has(lesson.id) || lesson.id === 'tones') openIds.add(lesson.id);
        unlockNext = completed.has(lesson.id);
      }
      return send(res, 200, {
        hsk: hsk || null,
        openThrough: openIds.size,
        completed: [...completed],
        lessons: source.map((lesson) => ({
          id: lesson.id,
          number: lesson.number,
          hskLevel: lesson.hskLevel || 1,
          title: lesson.title,
          available: openIds.has(lesson.id) || completed.has(lesson.id),
          sentences: lesson.sentences.map((sentence) => ({
            ...sentence,
            lessonId: lesson.id,
            zh: sentence.tiles.map((tile) => tile.zh).join(''),
            py: sentence.tiles.map((tile) => tile.py).join(' '),
          })),
        })),
      });
    }

    if (method === 'GET' && pathname === '/api/assessments') {
      return send(res, 200, {
        placement: PLACEMENT_QUESTIONS,
        checkpoints: true,
        levels: [1, 2],
      });
    }

    if (method === 'POST' && pathname === '/api/placement') {
      const user = await requireUser(req, res);
      if (!user) return;
      const body = await readBody(req);
      const result = scoreAssessment(PLACEMENT_QUESTIONS, body.answers || []);
      const recommendation = recommendPlacement(result);
      let prefs = {};
      try { prefs = JSON.parse(user.prefs || '{}'); } catch { prefs = {}; }
      prefs = saveOnboardingPrefs(prefs, {
        chineseLevel: 'placement',
        placementDone: true,
        placementLessonId: recommendation.lessonId,
        placementLevel: recommendation.level,
      });
      prefs.hskLevel = recommendation.level;
      await db.run('UPDATE users SET prefs = ? WHERE id = ?', [JSON.stringify(prefs), user.id]);
      return send(res, 200, { result, recommendation, user: publicUser(await db.get('SELECT * FROM users WHERE id = ?', [user.id])) });
    }

    const checkpointMatch = pathname.match(/^\/api\/checkpoints\/([a-z0-9-]+)$/);
    if (checkpointMatch && method === 'POST') {
      const user = await requireUser(req, res);
      if (!user) return;
      const checkpoint = checkpointById(checkpointMatch[1]);
      if (!checkpoint) return send(res, 404, { error: 'Контрольная не найдена' });
      const body = await readBody(req);
      const result = scoreAssessment(checkpoint.questions, body.answers || []);
      let prefs = {};
      try { prefs = JSON.parse(user.prefs || '{}'); } catch { prefs = {}; }
      prefs.checkpoints = { ...(prefs.checkpoints || {}), [checkpoint.id]: result.passed };
      await db.run('UPDATE users SET prefs = ? WHERE id = ?', [JSON.stringify(prefs), user.id]);
      if (result.passed) {
        const sealId = checkpoint.badge.id;
        const existing = await db.get('SELECT * FROM seals WHERE user_id = ? AND seal_id = ?', [user.id, sealId]);
        if (!existing) await db.run('INSERT INTO seals (user_id, seal_id, unlocked_at) VALUES (?, ?, ?)', [user.id, sealId, nowIso()]);
      }
      return send(res, 200, { result, checkpoint: { id: checkpoint.id, title: checkpoint.title, badge: checkpoint.badge } });
    }

    const levelMatch = pathname.match(/^\/api\/level-test\/([12])$/);
    if (levelMatch && method === 'POST') {
      const user = await requireUser(req, res);
      if (!user) return;
      const test = levelTestByLevel(levelMatch[1]);
      const body = await readBody(req);
      const result = scoreAssessment(test.questions, body.answers || []);
      let prefs = {};
      try { prefs = JSON.parse(user.prefs || '{}'); } catch { prefs = {}; }
      prefs.levelTests = { ...(prefs.levelTests || {}), [test.level]: result };
      await db.run('UPDATE users SET prefs = ? WHERE id = ?', [JSON.stringify(prefs), user.id]);
      return send(res, 200, { result, test: { id: test.id, title: test.title, level: test.level } });
    }

    if (method === 'GET' && pathname === '/api/level-test/placement') {
      return send(res, 200, { questions: PLACEMENT_QUESTIONS });
    }

    return send(res, 404, { error: 'Нет такого запроса' });
  }

  function safeFile(urlPath) {
    const decoded = decodeURIComponent(urlPath.split('?')[0]);
    const relative = decoded === '/' ? '/index.html' : decoded;
    const resolved = path.normalize(path.join(PUBLIC, relative));
    if (!resolved.startsWith(PUBLIC)) return null;
    return resolved;
  }

  async function handle(req, res) {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);

      if (url.pathname.startsWith('/shared/')) {
        const file = path.normalize(path.join(ROOT, url.pathname));
        if (!file.startsWith(path.join(ROOT, 'shared')) || !fs.existsSync(file)) {
          return send(res, 404, 'Не найдено');
        }
        const ext = path.extname(file);
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
        fs.createReadStream(file).pipe(res);
        return;
      }

      if (url.pathname === '/vendor/hanzi-writer.js') {
        const file = path.join(ROOT, 'node_modules', 'hanzi-writer', 'dist', 'index.esm.js');
        if (!fs.existsSync(file)) return send(res, 404, 'Не найдено');
        res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'public, max-age=86400' });
        fs.createReadStream(file).pipe(res);
        return;
      }

      const file = safeFile(url.pathname);
      if (file && fs.existsSync(file) && fs.statSync(file).isFile()) {
        const ext = path.extname(file);
        const cache = ['.html', '.webmanifest'].includes(ext) || url.pathname === '/sw.js'
          ? 'no-cache'
          : 'public, max-age=3600';
        res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': cache });
        fs.createReadStream(file).pipe(res);
        return;
      }

      const index = path.join(PUBLIC, 'index.html');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
      fs.createReadStream(index).pipe(res);
    } catch (error) {
      const status = error.status || 500;
      send(res, status, { error: error.message || 'Ошибка сервера' });
    }
  }

  return {
    db,
    storage: db.kind,
    handle,
    async close() { await db.close(); },
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT || 8787);
  const app = await createApp();
  const server = http.createServer(app.handle);
  server.listen(port, '0.0.0.0', () => {
    console.log(`Лаоша слушает http://127.0.0.1:${port} (${app.storage})`);
  });
}
