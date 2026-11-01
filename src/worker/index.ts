import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { secureHeaders } from 'hono/secure-headers';
import { getCookie } from 'hono/cookie';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import authRoutes from './routes/auth';
import lineageRoutes from './routes/lineages';
import proposalRoutes from './routes/proposals';
import mediaRoutes from './routes/media';
import personRoutes from './routes/persons';
import billingRoutes from './routes/billing';
import { createDb } from './db';
import { lineages, persons } from './db/schema';
import { SESSION_COOKIE, readSession } from './lib/auth';
import { globalApiLimiter } from './lib/rateLimit';
import type { AppEnv } from './types';


const LINEAGE_PATH_PREFIXES = ['/l/', '/tree/', '/p/'];

const app = new Hono<AppEnv>();

app.use('*', logger());
app.use('*', async (c, next) => {
  const url = new URL(c.req.url);
  const isPublicMedia =
    url.pathname.startsWith('/api/media/') ||
    /^\/api\/lineages\/[^/]+\/cover/.test(url.pathname);

  if (isPublicMedia) {
    return next();
  }
  return secureHeaders({
    crossOriginResourcePolicy: 'cross-origin',
  })(c, next);
});
app.use('*', async (c, next) => {
  const url = new URL(c.req.url);
  const isApi = url.pathname.startsWith('/api/');
  const isPublicResource =
    url.pathname.startsWith('/api/media/') ||
    /^\/api\/lineages\/[^/]+\/cover/.test(url.pathname) ||
    LINEAGE_PATH_PREFIXES.some((p) => url.pathname.startsWith(p));

  if (isPublicResource) {
    c.header('Access-Control-Allow-Origin', '*');
    c.header('Cross-Origin-Resource-Policy', 'cross-origin');
    c.header('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    if (c.req.method === 'OPTIONS') {
      return new Response(null, { status: 204 });
    }
    await next();
    c.res.headers.delete('X-Frame-Options');
    c.res.headers.delete('Cross-Origin-Opener-Policy');
    c.res.headers.delete('Access-Control-Allow-Credentials');
    return;
  }

  // Non-API requests (HTML pages, client assets) do not need cross-origin headers
  if (!isApi) {
    return next();
  }

  const origin = c.req.header('Origin') || '';
  const appUrl = c.env.APP_URL;
  let allowedOrigin: string | null = null;
  if (!origin) {
    allowedOrigin = appUrl ?? null;
  } else if (origin === appUrl) {
    allowedOrigin = origin;
  } else if (
    c.env.ENVIRONMENT !== 'production' &&
    /^http:\/\/localhost:\d+$/.test(origin)
  ) {
    allowedOrigin = origin;
  }

  if (allowedOrigin) {
    c.header('Access-Control-Allow-Origin', allowedOrigin);
    c.header('Access-Control-Allow-Credentials', 'true');
    c.header('Vary', 'Origin', { append: true });
  }

  c.header(
    'Access-Control-Allow-Methods',
    'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  );
  c.header(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, cf-turnstile-response',
  );
  c.header('Access-Control-Max-Age', '86400');

  if (c.req.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }

  return next();
});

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

// Exempt media and cover image endpoints from JSON API rate limits
app.use('/api/*', async (c, next) => {
  const path = new URL(c.req.url).pathname;
  if (
    path.startsWith('/api/media/') ||
    /^\/api\/lineages\/[^/]+\/cover/.test(path)
  ) {
    return next();
  }
  return globalApiLimiter(c, next);
});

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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}


const ROOT_ICON_ASSETS = new Set([
  '/favicon.ico',
  '/favicon.svg',
  '/favicon-16x16.png',
  '/favicon-32x32.png',
  '/favicon-192x192.png',
  '/favicon-512x512.png',
  '/apple-touch-icon.png',
  '/site.webmanifest',
]);

function parseLineageId(pathname: string): string | null {
  const match = pathname.match(/^\/(?:l|tree|p)\/([^/?#]+)/);
  if (match) return match[1];
  const segments = pathname.split('/').filter(Boolean);
  return segments.length > 1 && ['l', 'tree', 'p'].includes(segments[0])
    ? segments[1]
    : null;
}

async function renderLineageHtml(c: any, lineageId: string): Promise<Response> {
  const url = new URL(c.req.url);
  const origin =
    c.env.APP_URL && c.env.APP_URL.startsWith('http')
      ? c.env.APP_URL.replace(/\/$/, '')
      : url.origin.replace(/^http:\/\//, 'https://');

  const indexUrl = new URL('/index.html', url.origin);
  const indexResp = await c.env.ASSETS.fetch(new Request(indexUrl.toString()));

  const lineage = await c.var.db
    .select({
      id: lineages.id,
      name: lineages.name,
      description: lineages.description,
      coverImageKey: lineages.coverImageKey,
      visibility: lineages.visibility,
      updatedAt: lineages.updatedAt,
    })
    .from(lineages)
    .where(eq(lineages.id, lineageId))
    .get();

  const headers = new Headers(indexResp.headers);
  headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
  headers.delete('x-frame-options');
  headers.delete('cross-origin-opener-policy');
  headers.delete('access-control-allow-credentials');
  headers.delete('content-length');

  if (!lineage) {
    const title = 'Lineage Not Found – Lineage';
    const description =
      'The requested family tree could not be found or has been removed.';
    const rewriter = new HTMLRewriter()
      .on('title', {
        element(el) {
          el.setInnerContent(title);
        },
      })
      .on('meta[name="description"]', {
        element(el) {
          el.setAttribute('content', description);
        },
      });

    return rewriter.transform(
      new Response(indexResp.body, {
        status: 200,
        statusText: indexResp.statusText,
        headers,
      }),
    );
  }

  const isPrivate = lineage.visibility === 'private';
  const title = isPrivate
    ? 'Private Lineage – Lineage'
    : `${lineage.name} – Lineage`;
  const description = isPrivate
    ? 'This family tree is private. Sign in to view if you are an invited collaborator.'
    : lineage.description?.trim() ||
      'A collaborative family tree, preserved one story at a time.';

  const updatedAtMs = lineage.updatedAt ? new Date(lineage.updatedAt).getTime() : Date.now();
  let imageUrl: string = `${origin}/api/lineages/${lineageId}/cover.jpg?v=${updatedAtMs}`;
  let imageMime = 'image/jpeg';

  if (!isPrivate && lineage.coverImageKey) {
    if (
      lineage.coverImageKey.startsWith('http://') ||
      lineage.coverImageKey.startsWith('https://')
    ) {
      imageUrl = lineage.coverImageKey;
    }
    if (lineage.coverImageKey.startsWith('data:image/png')) {
      imageMime = 'image/png';
    } else if (lineage.coverImageKey.startsWith('data:image/webp')) {
      imageMime = 'image/webp';
    }
  }

  const canonicalUrl = `${origin}/l/${lineageId}`;

  const ogImageTags = `<meta property="og:image" content="${escapeHtml(imageUrl)}" />
<meta property="og:image:secure_url" content="${escapeHtml(imageUrl)}" />
<meta property="og:image:type" content="${imageMime}" />
<meta property="og:image:alt" content="${escapeHtml(title)}" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${escapeHtml(title)}" />
<meta name="twitter:description" content="${escapeHtml(description)}" />
<meta name="twitter:image" content="${escapeHtml(imageUrl)}" />`;

  const rewriter = new HTMLRewriter()
    .on('title', {
      element(element) {
        element.setInnerContent(title);
      },
    })
    .on('meta[name="description"]', {
      element(element) {
        element.setAttribute('content', description);
        element.after(
          `\n<meta property="og:type" content="website" />
<meta property="og:site_name" content="Lineage" />
<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
<meta property="og:title" content="${escapeHtml(title)}" />
<meta property="og:description" content="${escapeHtml(description)}" />
${ogImageTags}`,
          { html: true },
        );
      },
    })
    .on('meta[property^="og:"]', {
      element(element) {
        element.remove();
      },
    })
    .on('meta[name^="twitter:"]', {
      element(element) {
        element.remove();
      },
    });

  if (c.req.method === 'HEAD') {
    return new Response(null, { status: 200, headers });
  }

  return rewriter.transform(
    new Response(indexResp.body, {
      status: indexResp.status,
      statusText: indexResp.statusText,
      headers,
    }),
  );
}

// Explicit routes for lineage pages to guarantee SSR OG metadata injection
app.get('/l/:id', (c) => renderLineageHtml(c, c.req.param('id')));
app.get('/tree/:id', (c) => renderLineageHtml(c, c.req.param('id')));
app.get('/p/:id', (c) => renderLineageHtml(c, c.req.param('id')));

app.notFound(async (c) => {
  const url = new URL(c.req.url);
  if (url.pathname.startsWith('/api/')) {
    return c.json({ error: 'Not found' }, 404);
  }

  // Handle root icon/manifest assets with explicit browser caching
  if (ROOT_ICON_ASSETS.has(url.pathname)) {
    const asset = await c.env.ASSETS.fetch(c.req.raw);
    const headers = new Headers(asset.headers);
    if (asset.status !== 404) {
      headers.set('Cache-Control', 'public, max-age=86400');
    }
    return new Response(asset.body, {
      status: asset.status,
      statusText: asset.statusText,
      headers,
    });
  }

  // Handle static assets (/assets/*)
  if (url.pathname.startsWith('/assets/')) {
    const asset = await c.env.ASSETS.fetch(c.req.raw);
    const headers = new Headers(asset.headers);
    if (asset.status !== 404) {
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    }
    return new Response(asset.body, {
      status: asset.status,
      statusText: asset.statusText,
      headers,
    });
  }

  // Handle lineage routes with query params or subpaths
  const lineageId =
    parseLineageId(url.pathname) || url.searchParams.get('lineage');
  const isLineageRoute = Boolean(
    lineageId &&
      (LINEAGE_PATH_PREFIXES.some((prefix) => url.pathname.startsWith(prefix)) ||
        url.searchParams.has('lineage')),
  );

  if (isLineageRoute && lineageId) {
    return renderLineageHtml(c, lineageId);
  }

  const asset = await c.env.ASSETS.fetch(c.req.raw);
  if (asset.status === 404) {
    // Single-Page Application (SPA) fallback: serve index.html for client routes like /pricing, /home, etc.
    const indexUrl = new URL('/index.html', url.origin);
    const indexResp = await c.env.ASSETS.fetch(new Request(indexUrl.toString()));
    const headers = new Headers(indexResp.headers);
    headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
    return new Response(indexResp.body, {
      status: 200,
      headers,
    });
  }

  return new Response(asset.body, {
    status: asset.status,
    statusText: asset.statusText,
    headers: new Headers(asset.headers),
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
