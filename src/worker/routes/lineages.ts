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
import { requireUser } from '../lib/auth';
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

function slugify(value: string): string {
  const base = value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return base || 'lineage';
}

async function uniqueSlug(
  db: AppEnv['Variables']['db'],
  name: string,
): Promise<string> {
  const base = slugify(name);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate =
      attempt === 0
        ? base
        : `${base}-${Math.random().toString(36).slice(2, 8)}`;
    const existing = await db
      .select({ id: lineages.id })
      .from(lineages)
      .where(eq(lineages.slug, candidate))
      .get();
    if (!existing) return candidate;
  }
  return `${base}-${crypto.randomUUID().slice(0, 8)}`;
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

lineagesRoute.post('/', async (c) => {
  const user = requireUser(c);
  const { db } = c.var;

  const body = await c.req.json<{
    name?: unknown;
    description?: unknown;
    visibility?: unknown;
    coverImageKey?: unknown;
  }>();

  if (typeof body.name !== 'string' || body.name.trim().length === 0) {
    throw new HTTPException(400, { message: 'Lineage name is required' });
  }
  const name = body.name.trim().slice(0, 120);
  const id = crypto.randomUUID();
  const slug = await uniqueSlug(db, name);

  await db.batch([
    db.insert(lineages).values({
      id,
      slug,
      name,
      description:
        typeof body.description === 'string'
          ? body.description.trim().slice(0, 2000)
          : null,
      visibility: parseVisibility(body.visibility),
      coverImageKey:
        typeof body.coverImageKey === 'string' ? body.coverImageKey : null,
      createdBy: user.id,
    }),
    db.insert(lineageAdmins).values({
      lineageId: id,
      userId: user.id,
      role: 'owner',
      invitedBy: user.id,
    }),
  ]);

  const lineage = await db.select().from(lineages).where(eq(lineages.id, id)).get();
  return c.json(
    {
      lineage: {
        ...lineage,
        role: 'owner' as const,
        permissions: { canApprove: true, canEdit: true, canDelete: true },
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

lineagesRoute.delete('/:id/history', async (c) => {
  const user = requireUser(c);
  const { db } = c.var;

  const lineage = await db
    .select()
    .from(lineages)
    .where(
      or(eq(lineages.id, c.req.param('id')), eq(lineages.slug, c.req.param('id'))),
    )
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

  const admins = await c.var.db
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
      createdAt: lineageAdmins.createdAt,
    })
    .from(lineageAdmins)
    .innerJoin(users, eq(lineageAdmins.userId, users.id))
    .where(eq(lineageAdmins.lineageId, access.lineage.id))
    .orderBy(lineageAdmins.createdAt);

  return c.json({ admins });
});

lineagesRoute.post('/:id/admins', async (c) => {
  const access = requireLineagePermission(
    await getLineageAccess(c.var.db, c.req.param('id'), c.var.user?.id ?? null),
    'canEdit',
  );
  const actor = requireUser(c);
  const { db } = c.var;

  const body = await c.req.json<{
    email?: unknown;
    role?: unknown;
    canApprove?: unknown;
    canEdit?: unknown;
    canDelete?: unknown;
  }>();
  if (typeof body.email !== 'string' || !body.email.includes('@')) {
    throw new HTTPException(400, { message: 'A valid email is required' });
  }
  const role = body.role === 'owner' ? 'owner' : body.role === 'member' ? 'member' : 'admin';
  if (role === 'owner' && access.role !== 'owner') {
    throw new HTTPException(403, { message: 'Only the owner can add another owner' });
  }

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

  const admin = await db
    .insert(lineageAdmins)
    .values({
      lineageId: access.lineage.id,
      userId: invitee.id,
      role,
      canApprove: role === 'member' ? false : body.canApprove !== false,
      canEdit: role === 'member' ? false : body.canEdit !== false,
      canDelete: role === 'member' ? false : body.canDelete === true,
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
      message: 'The lineage owner always has full permissions',
    });
  }

  const body = await c.req.json<{
    canApprove?: unknown;
    canEdit?: unknown;
    canDelete?: unknown;
  }>();

  const patch: Partial<typeof lineageAdmins.$inferInsert> = {};
  if (typeof body.canApprove === 'boolean') patch.canApprove = body.canApprove;
  if (typeof body.canEdit === 'boolean') patch.canEdit = body.canEdit;
  if (typeof body.canDelete === 'boolean') patch.canDelete = body.canDelete;

  if (Object.keys(patch).length === 0) {
    throw new HTTPException(400, { message: 'No permissions to update' });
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
    throw new HTTPException(404, { message: 'Admin not found' });
  }

  const adminUser = await db
    .select({ email: users.email, name: users.name, avatarUrl: users.avatarUrl })
    .from(users)
    .where(eq(users.id, targetUserId))
    .get();

  return c.json({ admin: { ...updated, ...adminUser } });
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
    throw new HTTPException(404, { message: 'Admin not found' });
  }

  return c.json({ ok: true });
});

export default lineagesRoute;
