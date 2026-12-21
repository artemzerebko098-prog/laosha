import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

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
  hanzi TEXT NOT NULL,
  pinyin TEXT NOT NULL DEFAULT '',
  translation TEXT NOT NULL DEFAULT '',
  dict_id TEXT,
  source TEXT NOT NULL,
  missed_at TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  UNIQUE(user_id, hanzi),
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS seals (
  user_id TEXT NOT NULL,
  seal_id TEXT NOT NULL,
  unlocked_at TEXT NOT NULL,
  PRIMARY KEY (user_id, seal_id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);
`;

const SQLITE_MIGRATIONS = [
  ['users', 'streak_freezes', 'INTEGER NOT NULL DEFAULT 1'],
  ['users', 'memory_writes', 'INTEGER NOT NULL DEFAULT 0'],
  ['lesson_progress', 'quiz_score', 'INTEGER'],
  ['lesson_progress', 'quiz_total', 'INTEGER'],
  ['lesson_progress', 'opened', 'INTEGER NOT NULL DEFAULT 0'],
  ['lesson_progress', 'theory_done', 'INTEGER NOT NULL DEFAULT 0'],
  ['lesson_progress', 'opened_at', 'TEXT'],
  ['cards', 'favorite', 'INTEGER NOT NULL DEFAULT 0'],
  ['reviews', 'prev_ease', 'REAL'],
  ['reviews', 'prev_interval_days', 'REAL'],
  ['reviews', 'prev_repetitions', 'INTEGER'],
  ['reviews', 'prev_due_at', 'TEXT'],
  ['reviews', 'prev_lapses', 'INTEGER'],
];

const POSTGRES_MIGRATIONS = [
  'ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS opened INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS theory_done INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS opened_at TEXT',
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS streak_freezes INTEGER NOT NULL DEFAULT 1',
  'ALTER TABLE users ADD COLUMN IF NOT EXISTS memory_writes INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS quiz_score INTEGER',
  'ALTER TABLE lesson_progress ADD COLUMN IF NOT EXISTS quiz_total INTEGER',
  'ALTER TABLE cards ADD COLUMN IF NOT EXISTS favorite INTEGER NOT NULL DEFAULT 0',
  'ALTER TABLE reviews ADD COLUMN IF NOT EXISTS prev_ease REAL',
  'ALTER TABLE reviews ADD COLUMN IF NOT EXISTS prev_interval_days REAL',
  'ALTER TABLE reviews ADD COLUMN IF NOT EXISTS prev_repetitions INTEGER',
  'ALTER TABLE reviews ADD COLUMN IF NOT EXISTS prev_due_at TEXT',
  'ALTER TABLE reviews ADD COLUMN IF NOT EXISTS prev_lapses INTEGER',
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

function migrateSqlite(db) {
  db.exec(SCHEMA_SQL);
  for (const [table, column, type] of SQLITE_MIGRATIONS) {
    if (!sqliteHasColumn(db, table, column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
    }
  }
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

async function openPostgres(databaseUrl) {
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
} = {}) {
  if (databaseUrl) return openPostgres(databaseUrl);
  if (!dataPath) throw new Error('Нужен путь к SQLite');
  fs.mkdirSync(path.dirname(dataPath), { recursive: true });
  const db = new DatabaseSync(dataPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  migrateSqlite(db);
  return wrapSqlite(db);
}
