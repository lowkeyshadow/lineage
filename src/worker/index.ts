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

const app = new Hono<AppEnv>();

app.use('*', logger());
app.use('*', secureHeaders({ crossOriginResourcePolicy: 'cross-origin' }));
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

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const LINEAGE_PATH_PREFIXES = ['/l/', '/tree/', '/p/'];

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
    })
    .from(lineages)
    .where(eq(lineages.id, lineageId))
    .get();

  const headers = new Headers(indexResp.headers);
  headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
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

  let imageUrl: string | null = null;
  let imageMime = 'image/jpeg';

  if (!isPrivate) {
    if (lineage.coverImageKey) {
      if (
        lineage.coverImageKey.startsWith('http://') ||
        lineage.coverImageKey.startsWith('https://')
      ) {
        imageUrl = lineage.coverImageKey;
      } else {
        imageUrl = `${origin}/api/lineages/${lineageId}/cover.jpg`;
      }
      if (lineage.coverImageKey.startsWith('data:image/png')) {
        imageMime = 'image/png';
      } else if (lineage.coverImageKey.startsWith('data:image/webp')) {
        imageMime = 'image/webp';
      }
    } else {
      // Check if any person in this lineage has a photo
      const personWithPhoto = await c.var.db
        .select({ photoKey: persons.photoKey })
        .from(persons)
        .where(
          and(
            eq(persons.lineageId, lineageId),
            isNull(persons.deletedAt),
            isNotNull(persons.photoKey),
          ),
        )
        .limit(1)
        .get();

      if (personWithPhoto?.photoKey) {
        imageUrl = `${origin}/api/lineages/${lineageId}/cover.jpg`;
      }
    }
  }

  const canonicalUrl = `${origin}/l/${lineageId}`;

  const ogImageTags = imageUrl
    ? `<meta property="og:image" content="${escapeHtml(imageUrl)}" />
<meta property="og:image:secure_url" content="${escapeHtml(imageUrl)}" />
<meta property="og:image:type" content="${imageMime}" />
<meta property="og:image:alt" content="${escapeHtml(title)}" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="twitter:title" content="${escapeHtml(title)}" />
<meta name="twitter:description" content="${escapeHtml(description)}" />
<meta name="twitter:image" content="${escapeHtml(imageUrl)}" />`
    : `<meta name="twitter:card" content="summary" />
<meta name="twitter:title" content="${escapeHtml(title)}" />
<meta name="twitter:description" content="${escapeHtml(description)}" />`;

  const rewriter = new HTMLRewriter()
    .on('title', {
      element(element) {
        element.setInnerContent(title);
      },
    })
    .on('meta[name="description"]', {
      element(element) {
        element.setAttribute('content', description);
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
    })
    .on('head', {
      element(element) {
        element.append(
          `\n<meta property="og:type" content="website" />
<meta property="og:site_name" content="Lineage" />
<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
<meta property="og:title" content="${escapeHtml(title)}" />
<meta property="og:description" content="${escapeHtml(description)}" />
${ogImageTags}`,
          { html: true },
        );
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

  // Handle static assets (/assets/*)
  if (url.pathname.startsWith('/assets/')) {
    const asset = await c.env.ASSETS.fetch(c.req.raw);
    if (asset.status !== 404) {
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
  return asset;
});

app.onError((error, c) => {
  if (error instanceof HTTPException) {
    return c.json({ error: error.message }, error.status);
  }
  console.error('Unhandled worker error', error);
  return c.json({ error: 'Internal server error' }, 500);
});

export default app;
