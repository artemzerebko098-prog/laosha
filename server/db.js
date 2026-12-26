import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { anonymizeEmail, anonymizeTelegramId } from './telegram.js';

export const SCHEMA_SQL = `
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
  streak INTEGER NOT NULL DEFAULT 0,
  streak_freezes INTEGER NOT NULL DEFAULT 1,
  memory_writes INTEGER NOT NULL DEFAULT 0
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
  favorite INTEGER NOT NULL DEFAULT 0,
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
  quiz_score INTEGER,
  quiz_total INTEGER,
  opened INTEGER NOT NULL DEFAULT 0,
  theory_done INTEGER NOT NULL DEFAULT 0,
  opened_at TEXT,
  step_index INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, lesson_id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  card_id TEXT NOT NULL,
  rating TEXT NOT NULL,
  reviewed_at TEXT NOT NULL,
  prev_ease REAL,
  prev_interval_days REAL,
  prev_repetitions INTEGER,
  prev_due_at TEXT,
  prev_lapses INTEGER
);
CREATE TABLE IF NOT EXISTS daily_progress (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  cards INTEGER NOT NULL DEFAULT 0,
  writes INTEGER NOT NULL DEFAULT 0,
  memory_writes INTEGER NOT NULL DEFAULT 0,
  quizzes INTEGER NOT NULL DEFAULT 0,
  quiz_best INTEGER NOT NULL DEFAULT 0,
  quiz_perfect INTEGER NOT NULL DEFAULT 0,
  sentences INTEGER NOT NULL DEFAULT 0,
  sentence_clean INTEGER NOT NULL DEFAULT 0,
  lessons INTEGER NOT NULL DEFAULT 0,
  games INTEGER NOT NULL DEFAULT 0,
  game_score INTEGER NOT NULL DEFAULT 0,
  challenge_done INTEGER NOT NULL DEFAULT 0,
  tea_praised INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day),
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS errors (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  hanzi TEXT NOT NULL DEFAULT '',
  pinyin TEXT NOT NULL DEFAULT '',
  translation TEXT NOT NULL DEFAULT '',
  dict_id TEXT,
  source TEXT NOT NULL,
  missed_at TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'word',
  question_id TEXT,
  lesson_id TEXT,
  prompt TEXT NOT NULL DEFAULT '',
  explanation TEXT NOT NULL DEFAULT '',
  payload TEXT NOT NULL DEFAULT '',
  error_key TEXT NOT NULL DEFAULT '',
  UNIQUE(user_id, error_key),
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS seals (
  user_id TEXT NOT NULL,
  seal_id TEXT NOT NULL,
  unlocked_at TEXT NOT NULL,
  PRIMARY KEY (user_id, seal_id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS decks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'custom',
  target_date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS deck_cards (
  deck_id TEXT NOT NULL,
  card_id TEXT NOT NULL,
  added_at TEXT NOT NULL,
  PRIMARY KEY (deck_id, card_id),
  FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE,
  FOREIGN KEY (card_id) REFERENCES cards(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS shared_decks (
  code TEXT PRIMARY KEY,
  deck_id TEXT NOT NULL,
  owner_user_id TEXT NOT NULL,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  snapshot_json TEXT NOT NULL,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  clone_count INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (deck_id) REFERENCES decks(id) ON DELETE CASCADE,
  FOREIGN KEY (owner_user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS shared_snapshots (
  code TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'word',
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  snapshot_json TEXT NOT NULL,
  fingerprint TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  revoked_at TEXT,
  clone_count INTEGER NOT NULL DEFAULT 0,
  FOREIGN KEY (owner_user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_shared_snapshots_owner ON shared_snapshots (owner_user_id, fingerprint);
CREATE TABLE IF NOT EXISTS analytics_events (
  id TEXT PRIMARY KEY,
  anon_id TEXT NOT NULL,
  event TEXT NOT NULL,
  prop TEXT NOT NULL DEFAULT '',
  day_utc TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`;

const SQLITE_MIGRATIONS = [
  ['users', 'streak_freezes', 'INTEGER NOT NULL DEFAULT 1'],
  ['users', 'memory_writes', 'INTEGER NOT NULL DEFAULT 0'],
  ['users', 'max_id', 'TEXT'],
  ['lesson_progress', 'quiz_score', 'INTEGER'],
  ['lesson_progress', 'quiz_total', 'INTEGER'],
  ['lesson_progress', 'opened', 'INTEGER NOT NULL DEFAULT 0'],
  ['lesson_progress', 'theory_done', 'INTEGER NOT NULL DEFAULT 0'],
  ['lesson_progress', 'opened_at', 'TEXT'],
  ['lesson_progress', 'step_index', 'INTEGER NOT NULL DEFAULT 0'],
  ['errors', 'kind', "TEXT NOT NULL DEFAULT 'word'"],
  ['errors', 'question_id', 'TEXT'],
  ['errors', 'lesson_id', 'TEXT'],
  ['errors', 'prompt', "TEXT NOT NULL DEFAULT ''"],
  ['errors', 'explanation', "TEXT NOT NULL DEFAULT ''"],
  ['errors', 'payload', "TEXT NOT NULL DEFAULT ''"],
  ['errors', 'error_key', "TEXT NOT NULL DEFAULT ''"],
  ['cards', 'favorite', 'INTEGER NOT NULL DEFAULT 0'],
  ['reviews', 'prev_ease', 'REAL'],
  ['reviews', 'prev_interval_days', 'REAL'],
  ['reviews', 'prev_repetitions', 'INTEGER'],
  ['reviews', 'prev_due_at', 'TEXT'],
  ['reviews', 'prev_lapses', 'INTEGER'],
  ['cards', 'origin', 'TEXT'],
  ['decks', 'target_date', 'TEXT'],
];

const POSTGRES_MIGRATIONS = [
  'ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS opened INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS theory_done INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS opened_at TEXT',
  'ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS step_index INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE errors ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT \'word\'',
  'ALTER TABLE errors ADD COLUMN IF NOT EXISTS question_id TEXT',
  'ALTER TABLE errors ADD COLUMN IF NOT EXISTS lesson_id TEXT',
  'ALTER TABLE errors ADD COLUMN IF NOT EXISTS prompt TEXT NOT NULL DEFAULT \'\'',
  'ALTER TABLE errors ADD COLUMN IF NOT EXISTS explanation TEXT NOT NULL DEFAULT \'\'',
  'ALTER TABLE errors ADD COLUMN IF NOT EXISTS payload TEXT NOT NULL DEFAULT \'\'',
  'ALTER TABLE errors ADD COLUMN IF NOT EXISTS error_key TEXT NOT NULL DEFAULT \'\'',
  'UPDATE errors SET error_key = \'word:\' || hanzi WHERE error_key IS NULL OR error_key = \'\'',
  'ALTER TABLE errors DROP CONSTRAINT IF EXISTS errors_user_id_hanzi_key',
  'CREATE UNIQUE INDEX IF NOT EXISTS errors_user_error_key ON errors(user_id, error_key)',
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS streak_freezes INTEGER NOT NULL DEFAULT 1',
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS memory_writes INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS max_id TEXT',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_users_max_id ON users (max_id)',
  'ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS quiz_score INTEGER',
  'ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS quiz_total INTEGER',
  'ALTER TABLE cards ADD COLUMN IF NOT EXISTS favorite INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE reviews ADD COLUMN IF NOT EXISTS prev_ease REAL',
  'ALTER TABLE reviews ADD COLUMN IF NOT EXISTS prev_interval_days REAL',
  'ALTER TABLE reviews ADD COLUMN IF NOT EXISTS prev_repetitions INTEGER',
  'ALTER TABLE reviews ADD COLUMN IF NOT EXISTS prev_due_at TEXT',
  'ALTER TABLE reviews ADD COLUMN IF NOT EXISTS prev_lapses INTEGER',
  'ALTER TABLE cards ADD COLUMN IF NOT EXISTS origin TEXT',
  'ALTER TABLE decks ADD COLUMN IF NOT EXISTS target_date TEXT',
];

export function toPostgresSql(sql) {
  let index = 0;
  return String(sql).replace(/\?/g, () => {
    index += 1;
    return `$${index}`;
  });
}

export function storageKindFromEnv(env = process.env) {
  return env.DATABASE_URL ? 'postgres' : 'sqlite';
}

function sqliteHasColumn(db, table, column) {
  return db.prepare(`PRAGMA table_info(${table})`).all().some((row) => row.name === column);
}

function sqliteIndexSql(db, table) {
  return db.prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = ?`).get(table)?.sql || '';
}

function migrateSqliteErrors(db) {
  const sql = sqliteIndexSql(db, 'errors');
  if (!sql) return;
  const needsRebuild = /UNIQUE\s*\(\s*user_id\s*,\s*hanzi\s*\)/i.test(sql) || !sqliteHasColumn(db, 'errors', 'error_key');
  if (!needsRebuild) {
    db.exec(`UPDATE errors SET error_key = CASE WHEN error_key = '' OR error_key IS NULL THEN 'word:' || hanzi ELSE error_key END`);
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS errors_user_error_key ON errors(user_id, error_key)');
    return;
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS errors_v2 (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      hanzi TEXT NOT NULL DEFAULT '',
      pinyin TEXT NOT NULL DEFAULT '',
      translation TEXT NOT NULL DEFAULT '',
      dict_id TEXT,
      source TEXT NOT NULL,
      missed_at TEXT NOT NULL,
      resolved INTEGER NOT NULL DEFAULT 0,
      kind TEXT NOT NULL DEFAULT 'word',
      question_id TEXT,
      lesson_id TEXT,
      prompt TEXT NOT NULL DEFAULT '',
      explanation TEXT NOT NULL DEFAULT '',
      payload TEXT NOT NULL DEFAULT '',
      error_key TEXT NOT NULL DEFAULT '',
      UNIQUE(user_id, error_key),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );
  `);
  const hasKey = sqliteHasColumn(db, 'errors', 'error_key');
  db.exec(`
    INSERT OR IGNORE INTO errors_v2 (
      id, user_id, hanzi, pinyin, translation, dict_id, source, missed_at, resolved,
      kind, question_id, lesson_id, prompt, explanation, payload, error_key
    )
    SELECT
      id, user_id, hanzi, pinyin, translation, dict_id, source, missed_at, resolved,
      ${sqliteHasColumn(db, 'errors', 'kind') ? "COALESCE(kind, 'word')" : "'word'"},
      ${sqliteHasColumn(db, 'errors', 'question_id') ? 'question_id' : 'NULL'},
      ${sqliteHasColumn(db, 'errors', 'lesson_id') ? 'lesson_id' : 'NULL'},
      ${sqliteHasColumn(db, 'errors', 'prompt') ? "COALESCE(prompt, '')" : "''"},
      ${sqliteHasColumn(db, 'errors', 'explanation') ? "COALESCE(explanation, '')" : "''"},
      ${sqliteHasColumn(db, 'errors', 'payload') ? "COALESCE(payload, '')" : "''"},
      ${hasKey ? "CASE WHEN error_key IS NULL OR error_key = '' THEN 'word:' || hanzi ELSE error_key END" : "'word:' || hanzi"}
    FROM errors;
  `);
  db.exec('DROP TABLE errors');
  db.exec('ALTER TABLE errors_v2 RENAME TO errors');
}

function anonymizeUsersSqlite(db, botToken = '') {
  db.exec('UPDATE users SET display_name = NULL, telegram_username = NULL WHERE display_name IS NOT NULL OR telegram_username IS NOT NULL');

  const rawTgRows = db
    .prepare("SELECT id, telegram_id FROM users WHERE telegram_id IS NOT NULL AND telegram_id NOT LIKE 'anon_%'")
    .all();
  for (const row of rawTgRows) {
    const hashed = anonymizeTelegramId(row.telegram_id, botToken);
    if (!hashed) continue;
    const conflict = db.prepare('SELECT id FROM users WHERE telegram_id = ? AND id != ?').get(hashed, row.id);
    if (conflict) {
      db.prepare('UPDATE users SET telegram_id = NULL WHERE id = ?').run(row.id);
    } else {
      db.prepare('UPDATE users SET telegram_id = ? WHERE id = ?').run(hashed, row.id);
    }
  }

  const rawEmailRows = db
    .prepare("SELECT id, email FROM users WHERE email IS NOT NULL AND email NOT LIKE 'anon_email_%'")
    .all();
  for (const row of rawEmailRows) {
    const hashed = anonymizeEmail(row.email, botToken);
    if (!hashed) continue;
    const conflict = db.prepare('SELECT id FROM users WHERE email = ? AND id != ?').get(hashed, row.id);
    if (conflict) {
      db.prepare('UPDATE users SET email = NULL WHERE id = ?').run(row.id);
    } else {
      db.prepare('UPDATE users SET email = ? WHERE id = ?').run(hashed, row.id);
    }
  }
}

async function anonymizeUsersPostgres(pool, botToken = '') {
  await pool.query('UPDATE users SET display_name = NULL, telegram_username = NULL WHERE display_name IS NOT NULL OR telegram_username IS NOT NULL');

  const rawTgRows = (await pool.query("SELECT id, telegram_id FROM users WHERE telegram_id IS NOT NULL AND telegram_id NOT LIKE 'anon_%'")).rows;
  for (const row of rawTgRows) {
    const hashed = anonymizeTelegramId(row.telegram_id, botToken);
    if (!hashed) continue;
    const conflict = (await pool.query('SELECT id FROM users WHERE telegram_id = $1 AND id != $2', [hashed, row.id])).rows[0];
    if (conflict) {
      await pool.query('UPDATE users SET telegram_id = NULL WHERE id = $1', [row.id]);
    } else {
      await pool.query('UPDATE users SET telegram_id = $1 WHERE id = $2', [hashed, row.id]);
    }
  }

  const rawEmailRows = (await pool.query("SELECT id, email FROM users WHERE email IS NOT NULL AND email NOT LIKE 'anon_email_%'")).rows;
  for (const row of rawEmailRows) {
    const hashed = anonymizeEmail(row.email, botToken);
    if (!hashed) continue;
    const conflict = (await pool.query('SELECT id FROM users WHERE email = $1 AND id != $2', [hashed, row.id])).rows[0];
    if (conflict) {
      await pool.query('UPDATE users SET email = NULL WHERE id = $1', [row.id]);
    } else {
      await pool.query('UPDATE users SET email = $1 WHERE id = $2', [hashed, row.id]);
    }
  }
}

function migrateSqlite(db, botToken = '') {
  db.exec(SCHEMA_SQL);
  for (const [table, column, type] of SQLITE_MIGRATIONS) {
    if (!sqliteHasColumn(db, table, column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_max_id ON users (max_id)');
  migrateSqliteErrors(db);
  anonymizeUsersSqlite(db, botToken);
}

function wrapSqlite(db) {
  return {
    kind: 'sqlite',
    async exec(sql) {
      db.exec(sql);
    },
    async run(sql, params = []) {
      return db.prepare(sql).run(...params);
    },
    async get(sql, params = []) {
      return db.prepare(sql).get(...params) || null;
    },
    async all(sql, params = []) {
      return db.prepare(sql).all(...params);
    },
    async close() {
      db.close();
    },
  };
}

function postgresSsl(databaseUrl) {
  const url = String(databaseUrl || '');
  if (/localhost|127\.0\.0\.1/i.test(url) && !/sslmode=require/i.test(url)) return false;
  if (/sslmode=disable/i.test(url)) return false;
  return { rejectUnauthorized: false };
}

async function openPostgres(databaseUrl, botToken = '') {
  const pg = await import('pg');
  const pool = new pg.default.Pool({
    connectionString: databaseUrl,
    ssl: postgresSsl(databaseUrl),
    max: 5,
  });
  await pool.query(SCHEMA_SQL);
  for (const sql of POSTGRES_MIGRATIONS) {
    await pool.query(sql);
  }
  await anonymizeUsersPostgres(pool, botToken);
  return {
    kind: 'postgres',
    async exec(sql) {
      await pool.query(sql);
    },
    async run(sql, params = []) {
      const result = await pool.query(toPostgresSql(sql), params);
      return { changes: result.rowCount || 0 };
    },
    async get(sql, params = []) {
      const result = await pool.query(toPostgresSql(sql), params);
      return result.rows[0] || null;
    },
    async all(sql, params = []) {
      const result = await pool.query(toPostgresSql(sql), params);
      return result.rows;
    },
    async close() {
      await pool.end();
    },
  };
}

export async function openStorage({
  dataPath,
  databaseUrl = process.env.DATABASE_URL || '',
  botToken = process.env.TELEGRAM_BOT_TOKEN || '',
} = {}) {
  if (databaseUrl) return openPostgres(databaseUrl, botToken);
  if (!dataPath) throw new Error('Нужен путь к SQLite');
  fs.mkdirSync(path.dirname(dataPath), { recursive: true });
  const db = new DatabaseSync(dataPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  migrateSqlite(db, botToken);
  return wrapSqlite(db);
}
