import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isEmailLike, resolveUniqueUsername } from './username.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbPath = process.env.ETCH_DB_PATH || path.join(__dirname, 'data', 'etch.db');
if (dbPath !== ':memory:') {
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
}

export const db = new DatabaseSync(dbPath);

db.exec(`
  PRAGMA foreign_keys = ON;
  PRAGMA journal_mode = WAL;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS entries (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    statement TEXT NOT NULL,
    category TEXT CHECK(category IS NULL OR category IN ('principle', 'habit', 'boundary', 'lesson')),
    is_pinned INTEGER NOT NULL DEFAULT 1,
    is_public INTEGER NOT NULL DEFAULT 0,
    author_alias TEXT,
    adopted_from_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS incidents (
    id TEXT PRIMARY KEY,
    entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
    title TEXT NOT NULL DEFAULT '',
    story TEXT NOT NULL,
    emotion TEXT CHECK(emotion IS NULL OR emotion IN ('clarity', 'regret', 'pride', 'close_call', 'gratitude')),
    happened_on TEXT NOT NULL,
    is_origin INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
  );
`);

// Migrate existing database tables if created with older strict NOT NULL constraints
export function migrateEmailsToUsernames(database = db) {
  const rows = database
    .prepare('SELECT id, name, email FROM users ORDER BY created_at ASC, id ASC')
    .all();

  const taken = new Set();
  for (const row of rows) {
    const normalized = String(row.email || '').trim().toLowerCase();
    if (!isEmailLike(normalized)) {
      taken.add(normalized);
    }
  }

  const updateUser = database.prepare('UPDATE users SET email = ?, name = ? WHERE id = ?');
  let migratedCount = 0;

  for (const row of rows) {
    const normalized = String(row.email || '').trim().toLowerCase();
    if (!isEmailLike(normalized)) continue;

    const nextUsername = resolveUniqueUsername(normalized, taken);
    const nextName =
      String(row.name || '').trim().toLowerCase() === normalized ? nextUsername : row.name;

    updateUser.run(nextUsername, nextName, row.id);
    taken.add(nextUsername);
    migratedCount += 1;
  }

  return migratedCount;
}

function migrateSchemaIfNeeded() {
  const entrySql = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'entries'")
    .get()?.sql;

  if (entrySql && entrySql.includes('category TEXT NOT NULL')) {
    db.exec(`
      PRAGMA foreign_keys = OFF;
      BEGIN TRANSACTION;

      CREATE TABLE entries_v2 (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        statement TEXT NOT NULL,
        category TEXT CHECK(category IS NULL OR category IN ('principle', 'habit', 'boundary', 'lesson')),
        is_pinned INTEGER NOT NULL DEFAULT 1,
        is_public INTEGER NOT NULL DEFAULT 0,
        author_alias TEXT,
        adopted_from_id TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      INSERT INTO entries_v2 (id, user_id, statement, category, is_pinned, is_public, author_alias, adopted_from_id, created_at, updated_at)
      SELECT id, user_id, statement, category, is_pinned, is_public, author_alias, adopted_from_id, created_at, updated_at
      FROM entries;

      DROP TABLE entries;
      ALTER TABLE entries_v2 RENAME TO entries;

      COMMIT;
      PRAGMA foreign_keys = ON;
    `);
  }

  const incidentSql = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'incidents'")
    .get()?.sql;

  if (incidentSql && incidentSql.includes('emotion TEXT NOT NULL')) {
    db.exec(`
      PRAGMA foreign_keys = OFF;
      BEGIN TRANSACTION;

      CREATE TABLE incidents_v2 (
        id TEXT PRIMARY KEY,
        entry_id TEXT NOT NULL REFERENCES entries(id) ON DELETE CASCADE,
        title TEXT NOT NULL DEFAULT '',
        story TEXT NOT NULL,
        emotion TEXT CHECK(emotion IS NULL OR emotion IN ('clarity', 'regret', 'pride', 'close_call', 'gratitude')),
        happened_on TEXT NOT NULL,
        is_origin INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL
      );

      INSERT INTO incidents_v2 (id, entry_id, title, story, emotion, happened_on, is_origin, created_at)
      SELECT id, entry_id, title, story, emotion, happened_on, is_origin, created_at
      FROM incidents;

      DROP TABLE incidents;
      ALTER TABLE incidents_v2 RENAME TO incidents;

      COMMIT;
      PRAGMA foreign_keys = ON;
    `);
  }

  // Convert any existing email-based accounts to unique usernames
  migrateEmailsToUsernames(db);

  // Ensure demo user has at least 3 pinned items for a great swipe experience
  const demoUser = db
    .prepare("SELECT id FROM users WHERE id = 'usr_demo_001' OR email IN ('demo', 'demo@etch.app')")
    .get();
  if (demoUser) {
    db.prepare(
      "UPDATE entries SET is_pinned = 1 WHERE user_id = ? AND id IN ('ent_demo_1', 'ent_demo_2', 'ent_demo_3', 'ent_demo_4')"
    ).run(demoUser.id);
  }
}

migrateSchemaIfNeeded();

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, stored) {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function daysAgoISO(days) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
}

function seedDemoData() {
  const existing = db
    .prepare("SELECT id FROM users WHERE id = 'usr_demo_001' OR email IN ('demo', 'demo@etch.app')")
    .get();
  if (existing) return;

  const now = new Date().toISOString();
  const demoId = 'usr_demo_001';
  const communityId1 = 'usr_comm_001';
  const communityId2 = 'usr_comm_002';

  const insertUser = db.prepare(
    'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
  );
  insertUser.run(demoId, 'Aarav', 'demo', hashPassword('etchdemo123'), now);
  insertUser.run(
    communityId1,
    'Maya Lin',
    'maya',
    hashPassword(crypto.randomBytes(16).toString('hex')),
    now
  );
  insertUser.run(
    communityId2,
    'Daniel K.',
    'daniel',
    hashPassword(crypto.randomBytes(16).toString('hex')),
    now
  );

  const insertEntry = db.prepare(`
    INSERT INTO entries (id, user_id, statement, category, is_pinned, is_public, author_alias, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertIncident = db.prepare(`
    INSERT INTO incidents (id, entry_id, title, story, emotion, happened_on, is_origin, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const demoEntries = [
    {
      id: 'ent_demo_1',
      statement: 'Be good at what you do.',
      category: 'principle',
      is_pinned: 1,
      is_public: 1,
      author_alias: 'Aarav',
      incidents: [
        {
          id: 'inc_demo_1a',
          title: 'The afternoon nobody had to double-check my work',
          story:
            'Sounds generic on paper, until a messy production incident hit at 4 PM and everyone in the room went quiet waiting for the one engineer who actually knew the internals cold. Competence creates a calm room. You stop needing to play politics when your craft speaks before you do.',
          happened_on: daysAgoISO(42),
          is_origin: 1,
        },
        {
          id: 'inc_demo_1b',
          title: 'Rushed a side-project demo and felt hollow',
          story:
            'Shipped something half-baked just to look fast. People politely nodded, and I immediately hated the feeling. Speed without real care costs more confidence than it saves.',
          happened_on: daysAgoISO(9),
          is_origin: 0,
        },
      ],
    },
    {
      id: 'ent_demo_2',
      statement: 'Never send a sharp reply when you are tired or hungry.',
      category: 'boundary',
      is_pinned: 1,
      is_public: 0,
      author_alias: null,
      incidents: [
        {
          id: 'inc_demo_2a',
          title: 'The 11:40 PM message I wished I could unsend',
          story:
            'Replied defensively to a teammate’s comment after skipping dinner and debugging for six hours. Re-read it the next morning over coffee — they were genuinely trying to help, and my tone made a 2-minute fix feel like a conflict. Sleep on anything that makes your chest tighten.',
          happened_on: daysAgoISO(27),
          is_origin: 1,
        },
      ],
    },
    {
      id: 'ent_demo_3',
      statement: 'Take a 15-minute walk without headphones before opening social apps.',
      category: 'habit',
      is_pinned: 1,
      is_public: 1,
      author_alias: 'Aarav',
      incidents: [
        {
          id: 'inc_demo_3a',
          title: 'Solved a week-long block two streets from home',
          story:
            'Forgot my headphones on a Tuesday morning walk. Within ten minutes of actual silence, my brain untangled a problem I had been staring at all week. Input crowds out your own thoughts if you never leave empty air.',
          happened_on: daysAgoISO(19),
          is_origin: 1,
        },
      ],
    },
    {
      id: 'ent_demo_4',
      statement: 'Do not explain yourself twice to someone committed to misunderstanding you.',
      category: 'boundary',
      is_pinned: 1,
      is_public: 0,
      author_alias: null,
      incidents: [
        {
          id: 'inc_demo_4a',
          title: 'Lost a whole Sunday evening arguing over text',
          story:
            'Wrote four long paragraphs trying to clarify an innocent remark, only to realize every sentence was just being mined for the next rebuttal. State your truth once, kindly and clearly, then protect your peace.',
          happened_on: daysAgoISO(61),
          is_origin: 1,
        },
      ],
    },
    {
      id: 'ent_demo_5',
      statement: 'Ask the "obvious" question early in the meeting.',
      category: 'lesson',
      is_pinned: 0,
      is_public: 1,
      author_alias: 'Anonymous',
      incidents: [
        {
          id: 'inc_demo_5a',
          title: 'Three people messaged me "thank you for asking that"',
          story:
            'Swallowed my ego and asked what a core term meant ten minutes into a kickoff. Turns out half the room had been building on two different assumptions. Five seconds of awkwardness saved two weeks of rework.',
          happened_on: daysAgoISO(33),
          is_origin: 1,
        },
      ],
    },
  ];

  for (const e of demoEntries) {
    insertEntry.run(
      e.id,
      demoId,
      e.statement,
      e.category,
      e.is_pinned,
      e.is_public,
      e.author_alias,
      now,
      now
    );
    for (const inc of e.incidents) {
      insertIncident.run(
        inc.id,
        e.id,
        inc.title,
        inc.story,
        null,
        inc.happened_on,
        inc.is_origin,
        now
      );
    }
  }

  const commonsEntries = [
    {
      id: 'ent_comm_1',
      user_id: communityId1,
      statement: 'Keep promises you make to yourself as strictly as promises to a friend.',
      category: 'principle',
      author_alias: 'Maya Lin',
      incident: {
        id: 'inc_comm_1a',
        title: 'Canceled my own 7 AM run four days straight',
        story:
          'I realized I would never bail on a friend waiting at the park four times in a row, yet I casually broke my word to myself every morning. Self-trust erodes quietly through tiny broken deals.',
        happened_on: daysAgoISO(50),
      },
    },
    {
      id: 'ent_comm_2',
      user_id: communityId2,
      statement: 'Never optimize a habit you haven’t survived doing badly for 14 days.',
      category: 'habit',
      author_alias: 'Daniel K.',
      incident: {
        id: 'inc_comm_2a',
        title: 'Spent $240 on gear before my second workout',
        story:
          'Bought running shoes, a hydration vest, and three apps before proving I would even lace up on a rainy Tuesday. Now I earn upgrades by showing up imperfectly first.',
        happened_on: daysAgoISO(74),
      },
    },
    {
      id: 'ent_comm_3',
      user_id: communityId1,
      statement: 'Don’t stay in a room just because you already paid the entry price.',
      category: 'boundary',
      author_alias: 'Anonymous',
      incident: {
        id: 'inc_comm_3a',
        title: 'Left a terrible conference halfway through day one',
        story:
          'Sat through two draining talks because the ticket wasn’t cheap. Walked out, spent the afternoon at a sunlit café reading a book I loved, and got ten times more out of the trip. Sunk cost is already gone.',
        happened_on: daysAgoISO(29),
      },
    },
  ];

  for (const c of commonsEntries) {
    insertEntry.run(
      c.id,
      c.user_id,
      c.statement,
      c.category,
      0,
      1,
      c.author_alias,
      now,
      now
    );
    insertIncident.run(
      c.incident.id,
      c.id,
      c.incident.title,
      c.incident.story,
      null,
      c.incident.happened_on,
      1,
      now
    );
  }
}

seedDemoData();
