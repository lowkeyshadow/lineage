import type { Db } from './db';

export interface Env {
  DB: D1Database;
  MEDIA_BUCKET?: R2Bucket;
  ASSETS: Fetcher;
  ENVIRONMENT: string;
  APP_URL: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GOOGLE_REDIRECT_URI?: string;
  TURNSTILE_SECRET_KEY?: string;
  TURNSTILE_SITE_KEY?: string;
  SESSION_SECRET?: string;
}

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  role: 'user' | 'admin';
  plan: 'free' | 'pro' | 'patron';
  planExpiresAt: Date | null;
}

export interface SessionContext {
  user: AuthUser | null;
  sessionId: string | null;
}

export type AppEnv = {
  Bindings: Env;
  Variables: {
    db: Db;
    user: AuthUser | null;
    sessionId: string | null;
  };
};
