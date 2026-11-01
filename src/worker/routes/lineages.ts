import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { and, count, desc, eq, inArray, isNotNull, isNull, ne, or } from 'drizzle-orm';
import { lineageAdmins, lineages, persons, relationships, userLineageViews, users } from '../db/schema';
import {
  canViewLineage,
  getLineageAccess,
  requireLineageAdmin,
  requireLineageOwner,
  requireLineagePermission,
  requireLineageView,
} from '../lib/access';
import { getPlanLimits } from '../lib/plans';
import { requireUser } from '../lib/auth';
import { lineageCreationLimiter } from '../lib/rateLimit';
import type { AppEnv } from '../types';

const lineagesRoute = new Hono<AppEnv>();

const VISIBILITIES = ['public', 'unlisted', 'private'] as const;
type Visibility = (typeof VISIBILITIES)[number];
type DashboardLineageRole = 'owner' | 'admin' | 'member' | 'shared';

function quickHash(str: string): string {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
  }
  return (hash >>> 0).toString(36);
}

function parseVisibility(value: unknown, fallback: Visibility = 'private'): Visibility {
  if (typeof value === 'string' && VISIBILITIES.includes(value as Visibility)) {
    return value as Visibility;
  }
  return fallback;
}

lineagesRoute.get('/', async (c) => {
  const { db, user } = c.var;
  if (!user) {
    return c.json({ lineages: [] });
  }

  const memberships = await db
    .select({ lineageId: lineageAdmins.lineageId, role: lineageAdmins.role })
    .from(lineageAdmins)
    .where(eq(lineageAdmins.userId, user.id));

  const roleByLineage = new Map(
    memberships.map((membership) => [membership.lineageId, membership.role]),
  );

  const viewed = await db
    .select({ lineageId: userLineageViews.lineageId })
    .from(userLineageViews)
    .where(eq(userLineageViews.userId, user.id));

  const viewedLineageIds = viewed.map((v) => v.lineageId);

  const scopes = [eq(lineages.createdBy, user.id)];
  if (memberships.length > 0) {
    scopes.push(inArray(lineages.id, memberships.map((m) => m.lineageId)));
  }
  if (viewedLineageIds.length > 0) {
    scopes.push(inArray(lineages.id, viewedLineageIds));
  }

  const rows = await db
    .select()
    .from(lineages)
    .where(or(...scopes))
    .orderBy(desc(lineages.updatedAt));

  return c.json({
    lineages: rows
      .filter((lineage) => {
        if (lineage.visibility === 'private') {
          return lineage.createdBy === user.id || roleByLineage.has(lineage.id);
        }
        return true;
      })
      .map((lineage) => {
        let role: DashboardLineageRole;
        if (lineage.createdBy === user.id) {
          role = 'owner';
        } else if (roleByLineage.has(lineage.id)) {
          role = roleByLineage.get(lineage.id) as DashboardLineageRole;
        } else {
          role = 'shared';
        }
        return { ...lineage, role };
      }),
  });
});

lineagesRoute.post('/', lineageCreationLimiter, async (c) => {
  const user = requireUser(c);
  const { db } = c.var;

  const planLimits = getPlanLimits(user.plan ?? 'free');
  const ownedCountResult = await db
    .select({ total: count() })
    .from(lineages)
    .where(eq(lineages.createdBy, user.id));
  const ownedCount = Number(ownedCountResult[0]?.total ?? 0);
  if (ownedCount >= planLimits.maxLineages) {
    throw new HTTPException(403, {
      message: `Lineage creation limit reached (${planLimits.maxLineages} for your plan). Upgrade to Pro for more lineages.`,
    });
  }

  const body = await c.req.json<{
    name?: unknown;
    description?: unknown;
    visibility?: unknown;
    coverImageKey?: unknown;
    primaryLanguage?: unknown;
    secondaryLanguage?: unknown;
  }>();

  if (typeof body.name !== 'string' || body.name.trim().length === 0) {
    throw new HTTPException(400, { message: 'Lineage name is required' });
  }
   const name = body.name.trim().slice(0, 120);
  const primaryLanguage =
    typeof body.primaryLanguage === 'string' && body.primaryLanguage.trim().length > 0
      ? body.primaryLanguage.trim().slice(0, 60)
      : 'Primary';
  const secondaryLanguage =
    typeof body.secondaryLanguage === 'string' && body.secondaryLanguage.trim().length > 0
      ? body.secondaryLanguage.trim().slice(0, 60)
      : null;
  const id = crypto.randomUUID();

  await db.batch([
    db.insert(lineages).values({
      id,
      name,
      description:
        typeof body.description === 'string'
          ? body.description.trim().slice(0, 2000)
          : null,
      primaryLanguage,
      secondaryLanguage,
      visibility: parseVisibility(body.visibility),
      coverImageKey:
        typeof body.coverImageKey === 'string' ? body.coverImageKey : null,
      createdBy: user.id,
      tier: user.plan ?? 'free',
      storageUsedBytes: 0,
      storageLimitBytes: planLimits.storageLimitBytes,
      maxPersons: planLimits.maxPersonsPerLineage,
      maxCollaborators: planLimits.maxCollaboratorsPerLineage,
    }),
    db.insert(lineageAdmins).values({
      lineageId: id,
      userId: user.id,
      role: 'owner',
      canApprove: true,
      canEdit: true,
      canDelete: true,
      canAddAdmin: true,
      invitedBy: user.id,
    }),
  ]);

  const lineage = await db.select().from(lineages).where(eq(lineages.id, id)).get();
  return c.json(
    {
      lineage: {
        ...lineage,
        role: 'owner' as const,
        permissions: {
          canApprove: true,
          canEdit: true,
          canDelete: true,
          canAddAdmin: true,
        },
      },
    },
    201,
  );
});

lineagesRoute.get('/:id', async (c) => {
  const access = await getLineageAccess(c.var.db, c.req.param('id'), c.var.user?.id ?? null);
  requireLineageView(c, access);
  return c.json({
    lineage: access!.lineage,
    role: access!.role,
    permissions: access!.permissions,
  });
});

lineagesRoute.patch('/:id', async (c) => {
  const access = requireLineagePermission(
    await getLineageAccess(c.var.db, c.req.param('id'), c.var.user?.id ?? null),
    'canEdit',
  );
  const { db } = c.var;

  const body = await c.req.json<{
    name?: unknown;
    description?: unknown;
    visibility?: unknown;
    coverImageKey?: unknown;
    primaryLanguage?: unknown;
    secondaryLanguage?: unknown;
  }>();

  const patch: Partial<typeof lineages.$inferInsert> = { updatedAt: new Date() };

  if (body.name !== undefined) {
    if (typeof body.name !== 'string' || body.name.trim().length === 0) {
      throw new HTTPException(400, { message: 'Lineage name cannot be empty' });
    }
    patch.name = body.name.trim().slice(0, 120);
  }
  if (body.description !== undefined) {
    patch.description =
      typeof body.description === 'string'
        ? body.description.trim().slice(0, 2000)
        : null;
  }
  if (body.visibility !== undefined) {
    if (
      typeof body.visibility !== 'string' ||
      !VISIBILITIES.includes(body.visibility as Visibility)
    ) {
      throw new HTTPException(400, { message: 'Invalid visibility value' });
    }
    patch.visibility = body.visibility as Visibility;
  }
  if (body.coverImageKey !== undefined) {
    patch.coverImageKey =
      typeof body.coverImageKey === 'string' ? body.coverImageKey : null;
  }
  if (body.primaryLanguage !== undefined) {
    patch.primaryLanguage =
      typeof body.primaryLanguage === 'string' && body.primaryLanguage.trim().length > 0
        ? body.primaryLanguage.trim().slice(0, 60)
        : 'Primary';
  }
  if (body.secondaryLanguage !== undefined) {
    patch.secondaryLanguage =
      typeof body.secondaryLanguage === 'string' && body.secondaryLanguage.trim().length > 0
        ? body.secondaryLanguage.trim().slice(0, 60)
        : null;
  }

  const lineage = await db
    .update(lineages)
    .set(patch)
    .where(eq(lineages.id, access.lineage.id))
    .returning()
    .get();

  return c.json({
    lineage,
    role: access.role,
    permissions: access.permissions,
  });
});

lineagesRoute.delete('/:id', async (c) => {
  const access = requireLineagePermission(
    await getLineageAccess(c.var.db, c.req.param('id'), c.var.user?.id ?? null),
    'canDelete',
  );

  await c.var.db.delete(lineages).where(eq(lineages.id, access.lineage.id));
  return c.json({ ok: true });
});

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const handleCoverImage = async (c: any) => {
  const { db } = c.var;
  const lineageId = c.req.param('id');

  const lineage = await db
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

  if (!lineage) {
    throw new HTTPException(404, { message: 'Lineage not found' });
  }
  if (lineage.visibility === 'private') {
    throw new HTTPException(404, { message: 'Cover image not found' });
  }

  let coverImageKey = lineage.coverImageKey;

  // Fallback to first person with a photo if no cover photo was explicitly set
  if (!coverImageKey) {
    const personWithPhoto = await db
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
    coverImageKey = personWithPhoto?.photoKey ?? null;
  }

  // If no cover photo or ancestor photo exists, return a high-res branded lineage vector card
  if (!coverImageKey) {
    const title = lineage.name || 'Lineage';
    const subtitle = lineage.description
      ? lineage.description.trim().slice(0, 110) + (lineage.description.trim().length > 110 ? '…' : '')
      : 'A collaborative family tree, preserved one story at a time.';

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
      <defs>
        <linearGradient id="bgGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#1c1917" />
          <stop offset="45%" stop-color="#26221f" />
          <stop offset="100%" stop-color="#141210" />
        </linearGradient>
        <radialGradient id="goldGlow" cx="50%" cy="15%" r="65%">
          <stop offset="0%" stop-color="#d4af37" stop-opacity="0.22" />
          <stop offset="100%" stop-color="#000000" stop-opacity="0" />
        </radialGradient>
      </defs>
      <rect width="1200" height="630" fill="url(#bgGrad)" />
      <rect width="1200" height="630" fill="url(#goldGlow)" />
      
      <!-- Framing Borders -->
      <rect x="32" y="32" width="1136" height="566" rx="20" fill="none" stroke="#d4af37" stroke-width="2" stroke-opacity="0.3" />
      <rect x="42" y="42" width="1116" height="546" rx="14" fill="none" stroke="#d4af37" stroke-width="1" stroke-opacity="0.15" stroke-dasharray="10 6" />

      <!-- Tree Pine Logo / Header -->
      <g transform="translate(90, 105)">
        <path d="M26 4 L14 18 L21 18 L10 32 L19 32 L8 46 L44 46 L33 32 L42 32 L31 18 L38 18 Z M23 46 L23 54 L29 54 L29 46 Z" fill="#d4af37" />
        <text x="60" y="38" font-family="Georgia, serif" font-size="30" font-weight="700" fill="#f5f5f4" letter-spacing="4">LINEAGE</text>
        <text x="235" y="38" font-family="system-ui, -apple-system, sans-serif" font-size="14" font-weight="600" fill="#a8a29e" letter-spacing="2">/ FAMILY TREE</text>
      </g>

      <!-- Lineage Name -->
      <text x="90" y="310" font-family="Georgia, serif" font-size="62" font-weight="700" fill="#ffffff" letter-spacing="-0.5">
        ${escapeXml(title)}
      </text>

      <!-- Tagline / Description -->
      <text x="90" y="375" font-family="system-ui, -apple-system, sans-serif" font-size="24" fill="#d6d3d1" font-weight="400">
        ${escapeXml(subtitle)}
      </text>

      <!-- Callout Badge -->
      <g transform="translate(90, 475)">
        <rect width="210" height="44" rx="22" fill="#d4af37" fill-opacity="0.18" stroke="#d4af37" stroke-opacity="0.4" stroke-width="1" />
        <circle cx="24" cy="22" r="5" fill="#22c55e" />
        <text x="38" y="28" font-family="system-ui, -apple-system, sans-serif" font-size="15" font-weight="600" fill="#fef08a">Explore lineage</text>
      </g>
      <text x="1110" y="504" text-anchor="end" font-family="system-ui, -apple-system, sans-serif" font-size="17" fill="#78716c">lineage.touchwood.workers.dev</text>
    </svg>`;

    const headers = {
      'content-type': 'image/svg+xml; charset=utf-8',
      'cache-control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
      'cross-origin-resource-policy': 'cross-origin',
      'access-control-allow-origin': '*',
      'x-content-type-options': 'nosniff',
    };
    if (c.req.method === 'HEAD') {
      return new Response(null, { status: 200, headers });
    }
    return new Response(svg, { status: 200, headers });
  }

  if (coverImageKey.startsWith('http://') || coverImageKey.startsWith('https://')) {
    return c.redirect(coverImageKey, 302);
  }

  if (coverImageKey.startsWith('data:')) {
    const match = coverImageKey.match(/^data:([^;]+);base64,([\s\S]*)$/);
    if (!match) {
      throw new HTTPException(404, { message: 'Cover image not found' });
    }
    const [, contentType, base64] = match;
    const bytes = Buffer.from(base64, 'base64');
    const headers = {
      'content-type': contentType,
      'content-length': String(bytes.length),
      'cache-control': 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400',
      'cross-origin-resource-policy': 'cross-origin',
      'access-control-allow-origin': '*',
      'x-content-type-options': 'nosniff',
    };
    if (c.req.method === 'HEAD') {
      return new Response(null, { status: 200, headers });
    }
    return new Response(bytes, {
      status: 200,
      headers,
    });
  }

  if (c.env.MEDIA_BUCKET) {
    const object = await c.env.MEDIA_BUCKET.get(coverImageKey);
    if (!object) {
      throw new HTTPException(404, { message: 'Cover image not found' });
    }
    const etag = object.httpEtag;
    if (c.req.header('if-none-match') === etag) {
      return new Response(null, { status: 304, headers: { etag } });
    }
    const headers = new Headers();
    headers.set('etag', etag);
    headers.set(
      'content-type',
      object.httpMetadata?.contentType ?? 'image/jpeg',
    );
    headers.set('cache-control', 'public, max-age=31536000, immutable');
    headers.set('content-length', String(object.size));
    headers.set('x-content-type-options', 'nosniff');
    headers.set('cross-origin-resource-policy', 'cross-origin');
    headers.set('access-control-allow-origin', '*');
    if (c.req.method === 'HEAD') {
      return new Response(null, { status: 200, headers });
    }
    return new Response(object.body, { headers });
  }

  throw new HTTPException(404, { message: 'Cover image not found' });
};

lineagesRoute.get('/:id/cover', handleCoverImage);
lineagesRoute.get('/:id/cover.:ext', handleCoverImage);

lineagesRoute.delete('/:id/history', async (c) => {
  const user = requireUser(c);
  const { db } = c.var;

   const lineage = await db
    .select()
    .from(lineages)
    .where(eq(lineages.id, c.req.param('id')))
    .get();

  if (!lineage) {
    throw new HTTPException(404, { message: 'Lineage not found' });
  }

  if (lineage.createdBy === user.id) {
    throw new HTTPException(400, {
      message: 'Cannot remove your own lineage from history. Use delete lineage instead.',
    });
  }

  await db
    .delete(userLineageViews)
    .where(
      and(
        eq(userLineageViews.userId, user.id),
        eq(userLineageViews.lineageId, lineage.id),
      ),
    );

  await db
    .delete(lineageAdmins)
    .where(
      and(
        eq(lineageAdmins.userId, user.id),
        eq(lineageAdmins.lineageId, lineage.id),
        ne(lineageAdmins.role, 'owner'),
      ),
    );

  return c.json({ ok: true });
});

lineagesRoute.get('/:id/tree', async (c) => {
  const access = await getLineageAccess(c.var.db, c.req.param('id'), c.var.user?.id ?? null);
  requireLineageView(c, access);

  const user = c.var.user;
  if (
    user !== null &&
    canViewLineage(access!) &&
    access!.lineage.createdBy !== user.id
  ) {
    const db = c.var.db;
    await db
      .insert(userLineageViews)
      .values({
        userId: user.id,
        lineageId: access!.lineage.id,
        viewedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [userLineageViews.userId, userLineageViews.lineageId],
        set: { viewedAt: new Date() },
      });
  }

  const lineageId = access!.lineage.id;
  const isPublicViewer =
    !c.var.user &&
    (access!.lineage.visibility === 'public' || access!.lineage.visibility === 'unlisted');

  const cache = (caches as unknown as { default: Cache }).default;
  const cacheKey = new Request(c.req.url, { method: 'GET' });

  if (isPublicViewer) {
    const cachedResponse = await cache.match(cacheKey);
    if (cachedResponse) {
      const ifNoneMatch = c.req.header('if-none-match');
      const cachedEtag = cachedResponse.headers.get('ETag');
      if (ifNoneMatch && cachedEtag && ifNoneMatch === cachedEtag) {
        return new Response(null, {
          status: 304,
          headers: {
            ETag: cachedEtag,
            'Cache-Control': 'public, max-age=15, stale-while-revalidate=120',
          },
        });
      }
      return cachedResponse;
    }
  }

  const [treePersons, allRelationships, binResult] = await Promise.all([
    c.var.db
      .select()
      .from(persons)
      .where(
        and(
          eq(persons.lineageId, lineageId),
          isNull(persons.deletedAt),
        ),
      )
      .orderBy(persons.createdAt),
    c.var.db
      .select()
      .from(relationships)
      .where(eq(relationships.lineageId, lineageId))
      .orderBy(relationships.createdAt),
    c.var.db
      .select({ total: count() })
      .from(persons)
      .where(
        and(
          eq(persons.lineageId, lineageId),
          isNotNull(persons.deletedAt),
        ),
      ),
  ]);

  const activePersonIds = new Set(treePersons.map((person) => person.id));
  const treeRelationships = allRelationships.filter(
    (relationship) =>
      activePersonIds.has(relationship.fromPersonId) &&
      activePersonIds.has(relationship.toPersonId),
  );
  const binCount = Number(binResult[0]?.total ?? 0);

  let maxUpdated = access!.lineage.updatedAt ? new Date(access!.lineage.updatedAt).getTime() : 0;
  for (const p of treePersons) {
    const t = p.updatedAt ? new Date(p.updatedAt).getTime() : 0;
    if (t > maxUpdated) maxUpdated = t;
  }
  for (const r of treeRelationships) {
    const t = r.createdAt ? new Date(r.createdAt).getTime() : 0;
    if (t > maxUpdated) maxUpdated = t;
  }

  const tagSeed = `${lineageId}:${access!.lineage.name}:${access!.lineage.visibility}:${maxUpdated}:${treePersons.length}:${treeRelationships.length}:${access!.role ?? 'guest'}`;
  const etag = `W/"${quickHash(tagSeed)}"`;

  const cacheControl = isPublicViewer
    ? 'public, max-age=15, stale-while-revalidate=120'
    : 'private, no-cache';

  const ifNoneMatch = c.req.header('if-none-match');
  if (ifNoneMatch && ifNoneMatch === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        'Cache-Control': cacheControl,
      },
    });
  }

  const payload = {
    lineage: access!.lineage,
    role: access!.role,
    permissions: access!.permissions,
    persons: treePersons,
    relationships: treeRelationships,
    binCount,
  };

  const response = c.json(payload);
  response.headers.set('ETag', etag);
  response.headers.set('Cache-Control', cacheControl);

  if (isPublicViewer && c.executionCtx) {
    c.executionCtx.waitUntil(cache.put(cacheKey, response.clone()));
  }

  return response;
});

lineagesRoute.get('/:id/admins', async (c) => {
  const access = requireLineageAdmin(
    await getLineageAccess(c.var.db, c.req.param('id'), c.var.user?.id ?? null),
  );

  const admins = (await c.var.db
    .select({
      id: lineageAdmins.id,
      userId: users.id,
      email: users.email,
      name: users.name,
      avatarUrl: users.avatarUrl,
      role: lineageAdmins.role,
      canApprove: lineageAdmins.canApprove,
      canEdit: lineageAdmins.canEdit,
      canDelete: lineageAdmins.canDelete,
      canAddAdmin: lineageAdmins.canAddAdmin,
      createdAt: lineageAdmins.createdAt,
    })
    .from(lineageAdmins)
    .innerJoin(users, eq(lineageAdmins.userId, users.id))
    .where(eq(lineageAdmins.lineageId, access.lineage.id))
    .orderBy(lineageAdmins.createdAt))
    .map((a) => {
      const isCreator = a.userId === access.lineage.createdBy;
      const role = isCreator ? 'owner' : (a.role === 'owner' ? 'admin' : a.role);
      return {
        ...a,
        role,
        canApprove: isCreator ? true : role === 'member' ? false : a.canApprove,
        canEdit: isCreator ? true : role === 'member' ? false : a.canEdit,
        canDelete: isCreator ? true : role === 'member' ? false : a.canDelete,
        canAddAdmin: isCreator ? true : role === 'member' ? false : a.canAddAdmin,
      };
    });

  return c.json({ admins });
});

lineagesRoute.post('/:id/admins', async (c) => {
  const access = requireLineageAdmin(
    await getLineageAccess(c.var.db, c.req.param('id'), c.var.user?.id ?? null),
  );
  if (access.role !== 'owner' && !access.permissions.canAddAdmin) {
    throw new HTTPException(403, {
      message: 'You do not have permission to invite collaborators on this lineage',
    });
  }
  const isOwner = access.role === 'owner';
  const actor = requireUser(c);
  const { db } = c.var;

  const body = await c.req.json<{
    email?: unknown;
    role?: unknown;
    canApprove?: unknown;
    canEdit?: unknown;
    canDelete?: unknown;
    canAddAdmin?: unknown;
  }>();
  if (typeof body.email !== 'string' || !body.email.includes('@')) {
    throw new HTTPException(400, { message: 'A valid email is required' });
  }

  const role = body.role === 'member' ? 'member' : 'admin';

  const email = body.email.trim().toLowerCase();
  const invitee = await db.select().from(users).where(eq(users.email, email)).get();
  if (!invitee) {
    throw new HTTPException(404, {
      message: 'That person needs to sign in to Lineage once before being invited',
    });
  }

  const existing = await db
    .select({ id: lineageAdmins.id })
    .from(lineageAdmins)
    .where(
      and(
        eq(lineageAdmins.lineageId, access.lineage.id),
        eq(lineageAdmins.userId, invitee.id),
      ),
    )
    .get();

  if (existing) {
    throw new HTTPException(409, { message: 'That person already has a role on this lineage' });
  }

  const collaboratorCountResult = await db
    .select({ total: count() })
    .from(lineageAdmins)
    .where(
      and(
        eq(lineageAdmins.lineageId, access.lineage.id),
        ne(lineageAdmins.role, 'owner'),
      ),
    );
  const collaboratorCount = Number(collaboratorCountResult[0]?.total ?? 0);
  if (collaboratorCount >= access.lineage.maxCollaborators) {
    throw new HTTPException(403, {
      message: `Collaborator limit reached (${access.lineage.maxCollaborators} for this lineage). Upgrade to Pro to invite more collaborators.`,
    });
  }

  const admin = await db
    .insert(lineageAdmins)
    .values({
      lineageId: access.lineage.id,
      userId: invitee.id,
      role,
      canApprove: role === 'member' ? false : body.canApprove !== false,
      canEdit: role === 'member' ? false : body.canEdit !== false,
      canDelete: role === 'member' ? false : isOwner ? body.canDelete === true : false,
      canAddAdmin:
        role === 'member' ? false : isOwner ? body.canAddAdmin === true : false,
      invitedBy: actor.id,
    })
    .returning()
    .get();

  return c.json(
    {
      admin: {
        ...admin,
        email: invitee.email,
        name: invitee.name,
        avatarUrl: invitee.avatarUrl,
      },
    },
    201,
  );
});

lineagesRoute.patch('/:id/admins/:userId', async (c) => {
  const access = requireLineageOwner(
    await getLineageAccess(c.var.db, c.req.param('id'), c.var.user?.id ?? null),
  );
  const targetUserId = c.req.param('userId');
  const { db } = c.var;

  if (targetUserId === access.lineage.createdBy) {
    throw new HTTPException(409, {
      message: 'The lineage creator is always the owner with full permissions',
    });
  }

  const targetMembership = await db
    .select({
      id: lineageAdmins.id,
      role: lineageAdmins.role,
      canApprove: lineageAdmins.canApprove,
      canEdit: lineageAdmins.canEdit,
      canDelete: lineageAdmins.canDelete,
      canAddAdmin: lineageAdmins.canAddAdmin,
    })
    .from(lineageAdmins)
    .where(
      and(
        eq(lineageAdmins.lineageId, access.lineage.id),
        eq(lineageAdmins.userId, targetUserId),
      ),
    )
    .get();

  if (!targetMembership) {
    throw new HTTPException(404, { message: 'Collaborator not found' });
  }

  const body = await c.req.json<{
    role?: unknown;
    canApprove?: unknown;
    canEdit?: unknown;
    canDelete?: unknown;
    canAddAdmin?: unknown;
  }>();

  const patch: Partial<typeof lineageAdmins.$inferInsert> = {};

  if (typeof body.role === 'string') {
    if (!['admin', 'member'].includes(body.role)) {
      throw new HTTPException(400, { message: 'Invalid role. Assigned role must be admin or member' });
    }
    patch.role = body.role as 'admin' | 'member';

    if (body.role === 'member') {
      patch.canApprove = false;
      patch.canEdit = false;
      patch.canDelete = false;
      patch.canAddAdmin = false;
    }
  }

  const effectiveRole = patch.role ?? (targetMembership.role === 'owner' ? 'admin' : targetMembership.role);

  if (effectiveRole === 'admin') {
    if (typeof body.canApprove === 'boolean') patch.canApprove = body.canApprove;
    else if (patch.role === 'admin' && targetMembership.role === 'member') {
      patch.canApprove = true;
    }

    if (typeof body.canEdit === 'boolean') patch.canEdit = body.canEdit;
    else if (patch.role === 'admin' && targetMembership.role === 'member') {
      patch.canEdit = true;
    }

    if (typeof body.canDelete === 'boolean') patch.canDelete = body.canDelete;
    else if (patch.role === 'admin' && targetMembership.role === 'member') {
      patch.canDelete = false;
    }

    if (typeof body.canAddAdmin === 'boolean') patch.canAddAdmin = body.canAddAdmin;
    else if (patch.role === 'admin' && targetMembership.role === 'member') {
      patch.canAddAdmin = false;
    }
  }

  if (Object.keys(patch).length === 0) {
    throw new HTTPException(400, { message: 'No permissions or role to update' });
  }

  const updated = await db
    .update(lineageAdmins)
    .set(patch)
    .where(
      and(
        eq(lineageAdmins.lineageId, access.lineage.id),
        eq(lineageAdmins.userId, targetUserId),
      ),
    )
    .returning()
    .get();

  if (!updated) {
    throw new HTTPException(404, { message: 'Collaborator not found' });
  }

  const adminUser = await db
    .select({ email: users.email, name: users.name, avatarUrl: users.avatarUrl })
    .from(users)
    .where(eq(users.id, targetUserId))
    .get();

  return c.json({
    admin: {
      ...updated,
      ...adminUser,
      role: updated.role === 'owner' ? 'admin' : updated.role,
      canApprove: updated.role === 'member' ? false : updated.canApprove,
      canEdit: updated.role === 'member' ? false : updated.canEdit,
      canDelete: updated.role === 'member' ? false : updated.canDelete,
      canAddAdmin: updated.role === 'member' ? false : updated.canAddAdmin,
    },
  });
});

lineagesRoute.delete('/:id/admins/:userId', async (c) => {
  const access = requireLineageOwner(
    await getLineageAccess(c.var.db, c.req.param('id'), c.var.user?.id ?? null),
  );
  const targetUserId = c.req.param('userId');

  if (targetUserId === access.lineage.createdBy) {
    throw new HTTPException(409, { message: 'The lineage owner cannot be removed' });
  }

  const removed = await c.var.db
    .delete(lineageAdmins)
    .where(
      and(
        eq(lineageAdmins.lineageId, access.lineage.id),
        eq(lineageAdmins.userId, targetUserId),
      ),
    )
    .returning({ id: lineageAdmins.id })
    .get();

  if (!removed) {
    throw new HTTPException(404, { message: 'Collaborator not found' });
  }

  return c.json({ ok: true });
});

export default lineagesRoute;
