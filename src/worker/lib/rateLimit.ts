import type { Context } from 'hono';
import { createMiddleware } from 'hono/factory';
import { getLineageAccess } from './access';
import type { AppEnv } from '../types';

export type RateLimitRole = 'guest' | 'member' | 'admin' | 'owner';

export interface RateLimitWindow {
  limit: number;
  windowMs: number;
}

export interface RateLimitRule {
  burst: RateLimitWindow;
  sustained: RateLimitWindow;
}

type RoleRules = Record<RateLimitRole, RateLimitRule>;

interface BucketEntry {
  burst: number[];
  sustained: number[];
  lastSeen: number;
}

interface RateLimitOptions {
  name: string;
  rules: RoleRules;
  skip?: (c: Context<AppEnv>) => boolean;
  roleResolver?: (c: Context<AppEnv>) => RateLimitRole | Promise<RateLimitRole>;
}

const buckets = new Map<string, BucketEntry>();
const MAX_WINDOW_MS = 600_000;
const SWEEP_INTERVAL_MS = 60_000;
let lastSweep = Date.now();

export function getClientIp(c: Context<AppEnv>): string {
  return (
    c.req.header('cf-connecting-ip') ??
    c.req.header('x-real-ip') ??
    c.req.header('x-forwarded-for')?.split(',')[0].trim() ??
    '127.0.0.1'
  );
}

export function detectRole(c: Context<AppEnv>): RateLimitRole {
  const user = c.var.user;
  if (!user) return 'guest';
  return user.role === 'admin' ? 'admin' : 'member';
}

export async function detectLineageRole(c: Context<AppEnv>): Promise<RateLimitRole> {
  const user = c.var.user;
  if (!user) return 'guest';
  const lineageId = c.req.param('lineageId') ?? c.req.param('id');
  if (lineageId) {
    try {
      const access = await getLineageAccess(c.var.db, lineageId, user.id);
      if (access?.role) return access.role;
    } catch {
      return detectRole(c);
    }
  }
  return detectRole(c);
}

function clientKey(c: Context<AppEnv>): string {
  const ip = getClientIp(c);
  const user = c.var.user;
  return user ? `user:${user.id}:${ip}` : `ip:${ip}`;
}

function sweep(now: number): void {
  if (now - lastSweep < SWEEP_INTERVAL_MS) return;
  lastSweep = now;
  const cutoff = now - MAX_WINDOW_MS;
  for (const [key, entry] of buckets) {
    if (entry.lastSeen < cutoff) {
      buckets.delete(key);
      continue;
    }
    entry.burst = entry.burst.filter((timestamp) => timestamp > cutoff);
    entry.sustained = entry.sustained.filter((timestamp) => timestamp > cutoff);
  }
}

function prune(timestamps: number[], cutoff: number): number[] {
  let index = 0;
  while (index < timestamps.length && timestamps[index] <= cutoff) index++;
  return index > 0 ? timestamps.slice(index) : timestamps;
}

function oldestExpiry(timestamps: number[], windowMs: number): number {
  if (timestamps.length === 0) return windowMs;
  return Math.max(0, timestamps[0] + windowMs - Date.now());
}

function setHeaders(
  c: Context<AppEnv>,
  window: RateLimitWindow,
  remaining: number,
  resetMs: number,
): void {
  c.header('X-RateLimit-Limit', String(window.limit));
  c.header('X-RateLimit-Remaining', String(Math.max(0, remaining)));
  c.header(
    'X-RateLimit-Reset',
    String(Math.ceil((Date.now() + Math.max(0, resetMs)) / 1000)),
  );
}

export function rateLimit(options: RateLimitOptions) {
  return createMiddleware<AppEnv>(async (c, next) => {
    if (c.req.method === 'OPTIONS' || options.skip?.(c)) {
      return next();
    }

    const role = options.roleResolver
      ? await options.roleResolver(c)
      : detectRole(c);
    const rule = options.rules[role] ?? options.rules.member ?? options.rules.guest;
    if (!rule) return next();

    const key = `${options.name}:${clientKey(c)}`;
    const now = Date.now();
    sweep(now);

    let entry = buckets.get(key);
    if (!entry) {
      entry = { burst: [], sustained: [], lastSeen: now };
      buckets.set(key, entry);
    }

    entry.burst = prune(entry.burst, now - rule.burst.windowMs);
    entry.sustained = prune(entry.sustained, now - rule.sustained.windowMs);
    entry.lastSeen = now;

    if (entry.burst.length >= rule.burst.limit) {
      const retryAfter = Math.max(
        1,
        Math.ceil(oldestExpiry(entry.burst, rule.burst.windowMs) / 1000),
      );
      setHeaders(c, rule.burst, 0, retryAfter * 1000);
      c.header('Retry-After', String(retryAfter));
      return c.json(
        {
          error: 'Too many requests. Please wait a moment before trying again.',
          retryAfter,
        },
        429,
      );
    }

    if (entry.sustained.length >= rule.sustained.limit) {
      const retryAfter = Math.max(
        1,
        Math.ceil(oldestExpiry(entry.sustained, rule.sustained.windowMs) / 1000),
      );
      setHeaders(c, rule.sustained, 0, retryAfter * 1000);
      c.header('Retry-After', String(retryAfter));
      return c.json(
        {
          error: 'Too many requests. Please wait a moment before trying again.',
          retryAfter,
        },
        429,
      );
    }

    entry.burst.push(now);
    entry.sustained.push(now);

    const burstRemaining = rule.burst.limit - entry.burst.length;
    const sustainedRemaining = rule.sustained.limit - entry.sustained.length;
    const burstRatio = burstRemaining / rule.burst.limit;
    const sustainedRatio = sustainedRemaining / rule.sustained.limit;
    if (burstRatio <= sustainedRatio) {
      setHeaders(
        c,
        rule.burst,
        burstRemaining,
        oldestExpiry(entry.burst, rule.burst.windowMs),
      );
    } else {
      setHeaders(
        c,
        rule.sustained,
        sustainedRemaining,
        oldestExpiry(entry.sustained, rule.sustained.windowMs),
      );
    }

    await next();
  });
}

const GLOBAL_FAST: RateLimitRule = {
  burst: { limit: 180, windowMs: 60_000 },
  sustained: { limit: 180, windowMs: 60_000 },
};
const GLOBAL_GUEST: RateLimitRule = {
  burst: { limit: 60, windowMs: 60_000 },
  sustained: { limit: 60, windowMs: 60_000 },
};

export const globalApiLimiter = rateLimit({
  name: 'global-api',
  rules: {
    guest: GLOBAL_GUEST,
    member: GLOBAL_FAST,
    admin: GLOBAL_FAST,
    owner: GLOBAL_FAST,
  },
  skip: (c) => c.req.path === '/api/health',
});

const AUTH_LIMIT: RateLimitRule = {
  burst: { limit: 3, windowMs: 2_000 },
  sustained: { limit: 15, windowMs: 60_000 },
};

export const authLimiter = rateLimit({
  name: 'auth',
  rules: {
    guest: AUTH_LIMIT,
    member: AUTH_LIMIT,
    admin: AUTH_LIMIT,
    owner: AUTH_LIMIT,
  },
});

const MEDIA_GUEST: RateLimitRule = {
  burst: { limit: 1, windowMs: 3_000 },
  sustained: { limit: 3, windowMs: 60_000 },
};
const MEDIA_MEMBER: RateLimitRule = {
  burst: { limit: 2, windowMs: 5_000 },
  sustained: { limit: 8, windowMs: 60_000 },
};
const MEDIA_ADMIN: RateLimitRule = {
  burst: { limit: 3, windowMs: 5_000 },
  sustained: { limit: 15, windowMs: 60_000 },
};
const MEDIA_OWNER: RateLimitRule = {
  burst: { limit: 5, windowMs: 5_000 },
  sustained: { limit: 25, windowMs: 60_000 },
};

export const mediaUploadLimiter = rateLimit({
  name: 'media-upload',
  rules: {
    guest: MEDIA_GUEST,
    member: MEDIA_MEMBER,
    admin: MEDIA_ADMIN,
    owner: MEDIA_OWNER,
  },
});

const PROPOSAL_GUEST: RateLimitRule = {
  burst: { limit: 1, windowMs: 5_000 },
  sustained: { limit: 5, windowMs: 60_000 },
};
const PROPOSAL_MEMBER: RateLimitRule = {
  burst: { limit: 2, windowMs: 5_000 },
  sustained: { limit: 12, windowMs: 60_000 },
};

export const proposalSubmissionLimiter = rateLimit({
  name: 'proposal-submit',
  rules: {
    guest: PROPOSAL_GUEST,
    member: PROPOSAL_MEMBER,
    admin: PROPOSAL_MEMBER,
    owner: PROPOSAL_MEMBER,
  },
  roleResolver: detectLineageRole,
});

const TREE_MUTATION: RateLimitRule = {
  burst: { limit: 5, windowMs: 2_000 },
  sustained: { limit: 45, windowMs: 60_000 },
};

export const treeMutationLimiter = rateLimit({
  name: 'tree-mutation',
  rules: {
    guest: TREE_MUTATION,
    member: TREE_MUTATION,
    admin: TREE_MUTATION,
    owner: TREE_MUTATION,
  },
});

const LINEAGE_CREATION: RateLimitRule = {
  burst: { limit: 3, windowMs: 600_000 },
  sustained: { limit: 3, windowMs: 600_000 },
};

export const lineageCreationLimiter = rateLimit({
  name: 'lineage-create',
  rules: {
    guest: LINEAGE_CREATION,
    member: LINEAGE_CREATION,
    admin: LINEAGE_CREATION,
    owner: LINEAGE_CREATION,
  },
});
