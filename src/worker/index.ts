import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { secureHeaders } from 'hono/secure-headers';
import { getCookie } from 'hono/cookie';
import { and, count, eq, isNotNull, isNull } from 'drizzle-orm';
import authRoutes from './routes/auth';
import lineageRoutes from './routes/lineages';
import proposalRoutes from './routes/proposals';
import mediaRoutes from './routes/media';
import personRoutes from './routes/persons';
import billingRoutes from './routes/billing';
import { createDb } from './db';
import { lineages, persons, relationships } from './db/schema';
import { SESSION_COOKIE, readSession } from './lib/auth';
import { getLineageAccess, canViewLineage } from './lib/access';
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
  '/robots.txt',
  '/llms.txt',
  '/sitemap.xml',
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
  const user = c.var.user;

  // Concurrently fetch the SPA index HTML and lineage access check
  const [indexResp, access] = await Promise.all([
    c.env.ASSETS.fetch(new Request(indexUrl.toString())),
    getLineageAccess(c.var.db, lineageId, user?.id ?? null),
  ]);

  const headers = new Headers(indexResp.headers);
  headers.set('Access-Control-Allow-Origin', '*');
  headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
  headers.delete('x-frame-options');
  headers.delete('cross-origin-opener-policy');
  headers.delete('access-control-allow-credentials');
  headers.delete('content-length');

  if (!access) {
    headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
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

  const lineage = access.lineage;
  const isAllowed = canViewLineage(access);
  const isPrivate = lineage.visibility === 'private' && !isAllowed;

  let treePersons: any[] = [];
  let treeRelationships: any[] = [];
  let binCount = 0;
  if (isAllowed) {
    const [dbPersons, dbRelationships, binResult] = await Promise.all([
      c.var.db
        .select()
        .from(persons)
        .where(and(eq(persons.lineageId, lineageId), isNull(persons.deletedAt)))
        .orderBy(persons.createdAt),
      c.var.db
        .select()
        .from(relationships)
        .where(eq(relationships.lineageId, lineageId))
        .orderBy(relationships.createdAt),
      c.var.db
        .select({ total: count() })
        .from(persons)
        .where(and(eq(persons.lineageId, lineageId), isNotNull(persons.deletedAt))),
    ]);
    binCount = Number(binResult[0]?.total ?? 0);
    const activePersonIds = new Set(dbPersons.map((p: any) => p.id));
    treePersons = dbPersons.map((p: any) => {
      if (p.photoKey && p.photoKey.startsWith('data:') && p.photoKey.length > 20000) {
        return { ...p, photoKey: null };
      }
      return p;
    });
    treeRelationships = dbRelationships.filter(
      (r: any) => activePersonIds.has(r.fromPersonId) && activePersonIds.has(r.toPersonId),
    );
  }

  // Set optimal caching: public CDN caching for non-authenticated visitors viewing public trees
  if (!user && (lineage.visibility === 'public' || lineage.visibility === 'unlisted')) {
    headers.set('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
  } else {
    headers.set('Cache-Control', 'private, no-cache');
  }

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

  const initialPayload = isAllowed
    ? {
        lineage: {
          id: lineage.id,
          name: lineage.name,
          description: lineage.description,
          coverImageKey:
            lineage.coverImageKey && lineage.coverImageKey.startsWith('data:')
              ? `/api/lineages/${lineage.id}/cover.jpg`
              : lineage.coverImageKey,
          visibility: lineage.visibility,
          updatedAt: lineage.updatedAt,
          createdBy: lineage.createdBy,
        },
        persons: treePersons,
        relationships: treeRelationships,
        binCount: access.permissions?.canDelete ? binCount : 0,
        role: access.role,
        permissions: access.permissions,
        user: user
          ? {
              id: user.id,
              name: user.name,
              email: user.email,
              avatarUrl: user.avatarUrl,
              role: user.role,
              plan: user.plan,
            }
          : null,
        config: {
          environment: c.env.ENVIRONMENT,
          turnstileSiteKey: c.env.TURNSTILE_SITE_KEY ?? null,
        },
      }
    : null;

  const safeJson = initialPayload
    ? JSON.stringify(initialPayload).replace(/</g, '\\u003c')
    : null;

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

  if (safeJson) {
    rewriter.on('body', {
      element(element) {
        element.prepend(
          `<script id="__LINEAGE_DATA__" type="application/json">${safeJson}</script>`,
          { html: true },
        );
      },
    });
  }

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

app.get('/robots.txt', async (c) => {
  const asset = await c.env.ASSETS.fetch(new Request(new URL('/robots.txt', c.req.url).toString()));
  return new Response(asset.body, {
    status: asset.status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  });
});

app.get('/llms.txt', async (c) => {
  const asset = await c.env.ASSETS.fetch(new Request(new URL('/llms.txt', c.req.url).toString()));
  return new Response(asset.body, {
    status: asset.status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  });
});

app.get('/sitemap.xml', async (c) => {
  const asset = await c.env.ASSETS.fetch(new Request(new URL('/sitemap.xml', c.req.url).toString()));
  return new Response(asset.body, {
    status: asset.status,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=86400',
    },
  });
});

// Explicit routes for lineage pages to guarantee SSR OG metadata injection
app.get('/l/:id', (c) => renderLineageHtml(c, c.req.param('id')));
app.get('/tree/:id', (c) => renderLineageHtml(c, c.req.param('id')));
app.get('/p/:id', (c) => renderLineageHtml(c, c.req.param('id')));

app.notFound(async (c) => {
  const url = new URL(c.req.url);
  if (url.pathname.startsWith('/api/')) {
    return c.json({ error: 'Not found' }, 404);
  }

  // Handle root icon/manifest/SEO assets with explicit browser caching
  if (ROOT_ICON_ASSETS.has(url.pathname)) {
    const asset = await c.env.ASSETS.fetch(c.req.raw);
    const headers = new Headers(asset.headers);
    if (asset.status !== 404) {
      headers.set('Cache-Control', 'public, max-age=86400');
      if (url.pathname === '/robots.txt' || url.pathname === '/llms.txt') {
        headers.set('Content-Type', 'text/plain; charset=utf-8');
      } else if (url.pathname === '/sitemap.xml') {
        headers.set('Content-Type', 'application/xml; charset=utf-8');
      }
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
