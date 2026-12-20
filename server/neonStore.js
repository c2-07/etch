import { neon } from '@neondatabase/serverless';
import crypto from 'node:crypto';
import {
  decryptField,
  encryptField,
  hashPassword,
  hashSessionToken,
  hashUsernameLookup,
  verifyPassword,
} from './crypto.js';
import { MAX_USERNAME_LENGTH, isEmailLike, resolveUniqueUsername } from './username.js';

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days

let sqlClient = null;
let schemaReadyPromise = null;

function getDatabaseUrl() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
}

function getSql() {
  if (!sqlClient) {
    const url = getDatabaseUrl();
    if (!url) {
      throw new Error('DATABASE_URL is not configured for Neon Postgres.');
    }
    sqlClient = neon(url);
  }
  return sqlClient;
}

async function migrateEmailsToUsernames(sql) {
  const rows = await sql`
    SELECT id, email_hash, email_enc, name_enc
    FROM etch_users
    ORDER BY created_at ASC, id ASC
  `;
  if (!rows.length) return;

  const decoded = [];
  const takenHashes = new Set();
  const takenUsernames = new Set();

  for (const row of rows) {
    let identifier;
    let name;
    try {
      identifier = decryptField(row.email_enc, row.id);
      name = decryptField(row.name_enc, row.id);
    } catch (err) {
      console.error(`[Etch Migration] Could not decrypt user ${row.id}:`, err);
      takenHashes.add(row.email_hash);
      continue;
    }

    const normalized = String(identifier || '').trim().toLowerCase();
    decoded.push({ row, identifier: normalized, name });

    if (!isEmailLike(normalized)) {
      takenUsernames.add(normalized);
      takenHashes.add(row.email_hash);
    }
  }

  for (const item of decoded) {
    if (!isEmailLike(item.identifier)) continue;

    let nextUsername = resolveUniqueUsername(item.identifier, takenUsernames);
    let nextHash = hashUsernameLookup(nextUsername);

    let suffixIdx = 2;
    const base = nextUsername;
    while (takenHashes.has(nextHash)) {
      const suffix = `_${suffixIdx}`;
      nextUsername = `${base.slice(0, MAX_USERNAME_LENGTH - suffix.length)}${suffix}`;
      nextHash = hashUsernameLookup(nextUsername);
      suffixIdx += 1;
    }

    const nextEmailEnc = encryptField(nextUsername, item.row.id);
    const shouldUpdateName =
      String(item.name || '').trim().toLowerCase() === item.identifier;
    const nextNameEnc = shouldUpdateName
      ? encryptField(nextUsername, item.row.id)
      : item.row.name_enc;

    try {
      await sql`
        UPDATE etch_users
        SET email_hash = ${nextHash}, email_enc = ${nextEmailEnc}, name_enc = ${nextNameEnc}
        WHERE id = ${item.row.id} AND email_hash = ${item.row.email_hash}
      `;
      takenUsernames.add(nextUsername);
      takenHashes.add(nextHash);
    } catch (err) {
      if (err?.code === '23505') {
        console.warn(`[Etch Migration] Concurrent username migration conflict for ${item.row.id}`);
        continue;
      }
      throw err;
    }
  }
}

async function ensureSchema() {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const sql = getSql();
      await sql`
        CREATE TABLE IF NOT EXISTS etch_users (
          id TEXT PRIMARY KEY,
          email_hash TEXT NOT NULL UNIQUE,
          email_enc TEXT NOT NULL,
          name_enc TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS etch_sessions (
          token_hash TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES etch_users(id) ON DELETE CASCADE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          expires_at TIMESTAMPTZ NOT NULL
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS etch_entries (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES etch_users(id) ON DELETE CASCADE,
          statement_enc TEXT NOT NULL,
          is_pinned BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS etch_incidents (
          id TEXT PRIMARY KEY,
          entry_id TEXT NOT NULL REFERENCES etch_entries(id) ON DELETE CASCADE,
          title_enc TEXT NOT NULL DEFAULT '',
          story_enc TEXT NOT NULL,
          happened_on TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          is_origin BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_etch_sessions_user ON etch_sessions(user_id)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_etch_entries_user ON etch_entries(user_id, is_pinned DESC, created_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_etch_incidents_entry ON etch_incidents(entry_id)`;
      await migrateEmailsToUsernames(sql);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

function toIso(val) {
  return val instanceof Date ? val.toISOString() : String(val);
}

function hydrateIncident(row, userId) {
  return {
    id: row.id,
    entry_id: row.entry_id,
    title: decryptField(row.title_enc, userId),
    story: decryptField(row.story_enc, userId),
    happened_on: toIso(row.happened_on),
    is_origin: Boolean(row.is_origin),
    created_at: toIso(row.created_at),
  };
}

function hydrateEntry(row, incidents, userId) {
  return {
    id: row.id,
    user_id: row.user_id,
    statement: decryptField(row.statement_enc, userId),
    is_pinned: Boolean(row.is_pinned),
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
    incidents,
  };
}

async function createSession(userId) {
  const sql = getSql();
  const token = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashSessionToken(token);
  const now = new Date();
  const expires = new Date(now.getTime() + SESSION_TTL_MS);

  await sql`
    INSERT INTO etch_sessions (token_hash, user_id, created_at, expires_at)
    VALUES (${tokenHash}, ${userId}, ${now.toISOString()}, ${expires.toISOString()})
  `;

  return { token, expires };
}

async function seedStarterEntries(userId) {
  const sql = getSql();
  const now = new Date();
  const t1 = now.toISOString();
  const t2 = new Date(now.getTime() - 1000).toISOString();
  const ent1 = `ent_${crypto.randomUUID().slice(0, 12)}`;
  const ent2 = `ent_${crypto.randomUUID().slice(0, 12)}`;

  await sql`
    INSERT INTO etch_entries (id, user_id, statement_enc, is_pinned, created_at, updated_at)
    VALUES (
      ${ent1},
      ${userId},
      ${encryptField('Be good at what you do.', userId)},
      TRUE,
      ${t1},
      ${t1}
    )
  `;

  await sql`
    INSERT INTO etch_incidents (id, entry_id, title_enc, story_enc, happened_on, is_origin, created_at)
    VALUES (
      ${`inc_${crypto.randomUUID().slice(0, 12)}`},
      ${ent1},
      '',
      ${encryptField(
        'Generic advice only sticks once you attach the exact moment in your own life that proved it true. Edit this card or add your own thoughts anytime.',
        userId
      )},
      ${t1},
      TRUE,
      ${t1}
    )
  `;

  await sql`
    INSERT INTO etch_entries (id, user_id, statement_enc, is_pinned, created_at, updated_at)
    VALUES (
      ${ent2},
      ${userId},
      ${encryptField('Never send a sharp reply when you are tired or hungry.', userId)},
      TRUE,
      ${t2},
      ${t2}
    )
  `;

  await sql`
    INSERT INTO etch_incidents (id, entry_id, title_enc, story_enc, happened_on, is_origin, created_at)
    VALUES (
      ${`inc_${crypto.randomUUID().slice(0, 12)}`},
      ${ent2},
      '',
      ${encryptField(
        'Sleep on anything that makes your chest tighten — it almost always reads differently over morning coffee.',
        userId
      )},
      ${t2},
      TRUE,
      ${t2}
    )
  `;
}

async function getUserStats(userId) {
  await ensureSchema();
  const sql = getSql();

  const [entryCounts] = await sql`
    SELECT
      COUNT(*)::int AS total_entries,
      COALESCE(SUM(CASE WHEN is_pinned THEN 1 ELSE 0 END), 0)::int AS pinned_count
    FROM etch_entries
    WHERE user_id = ${userId}
  `;

  const [incCounts] = await sql`
    SELECT COUNT(*)::int AS total_incidents
    FROM etch_incidents i
    JOIN etch_entries e ON e.id = i.entry_id
    WHERE e.user_id = ${userId}
  `;

  return {
    totalEntries: Number(entryCounts?.total_entries || 0),
    pinnedCount: Number(entryCounts?.pinned_count || 0),
    totalIncidents: Number(incCounts?.total_incidents || 0),
  };
}

async function getEntryWithIncidents(entryId, userId) {
  const sql = getSql();
  const [entryRow] = await sql`
    SELECT * FROM etch_entries WHERE id = ${entryId} AND user_id = ${userId}
  `;
  if (!entryRow) return null;

  const incRows = await sql`
    SELECT * FROM etch_incidents
    WHERE entry_id = ${entryId}
    ORDER BY is_origin DESC, created_at ASC
  `;

  return hydrateEntry(
    entryRow,
    incRows.map((inc) => hydrateIncident(inc, userId)),
    userId
  );
}

export const neonStore = {
  kind: 'neon',

  async getUserBySessionToken(token) {
    if (!token) return null;
    await ensureSchema();
    const sql = getSql();
    const tokenHash = hashSessionToken(token);

    const [row] = await sql`
      SELECT u.id, u.name_enc, u.email_enc, u.created_at, s.expires_at
      FROM etch_sessions s
      JOIN etch_users u ON u.id = s.user_id
      WHERE s.token_hash = ${tokenHash}
    `;

    if (!row) return null;
    if (new Date(row.expires_at).getTime() < Date.now()) {
      await sql`DELETE FROM etch_sessions WHERE token_hash = ${tokenHash}`;
      return null;
    }

    return {
      id: row.id,
      name: decryptField(row.name_enc, row.id),
      username: decryptField(row.email_enc, row.id),
      is_guest: false,
      created_at: toIso(row.created_at),
    };
  },

  async deleteSessionToken(token) {
    if (!token) return;
    await ensureSchema();
    const sql = getSql();
    await sql`DELETE FROM etch_sessions WHERE token_hash = ${hashSessionToken(token)}`;
  },

  async registerUser({ name, username, password }) {
    await ensureSchema();
    const sql = getSql();
    const usernameHash = hashUsernameLookup(username);

    const [existing] = await sql`
      SELECT id FROM etch_users WHERE email_hash = ${usernameHash}
    `;
    if (existing) {
      const err = new Error('This username is already taken.');
      err.status = 409;
      throw err;
    }

    const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const usernameEnc = encryptField(username, id);
    const nameEnc = encryptField(name, id);
    const passwordHash = hashPassword(password);

    await sql`
      INSERT INTO etch_users (id, email_hash, email_enc, name_enc, password_hash, created_at)
      VALUES (${id}, ${usernameHash}, ${usernameEnc}, ${nameEnc}, ${passwordHash}, ${now})
    `;

    await seedStarterEntries(id);
    const session = await createSession(id);
    const stats = await getUserStats(id);

    return {
      user: { id, name, username, is_guest: false, created_at: now },
      stats,
      session,
    };
  },

  async loginUser({ username, password }) {
    await ensureSchema();
    const sql = getSql();
    const usernameHash = hashUsernameLookup(username);

    const [row] = await sql`
      SELECT * FROM etch_users WHERE email_hash = ${usernameHash}
    `;
    if (!row || !verifyPassword(password, row.password_hash)) {
      const err = new Error('Invalid username or password.');
      err.status = 401;
      throw err;
    }

    const session = await createSession(row.id);
    const stats = await getUserStats(row.id);

    return {
      user: {
        id: row.id,
        name: decryptField(row.name_enc, row.id),
        username: decryptField(row.email_enc, row.id),
        is_guest: false,
        created_at: toIso(row.created_at),
      },
      stats,
      session,
    };
  },

  getUserStats,

  async updatePassword(userId, { currentPassword, newPassword, currentSessionToken }) {
    await ensureSchema();
    const sql = getSql();

    const [row] = await sql`
      SELECT id, password_hash FROM etch_users WHERE id = ${userId}
    `;
    if (!row) {
      const err = new Error('Account not found.');
      err.status = 404;
      throw err;
    }
    if (!verifyPassword(currentPassword, row.password_hash)) {
      const err = new Error('Current password is incorrect.');
      err.status = 401;
      throw err;
    }

    const nextHash = hashPassword(newPassword);
    await sql`
      UPDATE etch_users SET password_hash = ${nextHash} WHERE id = ${userId}
    `;

    if (currentSessionToken) {
      const currentTokenHash = hashSessionToken(currentSessionToken);
      await sql`
        DELETE FROM etch_sessions
        WHERE user_id = ${userId} AND token_hash <> ${currentTokenHash}
      `;
    }

    return { ok: true };
  },

  async listEntries(userId) {
    await ensureSchema();
    const sql = getSql();

    const entryRows = await sql`
      SELECT * FROM etch_entries
      WHERE user_id = ${userId}
      ORDER BY is_pinned DESC, created_at DESC
    `;

    if (entryRows.length === 0) {
      return { entries: [], stats: await getUserStats(userId) };
    }

    const incRows = await sql`
      SELECT i.*
      FROM etch_incidents i
      JOIN etch_entries e ON e.id = i.entry_id
      WHERE e.user_id = ${userId}
      ORDER BY i.is_origin DESC, i.created_at ASC
    `;

    const byEntry = new Map();
    for (const inc of incRows) {
      const list = byEntry.get(inc.entry_id) || [];
      list.push(hydrateIncident(inc, userId));
      byEntry.set(inc.entry_id, list);
    }

    return {
      entries: entryRows.map((row) => hydrateEntry(row, byEntry.get(row.id) || [], userId)),
      stats: await getUserStats(userId),
    };
  },

  async createEntry(userId, { statement, is_pinned, incidentStory, incidentTitle }) {
    await ensureSchema();
    const sql = getSql();

    const entryId = `ent_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const pinned = is_pinned !== undefined ? Boolean(is_pinned) : true;

    await sql`
      INSERT INTO etch_entries (id, user_id, statement_enc, is_pinned, created_at, updated_at)
      VALUES (${entryId}, ${userId}, ${encryptField(statement, userId)}, ${pinned}, ${now}, ${now})
    `;

    if (incidentStory && incidentStory.length > 0) {
      await sql`
        INSERT INTO etch_incidents (id, entry_id, title_enc, story_enc, happened_on, is_origin, created_at)
        VALUES (
          ${`inc_${crypto.randomUUID().slice(0, 12)}`},
          ${entryId},
          ${encryptField(incidentTitle || '', userId)},
          ${encryptField(incidentStory, userId)},
          ${now},
          TRUE,
          ${now}
        )
      `;
    }

    const entry = await getEntryWithIncidents(entryId, userId);
    return { entry, stats: await getUserStats(userId) };
  },

  async updateEntry(userId, entryId, { statement, is_pinned }) {
    await ensureSchema();
    const sql = getSql();

    const [existing] = await sql`
      SELECT * FROM etch_entries WHERE id = ${entryId} AND user_id = ${userId}
    `;
    if (!existing) {
      const err = new Error('Entry not found.');
      err.status = 404;
      throw err;
    }

    const nextStatementEnc =
      statement !== undefined ? encryptField(statement, userId) : existing.statement_enc;
    const nextPinned = is_pinned !== undefined ? Boolean(is_pinned) : Boolean(existing.is_pinned);
    const now = new Date().toISOString();

    await sql`
      UPDATE etch_entries
      SET statement_enc = ${nextStatementEnc}, is_pinned = ${nextPinned}, updated_at = ${now}
      WHERE id = ${entryId} AND user_id = ${userId}
    `;

    const entry = await getEntryWithIncidents(entryId, userId);
    return { entry, stats: await getUserStats(userId) };
  },

  async deleteEntry(userId, entryId) {
    await ensureSchema();
    const sql = getSql();

    const deleted = await sql`
      DELETE FROM etch_entries WHERE id = ${entryId} AND user_id = ${userId} RETURNING id
    `;
    if (deleted.length === 0) {
      const err = new Error('Entry not found.');
      err.status = 404;
      throw err;
    }

    return { ok: true, stats: await getUserStats(userId) };
  },

  async addIncident(userId, entryId, { title, story }) {
    await ensureSchema();
    const sql = getSql();

    const [existing] = await sql`
      SELECT id FROM etch_entries WHERE id = ${entryId} AND user_id = ${userId}
    `;
    if (!existing) {
      const err = new Error('Entry not found.');
      err.status = 404;
      throw err;
    }

    const [countRow] = await sql`
      SELECT COUNT(*)::int AS c FROM etch_incidents WHERE entry_id = ${entryId}
    `;
    const isOrigin = Number(countRow?.c || 0) === 0;
    const now = new Date().toISOString();

    await sql`
      INSERT INTO etch_incidents (id, entry_id, title_enc, story_enc, happened_on, is_origin, created_at)
      VALUES (
        ${`inc_${crypto.randomUUID().slice(0, 12)}`},
        ${entryId},
        ${encryptField(title || '', userId)},
        ${encryptField(story, userId)},
        ${now},
        ${isOrigin},
        ${now}
      )
    `;

    await sql`UPDATE etch_entries SET updated_at = ${now} WHERE id = ${entryId}`;

    const entry = await getEntryWithIncidents(entryId, userId);
    return { entry, stats: await getUserStats(userId) };
  },

  async deleteIncident(userId, incidentId) {
    await ensureSchema();
    const sql = getSql();

    const [inc] = await sql`
      SELECT i.id, i.entry_id
      FROM etch_incidents i
      JOIN etch_entries e ON e.id = i.entry_id
      WHERE i.id = ${incidentId} AND e.user_id = ${userId}
    `;
    if (!inc) {
      const err = new Error('Incident not found.');
      err.status = 404;
      throw err;
    }

    await sql`DELETE FROM etch_incidents WHERE id = ${incidentId}`;
    const entry = await getEntryWithIncidents(inc.entry_id, userId);
    return { entry, stats: await getUserStats(userId) };
  },
};
