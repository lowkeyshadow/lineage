import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import {
  aliasedTable,
  and,
  count,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  ne,
  or,
  sql,
} from 'drizzle-orm';
import {
  lineages,
  persons,
  proposalChanges,
  proposals,
  relationships,
  users,
} from '../db/schema';
import {
  getLineageAccess,
  requireLineageAdmin,
  requireLineageOwner,
  requireLineagePermission,
} from '../lib/access';
import { requireUser } from '../lib/auth';
import type { Db } from '../db';
import { getPlanLimits, estimatePhotoBytes } from '../lib/plans';
import { treeMutationLimiter } from '../lib/rateLimit';
import type { AppEnv } from '../types';

const personsRoute = new Hono<AppEnv>();

const GENDERS = ['male', 'female', 'other', 'unknown'] as const;
const RELATIONSHIP_TYPES = ['parent', 'spouse', 'sibling', 'guardian'] as const;
const PERSON_COLUMNS = {
  name: 'name',
  nameAlt: 'name_alt',
  maidenName: 'maiden_name',
  maidenNameAlt: 'maiden_name_alt',
  gender: 'gender',
  birthDate: 'birth_date',
  birthOrder: 'birth_order',
  deathDate: 'death_date',
  birthPlace: 'birth_place',
  deathPlace: 'death_place',
  bio: 'bio',
  photoKey: 'photo_key',
  positionX: 'position_x',
  positionY: 'position_y',
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function optionalString(
  value: unknown,
  field: string,
  maxLength = 4000,
): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new HTTPException(400, { message: `${field} must be a string` });
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed.slice(0, maxLength) : null;
}

function requiredString(value: unknown, field: string, maxLength = 4000): string {
  const parsed = optionalString(value, field, maxLength);
  if (!parsed) throw new HTTPException(400, { message: `${field} is required` });
  return parsed;
}

function optionalNumber(value: unknown, field: string): number | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new HTTPException(400, { message: `${field} must be a number` });
  }
  return value;
}

function normalizeGender(value: unknown): string {
  if (value === undefined || value === null) return 'unknown';
  if (typeof value !== 'string' || !GENDERS.includes(value as (typeof GENDERS)[number])) {
    throw new HTTPException(400, { message: 'Invalid gender value' });
  }
  return value;
}

function normalizeType(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !RELATIONSHIP_TYPES.includes(value as (typeof RELATIONSHIP_TYPES)[number])
  ) {
    throw new HTTPException(400, { message: 'Invalid relationship type' });
  }
  return value;
}

async function inferParentChildRelationships(
  db: Db,
  lineageId: string,
  createdRel: { fromPersonId: string; toPersonId: string; type: string },
): Promise<Array<{ fromPersonId: string; toPersonId: string; type: 'parent' | 'sibling' }>> {
  const newLinks: Array<{ fromPersonId: string; toPersonId: string; type: 'parent' | 'sibling' }> = [];

  if (createdRel.type === 'sibling') {
    const personA = createdRel.fromPersonId;
    const personB = createdRel.toPersonId;

    // Transitive siblings: other siblings of personA should also be siblings of personB
    const otherSiblingsOfA = await db
      .select({
        fromId: relationships.fromPersonId,
        toId: relationships.toPersonId,
      })
      .from(relationships)
      .where(
        and(
          eq(relationships.lineageId, lineageId),
          eq(relationships.type, 'sibling'),
          or(
            eq(relationships.fromPersonId, personA),
            eq(relationships.toPersonId, personA),
          ),
        ),
      );

    const otherSibIds = new Set<string>();
    for (const r of otherSiblingsOfA) {
      if (r.fromId === personA && r.toId !== personA && r.toId !== personB) otherSibIds.add(r.toId);
      if (r.toId === personA && r.fromId !== personA && r.fromId !== personB) otherSibIds.add(r.fromId);
    }

    for (const sibId of otherSibIds) {
      const exists = await db
        .select({ id: relationships.id })
        .from(relationships)
        .where(
          and(
            eq(relationships.lineageId, lineageId),
            eq(relationships.type, 'sibling'),
            or(
              and(eq(relationships.fromPersonId, sibId), eq(relationships.toPersonId, personB)),
              and(eq(relationships.fromPersonId, personB), eq(relationships.toPersonId, sibId)),
            ),
          ),
        )
        .get();
      if (
        !exists &&
        !newLinks.some(
          (l) =>
            l.type === 'sibling' &&
            ((l.fromPersonId === sibId && l.toPersonId === personB) ||
              (l.fromPersonId === personB && l.toPersonId === sibId)),
        )
      ) {
        newLinks.push({ fromPersonId: sibId, toPersonId: personB, type: 'sibling' });
      }
    }

    // Parents of personA should also be parents of personB
    const parentsOfA = await db
      .select({ parentId: relationships.fromPersonId })
      .from(relationships)
      .where(
        and(
          eq(relationships.lineageId, lineageId),
          eq(relationships.toPersonId, personA),
          eq(relationships.type, 'parent'),
        ),
      );

    for (const { parentId } of parentsOfA) {
      if (parentId === personB) continue;
      const exists = await db
        .select({ id: relationships.id })
        .from(relationships)
        .where(
          and(
            eq(relationships.lineageId, lineageId),
            eq(relationships.fromPersonId, parentId),
            eq(relationships.toPersonId, personB),
            eq(relationships.type, 'parent'),
          ),
        )
        .get();
      if (!exists && !newLinks.some((l) => l.fromPersonId === parentId && l.toPersonId === personB)) {
        newLinks.push({ fromPersonId: parentId, toPersonId: personB, type: 'parent' });
      }
    }

    // Parents of personB should also be parents of personA
    const parentsOfB = await db
      .select({ parentId: relationships.fromPersonId })
      .from(relationships)
      .where(
        and(
          eq(relationships.lineageId, lineageId),
          eq(relationships.toPersonId, personB),
          eq(relationships.type, 'parent'),
        ),
      );

    for (const { parentId } of parentsOfB) {
      if (parentId === personA) continue;
      const exists = await db
        .select({ id: relationships.id })
        .from(relationships)
        .where(
          and(
            eq(relationships.lineageId, lineageId),
            eq(relationships.fromPersonId, parentId),
            eq(relationships.toPersonId, personA),
            eq(relationships.type, 'parent'),
          ),
        )
        .get();
      if (!exists && !newLinks.some((l) => l.fromPersonId === parentId && l.toPersonId === personA)) {
        newLinks.push({ fromPersonId: parentId, toPersonId: personA, type: 'parent' });
      }
    }
  } else if (createdRel.type === 'parent') {
    const parentId = createdRel.fromPersonId;
    const childId = createdRel.toPersonId;

    // Siblings of childId should also have parentId as parent
    const siblingRows = await db
      .select({
        fromId: relationships.fromPersonId,
        toId: relationships.toPersonId,
      })
      .from(relationships)
      .where(
        and(
          eq(relationships.lineageId, lineageId),
          eq(relationships.type, 'sibling'),
          or(
            eq(relationships.fromPersonId, childId),
            eq(relationships.toPersonId, childId),
          ),
        ),
      );

    const siblingIds = new Set<string>();
    for (const r of siblingRows) {
      if (r.fromId === childId && r.toId !== childId) siblingIds.add(r.toId);
      if (r.toId === childId && r.fromId !== childId) siblingIds.add(r.fromId);
    }

    for (const sibId of siblingIds) {
      if (sibId === parentId) continue;
      const exists = await db
        .select({ id: relationships.id })
        .from(relationships)
        .where(
          and(
            eq(relationships.lineageId, lineageId),
            eq(relationships.fromPersonId, parentId),
            eq(relationships.toPersonId, sibId),
            eq(relationships.type, 'parent'),
          ),
        )
        .get();
      if (!exists && !newLinks.some((l) => l.fromPersonId === parentId && l.toPersonId === sibId)) {
        newLinks.push({ fromPersonId: parentId, toPersonId: sibId, type: 'parent' });
      }
    }

    // Spouses of parentId should also be parents of childId
    const spouseRows = await db
      .select({
        fromId: relationships.fromPersonId,
        toId: relationships.toPersonId,
      })
      .from(relationships)
      .where(
        and(
          eq(relationships.lineageId, lineageId),
          eq(relationships.type, 'spouse'),
          or(
            eq(relationships.fromPersonId, parentId),
            eq(relationships.toPersonId, parentId),
          ),
        ),
      );

    const spouseIds = new Set<string>();
    for (const r of spouseRows) {
      if (r.fromId === parentId && r.toId !== parentId) spouseIds.add(r.toId);
      if (r.toId === parentId && r.fromId !== parentId) spouseIds.add(r.fromId);
    }

    for (const spId of spouseIds) {
      if (spId === childId) continue;
      const exists = await db
        .select({ id: relationships.id })
        .from(relationships)
        .where(
          and(
            eq(relationships.lineageId, lineageId),
            eq(relationships.fromPersonId, spId),
            eq(relationships.toPersonId, childId),
            eq(relationships.type, 'parent'),
          ),
        )
        .get();
      if (!exists && !newLinks.some((l) => l.fromPersonId === spId && l.toPersonId === childId)) {
        newLinks.push({ fromPersonId: spId, toPersonId: childId, type: 'parent' });
      }
    }

    // Other children of parentId (and of parentId's spouses) are siblings of childId!
    const allParentIds = Array.from(new Set<string>([parentId, ...spouseIds]));
    const otherChildrenRows = await db
      .select({
        otherChildId: relationships.toPersonId,
      })
      .from(relationships)
      .where(
        and(
          eq(relationships.lineageId, lineageId),
          eq(relationships.type, 'parent'),
          inArray(relationships.fromPersonId, allParentIds),
        ),
      );

    const otherChildIds = new Set<string>();
    for (const r of otherChildrenRows) {
      if (r.otherChildId !== childId) {
        otherChildIds.add(r.otherChildId);
      }
    }

    for (const otherId of otherChildIds) {
      const exists = await db
        .select({ id: relationships.id })
        .from(relationships)
        .where(
          and(
            eq(relationships.lineageId, lineageId),
            eq(relationships.type, 'sibling'),
            or(
              and(eq(relationships.fromPersonId, childId), eq(relationships.toPersonId, otherId)),
              and(eq(relationships.fromPersonId, otherId), eq(relationships.toPersonId, childId)),
            ),
          ),
        )
        .get();

      if (
        !exists &&
        !newLinks.some(
          (l) =>
            l.type === 'sibling' &&
            ((l.fromPersonId === childId && l.toPersonId === otherId) ||
              (l.fromPersonId === otherId && l.toPersonId === childId)),
        )
      ) {
        newLinks.push({ fromPersonId: otherId, toPersonId: childId, type: 'sibling' });
      }

      // Also ensure childId gets any other parents that otherId has
      const otherParents = await db
        .select({ parentId: relationships.fromPersonId })
        .from(relationships)
        .where(
          and(
            eq(relationships.lineageId, lineageId),
            eq(relationships.toPersonId, otherId),
            eq(relationships.type, 'parent'),
          ),
        );
      for (const { parentId: pId } of otherParents) {
        if (pId === childId) continue;
        const hasParent = await db
          .select({ id: relationships.id })
          .from(relationships)
          .where(
            and(
              eq(relationships.lineageId, lineageId),
              eq(relationships.fromPersonId, pId),
              eq(relationships.toPersonId, childId),
              eq(relationships.type, 'parent'),
            ),
          )
          .get();
        if (
          !hasParent &&
          !newLinks.some(
            (l) =>
              l.fromPersonId === pId &&
              l.toPersonId === childId &&
              l.type === 'parent',
          )
        ) {
          newLinks.push({ fromPersonId: pId, toPersonId: childId, type: 'parent' });
        }
      }
    }
  } else if (createdRel.type === 'spouse') {
    const personA = createdRel.fromPersonId;
    const personB = createdRel.toPersonId;

    for (const [p1, p2] of [[personA, personB], [personB, personA]]) {
      const childrenRows = await db
        .select({ childId: relationships.toPersonId })
        .from(relationships)
        .where(
          and(
            eq(relationships.lineageId, lineageId),
            eq(relationships.fromPersonId, p1),
            eq(relationships.type, 'parent'),
          ),
        );
      for (const { childId } of childrenRows) {
        if (childId === p2) continue;
        const otherParents = await db
          .select({ id: relationships.id })
          .from(relationships)
          .where(
            and(
              eq(relationships.lineageId, lineageId),
              eq(relationships.toPersonId, childId),
              eq(relationships.type, 'parent'),
              ne(relationships.fromPersonId, p1),
            ),
          );
        if (otherParents.length === 0) {
          const exists = await db
            .select({ id: relationships.id })
            .from(relationships)
            .where(
              and(
                eq(relationships.lineageId, lineageId),
                eq(relationships.fromPersonId, p2),
                eq(relationships.toPersonId, childId),
                eq(relationships.type, 'parent'),
              ),
            )
            .get();
          if (!exists && !newLinks.some((l) => l.fromPersonId === p2 && l.toPersonId === childId)) {
            newLinks.push({ fromPersonId: p2, toPersonId: childId, type: 'parent' });
          }
        }
      }
    }
  }

  return newLinks;
}

type PersonInput = Record<string, unknown>;

function normalizePerson(payload: PersonInput) {
  return {
    name: requiredString(payload.name, 'Name', 160),
    nameAlt: optionalString(payload.nameAlt, 'Secondary name', 160),
    maidenName: optionalString(payload.maidenName, 'Maiden name', 160),
    maidenNameAlt: optionalString(payload.maidenNameAlt, 'Secondary maiden name', 160),
    gender: normalizeGender(payload.gender) as
      | 'male'
      | 'female'
      | 'other'
      | 'unknown',
    birthDate: optionalString(payload.birthDate, 'Birth date', 40),
    birthOrder: optionalNumber(payload.birthOrder, 'Birth order'),
    deathDate: optionalString(payload.deathDate, 'Death date', 40),
    birthPlace: optionalString(payload.birthPlace, 'Birth place', 240),
    deathPlace: optionalString(payload.deathPlace, 'Death place', 240),
    bio: optionalString(payload.bio, 'Bio', 4000),
    photoKey: optionalString(payload.photoKey, 'Photo key', 1_000_000),
    positionX: optionalNumber(payload.positionX, 'positionX'),
    positionY: optionalNumber(payload.positionY, 'positionY'),
  };
}

personsRoute.post('/:lineageId/persons', treeMutationLimiter, async (c) => {
  const access = requireLineagePermission(
    await getLineageAccess(
      c.var.db,
      c.req.param('lineageId'),
      c.var.user?.id ?? null,
    ),
    'canEdit',
  );
  const actor = c.var.user!;
  const { db } = c.var;

  const body = await c.req.json<{
    person?: unknown;
    relation?: unknown;
  }>();

  if (!isRecord(body.person)) {
    throw new HTTPException(400, { message: 'Person details are required' });
  }

  const input = normalizePerson(body.person);
  const personId = crypto.randomUUID();
  const lineageId = access.lineage.id;

  let relation: {
    type: string;
    fromPersonId: string;
    toPersonId: string;
  } | null = null;

  if (body.relation !== undefined && body.relation !== null) {
    if (!isRecord(body.relation)) {
      throw new HTTPException(400, { message: 'Invalid relation' });
    }
    const requestType = body.relation.type;
    const anchorPersonId = requiredString(
      body.relation.anchorPersonId,
      'anchorPersonId',
      64,
    );
    if (!['parent', 'child', 'spouse', 'sibling'].includes(String(requestType))) {
      throw new HTTPException(400, { message: 'Invalid relation type' });
    }

    const anchor = await db
      .select({ id: persons.id })
      .from(persons)
      .where(and(eq(persons.id, anchorPersonId), eq(persons.lineageId, lineageId)))
      .get();
    if (!anchor) {
      throw new HTTPException(400, { message: 'Anchor person is not in this lineage' });
    }

    switch (requestType) {
      case 'parent':
        relation = { type: 'parent', fromPersonId: personId, toPersonId: anchorPersonId };
        break;
      case 'child':
        relation = { type: 'parent', fromPersonId: anchorPersonId, toPersonId: personId };
        break;
      case 'spouse':
        relation = { type: 'spouse', fromPersonId: personId, toPersonId: anchorPersonId };
        break;
      default:
        relation = { type: 'sibling', fromPersonId: personId, toPersonId: anchorPersonId };
        break;
    }
  }

  const personValues = {
    id: personId,
    lineageId,
    ...input,
    createdBy: actor.id,
  };

  const personCountResult = await db
    .select({ total: count() })
    .from(persons)
    .where(and(eq(persons.lineageId, lineageId), isNull(persons.deletedAt)));
  const activeCount = Number(personCountResult[0]?.total ?? 0);
  if (activeCount >= access.lineage.maxPersons) {
    throw new HTTPException(403, {
      message: `Relative limit reached (${access.lineage.maxPersons} for this lineage). Upgrade to Pro to add more relatives.`,
    });
  }

  if (input.photoKey) {
    const photoBytes = estimatePhotoBytes(input.photoKey);
    if (
      access.lineage.storageUsedBytes + photoBytes >
      access.lineage.storageLimitBytes
    ) {
      throw new HTTPException(413, {
        message:
          'Lineage storage quota exceeded. Upgrade to Pro for more space.',
      });
    }
    await db
      .update(lineages)
      .set({
        storageUsedBytes: sql`${lineages.storageUsedBytes} + ${photoBytes}`,
        updatedAt: new Date(),
      })
      .where(eq(lineages.id, lineageId));
  }

  if (relation) {
    await db.batch([
      db.insert(persons).values(personValues),
      db.insert(relationships).values({
        lineageId,
        fromPersonId: relation.fromPersonId,
        toPersonId: relation.toPersonId,
        type: normalizeType(relation.type) as typeof relationships.$inferInsert.type,
      }),
    ]);

    const inferred = await inferParentChildRelationships(db, lineageId, {
      fromPersonId: relation.fromPersonId,
      toPersonId: relation.toPersonId,
      type: relation.type,
    });
    if (inferred.length > 0) {
      await db.batch(
        inferred.map((link) =>
          db.insert(relationships).values({
            lineageId,
            fromPersonId: link.fromPersonId,
            toPersonId: link.toPersonId,
            type: link.type as typeof relationships.$inferInsert.type,
          }),
        ) as [any, ...any[]],
      );
    }
  } else {
    await db.insert(persons).values(personValues);
  }

  const person = await db
    .select()
    .from(persons)
    .where(eq(persons.id, personId))
    .get();

  const isOwner = access.role === 'owner';
  const roleLabel = isOwner ? 'Creator' : 'Admin';
  const auditProposalId = crypto.randomUUID();
  const now = new Date();
  await db.batch([
    db.insert(proposals).values({
      id: auditProposalId,
      lineageId,
      userId: actor?.id ?? null,
      submitterName: actor?.name ?? roleLabel,
      submitterEmail: actor?.email ?? null,
      note: `Direct addition by ${roleLabel}`,
      status: 'approved',
      turnstileVerified: true,
      reviewedBy: actor?.id ?? null,
      reviewedAt: now,
      reviewNote: `Applied directly by ${roleLabel}`,
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(proposalChanges).values({
      id: crypto.randomUUID(),
      proposalId: auditProposalId,
      entity: 'person',
      action: 'create',
      entityId: personId,
      payload: input as Record<string, unknown>,
      createdAt: now,
    }),
  ]);

  return c.json({ person }, 201);
});

personsRoute.patch('/:lineageId/persons/:personId', treeMutationLimiter, async (c) => {
  const access = requireLineagePermission(
    await getLineageAccess(
      c.var.db,
      c.req.param('lineageId'),
      c.var.user?.id ?? null,
    ),
    'canEdit',
  );
  const { db } = c.var;
  const actor = c.var.user;
  const personId = c.req.param('personId');

  const existing = await db
    .select({ id: persons.id, photoKey: persons.photoKey })
    .from(persons)
    .where(and(eq(persons.id, personId), eq(persons.lineageId, access.lineage.id)))
    .get();
  if (!existing) {
    throw new HTTPException(404, { message: 'Person not found' });
  }

  const body = await c.req.json<{ person?: unknown }>();
  if (!isRecord(body.person)) {
    throw new HTTPException(400, { message: 'Person details are required' });
  }

  const changes: Partial<typeof persons.$inferInsert> = {};
  const p = body.person;
  if ('name' in p) changes.name = requiredString(p.name, 'Name', 160);
  if ('nameAlt' in p) changes.nameAlt = optionalString(p.nameAlt, 'Secondary name', 160);
  if ('maidenName' in p) changes.maidenName = optionalString(p.maidenName, 'Maiden name', 160);
  if ('maidenNameAlt' in p) changes.maidenNameAlt = optionalString(p.maidenNameAlt, 'Secondary maiden name', 160);
  if ('gender' in p) changes.gender = normalizeGender(p.gender) as typeof persons.$inferInsert.gender;
  if ('birthDate' in p) changes.birthDate = optionalString(p.birthDate, 'Birth date', 40);
  if ('birthOrder' in p) changes.birthOrder = optionalNumber(p.birthOrder, 'Birth order');
  if ('deathDate' in p) changes.deathDate = optionalString(p.deathDate, 'Death date', 40);
  if ('birthPlace' in p) changes.birthPlace = optionalString(p.birthPlace, 'Birth place', 240);
  if ('deathPlace' in p) changes.deathPlace = optionalString(p.deathPlace, 'Death place', 240);
  if ('bio' in p) changes.bio = optionalString(p.bio, 'Bio', 4000);
  if ('photoKey' in p) changes.photoKey = optionalString(p.photoKey, 'Photo key', 1_000_000);
  if ('positionX' in p) changes.positionX = optionalNumber(p.positionX, 'positionX');
  if ('positionY' in p) changes.positionY = optionalNumber(p.positionY, 'positionY');

  if (Object.keys(changes).length === 0) {
    throw new HTTPException(400, { message: 'No fields to update' });
  }
  changes.updatedAt = new Date();

  if ('photoKey' in changes) {
    const newBytes = estimatePhotoBytes(changes.photoKey ?? undefined);
    const oldBytes = estimatePhotoBytes(existing.photoKey ?? undefined);
    const delta = newBytes - oldBytes;
    if (delta > 0) {
      if (access.lineage.storageUsedBytes + delta > access.lineage.storageLimitBytes) {
        throw new HTTPException(413, {
          message:
            'Lineage storage quota exceeded. Upgrade to Pro for more space.',
        });
      }
      await db
        .update(lineages)
        .set({
          storageUsedBytes: sql`${lineages.storageUsedBytes} + ${delta}`,
          updatedAt: new Date(),
        })
        .where(eq(lineages.id, access.lineage.id));
    } else if (delta < 0) {
      await db
        .update(lineages)
        .set({
          storageUsedBytes: sql`MAX(0, ${lineages.storageUsedBytes} + ${delta})`,
          updatedAt: new Date(),
        })
        .where(eq(lineages.id, access.lineage.id));
    }
  }

  const person = await db
    .update(persons)
    .set(changes)
    .where(eq(persons.id, personId))
    .returning()
    .get();

  const isOwner = access.role === 'owner';
  const roleLabel = isOwner ? 'Creator' : 'Admin';
  const auditProposalId = crypto.randomUUID();
  const now = new Date();
  await db.batch([
    db.insert(proposals).values({
      id: auditProposalId,
      lineageId: access.lineage.id,
      userId: actor?.id ?? null,
      submitterName: actor?.name ?? roleLabel,
      submitterEmail: actor?.email ?? null,
      note: `Direct edit by ${roleLabel}`,
      status: 'approved',
      turnstileVerified: true,
      reviewedBy: actor?.id ?? null,
      reviewedAt: now,
      reviewNote: `Applied directly by ${roleLabel}`,
      createdAt: now,
      updatedAt: now,
    }),
    db.insert(proposalChanges).values({
      id: crypto.randomUUID(),
      proposalId: auditProposalId,
      entity: 'person',
      action: 'update',
      entityId: personId,
      payload: changes as Record<string, unknown>,
      createdAt: now,
    }),
  ]);

  return c.json({ person });
});

personsRoute.get('/:lineageId/persons/:personId/history', async (c) => {
  const access = requireLineageAdmin(
    await getLineageAccess(
      c.var.db,
      c.req.param('lineageId'),
      c.var.user?.id ?? null,
    ),
  );
  const personId = c.req.param('personId');
  const submitterUser = aliasedTable(users, 'submitter_users');
  const reviewerUser = aliasedTable(users, 'reviewer_users');

  const rows = await c.var.db
    .select({
      changeId: proposalChanges.id,
      proposalId: proposalChanges.proposalId,
      entity: proposalChanges.entity,
      action: proposalChanges.action,
      entityId: proposalChanges.entityId,
      payload: proposalChanges.payload,
      changeCreatedAt: proposalChanges.createdAt,
      status: proposals.status,
      note: proposals.note,
      submitterName: sql`COALESCE(${submitterUser.name}, ${proposals.submitterName})`,
      submitterEmail: sql`COALESCE(${submitterUser.email}, ${proposals.submitterEmail})`,
      userId: proposals.userId,
      reviewerName: reviewerUser.name,
      reviewerEmail: reviewerUser.email,
      reviewedBy: proposals.reviewedBy,
      reviewedAt: proposals.reviewedAt,
      reviewNote: proposals.reviewNote,
      rejectReason: proposals.rejectReason,
      proposalCreatedAt: proposals.createdAt,
      submitterRole: sql<
        'owner' | 'admin' | 'contributor'
      >`CASE WHEN ${proposals.userId} = ${access.lineage.createdBy} THEN 'owner' WHEN ${proposals.userId} IS NOT NULL THEN 'admin' ELSE 'contributor' END`,
      reviewerRole: sql<
        'owner' | 'admin' | null
      >`CASE WHEN ${proposals.reviewedBy} = ${access.lineage.createdBy} THEN 'owner' WHEN ${proposals.reviewedBy} IS NOT NULL THEN 'admin' ELSE NULL END`,
    })
    .from(proposalChanges)
    .innerJoin(proposals, eq(proposalChanges.proposalId, proposals.id))
    .leftJoin(submitterUser, eq(proposals.userId, submitterUser.id))
    .leftJoin(reviewerUser, eq(proposals.reviewedBy, reviewerUser.id))
    .where(
      and(
        eq(proposals.lineageId, access.lineage.id),
        or(
          eq(proposalChanges.entityId, personId),
          eq(proposalChanges.proposalId, personId),
        ),
      ),
    )
    .orderBy(desc(proposals.createdAt));

  const safePayload = (raw: unknown): Record<string, unknown> | null => {
    if (!raw) return null;
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        return typeof parsed === 'object' && parsed !== null
          ? (parsed as Record<string, unknown>)
          : null;
      } catch {
        return null;
      }
    }
    return typeof raw === 'object' && raw !== null
      ? (raw as Record<string, unknown>)
      : null;
  };

  const history = rows.map((row) => ({
    ...row,
    payload: safePayload(row.payload),
  }));

  return c.json({ history });
});

personsRoute.post(
  '/:lineageId/persons/:personId/history/:changeId/apply',
  treeMutationLimiter,
  async (c) => {
    const access = await getLineageAccess(
      c.var.db,
      c.req.param('lineageId'),
      c.var.user?.id ?? null,
    );
    if (
      !access ||
      access.role !== 'owner' ||
      access.lineage.createdBy !== c.var.user?.id
    ) {
      throw new HTTPException(403, {
        message: 'Only the lineage creator can restore or apply historical changes',
      });
    }

    const { db } = c.var;
    const personId = c.req.param('personId');
    const changeId = c.req.param('changeId');

    const change = await db
      .select({
        id: proposalChanges.id,
        proposalId: proposalChanges.proposalId,
        entityId: proposalChanges.entityId,
        payload: proposalChanges.payload,
      })
      .from(proposalChanges)
      .innerJoin(proposals, eq(proposalChanges.proposalId, proposals.id))
      .where(
        and(
          eq(proposals.lineageId, access.lineage.id),
          eq(proposalChanges.id, changeId),
          or(
            eq(proposalChanges.entityId, personId),
            eq(proposalChanges.proposalId, personId),
          ),
        ),
      )
      .get();
    if (!change) {
      throw new HTTPException(404, { message: 'Historical change not found' });
    }

    const existing = await db
      .select()
      .from(persons)
      .where(
        and(eq(persons.id, personId), eq(persons.lineageId, access.lineage.id)),
      )
      .get();
    if (!existing) {
      throw new HTTPException(404, { message: 'Person not found' });
    }

    const body = await c.req
      .json<{ mode?: 'all' | 'photo' | 'info' }>()
      .catch(() => ({}) as { mode?: 'all' | 'photo' | 'info' });
    const mode = body.mode ?? 'all';
    if (mode !== 'all' && mode !== 'photo' && mode !== 'info') {
      throw new HTTPException(400, { message: 'Invalid apply mode' });
    }

    let payload: Record<string, unknown> = {};
    const rawPayload = change.payload;
    if (typeof rawPayload === 'string') {
      try {
        const parsed = JSON.parse(rawPayload);
        if (isRecord(parsed)) payload = parsed;
      } catch {
        payload = {};
      }
    } else if (isRecord(rawPayload)) {
      payload = rawPayload;
    }

    const changes: Partial<typeof persons.$inferInsert> = {};

    if ((mode === 'photo' || mode === 'all') && 'photoKey' in payload) {
      changes.photoKey = optionalString(
        payload.photoKey,
        'Photo key',
        1_000_000,
      );
    }

    if (mode === 'info' || mode === 'all') {
      if ('name' in payload) changes.name = requiredString(payload.name, 'Name', 160);
      if ('nameAlt' in payload)
        changes.nameAlt = optionalString(payload.nameAlt, 'Secondary name', 160);
      if ('maidenName' in payload)
        changes.maidenName = optionalString(payload.maidenName, 'Maiden name', 160);
      if ('maidenNameAlt' in payload)
        changes.maidenNameAlt = optionalString(
          payload.maidenNameAlt,
          'Secondary maiden name',
          160,
        );
      if ('gender' in payload)
        changes.gender = normalizeGender(
          payload.gender,
        ) as typeof persons.$inferInsert.gender;
      if ('birthDate' in payload)
        changes.birthDate = optionalString(payload.birthDate, 'Birth date', 40);
      if ('birthOrder' in payload)
        changes.birthOrder = optionalNumber(payload.birthOrder, 'Birth order');
      if ('deathDate' in payload)
        changes.deathDate = optionalString(payload.deathDate, 'Death date', 40);
      if ('birthPlace' in payload)
        changes.birthPlace = optionalString(payload.birthPlace, 'Birth place', 240);
      if ('deathPlace' in payload)
        changes.deathPlace = optionalString(payload.deathPlace, 'Death place', 240);
      if ('bio' in payload) changes.bio = optionalString(payload.bio, 'Bio', 4000);
    }

    if (Object.keys(changes).length === 0) {
      throw new HTTPException(400, {
        message:
          mode === 'photo'
            ? 'No photo found in this historical change'
            : 'No applicable details found in this historical change',
      });
    }

    changes.updatedAt = new Date();

    if ('photoKey' in changes) {
      const newBytes = estimatePhotoBytes(changes.photoKey ?? undefined);
      const oldBytes = estimatePhotoBytes(existing.photoKey ?? undefined);
      const delta = newBytes - oldBytes;
      if (delta > 0) {
        if (
          access.lineage.storageUsedBytes + delta >
          access.lineage.storageLimitBytes
        ) {
          throw new HTTPException(413, {
            message:
              'Lineage storage quota exceeded. Upgrade to Pro for more space.',
          });
        }
        await db
          .update(lineages)
          .set({
            storageUsedBytes: sql`${lineages.storageUsedBytes} + ${delta}`,
            updatedAt: new Date(),
          })
          .where(eq(lineages.id, access.lineage.id));
      } else if (delta < 0) {
        await db
          .update(lineages)
          .set({
            storageUsedBytes: sql`MAX(0, ${lineages.storageUsedBytes} + ${delta})`,
            updatedAt: new Date(),
          })
          .where(eq(lineages.id, access.lineage.id));
      }
    }

    const person = await db
      .update(persons)
      .set(changes)
      .where(eq(persons.id, personId))
      .returning()
      .get();

    const actor = c.var.user;
    const auditProposalId = crypto.randomUUID();
    const now = new Date();
    await db.batch([
      db.insert(proposals).values({
        id: auditProposalId,
        lineageId: access.lineage.id,
        userId: actor?.id ?? null,
        submitterName: actor?.name ?? 'Creator',
        submitterEmail: actor?.email ?? null,
        note: 'Restored from history by Creator',
        status: 'approved',
        turnstileVerified: true,
        reviewedBy: actor?.id ?? null,
        reviewedAt: now,
        reviewNote: 'Applied directly by Creator',
        createdAt: now,
        updatedAt: now,
      }),
      db.insert(proposalChanges).values({
        id: crypto.randomUUID(),
        proposalId: auditProposalId,
        entity: 'person',
        action: 'update',
        entityId: personId,
        payload: changes as Record<string, unknown>,
        createdAt: now,
      }),
    ]);

    return c.json({ person, appliedMode: mode });
  },
);

personsRoute.delete('/:lineageId/persons/:personId', treeMutationLimiter, async (c) => {
  const access = requireLineagePermission(
    await getLineageAccess(
      c.var.db,
      c.req.param('lineageId'),
      c.var.user?.id ?? null,
    ),
    'canDelete',
  );
  const actor = requireUser(c);
  const { db } = c.var;
  const personId = c.req.param('personId');

  const now = new Date();
  const softDeleted = await db
    .update(persons)
    .set({ deletedAt: now, deletedBy: actor.id, updatedAt: now })
    .where(
      and(
        eq(persons.id, personId),
        eq(persons.lineageId, access.lineage.id),
        isNull(persons.deletedAt),
      ),
    )
    .returning({ id: persons.id })
    .get();

  if (!softDeleted) {
    throw new HTTPException(404, { message: 'Person not found' });
  }

  return c.json({ ok: true, softDeleted: true });
});

personsRoute.get('/:lineageId/bin', async (c) => {
  const access = requireLineagePermission(
    await getLineageAccess(
      c.var.db,
      c.req.param('lineageId'),
      c.var.user?.id ?? null,
    ),
    'canDelete',
  );

  const rows = await c.var.db
    .select({
      id: persons.id,
      name: persons.name,
      gender: persons.gender,
      birthDate: persons.birthDate,
      deathDate: persons.deathDate,
      photoKey: persons.photoKey,
      deletedAt: persons.deletedAt,
      deletedBy: persons.deletedBy,
      deleterName: users.name,
      deleterEmail: users.email,
      deleterAvatarUrl: users.avatarUrl,
    })
    .from(persons)
    .leftJoin(users, eq(persons.deletedBy, users.id))
    .where(
      and(
        eq(persons.lineageId, access.lineage.id),
        isNotNull(persons.deletedAt),
      ),
    )
    .orderBy(desc(persons.deletedAt));

  return c.json({ bin: rows });
});

personsRoute.post('/:lineageId/bin/:personId/restore', async (c) => {
  const access = requireLineagePermission(
    await getLineageAccess(
      c.var.db,
      c.req.param('lineageId'),
      c.var.user?.id ?? null,
    ),
    'canDelete',
  );

  const restored = await c.var.db
    .update(persons)
    .set({ deletedAt: null, deletedBy: null, updatedAt: new Date() })
    .where(
      and(
        eq(persons.id, c.req.param('personId')),
        eq(persons.lineageId, access.lineage.id),
        isNotNull(persons.deletedAt),
      ),
    )
    .returning({ id: persons.id })
    .get();

  if (!restored) {
    throw new HTTPException(404, { message: 'Person not found in the bin' });
  }

  return c.json({ ok: true });
});

personsRoute.delete('/:lineageId/bin/:personId', async (c) => {
  const access = requireLineageOwner(
    await getLineageAccess(
      c.var.db,
      c.req.param('lineageId'),
      c.var.user?.id ?? null,
    ),
  );
  const actor = requireUser(c);

  if (access.lineage.createdBy !== actor.id) {
    throw new HTTPException(403, {
      message: 'Only the original lineage creator can permanently delete records',
    });
  }

  const purged = await c.var.db
    .delete(persons)
    .where(
      and(
        eq(persons.id, c.req.param('personId')),
        eq(persons.lineageId, access.lineage.id),
        isNotNull(persons.deletedAt),
      ),
    )
    .returning({ id: persons.id, photoKey: persons.photoKey })
    .get();

  if (!purged) {
    throw new HTTPException(404, { message: 'Person not found in the bin' });
  }

  const reclaimed = estimatePhotoBytes(purged.photoKey ?? undefined);
  if (reclaimed > 0) {
    if (
      c.env.MEDIA_BUCKET &&
      purged.photoKey &&
      !purged.photoKey.startsWith('data:image/')
    ) {
      try {
        await c.env.MEDIA_BUCKET.delete(purged.photoKey);
      } catch (error) {
        console.error('Failed to delete media from R2', error);
      }
    }
    await c.var.db
      .update(lineages)
      .set({
        storageUsedBytes: sql`MAX(0, ${lineages.storageUsedBytes} - ${reclaimed})`,
        updatedAt: new Date(),
      })
      .where(eq(lineages.id, access.lineage.id));
  }

  return c.json({ ok: true, permanentlyDeleted: true });
});

personsRoute.delete('/:lineageId/bin', async (c) => {
  const access = requireLineageOwner(
    await getLineageAccess(
      c.var.db,
      c.req.param('lineageId'),
      c.var.user?.id ?? null,
    ),
  );
  const actor = requireUser(c);

  if (access.lineage.createdBy !== actor.id) {
    throw new HTTPException(403, {
      message: 'Only the original lineage creator can permanently empty the bin',
    });
  }

  const purged = await c.var.db
    .delete(persons)
    .where(
      and(
        eq(persons.lineageId, access.lineage.id),
        isNotNull(persons.deletedAt),
      ),
    )
    .returning({ photoKey: persons.photoKey })
    .all();

  if (purged.length > 0 && c.env.MEDIA_BUCKET) {
    let reclaimed = 0;
    for (const p of purged) {
      const bytes = estimatePhotoBytes(p.photoKey ?? undefined);
      if (bytes > 0) reclaimed += bytes;
      if (p.photoKey && !p.photoKey.startsWith('data:image/')) {
        try {
          await c.env.MEDIA_BUCKET.delete(p.photoKey);
        } catch (error) {
          console.error('Failed to delete media from R2', error);
        }
      }
    }

    if (reclaimed > 0) {
      await c.var.db
        .update(lineages)
        .set({
          storageUsedBytes: sql`MAX(0, ${lineages.storageUsedBytes} - ${reclaimed})`,
          updatedAt: new Date(),
        })
        .where(eq(lineages.id, access.lineage.id));
    }
  }

  return c.json({ ok: true });
});

personsRoute.post(
  '/:lineageId/relationships',
  treeMutationLimiter,
  async (c) => {
    const access = requireLineagePermission(
      await getLineageAccess(
        c.var.db,
        c.req.param('lineageId'),
        c.var.user?.id ?? null,
      ),
      'canEdit',
    );
    const { db } = c.var;

    const body = await c.req.json<{
      fromPersonId?: unknown;
      toPersonId?: unknown;
      type?: unknown;
      label?: unknown;
    }>();

    const fromPersonId = requiredString(body.fromPersonId, 'fromPersonId', 64);
    const toPersonId = requiredString(body.toPersonId, 'toPersonId', 64);
    const type = normalizeType(body.type);
    const label = optionalString(body.label, 'label', 120);

    const [fromPerson, toPerson] = await Promise.all([
      db
        .select({ id: persons.id })
        .from(persons)
        .where(
          and(
            eq(persons.id, fromPersonId),
            eq(persons.lineageId, access.lineage.id),
            isNull(persons.deletedAt),
          ),
        )
        .get(),
      db
        .select({ id: persons.id })
        .from(persons)
        .where(
          and(
            eq(persons.id, toPersonId),
            eq(persons.lineageId, access.lineage.id),
            isNull(persons.deletedAt),
          ),
        )
        .get(),
    ]);

    if (!fromPerson || !toPerson) {
      throw new HTTPException(400, {
        message: 'Both relatives must exist in this lineage',
      });
    }
    if (fromPersonId === toPersonId) {
      throw new HTTPException(400, {
        message: 'A person cannot be connected to themselves',
      });
    }

    const isSymmetric = type === 'spouse' || type === 'sibling';
    const existing = await db
      .select({ id: relationships.id })
      .from(relationships)
      .where(
        and(
          eq(relationships.lineageId, access.lineage.id),
          eq(relationships.type, type as typeof relationships.$inferInsert.type),
          isSymmetric
            ? or(
                and(
                  eq(relationships.fromPersonId, fromPersonId),
                  eq(relationships.toPersonId, toPersonId),
                ),
                and(
                  eq(relationships.fromPersonId, toPersonId),
                  eq(relationships.toPersonId, fromPersonId),
                ),
              )
            : and(
                eq(relationships.fromPersonId, fromPersonId),
                eq(relationships.toPersonId, toPersonId),
              ),
        ),
      )
      .get();
    if (existing) {
      throw new HTTPException(409, { message: 'That connection already exists' });
    }

    const relationship = await db
      .insert(relationships)
      .values({
        lineageId: access.lineage.id,
        fromPersonId,
        toPersonId,
        type: type as typeof relationships.$inferInsert.type,
        label,
      })
      .returning()
      .get();

    const inferred = await inferParentChildRelationships(db, access.lineage.id, {
      fromPersonId,
      toPersonId,
      type,
    });
    if (inferred.length > 0) {
      await db.batch(
        inferred.map((link) =>
          db.insert(relationships).values({
            lineageId: access.lineage.id,
            fromPersonId: link.fromPersonId,
            toPersonId: link.toPersonId,
            type: link.type as typeof relationships.$inferInsert.type,
          }),
        ) as [any, ...any[]],
      );
    }

    return c.json({ relationship }, 201);
  },
);

personsRoute.delete(
  '/:lineageId/relationships/:relationshipId',
  treeMutationLimiter,
  async (c) => {
    const access = requireLineagePermission(
      await getLineageAccess(
        c.var.db,
        c.req.param('lineageId'),
        c.var.user?.id ?? null,
      ),
      'canEdit',
    );

    const existingRel = await c.var.db
      .select()
      .from(relationships)
      .where(
        and(
          eq(relationships.id, c.req.param('relationshipId')),
          eq(relationships.lineageId, access.lineage.id),
        ),
      )
      .get();

    if (!existingRel) {
      throw new HTTPException(404, { message: 'Connection not found' });
    }

    const symmetric =
      existingRel.type === 'spouse' || existingRel.type === 'sibling';

    await c.var.db.batch([
      c.var.db
        .delete(relationships)
        .where(
          and(
            eq(relationships.id, existingRel.id),
            eq(relationships.lineageId, access.lineage.id),
          ),
        ),
      ...(symmetric
        ? [
            c.var.db.delete(relationships).where(
              and(
                eq(relationships.lineageId, access.lineage.id),
                eq(relationships.type, existingRel.type),
                eq(relationships.fromPersonId, existingRel.toPersonId),
                eq(relationships.toPersonId, existingRel.fromPersonId),
              ),
            ),
          ]
        : []),
    ] as [any, ...any[]]);

    return c.json({ ok: true });
  },
);

export default personsRoute;
