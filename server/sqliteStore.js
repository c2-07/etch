import crypto from 'node:crypto';
import { db, hashPassword, verifyPassword } from './db.js';
import { createSession, deleteSession, getUserFromSession } from './auth.js';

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

  async registerUser({ name, username, password }) {
    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(username);
    if (existing) {
      const err = new Error('This username is already taken.');
      err.status = 409;
      throw err;
    }

    const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(id, name, username, hashPassword(password), now);

    seedStarterEntriesSync(id);
    const session = createSession(id);

    return {
      user: { id, name, username, is_guest: false, created_at: now },
      stats: getUserStatsSync(id),
      session,
    };
  },

  async loginUser({ username, password }) {
    const row = db.prepare('SELECT * FROM users WHERE email = ?').get(username);
    if (!row || !verifyPassword(password, row.password_hash)) {
      const err = new Error('Invalid username or password.');
      err.status = 401;
      throw err;
    }

    const session = createSession(row.id);
    return {
      user: {
        id: row.id,
        name: row.name,
        username: row.email,
        is_guest: false,
        created_at: row.created_at,
      },
      stats: getUserStatsSync(row.id),
      session,
    };
  },

  async getUserStats(userId) {
    return getUserStatsSync(userId);
  },

  async updatePassword(userId, { currentPassword, newPassword, currentSessionToken }) {
    const row = db.prepare('SELECT id, password_hash FROM users WHERE id = ?').get(userId);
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

    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashPassword(newPassword),
      userId
    );

    if (currentSessionToken) {
      db.prepare('DELETE FROM sessions WHERE user_id = ? AND token <> ?').run(
        userId,
        currentSessionToken
      );
    }

    return { ok: true };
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
