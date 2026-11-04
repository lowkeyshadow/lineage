import type {
  Admin,
  AdminPermissions,
  AppConfig,
  BinnedPerson,
  Lineage,
  Person,
  PersonDraft,
  PersonHistoryEntry,
  PlanLimits,
  PlanTier,
  Proposal,
  ProposalChange,
  Relationship,
  RelationshipType,
  RelationKind,
  User,
  Visibility,
} from './types';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !(init.body instanceof FormData)) {
    headers.set('content-type', 'application/json');
  }

  const response = await fetch(path, {
    credentials: 'include',
    ...init,
    headers,
  });

  if (!response.ok) {
    let message = response.statusText;
    try {
      const data = (await response.json()) as { error?: string };
      if (data.error) message = data.error;
    } catch {
      // keep status text
    }
    throw new ApiError(message || 'Request failed', response.status);
  }

  return (await response.json()) as T;
}

export const api = {
  getConfig: () => request<AppConfig>('/api/config'),

  getMe: () => request<{ user: User | null }>('/api/auth/me'),

  devLogin: (email?: string, name?: string) =>
    request<{ user: User }>('/api/auth/dev-login', {
      method: 'POST',
      body: JSON.stringify({ email, name }),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  listLineages: () => request<{ lineages: Lineage[] }>('/api/lineages'),

  createLineage: (input: {
    name: string;
    description?: string;
    visibility?: Visibility;
    primaryLanguage?: string;
    secondaryLanguage?: string | null;
    coverImageKey?: string | null;
  }) =>
    request<{ lineage: Lineage }>('/api/lineages', {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  updateLineage: (
    lineageId: string,
    input: Partial<{
      name: string;
      description: string | null;
      visibility: Visibility;
      coverImageKey: string | null;
      primaryLanguage: string;
      secondaryLanguage: string | null;
    }>,
  ) =>
    request<{ lineage: Lineage }>(`/api/lineages/${lineageId}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    }),

  getTree: (lineageId: string) =>
    request<{
      lineage: Lineage;
      role: Lineage['role'];
      permissions: AdminPermissions;
      persons: Person[];
      relationships: Relationship[];
      binCount: number;
    }>(`/api/lineages/${lineageId}/tree`),

  createPerson: (
    lineageId: string,
    person: PersonDraft,
    relation?: { type: RelationKind; anchorPersonId: string },
  ) =>
    request<{ person: Person }>(`/api/lineages/${lineageId}/persons`, {
      method: 'POST',
      body: JSON.stringify({ person, relation }),
    }),

  updatePerson: (
    lineageId: string,
    personId: string,
    person: Partial<PersonDraft>,
  ) =>
    request<{ person: Person }>(
      `/api/lineages/${lineageId}/persons/${personId}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ person }),
      },
    ),

  deletePerson: (lineageId: string, personId: string) =>
    request<{ ok: boolean; softDeleted?: boolean }>(
      `/api/lineages/${lineageId}/persons/${personId}`,
      { method: 'DELETE' },
    ),

  getBin: (lineageId: string) =>
    request<{ bin: BinnedPerson[] }>(`/api/lineages/${lineageId}/bin`),

  restorePerson: (lineageId: string, personId: string) =>
    request<{ ok: boolean }>(
      `/api/lineages/${lineageId}/bin/${personId}/restore`,
      { method: 'POST' },
    ),

  purgePerson: (lineageId: string, personId: string) =>
    request<{ ok: boolean; permanentlyDeleted?: boolean }>(
      `/api/lineages/${lineageId}/bin/${personId}`,
      { method: 'DELETE' },
    ),

  emptyBin: (lineageId: string) =>
    request<{ ok: boolean }>(`/api/lineages/${lineageId}/bin`, {
      method: 'DELETE',
    }),

  createRelationship: (
    lineageId: string,
    input: {
      fromPersonId: string;
      toPersonId: string;
      type: RelationshipType;
      label?: string;
    },
  ) =>
    request<{ relationship: Relationship }>(
      `/api/lineages/${lineageId}/relationships`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    ),

  deleteRelationship: (lineageId: string, relationshipId: string) =>
    request<{ ok: boolean }>(
      `/api/lineages/${lineageId}/relationships/${relationshipId}`,
      { method: 'DELETE' },
    ),

  getPersonHistory: (lineageId: string, personId: string) =>
    request<{ history: PersonHistoryEntry[] }>(
      `/api/lineages/${lineageId}/persons/${personId}/history`,
    ),

  applyPersonHistory: (
    lineageId: string,
    personId: string,
    changeId: string,
    mode: 'all' | 'photo' | 'info',
  ) =>
    request<{ person: Person; appliedMode: string }>(
      `/api/lineages/${lineageId}/persons/${personId}/history/${changeId}/apply`,
      {
        method: 'POST',
        body: JSON.stringify({ mode }),
      },
    ),

  listProposals: (lineageId: string, status = 'pending') =>
    request<{ proposals: Proposal[] }>(
      `/api/lineages/${lineageId}/proposals?status=${status}`,
    ),

  getProposal: (proposalId: string) =>
    request<{ proposal: Proposal; changes: Proposal['changes'] }>(
      `/api/proposals/${proposalId}`,
    ),

  approveProposal: (proposalId: string, note?: string) =>
    request<{ proposal: Proposal; appliedChanges: number }>(
      `/api/proposals/${proposalId}/approve`,
      { method: 'POST', body: JSON.stringify({ note }) },
    ),

  rejectProposal: (proposalId: string, reason?: string) =>
    request<{ proposal: Proposal }>(`/api/proposals/${proposalId}/reject`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  getGuestProposalsStatus: (lineageId: string, proposalIds: string[]) =>
    request<{ proposals: Proposal[] }>(
      `/api/lineages/${lineageId}/guest-proposals/status`,
      { method: 'POST', body: JSON.stringify({ proposalIds }) },
    ),

  getMyProposals: (lineageId: string) =>
    request<{ proposals: Proposal[] }>(
      `/api/lineages/${lineageId}/my-proposals`,
    ),

  dismissMyProposal: (lineageId: string, proposalId: string) =>
    request<{ ok: boolean }>(
      `/api/lineages/${lineageId}/my-proposals/${proposalId}`,
      { method: 'DELETE' },
    ),

  submitProposal: (
    lineageId: string,
    input: {
      changes: Array<{
        entity: 'person' | 'relationship';
        action: 'create' | 'update' | 'delete';
        entityId?: string | null;
        payload?: Record<string, unknown> | null;
      }>;
      note?: string;
      submitterName?: string;
      submitterEmail?: string;
      turnstileToken?: string;
    },
  ) =>
    request<{ proposal: Proposal; changes?: ProposalChange[] }>(
      `/api/lineages/${lineageId}/proposals`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    ),

  resubmitProposal: (
    lineageId: string,
    proposalId: string,
    input: {
      changes: Array<{
        entity: 'person' | 'relationship';
        action: 'create' | 'update' | 'delete';
        entityId?: string | null;
        payload?: Record<string, unknown> | null;
      }>;
      note?: string;
      turnstileToken?: string;
    },
  ) =>
    request<{ proposal: Proposal }>(
      `/api/lineages/${lineageId}/proposals/${proposalId}/resubmit`,
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
    ),

  listAdmins: (lineageId: string) =>
    request<{ admins: Admin[] }>(`/api/lineages/${lineageId}/admins`),

  inviteAdmin: (
    lineageId: string,
    input: {
      email: string;
      role?: 'admin' | 'member';
      canApprove?: boolean;
      canEdit?: boolean;
      canDelete?: boolean;
      canAddAdmin?: boolean;
    },
  ) =>
    request<{ admin: Admin }>(`/api/lineages/${lineageId}/admins`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  updateAdmin: (
    lineageId: string,
    userId: string,
    input: Partial<Pick<Admin, 'role' | 'canApprove' | 'canEdit' | 'canDelete' | 'canAddAdmin'>>,
  ) =>
    request<{ admin: Admin }>(
      `/api/lineages/${lineageId}/admins/${userId}`,
      { method: 'PATCH', body: JSON.stringify(input) },
    ),

  removeAdmin: (lineageId: string, userId: string) =>
    request<{ ok: boolean }>(`/api/lineages/${lineageId}/admins/${userId}`, {
      method: 'DELETE',
    }),

  removeLineageHistory: (lineageId: string) =>
    request<{ ok: boolean }>(`/api/lineages/${lineageId}/history`, {
      method: 'DELETE',
    }),

  uploadMedia: async (file: Blob, filename: string, lineageId?: string) => {
    const form = new FormData();
    form.set('file', file, filename);
    if (lineageId) form.set('lineageId', lineageId);
    return request<{
      key: string;
      url: string;
      size: number;
      storageUsedBytes: number | null;
      storageLimitBytes: number | null;
    }>(
      '/api/media',
      {
        method: 'POST',
        body: form,
      },
    );
  },

  getPlans: () =>
    request<{ plans: Record<PlanTier, PlanLimits> }>('/api/plans'),

  updatePlan: (plan: PlanTier) =>
    request<{ ok: boolean; plan: PlanTier; user: User }>('/api/user/plan', {
      method: 'POST',
      body: JSON.stringify({ plan }),
    }),
};
