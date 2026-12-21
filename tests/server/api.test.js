// @vitest-environment node
import http from 'node:http';
import { Duplex, Readable } from 'node:stream';
import { afterAll, beforeAll, beforeEach, describe, it, expect } from 'vitest';

// Use an isolated in-memory SQLite database before loading server modules
process.env.ETCH_DB_PATH = ':memory:';
delete process.env.DATABASE_URL;
delete process.env.POSTGRES_URL;

let app;
let db;
let setMailSender;
const sentEmails = [];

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

function getLatestOtp(email, purpose) {
  const normalized = email.trim().toLowerCase();
  for (let i = sentEmails.length - 1; i >= 0; i -= 1) {
    const msg = sentEmails[i];
    if (msg.to === normalized && msg.purpose === purpose) {
      return msg.code;
    }
  }
  return null;
}

async function createAccount(email, password, name) {
  const reqRes = await apiFetch('/api/auth/otp/request', {
    method: 'POST',
    body: { email, purpose: 'signup' },
  });
  expect(reqRes.status).toBe(200);

  const code = getLatestOtp(email, 'signup');
  expect(code).toMatch(/^\d{6}$/);

  const verifyRes = await apiFetch('/api/auth/otp/verify', {
    method: 'POST',
    body: { email, code, purpose: 'signup' },
  });
  expect(verifyRes.status).toBe(200);
  expect(verifyRes.data.needsPassword).toBe(true);

  const setRes = await apiFetch('/api/auth/password/set', {
    method: 'POST',
    cookie: verifyRes.cookie,
    body: name ? { password, name } : { password },
  });
  expect(setRes.status).toBe(200);

  return {
    cookie: verifyRes.cookie,
    user: setRes.data.user,
    stats: setRes.data.stats,
  };
}

beforeAll(async () => {
  const mailer = await import('../../server/mailer.js');
  setMailSender = mailer.setMailSender;
  setMailSender((msg) => {
    sentEmails.push(msg);
  });

  const dbMod = await import('../../server/db.js');
  db = dbMod.db;

  const { createApp } = await import('../../server/app.js');
  app = createApp();
});

beforeEach(() => {
  sentEmails.length = 0;
});

afterAll(() => {
  if (setMailSender) {
    setMailSender(null);
  }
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

    const setPw = await apiFetch('/api/auth/password/set', {
      method: 'POST',
      body: { password: 'password123' },
    });
    expect(setPw.status).toBe(401);
  });

  it('validates OTP inputs, enforces cooldown and lockout, and completes first-time signup flow', async () => {
    // Request validation
    const badEmail = await apiFetch('/api/auth/otp/request', {
      method: 'POST',
      body: { email: 'not-an-email', purpose: 'signup' },
    });
    expect(badEmail.status).toBe(400);

    const badPurpose = await apiFetch('/api/auth/otp/request', {
      method: 'POST',
      body: { email: 'test@example.com', purpose: 'invalid' },
    });
    expect(badPurpose.status).toBe(400);

    // Verify validation
    const badCode = await apiFetch('/api/auth/otp/verify', {
      method: 'POST',
      body: { email: 'test@example.com', code: '12ab', purpose: 'signup' },
    });
    expect(badCode.status).toBe(400);

    // Lockout flow: 5 wrong attempts lock the OTP even for the real code
    const lockReq = await apiFetch('/api/auth/otp/request', {
      method: 'POST',
      body: { email: 'lockout@example.com', purpose: 'signup' },
    });
    expect(lockReq.status).toBe(200);
    const lockCode = getLatestOtp('lockout@example.com', 'signup');
    const wrongCode = lockCode === '000000' ? '999999' : '000000';

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const wrongRes = await apiFetch('/api/auth/otp/verify', {
        method: 'POST',
        body: { email: 'lockout@example.com', code: wrongCode, purpose: 'signup' },
      });
      expect(wrongRes.status).toBe(400);
      expect(wrongRes.data.error).toMatch(new RegExp(`${5 - attempt} attempt`));
    }

    const fifthWrong = await apiFetch('/api/auth/otp/verify', {
      method: 'POST',
      body: { email: 'lockout@example.com', code: wrongCode, purpose: 'signup' },
    });
    expect(fifthWrong.status).toBe(429);

    const afterLockout = await apiFetch('/api/auth/otp/verify', {
      method: 'POST',
      body: { email: 'lockout@example.com', code: lockCode, purpose: 'signup' },
    });
    expect(afterLockout.status).toBe(429);

    // Happy-path signup OTP request
    const okReq = await apiFetch('/api/auth/otp/request', {
      method: 'POST',
      body: { email: 'Alice@Example.com', purpose: 'signup' },
    });
    expect(okReq.status).toBe(200);
    expect(okReq.data).toEqual({ ok: true, expiresInSeconds: 600 });

    const code = getLatestOtp('alice@example.com', 'signup');
    expect(code).toMatch(/^\d{6}$/);

    // Immediate duplicate request hits 30s cooldown
    const cooldown = await apiFetch('/api/auth/otp/request', {
      method: 'POST',
      body: { email: 'alice@example.com', purpose: 'signup' },
    });
    expect(cooldown.status).toBe(429);

    // Verify creates user with has_password: false and sets session cookie
    const verified = await apiFetch('/api/auth/otp/verify', {
      method: 'POST',
      body: { email: 'ALICE@EXAMPLE.COM', code, purpose: 'signup' },
    });
    expect(verified.status).toBe(200);
    expect(verified.data.needsPassword).toBe(true);
    expect(verified.data.user.email).toBe('alice@example.com');
    expect(verified.data.user.has_password).toBe(false);
    expect(verified.data.stats).toEqual({ totalEntries: 2, pinnedCount: 2, totalIncidents: 2 });
    expect(verified.cookie).toMatch(/^etch_session=.+/);

    // Reusing consumed OTP fails
    const reusedOtp = await apiFetch('/api/auth/otp/verify', {
      method: 'POST',
      body: { email: 'alice@example.com', code, purpose: 'signup' },
    });
    expect(reusedOtp.status).toBe(400);

    // Login before setting password returns 409 PASSWORD_NOT_SET
    const noPassLogin = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { email: 'alice@example.com', password: 'password123' },
    });
    expect(noPassLogin.status).toBe(409);
    expect(noPassLogin.data.code).toBe('PASSWORD_NOT_SET');

    // Rejects short password
    const shortPass = await apiFetch('/api/auth/password/set', {
      method: 'POST',
      cookie: verified.cookie,
      body: { password: '123' },
    });
    expect(shortPass.status).toBe(400);

    // Sets initial password and optional display name
    const setPass = await apiFetch('/api/auth/password/set', {
      method: 'POST',
      cookie: verified.cookie,
      body: { password: 'password123', name: 'Alice' },
    });
    expect(setPass.status).toBe(200);
    expect(setPass.data.user.has_password).toBe(true);
    expect(setPass.data.user.name).toBe('Alice');
    expect(setPass.data.user.email).toBe('alice@example.com');

    // Cannot call /api/auth/password/set a second time
    const secondSet = await apiFetch('/api/auth/password/set', {
      method: 'POST',
      cookie: verified.cookie,
      body: { password: 'anotherPassword123' },
    });
    expect(secondSet.status).toBe(400);

    // Backdate OTP row past 30s cooldown to test duplicate signup conflict (409)
    db.prepare('UPDATE otps SET created_at = ? WHERE email = ?').run(
      '2020-01-01T00:00:00.000Z',
      'alice@example.com'
    );
    const dupSignup = await apiFetch('/api/auth/otp/request', {
      method: 'POST',
      body: { email: 'alice@example.com', purpose: 'signup' },
    });
    expect(dupSignup.status).toBe(409);
  });

  it('supports login, session lookup, and logout lifecycle', async () => {
    const missing = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { email: '', password: '' },
    });
    expect(missing.status).toBe(400);

    const wrong = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { email: 'alice@example.com', password: 'wrongpassword' },
    });
    expect(wrong.status).toBe(401);

    const login = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { email: 'ALICE@EXAMPLE.COM', password: 'password123' },
    });
    expect(login.status).toBe(200);
    expect(login.cookie).toMatch(/^etch_session=.+/);

    const me = await apiFetch('/api/auth/me', { cookie: login.cookie });
    expect(me.status).toBe(200);
    expect(me.data.user.email).toBe('alice@example.com');
    expect(me.data.user.has_password).toBe(true);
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
    const alice = await createAccount('elena@example.com', 'password123', 'Elena');
    const bob = await createAccount('marcus@example.com', 'password123', 'Marcus');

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

  it('supports OTP-based password reset with anti-enumeration and revokes old sessions', async () => {
    // Anti-enumeration on unknown email: returns 200 and sends no email
    const unknownReset = await apiFetch('/api/auth/otp/request', {
      method: 'POST',
      body: { email: 'unknown@example.com', purpose: 'reset' },
    });
    expect(unknownReset.status).toBe(200);
    expect(unknownReset.data).toEqual({ ok: true, expiresInSeconds: 600 });
    expect(sentEmails).toHaveLength(0);

    await createAccount('pwreset@example.com', 'initialPassword', 'Reset User');

    const sessionA = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { email: 'pwreset@example.com', password: 'initialPassword' },
    });
    const sessionB = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { email: 'pwreset@example.com', password: 'initialPassword' },
    });
    expect(sessionA.status).toBe(200);
    expect(sessionB.status).toBe(200);

    const reqRes = await apiFetch('/api/auth/otp/request', {
      method: 'POST',
      body: { email: 'pwreset@example.com', purpose: 'reset' },
    });
    expect(reqRes.status).toBe(200);

    const resetCode = getLatestOtp('pwreset@example.com', 'reset');
    expect(resetCode).toMatch(/^\d{6}$/);

    const verifyRes = await apiFetch('/api/auth/otp/verify', {
      method: 'POST',
      body: { email: 'pwreset@example.com', code: resetCode, purpose: 'reset' },
    });
    expect(verifyRes.status).toBe(200);
    expect(verifyRes.data.ok).toBe(true);
    expect(typeof verifyRes.data.resetToken).toBe('string');
    const { resetToken } = verifyRes.data;

    // Validation checks on /api/auth/password/reset
    const missingToken = await apiFetch('/api/auth/password/reset', {
      method: 'POST',
      body: { email: 'pwreset@example.com', resetToken: '', newPassword: 'newPassword123' },
    });
    expect(missingToken.status).toBe(400);

    const shortNew = await apiFetch('/api/auth/password/reset', {
      method: 'POST',
      body: { email: 'pwreset@example.com', resetToken, newPassword: '123' },
    });
    expect(shortNew.status).toBe(400);

    const wrongEmail = await apiFetch('/api/auth/password/reset', {
      method: 'POST',
      body: { email: 'other@example.com', resetToken, newPassword: 'newPassword123' },
    });
    expect(wrongEmail.status).toBe(400);

    // Valid reset updates password, revokes previous sessions, sets fresh cookie
    const ok = await apiFetch('/api/auth/password/reset', {
      method: 'POST',
      body: { email: 'pwreset@example.com', resetToken, newPassword: 'newPassword123' },
    });
    expect(ok.status).toBe(200);
    expect(ok.data.user.email).toBe('pwreset@example.com');
    expect(ok.data.stats).toEqual({ totalEntries: 2, pinnedCount: 2, totalIncidents: 2 });
    expect(ok.cookie).toMatch(/^etch_session=.+/);

    // Reusing resetToken fails
    const reusedToken = await apiFetch('/api/auth/password/reset', {
      method: 'POST',
      body: { email: 'pwreset@example.com', resetToken, newPassword: 'anotherPassword123' },
    });
    expect(reusedToken.status).toBe(400);

    // Both old sessions are revoked; fresh session is valid
    const meA = await apiFetch('/api/auth/me', { cookie: sessionA.cookie });
    expect(meA.data.user).toBeNull();
    const meB = await apiFetch('/api/auth/me', { cookie: sessionB.cookie });
    expect(meB.data.user).toBeNull();
    const meFresh = await apiFetch('/api/auth/me', { cookie: ok.cookie });
    expect(meFresh.data.user?.email).toBe('pwreset@example.com');

    // Old password rejected; new password accepted
    const oldLogin = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { email: 'pwreset@example.com', password: 'initialPassword' },
    });
    expect(oldLogin.status).toBe(401);

    const newLogin = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { email: 'pwreset@example.com', password: 'newPassword123' },
    });
    expect(newLogin.status).toBe(200);
  });
});
