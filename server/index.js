import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { dictionary, dictionaryById, STARTER_IDS } from '../data/dictionary.js';
import { lessons, lessonsById } from '../data/lessons.js';
import { suggestWords, numberedToMarked } from '../shared/pinyin.js';
import { schedule, RATINGS } from '../shared/srs.js';
import { verifyInitData } from './telegram.js';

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

function openDb(filePath) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const db = new DatabaseSync(filePath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE,
      password_hash TEXT,
      telegram_id TEXT UNIQUE,
      telegram_username TEXT,
      display_name TEXT,
      is_guest INTEGER NOT NULL DEFAULT 1,
      prefs TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      last_review_on TEXT,
      streak INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS cards (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      dict_id TEXT,
      hanzi TEXT NOT NULL,
      pinyin TEXT NOT NULL,
      translation TEXT NOT NULL,
      examples TEXT NOT NULL DEFAULT '[]',
      notes TEXT NOT NULL DEFAULT '',
      ease REAL NOT NULL DEFAULT 2.5,
      interval_days REAL NOT NULL DEFAULT 0,
      repetitions INTEGER NOT NULL DEFAULT 0,
      due_at TEXT NOT NULL,
      lapses INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, hanzi),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS lesson_progress (
      user_id TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      completed INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT,
      PRIMARY KEY (user_id, lesson_id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
    CREATE TABLE IF NOT EXISTS reviews (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      card_id TEXT NOT NULL,
      rating TEXT NOT NULL,
      reviewed_at TEXT NOT NULL
    );
  `);
  return db;
}

function publicUser(row) {
  let prefs = {};
  try { prefs = JSON.parse(row.prefs || '{}'); } catch { prefs = {}; }
  return {
    id: row.id,
    email: row.email,
    telegramId: row.telegram_id,
    telegramUsername: row.telegram_username,
    displayName: row.display_name,
    isGuest: Boolean(row.is_guest),
    prefs: { front: 'both', ...prefs },
    streak: row.streak || 0,
    createdAt: row.created_at,
  };
}

function publicCard(row) {
  let examples = [];
  try { examples = JSON.parse(row.examples || '[]'); } catch { examples = []; }
  return {
    id: row.id,
    dictId: row.dict_id,
    hanzi: row.hanzi,
    pinyin: row.pinyin,
    translation: row.translation,
    examples,
    notes: row.notes || '',
    ease: row.ease,
    intervalDays: row.interval_days,
    repetitions: row.repetitions,
    dueAt: row.due_at,
    lapses: row.lapses,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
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

export function createApp({ dataPath = DATA_PATH, botToken = process.env.TELEGRAM_BOT_TOKEN || '' } = {}) {
  const db = openDb(dataPath);

  const q = {
    userById: db.prepare('SELECT * FROM users WHERE id = ?'),
    userByEmail: db.prepare('SELECT * FROM users WHERE email = ?'),
    userByTelegram: db.prepare('SELECT * FROM users WHERE telegram_id = ?'),
    session: db.prepare('SELECT * FROM sessions WHERE token = ?'),
    insertSession: db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)'),
    deleteSession: db.prepare('DELETE FROM sessions WHERE token = ?'),
    insertUser: db.prepare(`INSERT INTO users (id, email, password_hash, telegram_id, telegram_username, display_name, is_guest, prefs, created_at, streak)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`),
    cards: db.prepare('SELECT * FROM cards WHERE user_id = ? ORDER BY created_at DESC'),
    card: db.prepare('SELECT * FROM cards WHERE id = ? AND user_id = ?'),
    cardByHanzi: db.prepare('SELECT * FROM cards WHERE user_id = ? AND hanzi = ?'),
    insertCard: db.prepare(`INSERT INTO cards
      (id, user_id, dict_id, hanzi, pinyin, translation, examples, notes, ease, interval_days, repetitions, due_at, lapses, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 2.5, 0, 0, ?, 0, ?, ?)`),
    updateCard: db.prepare(`UPDATE cards SET hanzi = ?, pinyin = ?, translation = ?, examples = ?, notes = ?, updated_at = ? WHERE id = ? AND user_id = ?`),
    deleteCard: db.prepare('DELETE FROM cards WHERE id = ? AND user_id = ?'),
    reviewCard: db.prepare(`UPDATE cards SET ease = ?, interval_days = ?, repetitions = ?, due_at = ?, lapses = ?, updated_at = ? WHERE id = ? AND user_id = ?`),
    insertReview: db.prepare('INSERT INTO reviews (id, user_id, card_id, rating, reviewed_at) VALUES (?, ?, ?, ?, ?)'),
    reviewsToday: db.prepare(`SELECT COUNT(*) AS n FROM reviews WHERE user_id = ? AND reviewed_at >= ?`),
    progress: db.prepare('SELECT * FROM lesson_progress WHERE user_id = ?'),
    upsertProgress: db.prepare(`INSERT INTO lesson_progress (user_id, lesson_id, completed, completed_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(user_id, lesson_id) DO UPDATE SET completed = excluded.completed, completed_at = excluded.completed_at`),
  };

  function createSession(userId) {
    const value = token();
    q.insertSession.run(value, userId, nowIso());
    return value;
  }

  function seedStarter(userId) {
    const stamp = nowIso();
    for (const dictId of STARTER_IDS) {
      const word = dictionaryById.get(dictId);
      if (!word) continue;
      if (q.cardByHanzi.get(userId, word.hanzi)) continue;
      q.insertCard.run(
        id(), userId, word.id, word.hanzi, word.pinyin, word.ru,
        JSON.stringify(word.examples), '', stamp, stamp, stamp,
      );
    }
  }

  function createGuest() {
    const userId = id();
    q.insertUser.run(userId, null, null, null, null, 'Гость', 1, JSON.stringify({ front: 'both' }), nowIso());
    seedStarter(userId);
    return { user: q.userById.get(userId), token: createSession(userId) };
  }

  function authUser(req) {
    const value = bearer(req);
    if (!value) return null;
    const session = q.session.get(value);
    if (!session) return null;
    return q.userById.get(session.user_id) || null;
  }

  function requireUser(req, res) {
    const user = authUser(req);
    if (!user) {
      send(res, 401, { error: 'Нужно войти заново' });
      return null;
    }
    return user;
  }

  function mergeInto(fromId, toId) {
    if (!fromId || !toId || fromId === toId) return;
    const cards = q.cards.all(fromId);
    const stamp = nowIso();
    for (const card of cards) {
      if (q.cardByHanzi.get(toId, card.hanzi)) continue;
      q.insertCard.run(
        id(), toId, card.dict_id, card.hanzi, card.pinyin, card.translation,
        card.examples, card.notes, card.due_at, stamp, stamp,
      );
      const inserted = q.cardByHanzi.get(toId, card.hanzi);
      if (inserted && (card.repetitions || card.notes)) {
        db.prepare(`UPDATE cards SET ease = ?, interval_days = ?, repetitions = ?, due_at = ?, lapses = ?, notes = ?, updated_at = ?
          WHERE id = ?`).run(
          card.ease, card.interval_days, card.repetitions, card.due_at, card.lapses, card.notes, stamp, inserted.id,
        );
      }
    }
    for (const row of q.progress.all(fromId)) {
      if (!row.completed) continue;
      const existing = db.prepare('SELECT * FROM lesson_progress WHERE user_id = ? AND lesson_id = ?').get(toId, row.lesson_id);
      if (existing?.completed) continue;
      q.upsertProgress.run(toId, row.lesson_id, 1, row.completed_at || stamp);
    }
  }

  function bumpStreak(user) {
    const today = new Date().toISOString().slice(0, 10);
    if (user.last_review_on === today) return;
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const streak = user.last_review_on === yesterday ? (user.streak || 0) + 1 : 1;
    db.prepare('UPDATE users SET last_review_on = ?, streak = ? WHERE id = ?').run(today, streak, user.id);
  }

  function statsFor(userId) {
    const cards = q.cards.all(userId);
    const now = Date.now();
    const due = cards.filter((card) => new Date(card.due_at).getTime() <= now).length;
    const learned = cards.filter((card) => card.repetitions >= 2 || card.interval_days >= 6).length;
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const reviewsToday = q.reviewsToday.get(userId, start.toISOString()).n;
    const completed = q.progress.all(userId).filter((row) => row.completed).length;
    const fresh = q.userById.get(userId);
    return {
      cards: cards.length,
      due,
      learned,
      reviewsToday,
      lessonsCompleted: completed,
      lessonsTotal: lessons.length,
      streak: fresh.streak || 0,
    };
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

  async function handleApi(req, res, url) {
    const method = req.method || 'GET';
    const pathname = url.pathname;

    if (method === 'GET' && pathname === '/api/health') {
      return send(res, 200, { ok: true, name: 'Лаоша', words: dictionary.length, lessons: lessons.length });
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
      if (!query) return send(res, 200, { words: dictionary, count: dictionary.length });
      const marked = /[1-5]/.test(query) ? numberedToMarked(query) : query;
      return send(res, 200, { words: suggestWords(dictionary, marked, limit), query: marked });
    }

    if (method === 'GET' && pathname === '/api/lessons') {
      const user = authUser(req);
      const progress = user ? q.progress.all(user.id) : [];
      const done = new Set(progress.filter((row) => row.completed).map((row) => row.lesson_id));
      return send(res, 200, {
        lessons: lessons.map((lesson) => ({
          id: lesson.id,
          number: lesson.number,
          title: lesson.title,
          kicker: lesson.kicker,
          minutes: lesson.minutes,
          summary: lesson.summary,
          vocabCount: lesson.vocab.length,
          sentenceCount: lesson.sentences.length,
          completed: done.has(lesson.id),
        })),
      });
    }

    const lessonMatch = pathname.match(/^\/api\/lessons\/([a-z0-9-]+)$/);
    if (method === 'GET' && lessonMatch) {
      const lesson = lessonsById.get(lessonMatch[1]);
      if (!lesson) return send(res, 404, { error: 'Урок не найден' });
      const user = authUser(req);
      const row = user
        ? db.prepare('SELECT * FROM lesson_progress WHERE user_id = ? AND lesson_id = ?').get(user.id, lesson.id)
        : null;
      return send(res, 200, {
        lesson: {
          ...lesson,
          vocabWords: lesson.vocab.map((dictId) => dictionaryById.get(dictId)).filter(Boolean),
          completed: Boolean(row?.completed),
        },
      });
    }

    if (method === 'POST' && pathname === '/api/auth/guest') {
      const created = createGuest();
      return send(res, 200, { token: created.token, user: publicUser(created.user) });
    }

    if (method === 'POST' && pathname === '/api/auth/register') {
      const body = await readBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: 'Введите почту целиком' });
      if (password.length < 6) return send(res, 400, { error: 'Пароль должен быть не короче 6 символов' });
      if (q.userByEmail.get(email)) return send(res, 409, { error: 'Эта почта уже занята. Войдите с ней.' });

      const current = authUser(req);
      if (current && !current.email) {
        db.prepare('UPDATE users SET email = ?, password_hash = ?, is_guest = 0, display_name = ? WHERE id = ?')
          .run(email, hashPassword(password), email.split('@')[0], current.id);
        const user = q.userById.get(current.id);
        return send(res, 200, { token: bearer(req), user: publicUser(user) });
      }

      const userId = id();
      q.insertUser.run(userId, email, hashPassword(password), null, null, email.split('@')[0], 0, JSON.stringify({ front: 'both' }), nowIso());
      seedStarter(userId);
      if (current?.is_guest) mergeInto(current.id, userId);
      return send(res, 200, { token: createSession(userId), user: publicUser(q.userById.get(userId)) });
    }

    if (method === 'POST' && pathname === '/api/auth/login') {
      const body = await readBody(req);
      const email = String(body.email || '').trim().toLowerCase();
      const password = String(body.password || '');
      const user = q.userByEmail.get(email);
      if (!user || !checkPassword(password, user.password_hash)) {
        return send(res, 401, { error: 'Почта или пароль не подошли' });
      }
      const current = authUser(req);
      if (current && current.id !== user.id) {
        if (current.telegram_id && current.telegram_id !== user.telegram_id) {
          return send(res, 409, { error: 'Этот Telegram уже связан с другим прогрессом. Задайте почту в профиле текущего аккаунта.' });
        }
        if (current.is_guest || !current.email) mergeInto(current.id, user.id);
      }
      return send(res, 200, { token: createSession(user.id), user: publicUser(q.userById.get(user.id)) });
    }

    if (method === 'POST' && pathname === '/api/auth/telegram') {
      const body = await readBody(req);
      const checked = verifyInitData(body.initData, botToken);
      if (!checked.ok) return send(res, 401, { error: checked.reason || 'Не удалось проверить Telegram' });
      const tgUser = checked.user;
      const telegramId = String(tgUser.id);
      const displayName = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ') || tgUser.username || 'Лаоша';
      const current = authUser(req);
      let user = q.userByTelegram.get(telegramId);

      if (!user && current && !current.telegram_id) {
        db.prepare('UPDATE users SET telegram_id = ?, telegram_username = ?, display_name = ?, is_guest = 0 WHERE id = ?')
          .run(telegramId, tgUser.username || null, displayName, current.id);
        user = q.userById.get(current.id);
      } else if (!user) {
        const userId = id();
        q.insertUser.run(userId, null, null, telegramId, tgUser.username || null, displayName, 0, JSON.stringify({ front: 'both' }), nowIso());
        seedStarter(userId);
        user = q.userById.get(userId);
      } else {
        db.prepare('UPDATE users SET telegram_username = ?, display_name = COALESCE(display_name, ?) WHERE id = ?')
          .run(tgUser.username || null, displayName, user.id);
        user = q.userById.get(user.id);
      }

      if (current && current.id !== user.id && (current.is_guest || !current.email)) {
        mergeInto(current.id, user.id);
      }

      return send(res, 200, {
        token: createSession(user.id),
        user: publicUser(q.userById.get(user.id)),
        telegramVerified: Boolean(checked.verified),
      });
    }

    if (method === 'POST' && pathname === '/api/auth/logout') {
      const value = bearer(req);
      if (value) q.deleteSession.run(value);
      return send(res, 200, { ok: true });
    }

    if (method === 'GET' && pathname === '/api/me') {
      const user = requireUser(req, res);
      if (!user) return;
      return send(res, 200, {
        user: publicUser(user),
        stats: statsFor(user.id),
        telegramVerification: botToken ? 'on' : 'off',
      });
    }

    if (method === 'PATCH' && pathname === '/api/me') {
      const user = requireUser(req, res);
      if (!user) return;
      const body = await readBody(req);
      let prefs = {};
      try { prefs = JSON.parse(user.prefs || '{}'); } catch { prefs = {}; }
      if (body.prefs && typeof body.prefs === 'object') {
        if (body.prefs.front === 'both' || body.prefs.front === 'hanzi') prefs.front = body.prefs.front;
      }
      const displayName = body.displayName ? String(body.displayName).trim().slice(0, 40) : user.display_name;
      db.prepare('UPDATE users SET prefs = ?, display_name = ? WHERE id = ?').run(JSON.stringify(prefs), displayName, user.id);
      return send(res, 200, { user: publicUser(q.userById.get(user.id)) });
    }

    if (method === 'GET' && pathname === '/api/cards') {
      const user = requireUser(req, res);
      if (!user) return;
      return send(res, 200, { cards: q.cards.all(user.id).map(publicCard) });
    }

    if (method === 'POST' && pathname === '/api/cards') {
      const user = requireUser(req, res);
      if (!user) return;
      const body = await readBody(req);
      const hanzi = String(body.hanzi || '').trim();
      const pinyin = String(body.pinyin || '').trim();
      const translation = String(body.translation || '').trim();
      if (!hanzi || !translation) return send(res, 400, { error: 'Нужны иероглиф и перевод' });
      if (q.cardByHanzi.get(user.id, hanzi)) return send(res, 409, { error: 'Такое слово уже есть в колоде' });
      const stamp = nowIso();
      const cardId = id();
      q.insertCard.run(
        cardId, user.id, body.dictId || null, hanzi, pinyin || '—', translation,
        JSON.stringify(normalizeExamples(body.examples)), String(body.notes || '').slice(0, 2000),
        stamp, stamp, stamp,
      );
      return send(res, 200, { card: publicCard(q.card.get(cardId, user.id)) });
    }

    if (method === 'POST' && pathname === '/api/cards/import') {
      const user = requireUser(req, res);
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
      db.exec('BEGIN');
      try {
        for (const dictId of ids) {
          const word = dictionaryById.get(dictId);
          if (!word) { skipped += 1; continue; }
          if (q.cardByHanzi.get(user.id, word.hanzi)) { skipped += 1; continue; }
          q.insertCard.run(
            id(), user.id, word.id, word.hanzi, word.pinyin, word.ru,
            JSON.stringify(word.examples), '', stamp, stamp, stamp,
          );
          added += 1;
        }
        db.exec('COMMIT');
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      }
      return send(res, 200, { added, skipped, cards: q.cards.all(user.id).map(publicCard) });
    }

    const cardMatch = pathname.match(/^\/api\/cards\/([^/]+)$/);
    if (cardMatch && method === 'PATCH') {
      const user = requireUser(req, res);
      if (!user) return;
      const card = q.card.get(cardMatch[1], user.id);
      if (!card) return send(res, 404, { error: 'Карточка не найдена' });
      const body = await readBody(req);
      const hanzi = body.hanzi != null ? String(body.hanzi).trim() : card.hanzi;
      const pinyin = body.pinyin != null ? String(body.pinyin).trim() : card.pinyin;
      const translation = body.translation != null ? String(body.translation).trim() : card.translation;
      const notes = body.notes != null ? String(body.notes).slice(0, 2000) : card.notes;
      const examples = body.examples != null ? normalizeExamples(body.examples) : JSON.parse(card.examples || '[]');
      if (!hanzi || !translation) return send(res, 400, { error: 'Нужны иероглиф и перевод' });
      const clash = q.cardByHanzi.get(user.id, hanzi);
      if (clash && clash.id !== card.id) return send(res, 409, { error: 'Такое слово уже есть в колоде' });
      q.updateCard.run(hanzi, pinyin, translation, JSON.stringify(examples), notes, nowIso(), card.id, user.id);
      return send(res, 200, { card: publicCard(q.card.get(card.id, user.id)) });
    }

    if (cardMatch && method === 'DELETE') {
      const user = requireUser(req, res);
      if (!user) return;
      const card = q.card.get(cardMatch[1], user.id);
      if (!card) return send(res, 404, { error: 'Карточка не найдена' });
      q.deleteCard.run(card.id, user.id);
      return send(res, 200, { ok: true });
    }

    const reviewMatch = pathname.match(/^\/api\/cards\/([^/]+)\/review$/);
    if (reviewMatch && method === 'POST') {
      const user = requireUser(req, res);
      if (!user) return;
      const card = q.card.get(reviewMatch[1], user.id);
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
      q.reviewCard.run(next.ease, next.interval_days, next.repetitions, next.due_at, next.lapses, stamp, card.id, user.id);
      q.insertReview.run(id(), user.id, card.id, rating, stamp);
      bumpStreak(user);
      return send(res, 200, {
        card: publicCard(q.card.get(card.id, user.id)),
        intervalLabel: next.label,
        stats: statsFor(user.id),
      });
    }

    const completeMatch = pathname.match(/^\/api\/lessons\/([a-z0-9-]+)\/complete$/);
    if (completeMatch && method === 'POST') {
      const user = requireUser(req, res);
      if (!user) return;
      const lesson = lessonsById.get(completeMatch[1]);
      if (!lesson) return send(res, 404, { error: 'Урок не найден' });
      const body = await readBody(req);
      const completed = body.completed !== false;
      q.upsertProgress.run(user.id, lesson.id, completed ? 1 : 0, completed ? nowIso() : null);
      return send(res, 200, { completed, stats: statsFor(user.id) });
    }

    if (method === 'GET' && pathname === '/api/stats') {
      const user = requireUser(req, res);
      if (!user) return;
      return send(res, 200, { stats: statsFor(user.id) });
    }

    if (method === 'GET' && pathname === '/api/sentences') {
      const user = authUser(req);
      const progress = user ? q.progress.all(user.id) : [];
      const completed = new Set(progress.filter((row) => row.completed).map((row) => row.lesson_id));
      const highest = lessons.reduce((max, lesson) => (completed.has(lesson.id) ? Math.max(max, lesson.number) : max), 0);
      const openThrough = Math.max(1, highest || 1);
      return send(res, 200, {
        openThrough,
        completed: [...completed],
        lessons: lessons.map((lesson) => ({
          id: lesson.id,
          number: lesson.number,
          title: lesson.title,
          available: lesson.number <= openThrough + 1 || completed.has(lesson.id) || lesson.number === 1,
          sentences: lesson.sentences.map((sentence) => ({
            ...sentence,
            lessonId: lesson.id,
            zh: sentence.tiles.map((tile) => tile.zh).join(''),
            py: sentence.tiles.map((tile) => tile.py).join(' '),
          })),
        })),
      });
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
    handle,
    close() { db.close(); },
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const port = Number(process.env.PORT || 8787);
  const app = createApp();
  const server = http.createServer(app.handle);
  server.listen(port, '0.0.0.0', () => {
    console.log(`Лаоша слушает http://127.0.0.1:${port}`);
  });
}
