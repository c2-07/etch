import crypto from 'node:crypto';
import { db, hashPassword, verifyPassword } from './db.js';
import { createSession, deleteSession, getUserFromSession } from './auth.js';
import {
  generateOtpCode,
  hashOtpCode,
  hashSessionToken,
  normalizeEmail,
  verifyOtpCode,
} from './crypto.js';
import { sendOtpEmail } from './mailer.js';

const OTP_TTL_MS = 10 * 60 * 1000;
const OTP_COOLDOWN_MS = 30 * 1000;
const MAX_OTP_ATTEMPTS = 5;
const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;

function defaultNameFromEmail(email) {
  const local = normalizeEmail(email).split('@')[0] || 'Etch User';
  return local.slice(0, 48);
}

function toPublicSqliteUser(row) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    has_password: Boolean(row.password_hash),
    is_guest: row.email.endsWith('@local.etch'),
    created_at: row.created_at,
  };
}

function attachIncidents(entries) {
  if (!entries.length) return [];
  const stmt = db.prepare(
    'SELECT * FROM incidents WHERE entry_id = ? ORDER BY is_origin DESC, created_at ASC'
  );
  return entries.map((e) => ({
    ...e,
    category: e.category || null,
    is_pinned: Boolean(e.is_pinned),
    is_public: Boolean(e.is_public),
    incidents: stmt.all(e.id).map((inc) => ({
      ...inc,
      is_origin: Boolean(inc.is_origin),
    })),
  }));
}

function getUserStatsSync(userId) {
  const totalEntries = Number(
    db.prepare('SELECT COUNT(*) as c FROM entries WHERE user_id = ?').get(userId)?.c || 0
  );
  const pinnedCount = Number(
    db
      .prepare('SELECT COUNT(*) as c FROM entries WHERE user_id = ? AND is_pinned = 1')
      .get(userId)?.c || 0
  );
  const totalIncidents = Number(
    db
      .prepare(
        `SELECT COUNT(*) as c FROM incidents i
         JOIN entries e ON e.id = i.entry_id
         WHERE e.user_id = ?`
      )
      .get(userId)?.c || 0
  );

  return { totalEntries, pinnedCount, totalIncidents };
}

function seedStarterEntriesSync(userId) {
  const now = new Date();
  const t1 = now.toISOString();
  const t2 = new Date(now.getTime() - 1000).toISOString();
  const starter1 = `ent_${crypto.randomUUID().slice(0, 12)}`;
  const starter2 = `ent_${crypto.randomUUID().slice(0, 12)}`;

  db.prepare(
    `INSERT INTO entries (id, user_id, statement, category, is_pinned, is_public, created_at, updated_at)
     VALUES (?, ?, ?, NULL, 1, 0, ?, ?)`
  ).run(starter1, userId, 'Be good at what you do.', t1, t1);

  db.prepare(
    `INSERT INTO incidents (id, entry_id, title, story, emotion, happened_on, is_origin, created_at)
     VALUES (?, ?, ?, ?, NULL, ?, 1, ?)`
  ).run(
    `inc_${crypto.randomUUID().slice(0, 12)}`,
    starter1,
    '',
    'Generic advice only sticks once you attach the exact moment in your own life that proved it true. Edit this card or add your own thoughts anytime.',
    t1,
    t1
  );

  db.prepare(
    `INSERT INTO entries (id, user_id, statement, category, is_pinned, is_public, created_at, updated_at)
     VALUES (?, ?, ?, NULL, 1, 0, ?, ?)`
  ).run(starter2, userId, 'Never send a sharp reply when you are tired or hungry.', t2, t2);

  db.prepare(
    `INSERT INTO incidents (id, entry_id, title, story, emotion, happened_on, is_origin, created_at)
     VALUES (?, ?, ?, ?, NULL, ?, 1, ?)`
  ).run(
    `inc_${crypto.randomUUID().slice(0, 12)}`,
    starter2,
    '',
    'Sleep on anything that makes your chest tighten — it almost always reads differently over morning coffee.',
    t2,
    t2
  );
}

export const sqliteStore = {
  kind: 'sqlite',

  async getUserBySessionToken(token) {
    return getUserFromSession(token);
  },

  async deleteSessionToken(token) {
    deleteSession(token);
  },

  async requestOtp({ email, purpose }) {
    const normalized = normalizeEmail(email);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    const latest = db
      .prepare(
        `SELECT created_at FROM otps
         WHERE email = ? AND purpose = ?
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(normalized, purpose);

    if (latest && now - new Date(latest.created_at).getTime() < OTP_COOLDOWN_MS) {
      const waitSec = Math.max(
        1,
        Math.ceil((OTP_COOLDOWN_MS - (now - new Date(latest.created_at).getTime())) / 1000)
      );
      const err = new Error(`Please wait ${waitSec}s before requesting another code.`);
      err.status = 429;
      throw err;
    }

    const existingUser = db
      .prepare('SELECT id, password_hash FROM users WHERE email = ?')
      .get(normalized);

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

    db.prepare(
      `UPDATE otps SET consumed_at = ? WHERE email = ? AND purpose = ? AND consumed_at IS NULL`
    ).run(nowIso, normalized, purpose);

    db.prepare(
      `INSERT INTO otps (id, email, purpose, code_hash, attempts, expires_at, created_at)
       VALUES (?, ?, ?, ?, 0, ?, ?)`
    ).run(otpId, normalized, purpose, codeHash, expiresIso, nowIso);

    try {
      await sendOtpEmail({ to: normalized, code, purpose });
    } catch (err) {
      db.prepare('DELETE FROM otps WHERE id = ?').run(otpId);
      throw err;
    }

    return { ok: true, expiresInSeconds: Math.floor(OTP_TTL_MS / 1000) };
  },

  async verifyOtp({ email, code, purpose }) {
    const normalized = normalizeEmail(email);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    const otpRow = db
      .prepare(
        `SELECT * FROM otps
         WHERE email = ? AND purpose = ? AND consumed_at IS NULL
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(normalized, purpose);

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
      db.prepare('UPDATE otps SET attempts = ? WHERE id = ?').run(nextAttempts, otpRow.id);
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - nextAttempts);
      const err = new Error(
        remaining > 0
          ? `Invalid verification code. ${remaining} attempt${remaining === 1 ? '' : 's'} left.`
          : 'Too many incorrect attempts. Please request a new code.'
      );
      err.status = remaining > 0 ? 400 : 429;
      throw err;
    }

    db.prepare('UPDATE otps SET consumed_at = ? WHERE id = ?').run(nowIso, otpRow.id);

    if (purpose === 'signup') {
      let userRow = db.prepare('SELECT * FROM users WHERE email = ?').get(normalized);
      if (!userRow) {
        const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
        const name = defaultNameFromEmail(normalized);
        db.prepare(
          'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
        ).run(id, name, normalized, '', nowIso);
        seedStarterEntriesSync(id);
        userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
      }

      const session = createSession(userRow.id);
      return {
        user: toPublicSqliteUser(userRow),
        stats: getUserStatsSync(userRow.id),
        session,
        needsPassword: !userRow.password_hash,
      };
    }

    const userRow = db.prepare('SELECT id FROM users WHERE email = ?').get(normalized);
    if (!userRow) {
      const err = new Error('Account not found.');
      err.status = 404;
      throw err;
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = hashSessionToken(resetToken);
    const expiresIso = new Date(now + RESET_TOKEN_TTL_MS).toISOString();
    db.prepare(
      `INSERT INTO reset_tokens (token_hash, user_id, expires_at, created_at)
       VALUES (?, ?, ?, ?)`
    ).run(tokenHash, userRow.id, expiresIso, nowIso);

    return { ok: true, resetToken };
  },

  async loginUser({ email, password }) {
    const normalized = normalizeEmail(email);
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(normalized);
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

    const session = createSession(row.id);
    return {
      user: toPublicSqliteUser(row),
      stats: getUserStatsSync(row.id),
      session,
    };
  },

  async getUserStats(userId) {
    return getUserStatsSync(userId);
  },

  async setInitialPassword(userId, { password, name }) {
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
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

    const nextName =
      typeof name === 'string' && name.trim().length >= 2 ? name.trim().slice(0, 64) : row.name;

    db.prepare('UPDATE users SET password_hash = ?, name = ? WHERE id = ?').run(
      hashPassword(password),
      nextName,
      userId
    );

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
    return {
      user: toPublicSqliteUser(updated),
      stats: getUserStatsSync(userId),
    };
  },

  async resetPasswordWithToken({ email, resetToken, newPassword }) {
    const normalized = normalizeEmail(email);
    const tokenHash = hashSessionToken(resetToken);
    const now = Date.now();
    const nowIso = new Date(now).toISOString();

    const tokenRow = db
      .prepare(
        `SELECT rt.*, u.email
         FROM reset_tokens rt
         JOIN users u ON u.id = rt.user_id
         WHERE rt.token_hash = ?`
      )
      .get(tokenHash);

    if (
      !tokenRow ||
      tokenRow.consumed_at ||
      new Date(tokenRow.expires_at).getTime() < now ||
      normalizeEmail(tokenRow.email) !== normalized
    ) {
      const err = new Error('This password reset session has expired. Please verify a new code.');
      err.status = 400;
      throw err;
    }

    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(newPassword),
      tokenRow.user_id
    );
    db.prepare(
      'UPDATE reset_tokens SET consumed_at = ? WHERE user_id = ? AND consumed_at IS NULL'
    ).run(nowIso, tokenRow.user_id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(tokenRow.user_id);

    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(tokenRow.user_id);
    const session = createSession(userRow.id);
    return {
      user: toPublicSqliteUser(userRow),
      stats: getUserStatsSync(userRow.id),
      session,
    };
  },

  async listEntries(userId) {
    const rows = db
      .prepare(
        `SELECT * FROM entries
         WHERE user_id = ?
         ORDER BY is_pinned DESC, created_at DESC`
      )
      .all(userId);

    return {
      entries: attachIncidents(rows),
      stats: getUserStatsSync(userId),
    };
  },

  async createEntry(userId, { statement, is_pinned, incidentStory, incidentTitle }) {
    const entryId = `ent_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    const isPinned = is_pinned !== undefined ? (is_pinned ? 1 : 0) : 1;

    db.prepare(
      `INSERT INTO entries (id, user_id, statement, category, is_pinned, is_public, author_alias, created_at, updated_at)
       VALUES (?, ?, ?, NULL, ?, 0, NULL, ?, ?)`
    ).run(entryId, userId, statement, isPinned, now, now);

    if (incidentStory && incidentStory.length > 0) {
      db.prepare(
        `INSERT INTO incidents (id, entry_id, title, story, emotion, happened_on, is_origin, created_at)
         VALUES (?, ?, ?, ?, NULL, ?, 1, ?)`
      ).run(
        `inc_${crypto.randomUUID().slice(0, 12)}`,
        entryId,
        incidentTitle || '',
        incidentStory,
        now,
        now
      );
    }

    const created = db.prepare('SELECT * FROM entries WHERE id = ?').get(entryId);
    return {
      entry: attachIncidents([created])[0],
      stats: getUserStatsSync(userId),
    };
  },

  async updateEntry(userId, entryId, { statement, is_pinned }) {
    const existing = db
      .prepare('SELECT * FROM entries WHERE id = ? AND user_id = ?')
      .get(entryId, userId);
    if (!existing) {
      const err = new Error('Entry not found.');
      err.status = 404;
      throw err;
    }

    const nextStatement = statement !== undefined ? statement : existing.statement;
    const nextPinned = is_pinned !== undefined ? (is_pinned ? 1 : 0) : existing.is_pinned;
    const now = new Date().toISOString();

    db.prepare(
      `UPDATE entries
       SET statement = ?, is_pinned = ?, updated_at = ?
       WHERE id = ? AND user_id = ?`
    ).run(nextStatement, nextPinned, now, existing.id, userId);

    const updated = db.prepare('SELECT * FROM entries WHERE id = ?').get(existing.id);
    return {
      entry: attachIncidents([updated])[0],
      stats: getUserStatsSync(userId),
    };
  },

  async deleteEntry(userId, entryId) {
    const result = db
      .prepare('DELETE FROM entries WHERE id = ? AND user_id = ?')
      .run(entryId, userId);
    if (result.changes === 0) {
      const err = new Error('Entry not found.');
      err.status = 404;
      throw err;
    }
    return { ok: true, stats: getUserStatsSync(userId) };
  },

  async addIncident(userId, entryId, { title, story }) {
    const existing = db
      .prepare('SELECT * FROM entries WHERE id = ? AND user_id = ?')
      .get(entryId, userId);
    if (!existing) {
      const err = new Error('Entry not found.');
      err.status = 404;
      throw err;
    }

    const hasAny = db
      .prepare('SELECT COUNT(*) as c FROM incidents WHERE entry_id = ?')
      .get(existing.id)?.c;
    const now = new Date().toISOString();

    db.prepare(
      `INSERT INTO incidents (id, entry_id, title, story, emotion, happened_on, is_origin, created_at)
       VALUES (?, ?, ?, ?, NULL, ?, ?, ?)`
    ).run(
      `inc_${crypto.randomUUID().slice(0, 12)}`,
      existing.id,
      title || '',
      story,
      now,
      hasAny ? 0 : 1,
      now
    );

    db.prepare('UPDATE entries SET updated_at = ? WHERE id = ?').run(now, existing.id);
    const updated = db.prepare('SELECT * FROM entries WHERE id = ?').get(existing.id);
    return {
      entry: attachIncidents([updated])[0],
      stats: getUserStatsSync(userId),
    };
  },

  async deleteIncident(userId, incidentId) {
    const inc = db
      .prepare(
        `SELECT i.id, i.entry_id FROM incidents i
         JOIN entries e ON e.id = i.entry_id
         WHERE i.id = ? AND e.user_id = ?`
      )
      .get(incidentId, userId);
    if (!inc) {
      const err = new Error('Incident not found.');
      err.status = 404;
      throw err;
    }

    db.prepare('DELETE FROM incidents WHERE id = ?').run(inc.id);
    const updated = db.prepare('SELECT * FROM entries WHERE id = ?').get(inc.entry_id);
    return {
      entry: attachIncidents([updated])[0],
      stats: getUserStatsSync(userId),
    };
  },
};
