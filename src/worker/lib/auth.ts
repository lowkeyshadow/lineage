import type { Context } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { and, eq, gt } from 'drizzle-orm';
import { sessions, users } from '../db/schema';
import type { Db } from '../db';
import type { AppEnv, AuthUser, SessionContext } from '../types';
import type { PlanTier } from './plans';

export const SESSION_COOKIE = 'lineage_session';
export const OAUTH_STATE_COOKIE = 'lineage_oauth_state';
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;

export function randomToken(bytes = 32): string {
  const buffer = crypto.getRandomValues(new Uint8Array(bytes));
  let binary = '';
  for (const byte of buffer) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export async function hashToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(token),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function isSecure(c: Context<AppEnv>): boolean {
  return c.env.ENVIRONMENT === 'production';
}

export function setSessionCookie(
  c: Context<AppEnv>,
  token: string,
  maxAge = SESSION_TTL_SECONDS,
): void {
  setCookie(c, SESSION_COOKIE, token, {
    httpOnly: true,
    secure: isSecure(c),
    sameSite: 'Lax',
    path: '/',
    maxAge,
  });
}

export function clearSessionCookie(c: Context<AppEnv>): void {
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
}

export function setStateCookie(c: Context<AppEnv>, state: string): void {
  setCookie(c, OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    secure: isSecure(c),
    sameSite: 'Lax',
    path: '/',
    maxAge: 600,
  });
}

export function clearStateCookie(c: Context<AppEnv>): void {
  deleteCookie(c, OAUTH_STATE_COOKIE, { path: '/' });
}

export async function createSession(
  c: Context<AppEnv>,
  db: Db,
  userId: string,
): Promise<string> {
  const token = randomToken();
  const tokenHash = await hashToken(token);
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000);

  await db.insert(sessions).values({
    userId,
    tokenHash,
    userAgent: c.req.header('user-agent')?.slice(0, 512) ?? null,
    expiresAt,
  });

  setSessionCookie(c, token);
  return token;
}

export async function readSession(
  db: Db,
  token: string,
): Promise<SessionContext> {
  const tokenHash = await hashToken(token);
  const row = await db
    .select({
      sessionId: sessions.id,
      id: users.id,
      email: users.email,
      name: users.name,
      avatarUrl: users.avatarUrl,
      role: users.role,
      plan: users.plan,
      planExpiresAt: users.planExpiresAt,
    })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, new Date())))
    .get();

  if (!row) return { user: null, sessionId: null };

  const isExpired =
    row.plan !== 'free' &&
    row.planExpiresAt !== null &&
    row.planExpiresAt.getTime() < Date.now();
  const effectivePlan: PlanTier = isExpired ? 'free' : row.plan;

  return {
    sessionId: row.sessionId,
    user: {
      id: row.id,
      email: row.email,
      name: row.name,
      avatarUrl: row.avatarUrl,
      role: row.role,
      plan: effectivePlan,
      planExpiresAt: row.planExpiresAt,
    },
  };
}

export async function destroySession(
  c: Context<AppEnv>,
  db: Db,
): Promise<void> {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    const tokenHash = await hashToken(token);
    await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
  }
  clearSessionCookie(c);
}

export function requireUser(c: Context<AppEnv>): AuthUser {
  const user = c.get('user');
  if (!user) {
    throw new HTTPException(401, { message: 'Authentication required' });
  }
  return user;
}
