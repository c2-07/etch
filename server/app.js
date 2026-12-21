import express from 'express';
import cookieParser from 'cookie-parser';
import { getStore, hasNeonDatabase } from './store.js';
import { isValidEmail, normalizeEmail } from './crypto.js';

export const SESSION_COOKIE = 'etch_session';

function setSessionCookie(req, res, token, expires) {
  const isSecure = Boolean(
    process.env.VERCEL || req.secure || req.headers['x-forwarded-proto'] === 'https'
  );
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecure,
    expires,
    path: '/',
  });
}

function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

function asyncHandler(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

async function requireAuth(req, res, next) {
  try {
    const store = await getStore();
    const token = req.cookies?.[SESSION_COOKIE];
    const user = await store.getUserBySessionToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Please sign in to continue.' });
    }
    req.user = user;
    req.sessionToken = token;
    req.store = store;
    next();
  } catch (err) {
    next(err);
  }
}

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // Health check
  app.get(
    '/api/health',
    asyncHandler(async (_req, res) => {
      res.json({
        ok: true,
        storage: hasNeonDatabase() ? 'neon' : 'sqlite',
        encrypted: hasNeonDatabase(),
      });
    })
  );

  // ---------- AUTH ROUTES (Account credentials stored encrypted in Neon Postgres) ----------

  app.get(
    '/api/auth/me',
    asyncHandler(async (req, res) => {
      const store = await getStore();
      const token = req.cookies?.[SESSION_COOKIE];
      const user = await store.getUserBySessionToken(token);
      if (!user) {
        return res.json({ user: null });
      }
      const stats = await store.getUserStats(user.id);
      res.json({ user, stats });
    })
  );

  app.post(
    '/api/auth/otp/request',
    asyncHandler(async (req, res) => {
      const email = normalizeEmail(req.body?.email);
      const purpose = String(req.body?.purpose || '').trim().toLowerCase();

      if (!isValidEmail(email)) {
        return res.status(400).json({ error: 'Please enter a valid email address.' });
      }
      if (purpose !== 'signup' && purpose !== 'reset') {
        return res.status(400).json({ error: 'Invalid verification request.' });
      }

      const store = await getStore();
      const result = await store.requestOtp({ email, purpose });
      res.json(result);
    })
  );

  app.post(
    '/api/auth/otp/verify',
    asyncHandler(async (req, res) => {
      const email = normalizeEmail(req.body?.email);
      const code = String(req.body?.code || '').trim();
      const purpose = String(req.body?.purpose || '').trim().toLowerCase();

      if (!isValidEmail(email)) {
        return res.status(400).json({ error: 'Please enter a valid email address.' });
      }
      if (!/^\d{6}$/.test(code)) {
        return res.status(400).json({ error: 'Please enter the 6-digit verification code.' });
      }
      if (purpose !== 'signup' && purpose !== 'reset') {
        return res.status(400).json({ error: 'Invalid verification request.' });
      }

      const store = await getStore();
      const result = await store.verifyOtp({ email, code, purpose });

      if (purpose === 'signup') {
        setSessionCookie(req, res, result.session.token, result.session.expires);
        return res.json({
          user: result.user,
          stats: result.stats,
          needsPassword: result.needsPassword,
        });
      }

      res.json({ ok: true, resetToken: result.resetToken });
    })
  );

  app.post(
    '/api/auth/login',
    asyncHandler(async (req, res) => {
      const email = normalizeEmail(req.body?.email);
      const password = String(req.body?.password || '');

      if (!isValidEmail(email) || !password) {
        return res.status(400).json({ error: 'Please enter your email and password.' });
      }

      const store = await getStore();
      const { user, stats, session } = await store.loginUser({ email, password });
      setSessionCookie(req, res, session.token, session.expires);

      res.json({ user, stats });
    })
  );

  app.post(
    '/api/auth/logout',
    asyncHandler(async (req, res) => {
      const store = await getStore();
      await store.deleteSessionToken(req.cookies?.[SESSION_COOKIE]);
      clearSessionCookie(res);
      res.json({ ok: true });
    })
  );

  app.post(
    '/api/auth/password/set',
    requireAuth,
    asyncHandler(async (req, res) => {
      const password = String(req.body?.password || '');
      const name = req.body?.name !== undefined ? String(req.body.name).trim() : undefined;

      if (password.length < 6) {
        return res.status(400).json({ error: 'Password must be at least 6 characters.' });
      }

      const result = await req.store.setInitialPassword(req.user.id, { password, name });
      res.json(result);
    })
  );

  app.post(
    '/api/auth/password/reset',
    asyncHandler(async (req, res) => {
      const email = normalizeEmail(req.body?.email);
      const resetToken = String(req.body?.resetToken || '').trim();
      const newPassword = String(req.body?.newPassword || '');

      if (!isValidEmail(email) || !resetToken) {
        return res.status(400).json({
          error: 'Please verify your email with a 6-digit code first.',
        });
      }
      if (newPassword.length < 6) {
        return res.status(400).json({ error: 'New password must be at least 6 characters.' });
      }

      const store = await getStore();
      const { user, stats, session } = await store.resetPasswordWithToken({
        email,
        resetToken,
        newPassword,
      });
      setSessionCookie(req, res, session.token, session.expires);

      res.json({ user, stats });
    })
  );

  // ---------- ENTRIES ROUTES ----------

  app.get(
    '/api/entries',
    requireAuth,
    asyncHandler(async (req, res) => {
      const result = await req.store.listEntries(req.user.id);
      res.json(result);
    })
  );

  app.post(
    '/api/entries',
    requireAuth,
    asyncHandler(async (req, res) => {
      const statement = String(req.body?.statement || '').trim();
      const is_pinned = req.body?.is_pinned;
      const incidentStory = String(req.body?.incident?.story || req.body?.incident || '').trim();
      const incidentTitle = String(req.body?.incident?.title || '').trim();

      if (statement.length < 2) {
        return res.status(400).json({ error: 'Write what you want to remember.' });
      }

      const result = await req.store.createEntry(req.user.id, {
        statement,
        is_pinned,
        incidentStory,
        incidentTitle,
      });
      res.status(201).json(result);
    })
  );

  app.patch(
    '/api/entries/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const statement =
        req.body?.statement !== undefined ? String(req.body.statement).trim() : undefined;
      if (statement !== undefined && statement.length < 2) {
        return res.status(400).json({ error: 'Statement cannot be empty.' });
      }

      const result = await req.store.updateEntry(req.user.id, req.params.id, {
        statement,
        is_pinned: req.body?.is_pinned,
      });
      res.json(result);
    })
  );

  app.delete(
    '/api/entries/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const result = await req.store.deleteEntry(req.user.id, req.params.id);
      res.json(result);
    })
  );

  app.post(
    '/api/entries/:id/incidents',
    requireAuth,
    asyncHandler(async (req, res) => {
      const title = String(req.body?.title || '').trim();
      const story = String(req.body?.story || '').trim();
      if (story.length < 2) {
        return res.status(400).json({ error: 'Write what happened.' });
      }

      const result = await req.store.addIncident(req.user.id, req.params.id, { title, story });
      res.status(201).json(result);
    })
  );

  app.delete(
    '/api/incidents/:id',
    requireAuth,
    asyncHandler(async (req, res) => {
      const result = await req.store.deleteIncident(req.user.id, req.params.id);
      res.json(result);
    })
  );

  // Error handler (returns clean JSON with appropriate status)
  app.use((err, _req, res, _next) => {
    const status = typeof err?.status === 'number' ? err.status : 500;
    if (status >= 500) {
      console.error('[Etch API Error]', err);
    }
    const payload = {
      error: status < 500 ? err.message : 'Something went wrong. Please try again.',
    };
    if (status < 500 && err?.code) {
      payload.code = err.code;
    }
    res.status(status).json(payload);
  });

  return app;
}
