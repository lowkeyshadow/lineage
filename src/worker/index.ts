import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { secureHeaders } from 'hono/secure-headers';
import { getCookie } from 'hono/cookie';
import authRoutes from './routes/auth';
import lineageRoutes from './routes/lineages';
import proposalRoutes from './routes/proposals';
import mediaRoutes from './routes/media';
import personRoutes from './routes/persons';
import billingRoutes from './routes/billing';
import { createDb } from './db';
import { SESSION_COOKIE, readSession } from './lib/auth';
import { globalApiLimiter } from './lib/rateLimit';
import type { AppEnv } from './types';

const app = new Hono<AppEnv>();

app.use('*', logger());
app.use('*', secureHeaders());
app.use(
  '*',
  cors({
    origin: (origin, c) => {
      const appUrl = c.env.APP_URL;
      if (!origin) return appUrl;
      if (origin === appUrl) return origin;
      if (
        c.env.ENVIRONMENT !== 'production' &&
        /^http:\/\/localhost:\d+$/.test(origin)
      ) {
        return origin;
      }
      return appUrl ?? null;
    },
    credentials: true,
    allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Content-Type', 'Authorization', 'cf-turnstile-response'],
    maxAge: 86400,
  }),
);

app.use('*', async (c, next) => {
  const db = createDb(c.env.DB);
  c.set('db', db);

  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    const session = await readSession(db, token);
    c.set('user', session.user);
    c.set('sessionId', session.sessionId);
  } else {
    c.set('user', null);
    c.set('sessionId', null);
  }

  await next();
});

app.use('/api/*', globalApiLimiter);

app.get('/api/health', (c) =>
  c.json({ ok: true, service: 'lineage', environment: c.env.ENVIRONMENT }),
);

app.get('/api/config', (c) =>
  c.json({
    environment: c.env.ENVIRONMENT,
    turnstileSiteKey: c.env.TURNSTILE_SITE_KEY ?? null,
  }),
);

app.route('/api/auth', authRoutes);
app.route('/api/lineages', lineageRoutes);
app.route('/api/lineages', personRoutes);
app.route('/api/media', mediaRoutes);
app.route('/api', proposalRoutes);
app.route('/api', billingRoutes);

app.notFound(async (c) => {
  const url = new URL(c.req.url);
  if (url.pathname.startsWith('/api/')) {
    return c.json({ error: 'Not found' }, 404);
  }

  const asset = await c.env.ASSETS.fetch(c.req.raw);
  if (asset.status !== 404) {
    if (url.pathname.startsWith('/assets/')) {
      const headers = new Headers(asset.headers);
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      return new Response(asset.body, {
        status: asset.status,
        statusText: asset.statusText,
        headers,
      });
    }
    return asset;
  }

  const indexUrl = new URL('/index.html', c.req.url);
  const indexResp = await c.env.ASSETS.fetch(new Request(indexUrl.toString(), c.req.raw));
  const headers = new Headers(indexResp.headers);
  headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  return new Response(indexResp.body, {
    status: indexResp.status,
    statusText: indexResp.statusText,
    headers,
  });
});

app.onError((error, c) => {
  if (error instanceof HTTPException) {
    return c.json({ error: error.message }, error.status);
  }
  console.error('Unhandled worker error', error);
  return c.json({ error: 'Internal server error' }, 500);
});

export default app;
