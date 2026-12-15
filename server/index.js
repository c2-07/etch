import express from 'express';
import cookieParser from 'cookie-parser';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, hashPassword, verifyPassword } from './db.js';
import {
  SESSION_COOKIE,
  createSession,
  deleteSession,
  getUserFromSession,
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
} from './auth.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3001;

app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

const VALID_CATEGORIES = new Set(['principle', 'habit', 'boundary', 'lesson']);

function sanitizeCategory(val) {
  if (!val) return null;
  return VALID_CATEGORIES.has(val) ? val : null;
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

function getUserStats(userId) {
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

  return {
    totalEntries,
    pinnedCount,
    totalIncidents,
  };
}

// ---------- AUTH ROUTES ----------

app.get('/api/auth/me', (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE];
  const user = getUserFromSession(token);
  if (!user) {
    return res.json({ user: null });
  }
  res.json({ user, stats: getUserStats(user.id) });
});

app.post('/api/auth/register', (req, res) => {
  const name = String(req.body?.name || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  if (name.length < 2) {
    return res.status(400).json({ error: 'Please enter your name (at least 2 characters).' });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Please enter a valid email address.' });
  }
  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters.' });
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();
  db.prepare(
    'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, name, email, hashPassword(password), now);

  // Seed 2 starter pinned etches so first-time users can try both flipping & swiping immediately
  const starter1 = `ent_${crypto.randomUUID().slice(0, 12)}`;
  const starter2 = `ent_${crypto.randomUUID().slice(0, 12)}`;
  db.prepare(
    `INSERT INTO entries (id, user_id, statement, category, is_pinned, is_public, created_at, updated_at)
     VALUES (?, ?, ?, NULL, 1, 0, ?, ?)`
  ).run(starter1, id, 'Be good at what you do.', now, now);

  db.prepare(
    `INSERT INTO incidents (id, entry_id, title, story, emotion, happened_on, is_origin, created_at)
     VALUES (?, ?, ?, ?, NULL, ?, 1, ?)`
  ).run(
    `inc_${crypto.randomUUID().slice(0, 12)}`,
    starter1,
    '',
    'Generic advice only sticks once you attach the exact moment in your own life that proved it true. Edit this card or add your own thoughts anytime.',
    now,
    now
  );

  db.prepare(
    `INSERT INTO entries (id, user_id, statement, category, is_pinned, is_public, created_at, updated_at)
     VALUES (?, ?, ?, NULL, 1, 0, ?, ?)`
  ).run(starter2, id, 'Never send a sharp reply when you are tired or hungry.', now, now);

  db.prepare(
    `INSERT INTO incidents (id, entry_id, title, story, emotion, happened_on, is_origin, created_at)
     VALUES (?, ?, ?, ?, NULL, ?, 1, ?)`
  ).run(
    `inc_${crypto.randomUUID().slice(0, 12)}`,
    starter2,
    '',
    'Sleep on anything that makes your chest tighten — it almost always reads differently over morning coffee.',
    now,
    now
  );

  const { token, expires } = createSession(id);
  setSessionCookie(res, token, expires);

  res.status(201).json({
    user: { id, name, email, created_at: now },
    stats: getUserStats(id),
  });
});

app.post('/api/auth/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!row || !verifyPassword(password, row.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }

  const { token, expires } = createSession(row.id);
  setSessionCookie(res, token, expires);

  res.json({
    user: { id: row.id, name: row.name, email: row.email, created_at: row.created_at },
    stats: getUserStats(row.id),
  });
});

app.post('/api/auth/guest', (req, res) => {
  const name = String(req.body?.name || '').trim();
  if (name.length < 1) {
    return res.status(400).json({ error: 'Please enter your name.' });
  }

  const id = `usr_${crypto.randomUUID().slice(0, 12)}`;
  const email = `guest_${id}@local.etch`;
  const now = new Date().toISOString();

  db.prepare(
    'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
  ).run(id, name, email, hashPassword(crypto.randomBytes(24).toString('hex')), now);

  // Seed 2 starter pinned etches so first-time guests can try both flipping & swiping immediately
  const starter1 = `ent_${crypto.randomUUID().slice(0, 12)}`;
  const starter2 = `ent_${crypto.randomUUID().slice(0, 12)}`;
  db.prepare(
    `INSERT INTO entries (id, user_id, statement, category, is_pinned, is_public, created_at, updated_at)
     VALUES (?, ?, ?, NULL, 1, 0, ?, ?)`
  ).run(starter1, id, 'Be good at what you do.', now, now);

  db.prepare(
    `INSERT INTO incidents (id, entry_id, title, story, emotion, happened_on, is_origin, created_at)
     VALUES (?, ?, ?, ?, NULL, ?, 1, ?)`
  ).run(
    `inc_${crypto.randomUUID().slice(0, 12)}`,
    starter1,
    '',
    'Generic advice only sticks once you attach the exact moment in your own life that proved it true. Click + Add Etch anytime to save your own.',
    now,
    now
  );

  db.prepare(
    `INSERT INTO entries (id, user_id, statement, category, is_pinned, is_public, created_at, updated_at)
     VALUES (?, ?, ?, NULL, 1, 0, ?, ?)`
  ).run(starter2, id, 'Never send a sharp reply when you are tired or hungry.', now, now);

  db.prepare(
    `INSERT INTO incidents (id, entry_id, title, story, emotion, happened_on, is_origin, created_at)
     VALUES (?, ?, ?, ?, NULL, ?, 1, ?)`
  ).run(
    `inc_${crypto.randomUUID().slice(0, 12)}`,
    starter2,
    '',
    'Sleep on anything that makes your chest tighten — it almost always reads differently over morning coffee.',
    now,
    now
  );

  const { token, expires } = createSession(id);
  setSessionCookie(res, token, expires);

  res.status(201).json({
    user: { id, name, email, is_guest: true, created_at: now },
    stats: getUserStats(id),
  });
});

app.post('/api/auth/demo', (_req, res) => {
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get('demo@etch.app');
  if (!row) {
    return res.status(500).json({ error: 'Demo account unavailable.' });
  }
  const { token, expires } = createSession(row.id);
  setSessionCookie(res, token, expires);
  res.json({
    user: { id: row.id, name: row.name, email: row.email, created_at: row.created_at },
    stats: getUserStats(row.id),
  });
});

app.post('/api/auth/logout', (req, res) => {
  deleteSession(req.cookies?.[SESSION_COOKIE]);
  clearSessionCookie(res);
  res.json({ ok: true });
});

// ---------- ENTRIES ROUTES ----------

app.get('/api/entries', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT * FROM entries
       WHERE user_id = ?
       ORDER BY is_pinned DESC, created_at DESC`
    )
    .all(req.user.id);

  res.json({
    entries: attachIncidents(rows),
    stats: getUserStats(req.user.id),
  });
});

app.post('/api/entries', requireAuth, (req, res) => {
  const statement = String(req.body?.statement || '').trim();
  const category = sanitizeCategory(req.body?.category);
  const isPinned = req.body?.is_pinned !== undefined ? (req.body.is_pinned ? 1 : 0) : 1;
  const isPublic = req.body?.is_public ? 1 : 0;
  const anonymous = Boolean(req.body?.anonymous);
  const authorAlias = isPublic ? (anonymous ? 'Anonymous' : req.user.name) : null;

  const incidentStory = String(req.body?.incident?.story || req.body?.incident || '').trim();
  const incidentTitle = String(req.body?.incident?.title || '').trim();

  if (statement.length < 2) {
    return res.status(400).json({ error: 'Write what you want to remember.' });
  }

  const entryId = `ent_${crypto.randomUUID().slice(0, 12)}`;
  const now = new Date().toISOString();

  db.prepare(
    `INSERT INTO entries (id, user_id, statement, category, is_pinned, is_public, author_alias, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(entryId, req.user.id, statement, category, isPinned, isPublic, authorAlias, now, now);

  if (incidentStory.length > 0) {
    db.prepare(
      `INSERT INTO incidents (id, entry_id, title, story, emotion, happened_on, is_origin, created_at)
       VALUES (?, ?, ?, ?, NULL, ?, 1, ?)`
    ).run(
      `inc_${crypto.randomUUID().slice(0, 12)}`,
      entryId,
      incidentTitle,
      incidentStory,
      now,
      now
    );
  }

  const created = db.prepare('SELECT * FROM entries WHERE id = ?').get(entryId);
  res.status(201).json({
    entry: attachIncidents([created])[0],
    stats: getUserStats(req.user.id),
  });
});

app.patch('/api/entries/:id', requireAuth, (req, res) => {
  const existing = db
    .prepare('SELECT * FROM entries WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!existing) {
    return res.status(404).json({ error: 'Entry not found.' });
  }

  const statement =
    req.body?.statement !== undefined ? String(req.body.statement).trim() : existing.statement;
  if (statement.length < 2) {
    return res.status(400).json({ error: 'Statement cannot be empty.' });
  }

  const category =
    req.body?.category !== undefined ? sanitizeCategory(req.body.category) : existing.category;
  const isPinned =
    req.body?.is_pinned !== undefined ? (req.body.is_pinned ? 1 : 0) : existing.is_pinned;
  const isPublic =
    req.body?.is_public !== undefined ? (req.body.is_public ? 1 : 0) : existing.is_public;
  const authorAlias = isPublic
    ? req.body?.anonymous
      ? 'Anonymous'
      : existing.author_alias || req.user.name
    : null;

  const now = new Date().toISOString();
  db.prepare(
    `UPDATE entries
     SET statement = ?, category = ?, is_pinned = ?, is_public = ?, author_alias = ?, updated_at = ?
     WHERE id = ? AND user_id = ?`
  ).run(statement, category, isPinned, isPublic, authorAlias, now, existing.id, req.user.id);

  const updated = db.prepare('SELECT * FROM entries WHERE id = ?').get(existing.id);

  res.json({
    entry: attachIncidents([updated])[0],
    stats: getUserStats(req.user.id),
  });
});

app.delete('/api/entries/:id', requireAuth, (req, res) => {
  const result = db
    .prepare('DELETE FROM entries WHERE id = ? AND user_id = ?')
    .run(req.params.id, req.user.id);
  if (result.changes === 0) {
    return res.status(404).json({ error: 'Entry not found.' });
  }
  res.json({ ok: true, stats: getUserStats(req.user.id) });
});

// Add another incident to an existing entry (timestamp defaults automatically to now)
app.post('/api/entries/:id/incidents', requireAuth, (req, res) => {
  const existing = db
    .prepare('SELECT * FROM entries WHERE id = ? AND user_id = ?')
    .get(req.params.id, req.user.id);
  if (!existing) {
    return res.status(404).json({ error: 'Entry not found.' });
  }

  const title = String(req.body?.title || '').trim();
  const story = String(req.body?.story || '').trim();

  if (story.length < 2) {
    return res.status(400).json({ error: 'Write what happened.' });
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
    title,
    story,
    now,
    hasAny ? 0 : 1,
    now
  );

  db.prepare('UPDATE entries SET updated_at = ? WHERE id = ?').run(now, existing.id);

  const updated = db.prepare('SELECT * FROM entries WHERE id = ?').get(existing.id);
  res.status(201).json({
    entry: attachIncidents([updated])[0],
    stats: getUserStats(req.user.id),
  });
});

app.delete('/api/incidents/:id', requireAuth, (req, res) => {
  const inc = db
    .prepare(
      `SELECT i.id, i.entry_id FROM incidents i
       JOIN entries e ON e.id = i.entry_id
       WHERE i.id = ? AND e.user_id = ?`
    )
    .get(req.params.id, req.user.id);
  if (!inc) {
    return res.status(404).json({ error: 'Incident not found.' });
  }
  db.prepare('DELETE FROM incidents WHERE id = ?').run(inc.id);

  const updated = db.prepare('SELECT * FROM entries WHERE id = ?').get(inc.entry_id);
  res.json({
    entry: attachIncidents([updated])[0],
    stats: getUserStats(req.user.id),
  });
});

// Serve production build if present
const distDir = path.join(__dirname, '..', 'dist');
if (process.env.NODE_ENV === 'production' && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (_req, res) => {
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

app.listen(PORT, () => {
  console.log(`Etch API running on http://localhost:${PORT}`);
});
