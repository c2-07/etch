import { neon } from '@neondatabase/serverless';
import crypto from 'node:crypto';
import {
  decryptField,
  encryptField,
  generateOtpCode,
  hashEmailLookup,
  hashOtpCode,
  hashPassword,
  hashSessionToken,
  normalizeEmail,
  verifyOtpCode,
  verifyPassword,
} from './crypto.js';
import { sendOtpEmail } from './mailer.js';

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_COOLDOWN_MS = 30 * 1000; // 30 seconds
const MAX_OTP_ATTEMPTS = 5;
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // 15 minutes

function defaultNameFromEmail(email) {
  const local = normalizeEmail(email).split('@')[0] || 'Etch User';
  return local.slice(0, 48);
}

function hydrateUser(row) {
  return {
    id: row.id,
    name: decryptField(row.name_enc, row.id),
    email: decryptField(row.email_enc, row.id),
    has_password: Boolean(row.password_hash),
    is_guest: false,
    created_at: toIso(row.created_at),
  };
}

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
      await sql`
        CREATE TABLE IF NOT EXISTS etch_otps (
          id TEXT PRIMARY KEY,
          email_hash TEXT NOT NULL,
          purpose TEXT NOT NULL CHECK(purpose IN ('signup', 'reset')),
          code_hash TEXT NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0,
          expires_at TIMESTAMPTZ NOT NULL,
          consumed_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`
        CREATE TABLE IF NOT EXISTS etch_reset_tokens (
          token_hash TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES etch_users(id) ON DELETE CASCADE,
          expires_at TIMESTAMPTZ NOT NULL,
          consumed_at TIMESTAMPTZ,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `;
      await sql`CREATE INDEX IF NOT EXISTS idx_etch_sessions_user ON etch_sessions(user_id)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_etch_entries_user ON etch_entries(user_id, is_pinned DESC, created_at DESC)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_etch_incidents_entry ON etch_incidents(entry_id)`;
      await sql`CREATE INDEX IF NOT EXISTS idx_etch_otps_lookup ON etch_otps(email_hash, purpose, created_at DESC)`;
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
      SELECT u.id, u.name_enc, u.email_enc, u.password_hash, u.created_at, s.expires_at
      FROM etch_sessions s
      JOIN etch_users u ON u.id = s.user_id
      WHERE s.token_hash = ${tokenHash}
    `;

    if (!row) return null;
    if (new Date(row.expires_at).getTime() < Date.now()) {
      await sql`DELETE FROM etch_sessions WHERE token_hash = ${tokenHash}`;
      return null;
    }

    return hydrateUser(row);
  },

  async deleteSessionToken(token) {
    if (!token) return;
    await ensureSchema();
    const sql = getSql();
    await sql`DELETE FROM etch_sessions WHERE token_hash = ${hashSessionToken(token)}`;
  },

  async requestOtp({ email, purpose }) {
    await ensureSchema();
    const sql = getSql();
    const normalized = normalizeEmail(email);
    const emailHash = hashEmailLookup(normalized);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    const [latest] = await sql`
      SELECT created_at FROM etch_otps
      WHERE email_hash = ${emailHash} AND purpose = ${purpose}
      ORDER BY created_at DESC LIMIT 1
    `;

    if (latest && now - new Date(latest.created_at).getTime() < OTP_COOLDOWN_MS) {
      const waitSec = Math.max(
        1,
        Math.ceil((OTP_COOLDOWN_MS - (now - new Date(latest.created_at).getTime())) / 1000)
      );
      const err = new Error(`Please wait ${waitSec}s before requesting another code.`);
      err.status = 429;
      throw err;
    }

    const [existingUser] = await sql`
      SELECT id, password_hash FROM etch_users WHERE email_hash = ${emailHash}
    `;

    if (purpose === 'signup' && existingUser && existingUser.password_hash) {
      const err = new Error(
        'An account with this email already exists. Please sign in or reset your password.'
      );
      err.status = 409;
      throw err;
    }

    if (purpose === 'reset' && !existingUser) {
      return { ok: true, expiresInSeconds: Math.floor(OTP_TTL_MS / 1000) };
    }

    const code = generateOtpCode();
    const otpId = `otp_${crypto.randomUUID().slice(0, 12)}`;
    const expiresIso = new Date(now + OTP_TTL_MS).toISOString();
    const codeHash = hashOtpCode(normalized, purpose, code);

    await sql`
      UPDATE etch_otps
      SET consumed_at = ${nowIso}
      WHERE email_hash = ${emailHash} AND purpose = ${purpose} AND consumed_at IS NULL
    `;

    await sql`
      INSERT INTO etch_otps (id, email_hash, purpose, code_hash, attempts, expires_at, created_at)
      VALUES (${otpId}, ${emailHash}, ${purpose}, ${codeHash}, 0, ${expiresIso}, ${nowIso})
    `;

    try {
      await sendOtpEmail({ to: normalized, code, purpose });
    } catch (err) {
      await sql`DELETE FROM etch_otps WHERE id = ${otpId}`;
      throw err;
    }

    return { ok: true, expiresInSeconds: Math.floor(OTP_TTL_MS / 1000) };
  },

  async verifyOtp({ email, code, purpose }) {
    await ensureSchema();
    const sql = getSql();
    const normalized = normalizeEmail(email);
    const emailHash = hashEmailLookup(normalized);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    const [otpRow] = await sql`
      SELECT * FROM etch_otps
      WHERE email_hash = ${emailHash} AND purpose = ${purpose} AND consumed_at IS NULL
      ORDER BY created_at DESC LIMIT 1
    `;

    if (!otpRow || new Date(otpRow.expires_at).getTime() < now) {
      const err = new Error('This verification code has expired. Please request a new one.');
      err.status = 400;
      throw err;
    }

    if (Number(otpRow.attempts) >= MAX_OTP_ATTEMPTS) {
      const err = new Error('Too many incorrect attempts. Please request a new code.');
      err.status = 429;
      throw err;
    }

    if (!verifyOtpCode(normalized, purpose, code, otpRow.code_hash)) {
      const nextAttempts = Number(otpRow.attempts) + 1;
      await sql`UPDATE etch_otps SET attempts = ${nextAttempts} WHERE id = ${otpRow.id}`;
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts);
      const err = new Error(
        remaining > 0
          ? `Invalid verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`
          : 'Too many incorrect attempts. Please request a new code.'
      );
      err.status = remaining > 0 ? 400 : 429;
      throw err;
    }

    await sql`UPDATE etch_otps SET consumed_at = ${nowIso} WHERE id = ${otpRow.id}`;

    if (purpose === 'signup') {
      let [userRow] = await sql`
        SELECT * FROM etch_users WHERE email_hash = ${emailHash}
      `;
      if (!userRow) {
        const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
        const name = defaultNameFromEmail(normalized);
        await sql`
          INSERT INTO etch_users (id, email_hash, email_enc, name_enc, password_hash, created_at)
          VALUES (
            ${id},
            ${emailHash},
            ${encryptField(normalized, id)},
            ${encryptField(name, id)},
            '',
            ${nowIso}
          )
        `;
        await seedStarterEntries(id);
        [userRow] = await sql`SELECT * FROM etch_users WHERE id = ${id}`;
      }

      const session = await createSession(userRow.id);
      const stats = await getUserStats(userRow.id);
      return {
        user: hydrateUser(userRow),
        stats,
        session,
        needsPassword: !userRow.password_hash,
      };
    }

    const [userRow] = await sql`
      SELECT id FROM etch_users WHERE email_hash = ${emailHash}
    `;
    if (!userRow) {
      const err = new Error('Account not found.');
      err.status = 404;
      throw err;
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(resetToken);
    const expiresIso = new Date(now + RESET_TOKEN_TTL_MS).toISOString();
    await sql`
      INSERT INTO etch_reset_tokens (token_hash, user_id, expires_at, created_at)
      VALUES (${tokenHash}, ${userRow.id}, ${expiresIso}, ${nowIso})
    `;

    return { ok: true, resetToken };
  },

  async loginUser({ email, password }) {
    await ensureSchema();
    const sql = getSql();
    const normalized = normalizeEmail(email);
    const emailHash = hashEmailLookup(normalized);

    const [row] = await sql`
      SELECT * FROM etch_users WHERE email_hash = ${emailHash}
    `;
    if (!row) {
      const err = new Error('Invalid email or password.');
      err.status = 401;
      throw err;
    }
    if (!row.password_hash) {
      const err = new Error(
        'No password set yet. Verify your email with a 6-digit code to set your password.'
      );
      err.status = 409;
      err.code = 'PASSWORD_NOT_SET';
      throw err;
    }
    if (!verifyPassword(password, row.password_hash)) {
      const err = new Error('Invalid email or password.');
      err.status = 401;
      throw err;
    }

    const session = await createSession(row.id);
    const stats = await getUserStats(row.id);

    return {
      user: hydrateUser(row),
      stats,
      session,
    };
  },

  getUserStats,

  async setInitialPassword(userId, { password, name }) {
    await ensureSchema();
    const sql = getSql();

    const [row] = await sql`SELECT * FROM etch_users WHERE id = ${userId}`;
    if (!row) {
      const err = new Error('Account not found.');
      err.status = 404;
      throw err;
    }
    if (row.password_hash) {
      const err = new Error(
        'Password is already set. Use password reset with a verification code to change it.'
      );
      err.status = 400;
      throw err;
    }

    const nextNameEnc =
      typeof name === 'string' && name.trim().length >= 2
        ? encryptField(name.trim().slice(0, 64), userId)
        : row.name_enc;

    await sql`
      UPDATE etch_users
      SET password_hash = ${hashPassword(password)}, name_enc = ${nextNameEnc}
      WHERE id = ${userId}
    `;

    const [updated] = await sql`SELECT * FROM etch_users WHERE id = ${userId}`;
    const stats = await getUserStats(userId);
    return {
      user: hydrateUser(updated),
      stats,
    };
  },

  async resetPasswordWithToken({ email, resetToken, newPassword }) {
    await ensureSchema();
    const sql = getSql();
    const normalized = normalizeEmail(email);
    const tokenHash = hashSessionToken(resetToken);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    const [tokenRow] = await sql`
      SELECT rt.*, u.email_enc
      FROM etch_reset_tokens rt
      JOIN etch_users u ON u.id = rt.user_id
      WHERE rt.token_hash = ${tokenHash}
    `;

    if (
      !tokenRow ||
      tokenRow.consumed_at ||
      new Date(tokenRow.expires_at).getTime() < now ||
      normalizeEmail(decryptField(tokenRow.email_enc, tokenRow.user_id)) !== normalized
    ) {
      const err = new Error('This password reset session has expired. Please verify a new code.');
      err.status = 400;
      throw err;
    }

    await sql`
      UPDATE etch_users SET password_hash = ${hashPassword(newPassword)}
      WHERE id = ${tokenRow.user_id}
    `;
    await sql`
      UPDATE etch_reset_tokens SET consumed_at = ${nowIso}
      WHERE user_id = ${tokenRow.user_id} AND consumed_at IS NULL
    `;
    await sql`DELETE FROM etch_sessions WHERE user_id = ${tokenRow.user_id}`;

    const [userRow] = await sql`SELECT * FROM etch_users WHERE id = ${tokenRow.user_id}`;
    const session = await createSession(userRow.id);
    const stats = await getUserStats(userRow.id);
    return {
      user: hydrateUser(userRow),
      stats,
      session,
    };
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
