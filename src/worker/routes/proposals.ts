import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, or } from 'drizzle-orm';
import {
  lineages,
  persons,
  proposalChanges,
  proposals,
  relationships,
  users,
} from '../db/schema';
import {
  canViewLineage,
  getLineageAccess,
  requireLineageAdmin,
  requireLineagePermission,
} from '../lib/access';
import { requireUser } from '../lib/auth';
import { getPlanLimits } from '../lib/plans';
import { verifyTurnstile } from '../lib/turnstile';
import { proposalSubmissionLimiter } from '../lib/rateLimit';
import type { Db } from '../db';
import type { AppEnv } from '../types';

const proposalsRoute = new Hono<AppEnv>();

type Entity = 'person' | 'relationship';
type Action = 'create' | 'update' | 'delete';

interface NormalizedChange {
  entity: Entity;
  action: Action;
  entityId: string | null;
  payload: Record<string, unknown> | null;
}

const ENTITIES: Entity[] = ['person', 'relationship'];
const ACTIONS: Action[] = ['create', 'update', 'delete'];
const RELATIONSHIP_TYPES = ['parent', 'spouse', 'sibling', 'guardian'] as const;
const GENDERS = ['male', 'female', 'other', 'unknown'] as const;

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

const RELATIONSHIP_COLUMNS = {
  fromPersonId: 'from_person_id',
  toPersonId: 'to_person_id',
  type: 'type',
  label: 'label',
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
  if (!parsed) {
    throw new HTTPException(400, { message: `${field} is required` });
  }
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

function normalizeRelationshipType(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !RELATIONSHIP_TYPES.includes(value as (typeof RELATIONSHIP_TYPES)[number])
  ) {
    throw new HTTPException(400, {
      message: `Relationship type must be one of: ${RELATIONSHIP_TYPES.join(', ')}`,
    });
  }
  return value;
}

function normalizeChanges(input: unknown): NormalizedChange[] {
  if (!Array.isArray(input) || input.length === 0) {
    throw new HTTPException(400, { message: 'At least one change is required' });
  }
  if (input.length > 50) {
    throw new HTTPException(400, { message: 'A proposal may contain at most 50 changes' });
  }

  return input.map((raw, index) => {
    if (!isRecord(raw)) {
      throw new HTTPException(400, { message: `Change ${index} is invalid` });
    }
    const entity = raw.entity;
    const action = raw.action;
    if (!ENTITIES.includes(entity as Entity)) {
      throw new HTTPException(400, {
        message: `Change ${index} has an invalid entity`,
      });
    }
    if (!ACTIONS.includes(action as Action)) {
      throw new HTTPException(400, {
        message: `Change ${index} has an invalid action`,
      });
    }

    const payload = raw.payload === undefined || raw.payload === null ? null : raw.payload;
    if (payload !== null && !isRecord(payload)) {
      throw new HTTPException(400, {
        message: `Change ${index} payload must be an object`,
      });
    }

    const entityId =
      raw.entityId === undefined || raw.entityId === null
        ? null
        : String(raw.entityId);

    if (action !== 'create' && !entityId) {
      throw new HTTPException(400, {
        message: `Change ${index} requires an entityId`,
      });
    }

    return {
      entity: entity as Entity,
      action: action as Action,
      entityId,
      payload,
    };
  });
}

async function assertPersonInLineage(
  db: Db,
  lineageId: string,
  personId: string,
  label: string,
): Promise<void> {
  const person = await db
    .select({ id: persons.id })
    .from(persons)
    .where(and(eq(persons.id, personId), eq(persons.lineageId, lineageId)))
    .get();
  if (!person) {
    throw new HTTPException(400, { message: `${label} is not in this lineage` });
  }
}

async function buildApplyStatements(
  c: { env: AppEnv['Bindings'] },
  db: Db,
  lineageId: string,
  reviewerId: string,
  changes: Array<typeof proposalChanges.$inferSelect>,
): Promise<D1PreparedStatement[]> {
  const statements: D1PreparedStatement[] = [];
  const tempIdToDbId = new Map<string, string>();

  const registerTempId = (tempId: string | null | undefined, dbId: string) => {
    if (!tempId) return;
    tempIdToDbId.set(tempId, dbId);
    if (tempId.startsWith('temp:')) {
      tempIdToDbId.set(tempId.slice('temp:'.length), dbId);
    } else {
      tempIdToDbId.set(`temp:${tempId}`, dbId);
    }
  };

  const resolvePersonId = (personId: string): string =>
    tempIdToDbId.get(personId) ?? personId;

  // Apply person creations first so every intra-proposal relationship can
  // resolve its temporary client IDs before the relationship statements run.
  const orderedChanges = [...changes].sort((a, b) => {
    const priority = (change: (typeof changes)[number]) => {
      if (change.entity === 'person' && change.action === 'create') return 0;
      if (change.entity === 'relationship' && change.action === 'create') return 2;
      return 1;
    };
    return priority(a) - priority(b);
  });

  const personIdByChangeId = new Map<string, string>();
  for (const change of orderedChanges) {
    if (change.entity !== 'person' || change.action !== 'create') continue;
    const payload = isRecord(change.payload) ? change.payload : {};
    const id = crypto.randomUUID();
    personIdByChangeId.set(change.id, id);
    const tempId =
      typeof payload.tempId === 'string' && payload.tempId.trim().length > 0
        ? payload.tempId.trim()
        : typeof change.entityId === 'string' && change.entityId.length > 0
          ? change.entityId
          : null;
    registerTempId(tempId, id);
  }

  for (const change of orderedChanges) {
    const payload = isRecord(change.payload) ? change.payload : {};

    if (change.entity === 'person') {
      if (change.action === 'create') {
        const id = personIdByChangeId.get(change.id) ?? crypto.randomUUID();
        const values = [
          id,
          lineageId,
          requiredString(payload.name, 'Person name', 160),
          optionalString(payload.nameAlt, 'Secondary name', 160),
          optionalString(payload.maidenName, 'Maiden name', 160),
          optionalString(payload.maidenNameAlt, 'Secondary maiden name', 160),
          normalizeGender(payload.gender),
          optionalString(payload.birthDate, 'Birth date', 40),
          optionalNumber(payload.birthOrder, 'birthOrder'),
          optionalString(payload.deathDate, 'Death date', 40),
          optionalString(payload.birthPlace, 'Birth place', 240),
          optionalString(payload.deathPlace, 'Death place', 240),
          optionalString(payload.bio, 'Bio', 4000),
          optionalString(payload.photoKey, 'Photo key', 1_000_000),
          optionalNumber(payload.positionX, 'positionX'),
          optionalNumber(payload.positionY, 'positionY'),
          reviewerId,
        ];
        statements.push(
          c.env.DB.prepare(
            `INSERT INTO persons
              (id, lineage_id, name, name_alt, maiden_name, maiden_name_alt,
               gender, birth_date, birth_order, death_date,
               birth_place, death_place, bio, photo_key, position_x, position_y,
               created_by, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, unixepoch(), unixepoch())`,
          ).bind(...values),
        );

        const relation = payload.relation;
        if (isRecord(relation)) {
          const requestedType = relation.type;
          if (
            !['parent', 'child', 'spouse', 'sibling'].includes(
              String(requestedType),
            )
          ) {
            throw new HTTPException(400, { message: 'Invalid relation type' });
          }
          const rawAnchorPersonId = requiredString(
            relation.anchorPersonId,
            'anchorPersonId',
            64,
          );
          const mappedAnchorPersonId = tempIdToDbId.get(rawAnchorPersonId);
          const anchorPersonId = mappedAnchorPersonId ?? rawAnchorPersonId;
          if (!mappedAnchorPersonId) {
            await assertPersonInLineage(
              db,
              lineageId,
              anchorPersonId,
              'Related person',
            );
          }

          let fromPersonId: string = id;
          let toPersonId: string = anchorPersonId;
          let relationshipType = 'parent';
          if (requestedType === 'child') {
            fromPersonId = anchorPersonId;
            toPersonId = id;
          } else if (requestedType === 'spouse') {
            relationshipType = 'spouse';
          } else if (requestedType === 'sibling') {
            relationshipType = 'sibling';
          }

          statements.push(
            c.env.DB.prepare(
              `INSERT INTO relationships
                (id, lineage_id, from_person_id, to_person_id, type, label, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, NULL, unixepoch(), unixepoch())`,
            ).bind(
              crypto.randomUUID(),
              lineageId,
              fromPersonId,
              toPersonId,
              relationshipType,
            ),
          );
        }
      } else if (change.action === 'update') {
        const personId = change.entityId!;
        await assertPersonInLineage(db, lineageId, personId, 'Person');

        const sets: string[] = [];
        const values: unknown[] = [];
        for (const [key, column] of Object.entries(PERSON_COLUMNS)) {
          if (!(key in payload)) continue;
          let value: unknown;
          if (key === 'name') value = requiredString(payload.name, 'Person name', 160);
          else if (key === 'gender') value = normalizeGender(payload.gender);
          else if (key === 'birthOrder' || key === 'positionX' || key === 'positionY') {
            value = optionalNumber(payload[key], key);
          } else if (key === 'photoKey') {
            value = optionalString(payload[key], key, 1_000_000);
          } else {
            value = optionalString(payload[key], key);
          }
          sets.push(`${column} = ?`);
          values.push(value);
        }

        if (sets.length === 0) {
          throw new HTTPException(400, {
            message: 'Person update change has no updatable fields',
          });
        }
        sets.push('updated_at = unixepoch()');
        statements.push(
          c.env.DB.prepare(
            `UPDATE persons SET ${sets.join(', ')} WHERE id = ? AND lineage_id = ?`,
          ).bind(...values, personId, lineageId),
        );
      } else {
        const personId = change.entityId!;
        await assertPersonInLineage(db, lineageId, personId, 'Person');
        statements.push(
          c.env.DB.prepare(
            'DELETE FROM persons WHERE id = ? AND lineage_id = ?',
          ).bind(personId, lineageId),
        );
      }
      continue;
    }

    if (change.action === 'create') {
      const rawFromPersonId = requiredString(
        payload.fromPersonId,
        'fromPersonId',
        64,
      );
      const rawToPersonId = requiredString(payload.toPersonId, 'toPersonId', 64);
      const type = normalizeRelationshipType(payload.type);
      const fromPersonId = resolvePersonId(rawFromPersonId);
      const toPersonId = resolvePersonId(rawToPersonId);
      if (!tempIdToDbId.has(rawFromPersonId)) {
        await assertPersonInLineage(db, lineageId, fromPersonId, 'fromPersonId');
      }
      if (!tempIdToDbId.has(rawToPersonId)) {
        await assertPersonInLineage(db, lineageId, toPersonId, 'toPersonId');
      }

      statements.push(
        c.env.DB.prepare(
          `INSERT INTO relationships
            (id, lineage_id, from_person_id, to_person_id, type, label, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, unixepoch(), unixepoch())`,
        ).bind(
          crypto.randomUUID(),
          lineageId,
          fromPersonId,
          toPersonId,
          type,
          optionalString(payload.label, 'Relationship label', 160),
        ),
      );
    } else if (change.action === 'update') {
      const relationshipId = change.entityId!;
      const current = await db
        .select()
        .from(relationships)
        .where(
          and(
            eq(relationships.id, relationshipId),
            eq(relationships.lineageId, lineageId),
          ),
        )
        .get();
      if (!current) {
        throw new HTTPException(400, {
          message: 'Relationship is not in this lineage',
        });
      }

      const fromPersonId =
        'fromPersonId' in payload
          ? requiredString(payload.fromPersonId, 'fromPersonId', 64)
          : current.fromPersonId;
      const toPersonId =
        'toPersonId' in payload
          ? requiredString(payload.toPersonId, 'toPersonId', 64)
          : current.toPersonId;
      const type =
        'type' in payload
          ? normalizeRelationshipType(payload.type)
          : current.type;
      const label =
        'label' in payload
          ? optionalString(payload.label, 'Relationship label', 160)
          : current.label;

      await assertPersonInLineage(db, lineageId, fromPersonId, 'fromPersonId');
      await assertPersonInLineage(db, lineageId, toPersonId, 'toPersonId');

      statements.push(
        c.env.DB.prepare(
          `UPDATE relationships
             SET from_person_id = ?, to_person_id = ?, type = ?, label = ?,
                 updated_at = unixepoch()
           WHERE id = ? AND lineage_id = ?`,
        ).bind(fromPersonId, toPersonId, type, label, relationshipId, lineageId),
      );
    } else {
      const relationshipId = change.entityId!;
      const existing = await db
        .select()
        .from(relationships)
        .where(
          and(
            eq(relationships.id, relationshipId),
            eq(relationships.lineageId, lineageId),
          ),
        )
        .get();
      if (!existing) {
        continue;
      }
      statements.push(
        c.env.DB.prepare(
          'DELETE FROM relationships WHERE id = ? AND lineage_id = ?',
        ).bind(relationshipId, lineageId),
      );
      if (existing.type === 'spouse' || existing.type === 'sibling') {
        statements.push(
          c.env.DB.prepare(
            `DELETE FROM relationships
              WHERE lineage_id = ? AND type = ?
                AND from_person_id = ? AND to_person_id = ?`,
          ).bind(
            lineageId,
            existing.type,
            existing.toPersonId,
            existing.fromPersonId,
          ),
        );
      }
    }
  }

  return statements;
}

proposalsRoute.post('/lineages/:lineageId/proposals', proposalSubmissionLimiter, async (c) => {
  const { db, user } = c.var;

  const access = await getLineageAccess(
    db,
    c.req.param('lineageId'),
    user?.id ?? null,
  );
  if (!access) {
    throw new HTTPException(404, { message: 'Lineage not found' });
  }
  if (!access.role && access.lineage.visibility === 'private') {
    throw new HTTPException(403, { message: 'This lineage is private' });
  }
  const lineageId = access.lineage.id;

  const planLimits = getPlanLimits(access.lineage.tier ?? 'free');
  const pendingCountResult = await db
    .select({ total: count() })
    .from(proposals)
    .where(
      and(eq(proposals.lineageId, lineageId), eq(proposals.status, 'pending')),
    );
  const pendingCount = Number(pendingCountResult[0]?.total ?? 0);
  if (pendingCount >= planLimits.maxPendingProposals) {
    throw new HTTPException(429, {
      message: `Pending proposals limit reached (${planLimits.maxPendingProposals}). Please wait for an administrator to review pending proposals.`,
    });
  }

  const body = await c.req.json<{
    turnstileToken?: unknown;
    submitterName?: unknown;
    submitterEmail?: unknown;
    note?: unknown;
    changes?: unknown;
  }>();

  const changes = normalizeChanges(body.changes);

  const hasCreatePerson = changes.some(
    (change) => change.entity === 'person' && change.action === 'create',
  );
  if (hasCreatePerson) {
    const personCountResult = await db
      .select({ total: count() })
      .from(persons)
      .where(
        and(eq(persons.lineageId, lineageId), isNull(persons.deletedAt)),
      );
    const personCount = Number(personCountResult[0]?.total ?? 0);
    if (personCount >= access.lineage.maxPersons) {
      throw new HTTPException(403, {
        message: `Relative limit reached (${access.lineage.maxPersons} for this lineage). Upgrade to Pro to add more relatives.`,
      });
    }
  }

  const turnstileToken =
    (typeof body.turnstileToken === 'string' ? body.turnstileToken : undefined) ??
    c.req.header('cf-turnstile-response');

  // Authenticated users bypass Turnstile; guests are checked only if Turnstile is configured
  if (!user && c.env.TURNSTILE_SECRET_KEY) {
    const verified = await verifyTurnstile(
      c.env,
      turnstileToken,
      c.req.header('cf-connecting-ip'),
    );
    if (!verified) {
      throw new HTTPException(403, {
        message: 'Human verification failed. Please try again.',
      });
    }
  }

  const submitterEmail = optionalString(body.submitterEmail, 'Email', 320);
  if (submitterEmail && !submitterEmail.includes('@')) {
    throw new HTTPException(400, { message: 'A valid email is required' });
  }

  const proposalId = crypto.randomUUID();
  const submitterName =
    optionalString(body.submitterName, 'Name', 160) ?? user?.name ?? null;
  const note = optionalString(body.note, 'Note', 2000);

  const statements: D1PreparedStatement[] = [
    c.env.DB.prepare(
      `INSERT INTO proposals
        (id, lineage_id, user_id, submitter_name, submitter_email, note,
         status, turnstile_verified, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending', 1, unixepoch(), unixepoch())`,
    ).bind(
      proposalId,
      lineageId,
      user?.id ?? null,
      submitterName,
      submitterEmail ?? user?.email ?? null,
      note,
    ),
    ...changes.map((change) =>
      c.env.DB.prepare(
        `INSERT INTO proposal_changes
          (id, proposal_id, entity, action, entity_id, payload, created_at)
         VALUES (?, ?, ?, ?, ?, ?, unixepoch())`,
      ).bind(
        crypto.randomUUID(),
        proposalId,
        change.entity,
        change.action,
        change.entityId,
        change.payload ? JSON.stringify(change.payload) : null,
      ),
    ),
  ];

  try {
    await c.env.DB.batch(statements);
  } catch (error) {
    console.error('Failed to create proposal', error);
    throw new HTTPException(400, { message: 'Unable to submit this proposal' });
  }

  const returnedChanges = changes.map((change) => ({
    id: crypto.randomUUID(),
    proposalId,
    entity: change.entity,
    action: change.action,
    entityId: change.entityId,
    payload: change.payload,
    createdAt: new Date().toISOString(),
  }));

  return c.json(
    {
      proposal: {
        id: proposalId,
        lineageId,
        userId: user?.id ?? null,
        submitterName,
        submitterEmail: submitterEmail ?? user?.email ?? null,
        note,
        status: 'pending' as const,
        turnstileVerified: true,
        changes: returnedChanges,
      },
      changes: returnedChanges,
    },
    201,
  );
});

proposalsRoute.get('/lineages/:lineageId/proposals', async (c) => {
  const access = requireLineageAdmin(
    await getLineageAccess(
      c.var.db,
      c.req.param('lineageId'),
      c.var.user?.id ?? null,
    ),
  );

  const status = c.req.query('status');
  const limit = Math.min(
    Math.max(Number(c.req.query('limit') ?? 50) || 50, 1),
    100,
  );
  const offset = Math.max(Number(c.req.query('offset') ?? 0) || 0, 0);

  const filters = [eq(proposals.lineageId, access.lineage.id)];
  if (status && ['pending', 'approved', 'rejected', 'withdrawn'].includes(status)) {
    filters.push(eq(proposals.status, status as 'pending'));
  }

  const rows = await c.var.db
    .select()
    .from(proposals)
    .where(and(...filters))
    .orderBy(desc(proposals.createdAt))
    .limit(limit)
    .offset(offset);

  const proposalIds = rows.map((r) => r.id);
  const allChanges =
    proposalIds.length > 0
      ? await c.var.db
          .select()
          .from(proposalChanges)
          .where(inArray(proposalChanges.proposalId, proposalIds))
          .orderBy(asc(proposalChanges.createdAt))
      : [];

  const changesByProposalId = new Map<string, typeof allChanges>();
  for (const change of allChanges) {
    const list = changesByProposalId.get(change.proposalId) ?? [];
    list.push(change);
    changesByProposalId.set(change.proposalId, list);
  }

  const safePayload = (raw: unknown): Record<string, unknown> => {
    if (!raw) return {};
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        return typeof parsed === 'object' && parsed !== null ? parsed : {};
      } catch {
        return {};
      }
    }
    return typeof raw === 'object' && raw !== null ? (raw as Record<string, unknown>) : {};
  };

  const enriched = rows.map((p) => ({
    ...p,
    changes: (changesByProposalId.get(p.id) ?? []).map((ch) => ({
      ...ch,
      payload: safePayload(ch.payload),
    })),
  }));

  return c.json({ proposals: enriched });
});

proposalsRoute.post('/lineages/:lineageId/guest-proposals/status', async (c) => {
  const { db } = c.var;
  const access = await getLineageAccess(db, c.req.param('lineageId'), null);
  if (!access || !canViewLineage(access)) {
    throw new HTTPException(404, { message: 'Lineage not found' });
  }

  let body: { proposalIds?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }

  const proposalIds = Array.isArray(body.proposalIds)
    ? body.proposalIds
        .filter((id): id is string => typeof id === 'string' && id.length > 0)
        .slice(0, 50)
    : [];

  if (proposalIds.length === 0) {
    return c.json({ proposals: [] });
  }

  const rows = await db
    .select({
      proposal: proposals,
      reviewerName: users.name,
      reviewerEmail: users.email,
      reviewerAvatarUrl: users.avatarUrl,
    })
    .from(proposals)
    .leftJoin(users, eq(proposals.reviewedBy, users.id))
    .where(
      and(
        eq(proposals.lineageId, access.lineage.id),
        inArray(proposals.id, proposalIds),
      ),
    )
    .orderBy(desc(proposals.createdAt));

  const allChanges = await db
    .select()
    .from(proposalChanges)
    .where(inArray(proposalChanges.proposalId, proposalIds))
    .orderBy(asc(proposalChanges.createdAt));

  const changesByProposalId = new Map<string, typeof allChanges>();
  for (const change of allChanges) {
    const list = changesByProposalId.get(change.proposalId) ?? [];
    list.push(change);
    changesByProposalId.set(change.proposalId, list);
  }

  const safePayload = (raw: unknown): Record<string, unknown> => {
    if (!raw) return {};
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        return typeof parsed === 'object' && parsed !== null ? parsed : {};
      } catch {
        return {};
      }
    }
    return typeof raw === 'object' && raw !== null
      ? (raw as Record<string, unknown>)
      : {};
  };

  const enriched = rows.map(
    ({ proposal, reviewerName, reviewerEmail, reviewerAvatarUrl }) => ({
      ...proposal,
      reviewerName: reviewerName ?? null,
      reviewerEmail: reviewerEmail ?? null,
      reviewerAvatarUrl: reviewerAvatarUrl ?? null,
      changes: (changesByProposalId.get(proposal.id) ?? []).map((ch) => ({
        ...ch,
        payload: safePayload(ch.payload),
      })),
    }),
  );

  return c.json({ proposals: enriched });
});

proposalsRoute.get('/lineages/:lineageId/my-proposals', async (c) => {
  const actor = requireUser(c);
  const { db } = c.var;
  const lineageId = c.req.param('lineageId');
  const access = await getLineageAccess(db, lineageId, actor.id);
  if (!access || !canViewLineage(access)) {
    throw new HTTPException(404, { message: 'Lineage not found' });
  }

  const userFilters = [eq(proposals.userId, actor.id)];
  if (actor.email) {
    userFilters.push(
      and(
        isNotNull(proposals.submitterEmail),
        eq(proposals.submitterEmail, actor.email),
      )!,
    );
  }

  const rows = await db
    .select({
      proposal: proposals,
      reviewerName: users.name,
      reviewerEmail: users.email,
      reviewerAvatarUrl: users.avatarUrl,
    })
    .from(proposals)
    .leftJoin(users, eq(proposals.reviewedBy, users.id))
    .where(
      and(
        eq(proposals.lineageId, access.lineage.id),
        userFilters.length > 1 ? or(...userFilters) : userFilters[0],
      ),
    )
    .orderBy(desc(proposals.createdAt));

  const unclaimedIds = rows
    .filter(
      (r) => !r.proposal.userId && r.proposal.submitterEmail === actor.email,
    )
    .map((r) => r.proposal.id);
  if (unclaimedIds.length > 0) {
    await db
      .update(proposals)
      .set({ userId: actor.id })
      .where(inArray(proposals.id, unclaimedIds));
  }

  const proposalIds = rows.map((row) => row.proposal.id);
  const allChanges =
    proposalIds.length > 0
      ? await db
          .select()
          .from(proposalChanges)
          .where(inArray(proposalChanges.proposalId, proposalIds))
          .orderBy(asc(proposalChanges.createdAt))
      : [];

  const changesByProposalId = new Map<string, typeof allChanges>();
  for (const change of allChanges) {
    const list = changesByProposalId.get(change.proposalId) ?? [];
    list.push(change);
    changesByProposalId.set(change.proposalId, list);
  }

  const safePayload = (raw: unknown): Record<string, unknown> => {
    if (!raw) return {};
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        return typeof parsed === 'object' && parsed !== null ? parsed : {};
      } catch {
        return {};
      }
    }
    return typeof raw === 'object' && raw !== null
      ? (raw as Record<string, unknown>)
      : {};
  };

  const enriched = rows.map(({ proposal, reviewerName, reviewerEmail, reviewerAvatarUrl }) => ({
    ...proposal,
    reviewerName: reviewerName ?? null,
    reviewerEmail: reviewerEmail ?? null,
    reviewerAvatarUrl: reviewerAvatarUrl ?? null,
    changes: (changesByProposalId.get(proposal.id) ?? []).map((ch) => ({
      ...ch,
      payload: safePayload(ch.payload),
    })),
  }));

  return c.json({ proposals: enriched });
});

proposalsRoute.delete('/lineages/:lineageId/my-proposals/:id', async (c) => {
  const actor = requireUser(c);
  const { db } = c.var;
  const access = await getLineageAccess(db, c.req.param('lineageId'), actor.id);
  if (!access || !canViewLineage(access)) {
    throw new HTTPException(404, { message: 'Lineage not found' });
  }

  await db
    .delete(proposals)
    .where(
      and(
        eq(proposals.id, c.req.param('id')),
        eq(proposals.lineageId, access.lineage.id),
        eq(proposals.userId, actor.id),
      ),
    );

  return c.json({ ok: true });
});

proposalsRoute.post(
  '/lineages/:lineageId/proposals/:id/resubmit',
  proposalSubmissionLimiter,
  async (c) => {
    const { db, user } = c.var;
    const lineageId = c.req.param('lineageId');
    const proposalId = c.req.param('id');

    const access = await getLineageAccess(db, lineageId, user?.id ?? null);
    if (!access) {
      throw new HTTPException(404, { message: 'Lineage not found' });
    }
    if (!access.role && access.lineage.visibility === 'private') {
      throw new HTTPException(403, { message: 'This lineage is private' });
    }

    const existing = await db
      .select()
      .from(proposals)
      .where(
        and(
          eq(proposals.id, proposalId),
          eq(proposals.lineageId, access.lineage.id),
        ),
      )
      .get();

    if (!existing) {
      throw new HTTPException(404, { message: 'Proposal not found' });
    }

    if (existing.status !== 'rejected' && existing.status !== 'pending') {
      throw new HTTPException(400, {
        message: 'Only pending or rejected proposals can be updated',
      });
    }

    if (user && existing.userId && existing.userId !== user.id) {
      throw new HTTPException(403, {
        message: 'You can only resubmit your own proposals',
      });
    }

    const body = await c.req.json<{
      changes?: unknown;
      note?: unknown;
      turnstileToken?: unknown;
    }>();

    const turnstileToken =
      (typeof body.turnstileToken === 'string'
        ? body.turnstileToken
        : undefined) ?? c.req.header('cf-turnstile-response');

    if (!user && c.env.TURNSTILE_SECRET_KEY) {
      const verified = await verifyTurnstile(
        c.env,
        turnstileToken,
        c.req.header('cf-connecting-ip'),
      );
      if (!verified) {
        throw new HTTPException(403, {
          message: 'Human verification failed. Please try again.',
        });
      }
    }

    const changes = normalizeChanges(body.changes);
    const note =
      (typeof body.note === 'string' && body.note.trim().length > 0
        ? body.note.trim()
        : null) ?? existing.note;

    const statements: D1PreparedStatement[] = [
      c.env.DB.prepare(
        `UPDATE proposals
         SET status = 'pending',
             review_note = NULL,
             reject_reason = NULL,
             reviewed_by = NULL,
             reviewed_at = NULL,
             note = ?,
             updated_at = unixepoch()
         WHERE id = ? AND lineage_id = ?`,
      ).bind(note, proposalId, access.lineage.id),
      c.env.DB.prepare(
        `DELETE FROM proposal_changes WHERE proposal_id = ?`,
      ).bind(proposalId),
    ];

    for (const change of changes) {
      statements.push(
        c.env.DB.prepare(
          `INSERT INTO proposal_changes
            (id, proposal_id, entity, action, entity_id, payload, created_at)
           VALUES (?, ?, ?, ?, ?, ?, unixepoch())`,
        ).bind(
          crypto.randomUUID(),
          proposalId,
          change.entity,
          change.action,
          change.entityId ?? null,
          change.payload ? JSON.stringify(change.payload) : null,
        ),
      );
    }

    await c.env.DB.batch(statements);

    const updated = await db
      .select()
      .from(proposals)
      .where(eq(proposals.id, proposalId))
      .get();

    return c.json({
      proposal: {
        ...updated,
        changes: changes.map((ch) => ({
          ...ch,
          payload: ch.payload ?? {},
        })),
      },
    });
  },
);

proposalsRoute.get('/proposals/:id', async (c) => {
  const { db } = c.var;
  const proposal = await db
    .select()
    .from(proposals)
    .where(eq(proposals.id, c.req.param('id')))
    .get();

  if (!proposal) {
    throw new HTTPException(404, { message: 'Proposal not found' });
  }

  await requireLineageAdmin(
    await getLineageAccess(db, proposal.lineageId, c.var.user?.id ?? null),
  );

  const changes = await db
    .select()
    .from(proposalChanges)
    .where(eq(proposalChanges.proposalId, proposal.id))
    .orderBy(asc(proposalChanges.createdAt));

  return c.json({ proposal, changes });
});

proposalsRoute.post('/proposals/:id/approve', async (c) => {
  const actor = requireUser(c);
  const { db } = c.var;

  const proposal = await db
    .select()
    .from(proposals)
    .where(eq(proposals.id, c.req.param('id')))
    .get();

  if (!proposal) {
    throw new HTTPException(404, { message: 'Proposal not found' });
  }

  await requireLineagePermission(
    await getLineageAccess(db, proposal.lineageId, actor.id),
    'canApprove',
  );

  if (proposal.status !== 'pending') {
    throw new HTTPException(409, {
      message: `Proposal is already ${proposal.status}`,
    });
  }

  let body: { note?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }
  const note = optionalString(body.note, 'Note', 2000);

  const changes = await db
    .select()
    .from(proposalChanges)
    .where(eq(proposalChanges.proposalId, proposal.id))
    .orderBy(asc(proposalChanges.createdAt));

  if (changes.length === 0) {
    throw new HTTPException(400, { message: 'Proposal has no changes to apply' });
  }

  const statements = await buildApplyStatements(
    c,
    db,
    proposal.lineageId,
    actor.id,
    changes,
  );

  statements.push(
    c.env.DB.prepare(
      `UPDATE proposals
         SET status = 'approved', review_note = ?, reviewed_by = ?,
             reviewed_at = unixepoch(), updated_at = unixepoch()
       WHERE id = ? AND status = 'pending'`,
    ).bind(note, actor.id, proposal.id),
  );

  try {
    const results = await c.env.DB.batch(statements);
    const finalResult = results[results.length - 1];
    if (!finalResult || finalResult.meta.changes === 0) {
      throw new HTTPException(409, {
        message: 'Proposal was modified by another reviewer',
      });
    }
  } catch (error) {
    if (error instanceof HTTPException) throw error;
    console.error('Failed to apply proposal', error);
    throw new HTTPException(400, {
      message: 'Unable to apply proposal changes',
    });
  }

  const updated = await db
    .select()
    .from(proposals)
    .where(eq(proposals.id, proposal.id))
    .get();

  return c.json({ proposal: updated, appliedChanges: changes.length });
});

proposalsRoute.post('/proposals/:id/reject', async (c) => {
  const actor = requireUser(c);
  const { db } = c.var;

  const proposal = await db
    .select()
    .from(proposals)
    .where(eq(proposals.id, c.req.param('id')))
    .get();

  if (!proposal) {
    throw new HTTPException(404, { message: 'Proposal not found' });
  }

  await requireLineagePermission(
    await getLineageAccess(db, proposal.lineageId, actor.id),
    'canApprove',
  );

  if (proposal.status !== 'pending') {
    throw new HTTPException(409, {
      message: `Proposal is already ${proposal.status}`,
    });
  }

  let body: { reason?: unknown; note?: unknown } = {};
  try {
    body = await c.req.json();
  } catch {
    body = {};
  }
  const message =
    optionalString(body.reason, 'Reason', 1000) ??
    optionalString(body.note, 'Note', 2000);

  const updated = await db
    .update(proposals)
    .set({
      status: 'rejected',
      rejectReason: message,
      reviewNote: message,
      reviewedBy: actor.id,
      reviewedAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(eq(proposals.id, proposal.id), eq(proposals.status, 'pending')))
    .returning()
    .get();

  if (!updated) {
    throw new HTTPException(409, {
      message: 'Proposal was modified by another reviewer',
    });
  }

  return c.json({ proposal: updated });
});

export default proposalsRoute;
