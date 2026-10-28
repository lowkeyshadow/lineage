import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { and, desc, eq, or } from 'drizzle-orm';
import {
  persons,
  proposalChanges,
  proposals,
  relationships,
} from '../db/schema';
import {
  getLineageAccess,
  requireLineageAdmin,
  requireLineagePermission,
} from '../lib/access';
import type { AppEnv } from '../types';

const personsRoute = new Hono<AppEnv>();

const GENDERS = ['male', 'female', 'other', 'unknown'] as const;
const RELATIONSHIP_TYPES = ['parent', 'spouse', 'sibling', 'guardian'] as const;
const PERSON_COLUMNS = {
  name: 'name',
  maidenName: 'maiden_name',
  gender: 'gender',
  birthDate: 'birth_date',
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

type PersonInput = Record<string, unknown>;

function normalizePerson(payload: PersonInput) {
  return {
    name: requiredString(payload.name, 'Name', 160),
    maidenName: optionalString(payload.maidenName, 'Maiden name', 160),
    gender: normalizeGender(payload.gender) as
      | 'male'
      | 'female'
      | 'other'
      | 'unknown',
    birthDate: optionalString(payload.birthDate, 'Birth date', 40),
    deathDate: optionalString(payload.deathDate, 'Death date', 40),
    birthPlace: optionalString(payload.birthPlace, 'Birth place', 240),
    deathPlace: optionalString(payload.deathPlace, 'Death place', 240),
    bio: optionalString(payload.bio, 'Bio', 4000),
    photoKey: optionalString(payload.photoKey, 'Photo key', 1_000_000),
    positionX: optionalNumber(payload.positionX, 'positionX'),
    positionY: optionalNumber(payload.positionY, 'positionY'),
  };
}

personsRoute.post('/:lineageId/persons', async (c) => {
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
  } else {
    await db.insert(persons).values(personValues);
  }

  const person = await db
    .select()
    .from(persons)
    .where(eq(persons.id, personId))
    .get();

  return c.json({ person }, 201);
});

personsRoute.patch('/:lineageId/persons/:personId', async (c) => {
  const access = requireLineagePermission(
    await getLineageAccess(
      c.var.db,
      c.req.param('lineageId'),
      c.var.user?.id ?? null,
    ),
    'canEdit',
  );
  const { db } = c.var;
  const personId = c.req.param('personId');

  const existing = await db
    .select({ id: persons.id })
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
  if ('maidenName' in p) changes.maidenName = optionalString(p.maidenName, 'Maiden name', 160);
  if ('gender' in p) changes.gender = normalizeGender(p.gender) as typeof persons.$inferInsert.gender;
  if ('birthDate' in p) changes.birthDate = optionalString(p.birthDate, 'Birth date', 40);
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

  const person = await db
    .update(persons)
    .set(changes)
    .where(eq(persons.id, personId))
    .returning()
    .get();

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
      submitterName: proposals.submitterName,
      submitterEmail: proposals.submitterEmail,
      userId: proposals.userId,
      reviewedAt: proposals.reviewedAt,
      rejectReason: proposals.rejectReason,
      proposalCreatedAt: proposals.createdAt,
    })
    .from(proposalChanges)
    .innerJoin(proposals, eq(proposalChanges.proposalId, proposals.id))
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

personsRoute.delete('/:lineageId/persons/:personId', async (c) => {
  const access = requireLineagePermission(
    await getLineageAccess(
      c.var.db,
      c.req.param('lineageId'),
      c.var.user?.id ?? null,
    ),
    'canDelete',
  );

  const removed = await c.var.db
    .delete(persons)
    .where(
      and(
        eq(persons.id, c.req.param('personId')),
        eq(persons.lineageId, access.lineage.id),
      ),
    )
    .returning({ id: persons.id })
    .get();

  if (!removed) {
    throw new HTTPException(404, { message: 'Person not found' });
  }

  return c.json({ ok: true });
});

export default personsRoute;
