import { relations, sql } from 'drizzle-orm';
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

const id = () =>
  text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const createdAt = () =>
  integer('created_at', { mode: 'timestamp' })
    .notNull()
    .default(sql`(unixepoch())`);

const updatedAt = () =>
  integer('updated_at', { mode: 'timestamp' })
    .notNull()
    .default(sql`(unixepoch())`);

export const users = sqliteTable(
  'users',
  {
    id: id(),
    googleId: text('google_id').notNull(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    avatarUrl: text('avatar_url'),
    role: text('role', { enum: ['user', 'admin'] }).notNull().default('user'),
    plan: text('plan', { enum: ['free', 'pro', 'patron'] }).notNull().default('free'),
    planExpiresAt: integer('plan_expires_at', { mode: 'timestamp' }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('users_google_id_idx').on(t.googleId),
    uniqueIndex('users_email_idx').on(t.email),
  ],
);

export const sessions = sqliteTable(
  'sessions',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull(),
    userAgent: text('user_agent'),
    expiresAt: integer('expires_at', { mode: 'timestamp' }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('sessions_token_hash_idx').on(t.tokenHash),
    index('sessions_user_id_idx').on(t.userId),
  ],
);

export const lineages = sqliteTable(
  'lineages',
  {
    id: id(),
    name: text('name').notNull(),
    description: text('description'),
    primaryLanguage: text('primary_language').notNull().default('Primary'),
    secondaryLanguage: text('secondary_language'),
    coverImageKey: text('cover_image_key'),
    visibility: text('visibility', { enum: ['public', 'unlisted', 'private'] })
      .notNull()
      .default('private'),
     createdBy: text('created_by')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    storageUsedBytes: integer('storage_used_bytes').notNull().default(0),
    storageLimitBytes: integer('storage_limit_bytes')
      .notNull()
      .default(104857600),
    tier: text('tier', { enum: ['free', 'pro', 'patron'] }).notNull().default('free'),
    maxPersons: integer('max_persons').notNull().default(500),
    maxCollaborators: integer('max_collaborators').notNull().default(5),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('lineages_created_by_idx').on(t.createdBy),
  ],
);

export const lineageAdmins = sqliteTable(
  'lineage_admins',
  {
    id: id(),
    lineageId: text('lineage_id')
      .notNull()
      .references(() => lineages.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role', { enum: ['owner', 'admin', 'member'] }).notNull().default('admin'),
    canApprove: integer('can_approve', { mode: 'boolean' })
      .notNull()
      .default(true),
    canEdit: integer('can_edit', { mode: 'boolean' }).notNull().default(true),
    canDelete: integer('can_delete', { mode: 'boolean' })
      .notNull()
      .default(false),
    canAddAdmin: integer('can_add_admin', { mode: 'boolean' })
      .notNull()
      .default(false),
    invitedBy: text('invited_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('lineage_admins_lineage_user_idx').on(t.lineageId, t.userId),
    index('lineage_admins_user_id_idx').on(t.userId),
  ],
);

export const persons = sqliteTable(
  'persons',
  {
    id: id(),
    lineageId: text('lineage_id')
      .notNull()
      .references(() => lineages.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    nameAlt: text('name_alt'),
    maidenName: text('maiden_name'),
    maidenNameAlt: text('maiden_name_alt'),
    gender: text('gender', { enum: ['male', 'female', 'other', 'unknown'] })
      .notNull()
      .default('unknown'),
    birthDate: text('birth_date'),
    birthOrder: integer('birth_order'),
    deathDate: text('death_date'),
    birthPlace: text('birth_place'),
    deathPlace: text('death_place'),
    bio: text('bio'),
    photoKey: text('photo_key'),
    positionX: real('position_x'),
    positionY: real('position_y'),
    createdBy: text('created_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    deletedAt: integer('deleted_at', { mode: 'timestamp' }),
    deletedBy: text('deleted_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('persons_lineage_id_idx').on(t.lineageId),
    index('persons_name_idx').on(t.name),
    index('persons_deleted_at_idx').on(t.deletedAt),
  ],
);

export const relationships = sqliteTable(
  'relationships',
  {
    id: id(),
    lineageId: text('lineage_id')
      .notNull()
      .references(() => lineages.id, { onDelete: 'cascade' }),
    fromPersonId: text('from_person_id')
      .notNull()
      .references(() => persons.id, { onDelete: 'cascade' }),
    toPersonId: text('to_person_id')
      .notNull()
      .references(() => persons.id, { onDelete: 'cascade' }),
    type: text('type', {
      enum: ['parent', 'spouse', 'sibling', 'guardian'],
    }).notNull(),
    label: text('label'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex('relationships_unique_edge_idx').on(
      t.lineageId,
      t.fromPersonId,
      t.toPersonId,
      t.type,
    ),
    index('relationships_lineage_id_idx').on(t.lineageId),
    index('relationships_from_person_idx').on(t.fromPersonId),
    index('relationships_to_person_idx').on(t.toPersonId),
  ],
);

export const proposals = sqliteTable(
  'proposals',
  {
    id: id(),
    lineageId: text('lineage_id')
      .notNull()
      .references(() => lineages.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => users.id, {
      onDelete: 'set null',
    }),
    submitterName: text('submitter_name'),
    submitterEmail: text('submitter_email'),
    note: text('note'),
    status: text('status', {
      enum: ['pending', 'approved', 'rejected', 'withdrawn'],
    })
      .notNull()
      .default('pending'),
    turnstileVerified: integer('turnstile_verified', { mode: 'boolean' })
      .notNull()
      .default(false),
    reviewedBy: text('reviewed_by').references(() => users.id, {
      onDelete: 'set null',
    }),
    reviewedAt: integer('reviewed_at', { mode: 'timestamp' }),
    rejectReason: text('reject_reason'),
    reviewNote: text('review_note'),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index('proposals_lineage_id_idx').on(t.lineageId),
    index('proposals_status_idx').on(t.status),
    index('proposals_user_id_idx').on(t.userId),
  ],
);

export const proposalChanges = sqliteTable(
  'proposal_changes',
  {
    id: id(),
    proposalId: text('proposal_id')
      .notNull()
      .references(() => proposals.id, { onDelete: 'cascade' }),
    entity: text('entity', { enum: ['person', 'relationship'] }).notNull(),
    action: text('action', { enum: ['create', 'update', 'delete'] }).notNull(),
    entityId: text('entity_id'),
    payload: text('payload', { mode: 'json' }).$type<Record<string, unknown>>(),
    createdAt: createdAt(),
  },
  (t) => [
    index('proposal_changes_proposal_id_idx').on(t.proposalId),
    index('proposal_changes_entity_id_idx').on(t.entityId),
  ],
);

export const usersRelations = relations(users, ({ many }) => ({
  sessions: many(sessions),
  authoredLineages: many(lineages),
  adminRoles: many(lineageAdmins),
  proposals: many(proposals),
  lineageViews: many(userLineageViews),
}));

export const sessionsRelations = relations(sessions, ({ one }) => ({
  user: one(users, { fields: [sessions.userId], references: [users.id] }),
}));

export const userLineageViews = sqliteTable(
  'user_lineage_views',
  {
    id: id(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    lineageId: text('lineage_id')
      .notNull()
      .references(() => lineages.id, { onDelete: 'cascade' }),
    viewedAt: integer('viewed_at', { mode: 'timestamp' })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    uniqueIndex('user_lineage_views_user_lineage_idx').on(t.userId, t.lineageId),
    index('user_lineage_views_user_id_idx').on(t.userId),
  ],
);

export const lineagesRelations = relations(lineages, ({ one, many }) => ({
  creator: one(users, {
    fields: [lineages.createdBy],
    references: [users.id],
  }),
  admins: many(lineageAdmins),
  persons: many(persons),
  relationships: many(relationships),
  proposals: many(proposals),
  views: many(userLineageViews),
}));

export const lineageAdminsRelations = relations(lineageAdmins, ({ one }) => ({
  lineage: one(lineages, {
    fields: [lineageAdmins.lineageId],
    references: [lineages.id],
  }),
  user: one(users, {
    fields: [lineageAdmins.userId],
    references: [users.id],
  }),
}));

export const userLineageViewsRelations = relations(userLineageViews, ({ one }) => ({
  user: one(users, {
    fields: [userLineageViews.userId],
    references: [users.id],
  }),
  lineage: one(lineages, {
    fields: [userLineageViews.lineageId],
    references: [lineages.id],
  }),
}));

export const personsRelations = relations(persons, ({ one, many }) => ({
  lineage: one(lineages, {
    fields: [persons.lineageId],
    references: [lineages.id],
  }),
  outgoing: many(relationships, { relationName: 'fromPerson' }),
  incoming: many(relationships, { relationName: 'toPerson' }),
}));

export const relationshipsRelations = relations(relationships, ({ one }) => ({
  lineage: one(lineages, {
    fields: [relationships.lineageId],
    references: [lineages.id],
  }),
  fromPerson: one(persons, {
    fields: [relationships.fromPersonId],
    references: [persons.id],
    relationName: 'fromPerson',
  }),
  toPerson: one(persons, {
    fields: [relationships.toPersonId],
    references: [persons.id],
    relationName: 'toPerson',
  }),
}));

export const proposalsRelations = relations(proposals, ({ one, many }) => ({
  lineage: one(lineages, {
    fields: [proposals.lineageId],
    references: [lineages.id],
  }),
  user: one(users, {
    fields: [proposals.userId],
    references: [users.id],
  }),
  changes: many(proposalChanges),
}));

export const proposalChangesRelations = relations(proposalChanges, ({ one }) => ({
  proposal: one(proposals, {
    fields: [proposalChanges.proposalId],
    references: [proposals.id],
  }),
}));

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Session = typeof sessions.$inferSelect;
export type Lineage = typeof lineages.$inferSelect;
export type NewLineage = typeof lineages.$inferInsert;
export type LineageAdmin = typeof lineageAdmins.$inferSelect;
export type Person = typeof persons.$inferSelect;
export type NewPerson = typeof persons.$inferInsert;
export type Relationship = typeof relationships.$inferSelect;
export type NewRelationship = typeof relationships.$inferInsert;
export type Proposal = typeof proposals.$inferSelect;
export type NewProposal = typeof proposals.$inferInsert;
export type ProposalChange = typeof proposalChanges.$inferSelect;
export type NewProposalChange = typeof proposalChanges.$inferInsert;
export type UserLineageView = typeof userLineageViews.$inferSelect;
export type NewUserLineageView = typeof userLineageViews.$inferInsert;
