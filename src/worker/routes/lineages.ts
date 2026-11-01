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

  // If no cover photo or ancestor photo exists, return our high-res default JPEG card from assets
  if (!coverImageKey) {
    if (c.env.ASSETS) {
      const url = new URL('/og-cover-default.jpg', c.req.url);
      const assetResp = await c.env.ASSETS.fetch(new Request(url.toString()));
      if (assetResp.status === 200) {
        const headers = new Headers(assetResp.headers);
        headers.set('content-type', 'image/jpeg');
        headers.set('cache-control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
        headers.set('cross-origin-resource-policy', 'cross-origin');
        headers.set('access-control-allow-origin', '*');
        if (c.req.method === 'HEAD') {
          return new Response(null, { status: 200, headers });
        }
        return new Response(assetResp.body, { status: 200, headers });
      }
    }
  }

  if (!coverImageKey) {
    throw new HTTPException(404, { message: 'Cover image not found' });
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

  // Auto-heal missing spouse-parent and sibling connections
  const parentChildMap = new Map<string, Set<string>>();
  const spouseMap = new Map<string, Set<string>>();
  for (const r of treeRelationships) {
    if (r.type === 'parent') {
      if (!parentChildMap.has(r.toPersonId)) parentChildMap.set(r.toPersonId, new Set());
      parentChildMap.get(r.toPersonId)!.add(r.fromPersonId);
    } else if (r.type === 'spouse') {
      if (!spouseMap.has(r.fromPersonId)) spouseMap.set(r.fromPersonId, new Set());
      if (!spouseMap.has(r.toPersonId)) spouseMap.set(r.toPersonId, new Set());
      spouseMap.get(r.fromPersonId)!.add(r.toPersonId);
      spouseMap.get(r.toPersonId)!.add(r.fromPersonId);
    }
  }

  const synthesized: Array<typeof relationships.$inferSelect> = [];
  // 1. Spouses of parent are also parents of the child
  for (const [childId, parents] of parentChildMap.entries()) {
    for (const parentId of Array.from(parents)) {
      for (const spId of spouseMap.get(parentId) ?? []) {
        if (!parents.has(spId) && activePersonIds.has(spId)) {
          parents.add(spId);
          synthesized.push({
            id: crypto.randomUUID(),
            lineageId,
            fromPersonId: spId,
            toPersonId: childId,
            type: 'parent',
            label: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
        }
      }
    }
  }

  // 2. Children sharing a parent (or parents who are spouses) are siblings
  const childIds = Array.from(parentChildMap.keys());
  for (let i = 0; i < childIds.length; i += 1) {
    const c1 = childIds[i];
    const p1s = parentChildMap.get(c1)!;
    const fam1 = new Set<string>(p1s);
    for (const p of p1s) {
      for (const sp of spouseMap.get(p) ?? []) fam1.add(sp);
    }

    for (let j = i + 1; j < childIds.length; j += 1) {
      const c2 = childIds[j];
      const p2s = parentChildMap.get(c2)!;
      const sharesParent = Array.from(p2s).some((p) => fam1.has(p));
      if (sharesParent) {
        const hasSibling =
          treeRelationships.some(
            (r) =>
              r.type === 'sibling' &&
              ((r.fromPersonId === c1 && r.toPersonId === c2) ||
                (r.fromPersonId === c2 && r.toPersonId === c1)),
          ) ||
          synthesized.some(
            (r) =>
              r.type === 'sibling' &&
              ((r.fromPersonId === c1 && r.toPersonId === c2) ||
                (r.fromPersonId === c2 && r.toPersonId === c1)),
          );
        if (!hasSibling) {
          synthesized.push({
            id: crypto.randomUUID(),
            lineageId,
            fromPersonId: c1,
            toPersonId: c2,
            type: 'sibling',
            label: null,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
        }
      }
    }
  }

  if (synthesized.length > 0) {
    treeRelationships.push(...synthesized);
    const persistTask = async () => {
      try {
        await c.var.db.batch(
          synthesized.map((rel) =>
            c.var.db
              .insert(relationships)
              .values({
                id: rel.id,
                lineageId: rel.lineageId,
                fromPersonId: rel.fromPersonId,
                toPersonId: rel.toPersonId,
                type: rel.type,
                label: rel.label,
              })
              .onConflictDoNothing(),
          ) as [any, ...any[]],
        );
      } catch (err) {
        console.error('Failed to persist synthesized relationships', err);
      }
    };
    if (c.executionCtx) {
      c.executionCtx.waitUntil(persistTask());
    } else {
      await persistTask();
    }
  }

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
