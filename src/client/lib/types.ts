export type Visibility = 'public' | 'unlisted' | 'private';
export type LineageRole = 'owner' | 'admin' | 'member' | 'shared' | null;
export type RelationKind = 'parent' | 'child' | 'spouse' | 'sibling';
export type RelationshipType = 'parent' | 'spouse' | 'sibling' | 'guardian';
export type PlanTier = 'free' | 'pro' | 'patron';

export interface PlanLimits {
  tier: PlanTier;
  name: string;
  badge: string;
  tagline: string;
  priceMonthly?: number;
  priceYearly: number;
  priceTotal?: number;
  periodLabel?: string;
  maxLineages: number;
  storageLimitBytes: number;
  maxPersonsPerLineage: number;
  maxCollaboratorsPerLineage: number;
  maxPendingProposals: number;
  gedcomExport: boolean;
  highResExport: boolean;
  bulkMediaExport: boolean;
}

export interface User {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  role: 'user' | 'admin';
  plan?: PlanTier;
  planExpiresAt?: string | null;
}

export interface AdminPermissions {
  canApprove: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canAddAdmin: boolean;
}

export interface Lineage {
   id: string;
  name: string;
  description: string | null;
  primaryLanguage: string;
  secondaryLanguage: string | null;
  coverImageKey: string | null;
   visibility: Visibility;
   createdBy: string;
   createdAt: string;
   updatedAt: string;
   storageUsedBytes: number;
   storageLimitBytes: number;
   tier?: PlanTier;
   maxPersons?: number;
   maxCollaborators?: number;
   role?: LineageRole;
   permissions?: AdminPermissions;
 }

export interface Person {
  id: string;
  lineageId: string;
  name: string;
  nameAlt?: string | null;
  maidenName: string | null;
  maidenNameAlt?: string | null;
  gender: 'male' | 'female' | 'other' | 'unknown';
  birthDate: string | null;
  birthOrder?: number | null;
  deathDate: string | null;
  birthPlace: string | null;
  deathPlace: string | null;
  bio: string | null;
  photoKey: string | null;
  positionX: number | null;
  positionY: number | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  isDraft?: boolean;
  draftLabel?: string;
  draftRelation?: RelationKind;
  draftAnchorId?: string;
  hasPendingUpdate?: boolean;
  isProposedNew?: boolean;
  isProposedRejected?: boolean;
  hasRejectedUpdate?: boolean;
  pendingProposal?: Proposal;
}

export interface Relationship {
  id: string;
  lineageId: string;
  fromPersonId: string;
  toPersonId: string;
  type: 'parent' | 'spouse' | 'sibling' | 'guardian';
  label: string | null;
  createdAt: string;
  updatedAt: string;
  isProposed?: boolean;
  isProposedRejected?: boolean;
  isProposedDeletion?: boolean;
  proposalId?: string;
  proposal?: Proposal;
}

export interface ProposalChange {
  id?: string;
  proposalId?: string;
  entity: 'person' | 'relationship';
  action: 'create' | 'update' | 'delete';
  entityId: string | null;
  payload: Record<string, unknown> | null;
  createdAt?: string;
}

export interface Proposal {
  id: string;
  lineageId: string;
  userId: string | null;
  submitterName: string | null;
  submitterEmail: string | null;
  note: string | null;
  status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  turnstileVerified: boolean;
  reviewedBy: string | null;
  reviewedAt: string | null;
  rejectReason: string | null;
  reviewNote?: string | null;
  reviewerName?: string | null;
  reviewerEmail?: string | null;
  reviewerAvatarUrl?: string | null;
  createdAt: string;
  updatedAt: string;
  changes?: ProposalChange[];
}

export interface PersonHistoryEntry {
  changeId: string;
  proposalId: string;
  entity: 'person' | 'relationship';
  action: 'create' | 'update' | 'delete';
  entityId: string | null;
  payload: Record<string, unknown> | null;
  changeCreatedAt: string | null;
  status: Proposal['status'];
  note: string | null;
  submitterName: string | null;
  submitterEmail: string | null;
  userId: string | null;
  reviewerName?: string | null;
  reviewerEmail?: string | null;
  reviewedAt: string | null;
  reviewNote?: string | null;
  rejectReason: string | null;
  proposalCreatedAt: string | null;
  submitterRole?: 'owner' | 'admin' | 'contributor' | null;
  reviewerRole?: 'owner' | 'admin' | null;
}

export interface BinnedPerson {
  id: string;
  name: string;
  gender: 'male' | 'female' | 'other' | 'unknown';
  birthDate: string | null;
  birthOrder?: number | null;
  deathDate: string | null;
  photoKey: string | null;
  deletedAt: string;
  deletedBy: string | null;
  deleterName?: string | null;
  deleterEmail?: string | null;
  deleterAvatarUrl?: string | null;
}

export interface Admin {
  id: string;
  userId: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  role: 'owner' | 'admin' | 'member';
  canApprove: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canAddAdmin: boolean;
  createdAt: string;
}

export interface AppConfig {
  environment: string;
  turnstileSiteKey: string | null;
}

export interface PersonDraft {
  name: string;
  nameAlt: string;
  maidenName: string;
  maidenNameAlt: string;
  gender: 'male' | 'female' | 'other' | 'unknown';
  birthDate: string;
  birthOrder?: number | null;
  deathDate: string;
  birthPlace: string;
  deathPlace: string;
  bio: string;
  photoKey: string | null;
  positionX?: number | null;
  positionY?: number | null;
}
