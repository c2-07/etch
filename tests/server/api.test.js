// @vitest-environment node
import http from 'node:http';
import { Duplex, Readable } from 'node:stream';
import { beforeAll, describe, it, expect } from 'vitest';

// Use an isolated in-memory SQLite database before loading server modules
process.env.ETCH_DB_PATH = ':memory:';
delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;

let app;

function extractCookie(setCookieHeader) {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  for (const header of list) {
    const match = String(header).match(/etch_session=([^;]+)/);
    if (match) return `etch_session=${match[1]}`;
  }
  return '';
}

function apiFetch(path, { method = 'GET', body, cookie } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body !== undefined ? Buffer.from(JSON.stringify(body), 'utf8') : null;
    const rawChunks = [];

    const socket = new Duplex({
      read() {},
      write(chunk, _encoding, callback) {
        rawChunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        callback();
      },
    });
    socket.remoteAddress = '127.0.0.1';
    socket.cork = () => {};
    socket.uncork = () => {};

    const req = new Readable({ autoDestroy: false, read() {} });
    req.method = method;
    req.url = path;
    req.httpVersionMajor = 1;
    req.httpVersionMinor = 1;
    req.httpVersion = '1.1';
    req.socket = socket;
    req.connection = socket;
    req.headers = {
      host: '127.0.0.1',
      'content-type': 'application/json',
    };
    if (payload) {
      req.headers['content-length'] = String(payload.length);
    }
    if (cookie) {
      req.headers.cookie = cookie;
    }

    const res = new http.ServerResponse(req);
    res.assignSocket(socket);

    res.on('finish', () => {
      const raw = Buffer.concat(rawChunks).toString('utf8');
      const sepIdx = raw.indexOf('\r\n\r\n');
      const bodyStr = sepIdx >= 0 ? raw.slice(sepIdx + 4) : '';
      let data = {};
      try {
        data = bodyStr ? JSON.parse(bodyStr) : {};
      } catch {
        data = {};
      }
      const headers = res.getHeaders();
      resolve({
        status: res.statusCode,
        data,
        cookie: extractCookie(headers['set-cookie']),
        headers,
      });
    });

    res.on('error', reject);
    app(req, res);
    if (payload) {
      req.push(payload);
    }
    req.push(null);
  });
}

beforeAll(async () => {
  const { createApp } = await import('../../server/app.js');
  app = createApp();
});

describe('Etch Express API', () => {
  it('returns health check status', async () => {
    const res = await apiFetch('/api/health');
    expect(res.status).toBe(200);
    expect(res.data).toEqual({
      ok: true,
      storage: 'sqlite',
      encrypted: false,
    });
  });

  it('handles unauthenticated requests appropriately', async () => {
    const me = await apiFetch('/api/auth/me');
    expect(me.status).toBe(200);
    expect(me.data).toEqual({ user: null });

    const entries = await apiFetch('/api/entries');
    expect(entries.status).toBe(401);
    expect(entries.data.error).toMatch(/sign in/i);
  });

  it('validates registration inputs and enforces unique usernames', async () => {
    const shortUsername = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: { username: 'a', password: 'password123' },
    });
    expect(shortUsername.status).toBe(400);

    const invalidChars = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: { username: 'alice with spaces', password: 'password123' },
    });
    expect(invalidChars.status).toBe(400);

    const emailLike = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: { username: 'alice@example.com', password: 'password123' },
    });
    expect(emailLike.status).toBe(400);

    const shortPass = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: { username: 'alice', password: '123' },
    });
    expect(shortPass.status).toBe(400);

    const ok = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: { username: 'Alice_01', password: 'password123' },
    });
    expect(ok.status).toBe(201);
    expect(ok.data.user.name).toBe('Alice_01');
    expect(ok.data.user.username).toBe('alice_01');
    expect(ok.data.stats).toEqual({ totalEntries: 2, pinnedCount: 2, totalIncidents: 2 });
    expect(ok.cookie).toMatch(/^etch_session=.+/);

    const dup = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: { username: 'alice_01', password: 'password123' },
    });
    expect(dup.status).toBe(409);
  });

  it('supports login, session lookup, and logout lifecycle', async () => {
    const missing = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { username: '', password: '' },
    });
    expect(missing.status).toBe(400);

    const wrong = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { username: 'alice_01', password: 'wrongpassword' },
    });
    expect(wrong.status).toBe(401);

    const login = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { username: 'ALICE_01', password: 'password123' },
    });
    expect(login.status).toBe(200);
    expect(login.cookie).toMatch(/^etch_session=.+/);

    const me = await apiFetch('/api/auth/me', { cookie: login.cookie });
    expect(me.status).toBe(200);
    expect(me.data.user.username).toBe('alice_01');
    expect(me.data.stats.totalEntries).toBe(2);

    const logout = await apiFetch('/api/auth/logout', {
      method: 'POST',
      cookie: login.cookie,
    });
    expect(logout.status).toBe(200);
    expect(logout.data).toEqual({ ok: true });

    const afterLogout = await apiFetch('/api/entries', { cookie: login.cookie });
    expect(afterLogout.status).toBe(401);
  });

  it('supports full CRUD for entries and incidents with cross-user isolation', async () => {
    const alice = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: { username: 'elena', password: 'password123' },
    });
    const bob = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: { username: 'marcus', password: 'password123' },
    });

    // Validation on create
    const badEntry = await apiFetch('/api/entries', {
      method: 'POST',
      cookie: alice.cookie,
      body: { statement: 'a' },
    });
    expect(badEntry.status).toBe(400);

    // Create entry with an origin incident
    const created = await apiFetch('/api/entries', {
      method: 'POST',
      cookie: alice.cookie,
      body: {
        statement: 'Write down assumptions before starting work.',
        is_pinned: true,
        incident: 'Saved a full day of rework during sprint kickoff.',
      },
    });
    expect(created.status).toBe(201);
    const entryId = created.data.entry.id;
    expect(created.data.entry.statement).toBe('Write down assumptions before starting work.');
    expect(created.data.entry.is_pinned).toBe(true);
    expect(created.data.entry.incidents).toHaveLength(1);
    expect(created.data.entry.incidents[0].is_origin).toBe(true);
    expect(created.data.stats).toEqual({ totalEntries: 3, pinnedCount: 3, totalIncidents: 3 });

    // Update entry
    const badPatch = await apiFetch(`/api/entries/${entryId}`, {
      method: 'PATCH',
      cookie: alice.cookie,
      body: { statement: ' ' },
    });
    expect(badPatch.status).toBe(400);

    const patched = await apiFetch(`/api/entries/${entryId}`, {
      method: 'PATCH',
      cookie: alice.cookie,
      body: { statement: 'Write assumptions down early.', is_pinned: false },
    });
    expect(patched.status).toBe(200);
    expect(patched.data.entry.statement).toBe('Write assumptions down early.');
    expect(patched.data.entry.is_pinned).toBe(false);
    expect(patched.data.stats.pinnedCount).toBe(2);

    // Add second incident
    const badInc = await apiFetch(`/api/entries/${entryId}/incidents`, {
      method: 'POST',
      cookie: alice.cookie,
      body: { story: 'x' },
    });
    expect(badInc.status).toBe(400);

    const addedInc = await apiFetch(`/api/entries/${entryId}/incidents`, {
      method: 'POST',
      cookie: alice.cookie,
      body: { title: 'Follow-up', story: 'Happened again in a design review.' },
    });
    expect(addedInc.status).toBe(201);
    expect(addedInc.data.entry.incidents).toHaveLength(2);
    const secondIncId = addedInc.data.entry.incidents[1].id;
    expect(addedInc.data.entry.incidents[1].is_origin).toBe(false);

    // Bob cannot modify or delete Elena's entry or incident
    const bobPatch = await apiFetch(`/api/entries/${entryId}`, {
      method: 'PATCH',
      cookie: bob.cookie,
      body: { statement: 'Hacked' },
    });
    expect(bobPatch.status).toBe(404);

    const bobAddInc = await apiFetch(`/api/entries/${entryId}/incidents`, {
      method: 'POST',
      cookie: bob.cookie,
      body: { story: 'Unauthorized incident' },
    });
    expect(bobAddInc.status).toBe(404);

    const bobDelInc = await apiFetch(`/api/incidents/${secondIncId}`, {
      method: 'DELETE',
      cookie: bob.cookie,
    });
    expect(bobDelInc.status).toBe(404);

    const bobDelEntry = await apiFetch(`/api/entries/${entryId}`, {
      method: 'DELETE',
      cookie: bob.cookie,
    });
    expect(bobDelEntry.status).toBe(404);

    // Elena deletes second incident
    const delInc = await apiFetch(`/api/incidents/${secondIncId}`, {
      method: 'DELETE',
      cookie: alice.cookie,
    });
    expect(delInc.status).toBe(200);
    expect(delInc.data.entry.incidents).toHaveLength(1);

    // Elena deletes entry
    const delEntry = await apiFetch(`/api/entries/${entryId}`, {
      method: 'DELETE',
      cookie: alice.cookie,
    });
    expect(delEntry.status).toBe(200);
    expect(delEntry.data.ok).toBe(true);
    expect(delEntry.data.stats).toEqual({ totalEntries: 2, pinnedCount: 2, totalIncidents: 2 });

    // Listing entries confirms deletion
    const listed = await apiFetch('/api/entries', { cookie: alice.cookie });
    expect(listed.status).toBe(200);
    expect(listed.data.entries.some((e) => e.id === entryId)).toBe(false);
  });

  it('migrates email-based users to usernames while keeping active sessions valid', async () => {
    const { db, hashPassword, migrateEmailsToUsernames } = await import('../../server/db.js');
    const { createSession } = await import('../../server/auth.js');

    const now = new Date().toISOString();
    const earlier = new Date(Date.now() - 10_000).toISOString();

    db.prepare(
      'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run('usr_legacy_1', 'nesscar@gmail.com', 'nesscar@gmail.com', hashPassword('oldpass123'), earlier);

    db.prepare(
      'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run('usr_legacy_2', 'Ness Two', 'nesscar@yahoo.com', hashPassword('oldpass456'), now);

    db.prepare(
      'INSERT INTO users (id, name, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run('usr_guest_legacy', 'Guest', 'guest_abc@local.etch', hashPassword('noop123'), now);

    const session = createSession('usr_legacy_1');
    const cookie = `etch_session=${session.token}`;

    const migrated = migrateEmailsToUsernames(db);
    expect(migrated).toBe(2);

    // Already signed-in session still resolves with converted username and name
    const me = await apiFetch('/api/auth/me', { cookie });
    expect(me.status).toBe(200);
    expect(me.data.user.username).toBe('nesscar');
    expect(me.data.user.name).toBe('nesscar');

    // Second user with colliding prefix gets _2 and keeps real display name
    const second = db.prepare('SELECT email, name FROM users WHERE id = ?').get('usr_legacy_2');
    expect(second.email).toBe('nesscar_2');
    expect(second.name).toBe('Ness Two');

    // Guest @local.etch row stays untouched
    const guest = db.prepare('SELECT email FROM users WHERE id = ?').get('usr_guest_legacy');
    expect(guest.email).toBe('guest_abc@local.etch');

    // Login works with converted username
    const login = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { username: 'nesscar', password: 'oldpass123' },
    });
    expect(login.status).toBe(200);
    expect(login.data.user.username).toBe('nesscar');
  });

  it('allows an authenticated user to reset their password and revokes other sessions', async () => {
    const unauth = await apiFetch('/api/auth/password', {
      method: 'POST',
      body: { currentPassword: 'old', newPassword: 'newpassword123' },
    });
    expect(unauth.status).toBe(401);

    await apiFetch('/api/auth/register', {
      method: 'POST',
      body: { username: 'pwreset_user', password: 'initialPassword' },
    });

    const sessionA = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { username: 'pwreset_user', password: 'initialPassword' },
    });
    const sessionB = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { username: 'pwreset_user', password: 'initialPassword' },
    });

    const missingCurrent = await apiFetch('/api/auth/password', {
      method: 'POST',
      cookie: sessionA.cookie,
      body: { currentPassword: '', newPassword: 'newPassword123' },
    });
    expect(missingCurrent.status).toBe(400);

    const shortNew = await apiFetch('/api/auth/password', {
      method: 'POST',
      cookie: sessionA.cookie,
      body: { currentPassword: 'initialPassword', newPassword: '123' },
    });
    expect(shortNew.status).toBe(400);

    const samePass = await apiFetch('/api/auth/password', {
      method: 'POST',
      cookie: sessionA.cookie,
      body: { currentPassword: 'initialPassword', newPassword: 'initialPassword' },
    });
    expect(samePass.status).toBe(400);

    const wrongCurrent = await apiFetch('/api/auth/password', {
      method: 'POST',
      cookie: sessionA.cookie,
      body: { currentPassword: 'wrongPassword', newPassword: 'newPassword123' },
    });
    expect(wrongCurrent.status).toBe(401);

    const ok = await apiFetch('/api/auth/password', {
      method: 'POST',
      cookie: sessionA.cookie,
      body: { currentPassword: 'initialPassword', newPassword: 'newPassword123' },
    });
    expect(ok.status).toBe(200);
    expect(ok.data).toEqual({ ok: true });

    // Current session stays valid; other session is revoked
    const meA = await apiFetch('/api/auth/me', { cookie: sessionA.cookie });
    expect(meA.data.user?.username).toBe('pwreset_user');
    const meB = await apiFetch('/api/auth/me', { cookie: sessionB.cookie });
    expect(meB.data.user).toBeNull();

    // Old password no longer works; new password works
    const oldLogin = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { username: 'pwreset_user', password: 'initialPassword' },
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { username: 'pwreset_user', password: 'newPassword123' },
    });
    expect(newLogin.status).toBe(200);
  });
});
