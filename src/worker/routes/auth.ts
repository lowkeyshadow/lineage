import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { getCookie } from 'hono/cookie';
import { eq } from 'drizzle-orm';
import { users } from '../db/schema';
import {
  OAUTH_STATE_COOKIE,
  clearStateCookie,
  createSession,
  destroySession,
  randomToken,
  requireUser,
  setStateCookie,
} from '../lib/auth';
import { authLimiter } from '../lib/rateLimit';
import type { AppEnv } from '../types';

const auth = new Hono<AppEnv>();

auth.use('*', authLimiter);

interface GoogleProfile {
  id: string;
  email: string;
  verified_email?: boolean;
  name?: string;
  picture?: string;
}

interface GoogleTokenResponse {
  access_token?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
}

function redirectUri(c: { env: AppEnv['Bindings']; req: { url: string } }): string {
  if (c.env.GOOGLE_REDIRECT_URI) return c.env.GOOGLE_REDIRECT_URI;
  return `${new URL(c.req.url).origin}/api/auth/google/callback`;
}

auth.get('/google', (c) => {
  const clientId = c.env.GOOGLE_CLIENT_ID;
  if (!clientId || !c.env.GOOGLE_CLIENT_SECRET) {
    throw new HTTPException(503, {
      message: 'Google OAuth is not configured on this deployment',
    });
  }

  const state = randomToken(24);
  setStateCookie(c, state);

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri(c),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    access_type: 'online',
    prompt: 'select_account',
  });

  return c.redirect(
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
  );
});

auth.get('/google/callback', async (c) => {
  const { db } = c.var;
  const code = c.req.query('code');
  const state = c.req.query('state');
  const expectedState = getCookie(c, OAUTH_STATE_COOKIE);
  clearStateCookie(c);

  if (!code) {
    throw new HTTPException(400, { message: 'Missing OAuth authorization code' });
  }
  if (!state || !expectedState || state !== expectedState) {
    throw new HTTPException(400, { message: 'Invalid OAuth state' });
  }
  if (!c.env.GOOGLE_CLIENT_ID || !c.env.GOOGLE_CLIENT_SECRET) {
    throw new HTTPException(503, {
      message: 'Google OAuth is not configured on this deployment',
    });
  }

  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: c.env.GOOGLE_CLIENT_ID,
      client_secret: c.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri(c),
      grant_type: 'authorization_code',
    }),
  });

  const tokens = (await tokenResponse.json()) as GoogleTokenResponse;
  if (!tokenResponse.ok || !tokens.access_token) {
    console.error('Google token exchange failed', tokens);
    throw new HTTPException(401, { message: 'Google sign-in failed' });
  }

  const profileResponse = await fetch(
    'https://www.googleapis.com/oauth2/v2/userinfo',
    {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    },
  );

  if (!profileResponse.ok) {
    throw new HTTPException(401, { message: 'Unable to load Google profile' });
  }

  const profile = (await profileResponse.json()) as GoogleProfile;
  if (!profile.id || !profile.email) {
    throw new HTTPException(401, { message: 'Google profile is missing email' });
  }

  const email = profile.email.toLowerCase();
  let user = await db
    .select()
    .from(users)
    .where(eq(users.googleId, profile.id))
    .get();

  let isNewUser = false;

  if (!user) {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .get();

    if (existing) {
      user = await db
        .update(users)
        .set({
          googleId: profile.id,
          name: profile.name ?? existing.name,
          avatarUrl: profile.picture ?? existing.avatarUrl,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing.id))
        .returning()
        .get();
    } else {
      user = await db
        .insert(users)
        .values({
          googleId: profile.id,
          email,
          name: profile.name ?? email.split('@')[0],
          avatarUrl: profile.picture ?? null,
        })
        .returning()
        .get();
      isNewUser = true;
    }
  } else {
    user = await db
      .update(users)
      .set({
        name: profile.name ?? user.name,
        avatarUrl: profile.picture ?? user.avatarUrl,
        updatedAt: new Date(),
      })
      .where(eq(users.id, user.id))
      .returning()
      .get();
  }

  await createSession(c, db, user.id);
  const base = c.env.APP_URL || '/';
  return c.redirect(isNewUser ? `${base}?signup=true` : base);
});

auth.get('/me', (c) => {
  return c.json({ user: c.var.user });
});auth.post('/logout', async (c) => {
  await destroySession(c, c.var.db);
  return c.json({ ok: true });
});

auth.post('/dev-login', async (c) => {
  if (c.env.ENVIRONMENT === 'production') {
    throw new HTTPException(404, { message: 'Not found' });
  }

  const { db } = c.var;
  let body: { email?: string; name?: string } = {};
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }

  const email = (body.email ?? 'dev@lineage.local').toLowerCase();
  const name = body.name ?? 'Dev User';
  const googleId = `dev-${email}`;

  let user = await db
    .select()
    .from(users)
    .where(eq(users.email, email))
    .get();

  if (!user) {
    user = await db
      .insert(users)
      .values({ googleId, email, name, avatarUrl: null })
      .returning()
      .get();
  }

  await createSession(c, db, user.id);
  return c.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      role: user.role,
      plan: user.plan,
      planExpiresAt: user.planExpiresAt,
    },
  });
});

auth.post('/dev-logout-all', async (c) => {
  if (c.env.ENVIRONMENT === 'production') {
    throw new HTTPException(404, { message: 'Not found' });
  }
  requireUser(c);
  await destroySession(c, c.var.db);
  return c.json({ ok: true });
});

export default auth;
