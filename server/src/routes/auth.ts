import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import { loginSchema, registerSchema } from '../../../shared/src/index.js';
import {
  AuthedRequest,
  hashPassword,
  requireAuth,
  signAuthToken,
  verifyPassword,
} from '../auth.js';
import type { DbClient } from '../db.js';
import { mapBusinessRow } from '../mappers.js';
import { createDefaultBusinessForUser, seedDemoWorkspaceIfMissing } from '../seed.js';

interface GoogleProviderStatus {
  googleEnabled: boolean;
  googleMode: 'direct' | 'supabase' | 'none';
  supabaseUrl: string;
}

let cachedSupabaseGoogle: { enabled: boolean; checkedAt: number; url: string } | null = null;

function getSupabaseConfig(): { url: string; key: string } {
  const url = (process.env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    ''
  ).trim();
  return { url, key };
}

async function resolveGoogleProviderStatus(): Promise<GoogleProviderStatus> {
  const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
  if (clientId && clientSecret) {
    return { googleEnabled: true, googleMode: 'direct', supabaseUrl: '' };
  }

  const { url, key } = getSupabaseConfig();
  if (!url || !key) {
    return { googleEnabled: false, googleMode: 'none', supabaseUrl: '' };
  }

  const now = Date.now();
  if (cachedSupabaseGoogle && cachedSupabaseGoogle.url === url && now - cachedSupabaseGoogle.checkedAt < 60_000) {
    return {
      googleEnabled: cachedSupabaseGoogle.enabled,
      googleMode: 'supabase',
      supabaseUrl: url,
    };
  }

  try {
    const res = await fetch(`${url}/auth/v1/settings`, {
      headers: { apikey: key },
    });
    if (res.ok) {
      const json = (await res.json()) as { external?: { google?: boolean } };
      const enabled = Boolean(json?.external?.google);
      cachedSupabaseGoogle = { enabled, checkedAt: now, url };
      return { googleEnabled: enabled, googleMode: 'supabase', supabaseUrl: url };
    }
  } catch {
    // Fall back safely when upstream auth settings check cannot be reached
  }
  return { googleEnabled: false, googleMode: 'supabase', supabaseUrl: url };
}

function getPublicBaseUrl(req: Request): string {
  const configured = (process.env.PUBLIC_API_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
    .split(',')[0]
    .trim();
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:4000')
    .split(',')[0]
    .trim();
  return `${proto}://${host}`;
}

function sanitizeClientOrigin(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol === 'https:' || u.protocol === 'http:') {
      return u.origin;
    }
  } catch {
    // Ignore invalid origins
  }
  return '';
}

function getOAuthHmacSecret(): string {
  return process.env.JWT_SECRET?.trim() || 'vyapar-cloud-dev-secret-change-in-production-32ch';
}

function signShortPayload(data: Record<string, unknown>, ttlSec = 300): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSec;
  const body = Buffer.from(JSON.stringify({ ...data, exp }), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getOAuthHmacSecret())
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

function verifyShortPayload<T extends Record<string, unknown>>(token: string): T | null {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;
  const expected = crypto
    .createHmac('sha256', getOAuthHmacSecret())
    .update(body)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T & {
      exp?: number;
    };
    if (typeof parsed.exp !== 'number' || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function upsertGoogleUserAndLoadSession(
  db: DbClient,
  profile: { email: string; name: string },
) {
  const email = profile.email.trim().toLowerCase();
  const displayName = (profile.name || email.split('@')[0] || 'User').trim().slice(0, 80);

  let userRow = await db.queryOne<{ id: string; email: string; name: string }>(
    'SELECT id, email, name FROM users WHERE email = ?',
    [email],
  );

  if (!userRow) {
    const userId = crypto.randomUUID();
    const now = new Date().toISOString();
    try {
      await db.transaction(async (tx) => {
        const existing = await tx.queryOne<{ id: string }>(
          'SELECT id FROM users WHERE email = ?',
          [email],
        );
        if (existing) return;
        await tx.execute(
          'INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
          [userId, email, displayName, '!oauth-google', now],
        );
        await createDefaultBusinessForUser(tx, {
          userId,
          name: `${displayName}'s Vyapar`,
          stateCode: '22',
          email,
        });
      });
    } catch {
      // Handle rare concurrent Google first-login race cleanly by re-reading user below
    }
    userRow = await db.queryOne<{ id: string; email: string; name: string }>(
      'SELECT id, email, name FROM users WHERE email = ?',
      [email],
    );
  }

  if (!userRow) {
    throw new Error('Could not provision Google user workspace');
  }

  let businessesRows = await db.query(
    'SELECT * FROM businesses WHERE user_id = ? ORDER BY created_at ASC',
    [userRow.id],
  );
  if (businessesRows.length === 0) {
    await db.transaction(async (tx) => {
      await createDefaultBusinessForUser(tx, {
        userId: userRow!.id,
        name: `${userRow!.name}'s Vyapar`,
        stateCode: '22',
        email: userRow!.email,
      });
    });
    businessesRows = await db.query(
      'SELECT * FROM businesses WHERE user_id = ? ORDER BY created_at ASC',
      [userRow.id],
    );
  }

  const user = { id: userRow.id, email: userRow.email, name: userRow.name };
  const token = signAuthToken(user);
  return {
    token,
    user,
    businesses: businessesRows.map(mapBusinessRow),
  };
}

export function createAuthRouter(db: DbClient): Router {
  const router = Router();

  router.get('/providers', async (_req, res, next) => {
    try {
      const status = await resolveGoogleProviderStatus();
      res.json(status);
    } catch (err) {
      next(err);
    }
  });

  router.get('/google/url', async (req, res, next) => {
    try {
      const status = await resolveGoogleProviderStatus();
      if (!status.googleEnabled) {
        res.status(400).json({
          error:
            'Google Sign-In is not enabled yet on this server. Enable Google provider in Supabase Auth (or set GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).',
        });
        return;
      }

      const platform = req.query.platform === 'android' ? 'android' : 'web';
      const clientOrigin = sanitizeClientOrigin(req.query.origin);
      const publicBase = getPublicBaseUrl(req);

      if (status.googleMode === 'direct') {
        const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
        const redirectUri = `${publicBase}/api/auth/google/callback`;
        const state = signShortPayload({ platform, clientOrigin }, 600);
        const params = new URLSearchParams({
          client_id: clientId,
          redirect_uri: redirectUri,
          response_type: 'code',
          scope: 'openid email profile',
          prompt: 'select_account',
          state,
        });
        res.json({
          authUrl: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
        });
        return;
      }

      const callbackUrl = `${publicBase}/api/auth/google/callback?platform=${platform}${
        clientOrigin ? `&clientOrigin=${encodeURIComponent(clientOrigin)}` : ''
      }`;
      const authParams = new URLSearchParams({
        provider: 'google',
        redirect_to: callbackUrl,
      });
      res.json({
        authUrl: `${status.supabaseUrl}/auth/v1/authorize?${authParams.toString()}`,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/google/callback', async (req, res) => {
    const rawPlatform = req.query.platform === 'android' ? 'android' : 'web';
    const rawClientOrigin = sanitizeClientOrigin(req.query.clientOrigin);
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const stateParam = typeof req.query.state === 'string' ? req.query.state : '';

    // Handle Direct Google OAuth code exchange server-side when state is signed
    if (code && stateParam && (process.env.GOOGLE_CLIENT_ID || '').trim()) {
      const verifiedState = verifyShortPayload<{ platform?: string; clientOrigin?: string }>(
        stateParam,
      );
      if (!verifiedState) {
        res.status(400).send('Invalid or expired OAuth state. Please close this tab and try again.');
        return;
      }
      const targetPlatform = verifiedState.platform === 'android' ? 'android' : 'web';
      const targetOrigin = sanitizeClientOrigin(verifiedState.clientOrigin);
      try {
        const publicBase = getPublicBaseUrl(req);
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code,
            client_id: (process.env.GOOGLE_CLIENT_ID || '').trim(),
            client_secret: (process.env.GOOGLE_CLIENT_SECRET || '').trim(),
            redirect_uri: `${publicBase}/api/auth/google/callback`,
            grant_type: 'authorization_code',
          }).toString(),
        });
        const tokenJson = (await tokenRes.json()) as { access_token?: string; error?: string };
        if (!tokenRes.ok || !tokenJson.access_token) {
          throw new Error(tokenJson.error || 'Google token exchange failed');
        }
        const profileRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${tokenJson.access_token}` },
        });
        const profile = (await profileRes.json()) as {
          email?: string;
          email_verified?: boolean;
          name?: string;
        };
        if (!profile.email || profile.email_verified === false) {
          throw new Error('Verified Google email not available');
        }
        const handoff = signShortPayload(
          { email: profile.email, name: profile.name || profile.email.split('@')[0] },
          180,
        );
        const dest =
          targetPlatform === 'android'
            ? `ajaykavyapar://auth-callback#google_handoff=${encodeURIComponent(handoff)}`
            : `${targetOrigin || ''}/#google_handoff=${encodeURIComponent(handoff)}`;
        res.redirect(dest);
        return;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Google Sign-In failed';
        const dest =
          targetPlatform === 'android'
            ? `ajaykavyapar://auth-callback#google_error=${encodeURIComponent(msg)}`
            : `${targetOrigin || ''}/#google_error=${encodeURIComponent(msg)}`;
        res.redirect(dest);
        return;
      }
    }

    // Supabase OAuth redirects back with #access_token=... in URL fragment (or ?error_description=...)
    const safeOriginLiteral = JSON.stringify(rawClientOrigin);
    const isAndroidLiteral = rawPlatform === 'android' ? 'true' : 'false';
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>Signing in to Ajay Ka Vyapar...</title>
    <style>
      body { font-family: system-ui, sans-serif; background: #0f172a; color: #f8fafc; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
      .box { max-width: 360px; background: #1e293b; border: 1px solid #334155; border-radius: 16px; padding: 24px; }
      a.btn { display: inline-block; margin-top: 14px; padding: 10px 18px; border-radius: 10px; background: #2563eb; color: #fff; text-decoration: none; font-weight: 700; font-size: 14px; }
    </style>
  </head>
  <body>
    <div class="box">
      <h2 style="margin:0 0 8px;font-size:18px;">Completing Google Sign-In...</h2>
      <p style="margin:0;color:#cbd5e1;font-size:13px;">Returning you to Ajay Ka Vyapar automatically.</p>
      <a id="ret" class="btn" href="#">Open Ajay Ka Vyapar</a>
    </div>
    <script>
      (function() {
        var isAndroid = ${isAndroidLiteral};
        var clientOrigin = ${safeOriginLiteral};
        var suffix = (window.location.search || '') + (window.location.hash || '');
        var dest = isAndroid
          ? 'ajaykavyapar://auth-callback' + suffix
          : (clientOrigin || '') + '/' + (window.location.hash || window.location.search || '');
        var link = document.getElementById('ret');
        if (link) link.href = dest;
        window.location.replace(dest);
      })();
    </script>
  </body>
</html>`);
  });

  router.post('/google', async (req, res, next) => {
    try {
      const supabaseAccessToken =
        typeof req.body?.supabaseAccessToken === 'string'
          ? req.body.supabaseAccessToken.trim()
          : '';
      const googleHandoff =
        typeof req.body?.googleHandoff === 'string' ? req.body.googleHandoff.trim() : '';

      if (googleHandoff) {
        const claims = verifyShortPayload<{ email?: string; name?: string }>(googleHandoff);
        if (!claims?.email) {
          res.status(401).json({ error: 'Google login session expired. Please try again.' });
          return;
        }
        const session = await upsertGoogleUserAndLoadSession(db, {
          email: claims.email,
          name: claims.name || claims.email.split('@')[0] || 'User',
        });
        res.json(session);
        return;
      }

      if (!supabaseAccessToken) {
        res.status(400).json({ error: 'Missing Google access token' });
        return;
      }

      const { url, key } = getSupabaseConfig();
      if (!url || !key) {
        res.status(400).json({ error: 'Supabase Auth is not configured on this server' });
        return;
      }

      const userRes = await fetch(`${url}/auth/v1/user`, {
        headers: {
          Authorization: `Bearer ${supabaseAccessToken}`,
          apikey: key,
        },
      });
      if (!userRes.ok) {
        res.status(401).json({ error: 'Google session verification failed. Please sign in again.' });
        return;
      }

      const supaUser = (await userRes.json()) as {
        email?: string;
        email_confirmed_at?: string | null;
        confirmed_at?: string | null;
        user_metadata?: { full_name?: string; name?: string; email_verified?: boolean };
      };
      const email = String(supaUser.email || '').trim().toLowerCase();
      const verified = Boolean(
        supaUser.email_confirmed_at ||
          supaUser.confirmed_at ||
          supaUser.user_metadata?.email_verified,
      );
      if (!email || !verified) {
        res.status(401).json({ error: 'Verified Gmail address not returned by Google' });
        return;
      }

      const fullName =
        supaUser.user_metadata?.full_name ||
        supaUser.user_metadata?.name ||
        email.split('@')[0] ||
        'User';
      const session = await upsertGoogleUserAndLoadSession(db, { email, name: fullName });
      res.json(session);
    } catch (err) {
      next(err);
    }
  });

  router.post('/register', async (req, res, next) => {
    try {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid input' });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const userId = crypto.randomUUID();
      const now = new Date().toISOString();

      try {
        await db.transaction(async (tx) => {
          const existing = await tx.queryOne<{ id: string }>(
            'SELECT id FROM users WHERE email = ?',
            [email],
          );
          if (existing) {
            const conflictErr = new Error('An account with this email already exists') as Error & {
              status?: number;
            };
            conflictErr.status = 409;
            throw conflictErr;
          }

          await tx.execute(
            'INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)',
            [userId, email, parsed.data.name, hashPassword(parsed.data.password), now],
          );

          await createDefaultBusinessForUser(tx, {
            userId,
            name: parsed.data.businessName || `${parsed.data.name}'s Enterprise`,
            stateCode: parsed.data.stateCode || '27',
            email,
          });
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message.toLowerCase() : '';
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        if (
          (err as { status?: number })?.status === 409 ||
          code === '23505' ||
          msg.includes('unique') ||
          msg.includes('duplicate')
        ) {
          res.status(409).json({ error: 'An account with this email already exists' });
          return;
        }
        throw err;
      }

      const businessesRows = await db.query(
        'SELECT * FROM businesses WHERE user_id = ? ORDER BY created_at ASC',
        [userId],
      );

      const user = { id: userId, email, name: parsed.data.name };
      const token = signAuthToken(user);

      res.status(201).json({
        token,
        user,
        businesses: businessesRows.map(mapBusinessRow),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', async (req, res, next) => {
    try {
      const parsed = loginSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid credentials' });
        return;
      }

      const email = parsed.data.email.toLowerCase();
      const userRow = await db.queryOne<{
        id: string;
        email: string;
        name: string;
        password_hash: string;
      }>('SELECT id, email, name, password_hash FROM users WHERE email = ?', [email]);

      if (!userRow) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }
      if (userRow.password_hash.startsWith('!oauth-')) {
        res.status(401).json({
          error: 'This account uses Google Sign-In. Click "Continue with Google" above.',
        });
        return;
      }
      if (!verifyPassword(parsed.data.password, userRow.password_hash)) {
        res.status(401).json({ error: 'Invalid email or password' });
        return;
      }

      const businessesRows = await db.query(
        'SELECT * FROM businesses WHERE user_id = ? ORDER BY created_at ASC',
        [userRow.id],
      );

      const user = { id: userRow.id, email: userRow.email, name: userRow.name };
      const token = signAuthToken(user);

      res.json({
        token,
        user,
        businesses: businessesRows.map(mapBusinessRow),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/demo', async (_req, res, next) => {
    try {
      const demoUser = await seedDemoWorkspaceIfMissing(db, hashPassword);
      const businessesRows = await db.query(
        'SELECT * FROM businesses WHERE user_id = ? ORDER BY created_at ASC',
        [demoUser.id],
      );
      const token = signAuthToken(demoUser);
      res.json({
        token,
        user: demoUser,
        businesses: businessesRows.map(mapBusinessRow),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, async (req: AuthedRequest, res, next) => {
    try {
      const businessesRows = await db.query(
        'SELECT * FROM businesses WHERE user_id = ? ORDER BY created_at ASC',
        [req.user!.id],
      );
      res.json({
        user: req.user,
        businesses: businessesRows.map(mapBusinessRow),
      });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
