import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  GitBranch,
  LayoutGrid,
  Loader2,
  Plus,
  Sparkles,
  TreePine,
  Users,
} from 'lucide-react';
import { Navbar } from './components/Navbar';
import { GoogleIcon } from './components/ui/GoogleButton';
import { cn } from './lib/utils';
import { useLocale } from './hooks/useLocale';
import { api, ApiError } from './lib/api';
import { createDemoData } from './lib/demo';

const canvasImportPromise = import('./components/canvas/FamilyTreeCanvas');
const FamilyTreeCanvas = lazy(() =>
  canvasImportPromise.then((m) => ({
    default: m.FamilyTreeCanvas,
  })),
);
const PersonInspectorDrawer = lazy(() =>
  import('./components/drawer/PersonInspectorDrawer').then((m) => ({
    default: m.PersonInspectorDrawer,
  })),
);
const ExportModal = lazy(() =>
  import('./components/modals/ExportModal').then((m) => ({
    default: m.ExportModal,
  })),
);
const LineageModal = lazy(() =>
  import('./components/modals/LineageModal').then((m) => ({
    default: m.LineageModal,
  })),
);
const RecycleBinModal = lazy(() =>
  import('./components/modals/RecycleBinModal').then((m) => ({
    default: m.RecycleBinModal,
  })),
);
const ShareModal = lazy(() =>
  import('./components/modals/ShareModal').then((m) => ({
    default: m.ShareModal,
  })),
);
const MyProposalsModal = lazy(() =>
  import('./components/proposals/MyProposalsModal').then((m) => ({
    default: m.MyProposalsModal,
  })),
);
const RelationshipProposalModal = lazy(() =>
  import('./components/proposals/RelationshipProposalModal').then((m) => ({
    default: m.RelationshipProposalModal,
  })),
);
const ManageAdminsModal = lazy(() =>
  import('./components/admin/ManageAdminsModal').then((m) => ({
    default: m.ManageAdminsModal,
  })),
);
const HomeDashboard = lazy(() =>
  import('./components/dashboard/HomeDashboard').then((m) => ({
    default: m.HomeDashboard,
  })),
);
const PricingPage = lazy(() =>
  import('./components/pricing/PricingPage').then((m) => ({
    default: m.PricingPage,
  })),
);
const PlanComparisonModal = lazy(() =>
  import('./components/pricing/PlanComparisonModal').then((m) => ({
    default: m.PlanComparisonModal,
  })),
);
import {
  clearGuestHistory,
  getGuestHistory,
  removeGuestHistory,
  saveGuestHistory,
  type GuestHistoryEntry,
} from './lib/guestHistory';
import {
  NODE_HEIGHT,
  NODE_WIDTH,
  layoutFamilyTree,
  layoutPersons,
  calculateRelationPosition,
} from './lib/layout';
import type {
  AdminPermissions,
  AppConfig,
  BinnedPerson,
  Lineage,
  LineageRole,
  Person,
  PersonDraft,
  Proposal,
  ProposalChange,
  RelationKind,
  Relationship,
  RelationshipType,
  User,
  Visibility,
} from './lib/types';

const NO_PERMISSIONS: AdminPermissions = {
  canApprove: false,
  canEdit: false,
  canDelete: false,
  canAddAdmin: false,
};

const DEMO_PERMISSIONS: AdminPermissions = {
  canApprove: true,
  canEdit: true,
  canDelete: true,
  canAddAdmin: true,
};

type Notice = { kind: 'error' | 'success' | 'info'; text: string } | null;

interface InspectorTarget {
  person: Person | null;
  isDraft: boolean;
  relation: RelationKind | null;
  anchorPersonId: string | null;
  proposal?: Proposal | null;
}

function draftLabelFor(
  relation: RelationKind | null,
  gender: Person['gender'],
): string {
  if (relation === 'parent') {
    return gender === 'male'
      ? '+ Add Father'
      : gender === 'female'
        ? '+ Add Mother'
        : '+ Add Parent';
  }
  if (relation === 'child') {
    return gender === 'male'
      ? '+ Add Son'
      : gender === 'female'
        ? '+ Add Daughter'
        : '+ Add Child';
  }
  if (relation === 'spouse') return '+ Add Spouse';
  if (relation === 'sibling') return '+ Add Sibling';
  return '+ Add Details';
}

function buildDraftRelationship(
  lineageId: string,
  anchorPersonId: string,
  draftPersonId: string,
  relation: RelationKind,
): Relationship {
  const now = new Date().toISOString();
  let fromPersonId = draftPersonId;
  let toPersonId = anchorPersonId;
  let type: Relationship['type'] = 'parent';

  if (relation === 'child') {
    fromPersonId = anchorPersonId;
    toPersonId = draftPersonId;
  } else if (relation === 'spouse') {
    type = 'spouse';
  } else if (relation === 'sibling') {
    type = 'sibling';
  }

  const label =
    relation === 'spouse'
      ? 'Spouse'
      : relation === 'sibling'
        ? 'Sibling'
        : relation === 'child'
          ? 'Child'
          : 'Parent';

  return {
    id: `draft-rel-${crypto.randomUUID()}`,
    lineageId,
    fromPersonId,
    toPersonId,
    type,
    label,
    createdAt: now,
    updatedAt: now,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function personDraftFromPerson(person: Person): PersonDraft {
  return {
    name: person.name,
    nameAlt: person.nameAlt ?? '',
    maidenName: person.maidenName ?? '',
    maidenNameAlt: person.maidenNameAlt ?? '',
    gender: person.gender,
    birthDate: person.birthDate ?? '',
    deathDate: person.deathDate ?? '',
    birthPlace: person.birthPlace ?? '',
    deathPlace: person.deathPlace ?? '',
    bio: person.bio ?? '',
    photoKey: person.photoKey,
    positionX: person.positionX,
    positionY: person.positionY,
  };
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return 'Something went wrong';
}

function demoPersonFromPayload(payload: Record<string, unknown>): Person {
  const now = new Date().toISOString();
  const gender =
    payload.gender === 'male' ||
    payload.gender === 'female' ||
    payload.gender === 'other'
      ? payload.gender
      : 'unknown';
  const text = (value: unknown) =>
    typeof value === 'string' && value.length > 0 ? value : null;
  return {
    id: crypto.randomUUID(),
    lineageId: 'demo-lineage',
    name: typeof payload.name === 'string' ? payload.name : 'New person',
    nameAlt: text(payload.nameAlt),
    maidenName: text(payload.maidenName),
    maidenNameAlt: text(payload.maidenNameAlt),
    gender,
    birthDate: text(payload.birthDate),
    deathDate: text(payload.deathDate),
    birthPlace: text(payload.birthPlace),
    deathPlace: text(payload.deathPlace),
    bio: text(payload.bio),
    photoKey: text(payload.photoKey),
    positionX: null,
    positionY: null,
    createdBy: 'demo-user',
    createdAt: now,
    updatedAt: now,
  };
}

function buildDemoRelationship(
  relation: unknown,
  newPersonId: string,
): Relationship | null {
  if (!isRecord(relation) || typeof relation.anchorPersonId !== 'string') {
    return null;
  }
  const now = new Date().toISOString();
  let fromPersonId = newPersonId;
  let toPersonId = relation.anchorPersonId;
  let type: Relationship['type'] = 'parent';

  if (relation.type === 'child') {
    fromPersonId = relation.anchorPersonId;
    toPersonId = newPersonId;
  } else if (relation.type === 'spouse') {
    type = 'spouse';
  } else if (relation.type === 'sibling') {
    type = 'sibling';
  }

  return {
    id: crypto.randomUUID(),
    lineageId: 'demo-lineage',
    fromPersonId,
    toPersonId,
    type,
    label: null,
    createdAt: now,
    updatedAt: now,
  };
}

function parseInitialLineageId(): string | null {
  if (typeof window === 'undefined') return null;
  const pathname = window.location.pathname;
  const pathMatch = pathname.match(/^\/(?:l|lineage|p|tree|t)\/([^/]+)/);
  if (pathMatch) return decodeURIComponent(pathMatch[1]);
  const searchParam =
    new URLSearchParams(window.location.search).get('lineage') ||
    new URLSearchParams(window.location.search).get('id');
  return searchParam ? decodeURIComponent(searchParam) : null;
}

type AppRoute = 'landing' | 'home' | 'tree' | 'pricing';

function parseInitialRoute(): { route: AppRoute; lineageId: string | null } {
  if (typeof window === 'undefined') return { route: 'landing', lineageId: null };
  const lineageId = parseInitialLineageId();
  if (lineageId) return { route: 'tree', lineageId };
  if (window.location.pathname === '/pricing') return { route: 'pricing', lineageId: null };
  if (window.location.pathname === '/home') return { route: 'home', lineageId: null };
  return { route: 'landing', lineageId: null };
}

interface TreeCacheEntry {
  lineage: Lineage;
  role: LineageRole;
  permissions: AdminPermissions;
  persons: Person[];
  relationships: Relationship[];
  timestamp: number;
  binCount?: number;
}

interface SsrInitialPayload {
  lineage: Lineage;
  persons: Person[];
  relationships: Relationship[];
  role: LineageRole;
  permissions: AdminPermissions;
  user?: User | null;
  config?: AppConfig;
  binCount?: number;
}

function getInitialHydratedData(
  lineageId: string | null,
): (TreeCacheEntry & { user?: User | null; config?: AppConfig; binCount?: number }) | null {
  if (typeof window === 'undefined') return null;
  const sessionCached = lineageId ? getTreeFromCache(lineageId) : null;
  const script = document.getElementById('__LINEAGE_DATA__');
  if (script && script.textContent) {
    try {
      const data = JSON.parse(script.textContent) as SsrInitialPayload;
      if (data && data.lineage && (!lineageId || data.lineage.id === lineageId)) {
        return {
          lineage: data.lineage,
          role: sessionCached?.role ?? data.role ?? null,
          permissions: sessionCached?.permissions ?? data.permissions ?? NO_PERMISSIONS,
          persons: sessionCached?.persons && sessionCached.persons.length > 0
            ? sessionCached.persons
            : (data.persons ?? []),
          relationships: sessionCached?.relationships && sessionCached.relationships.length > 0
            ? sessionCached.relationships
            : (data.relationships ?? []),
          timestamp: sessionCached?.timestamp ?? Date.now(),
          user: data.user,
          config: data.config,
          binCount: data.binCount ?? sessionCached?.binCount ?? 0,
        };
      }
    } catch {
      // ignore
    }
  }
  return sessionCached;
}

function getTreeFromCache(lineageId: string): TreeCacheEntry | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = sessionStorage.getItem(`lineage_tree_${lineageId}`);
    if (!raw) return null;
    return JSON.parse(raw) as TreeCacheEntry;
  } catch {
    return null;
  }
}

function setTreeInCache(
  lineageId: string,
  entry: {
    lineage: Lineage;
    role: LineageRole;
    permissions: AdminPermissions;
    persons: Person[];
    relationships: Relationship[];
    binCount?: number;
  },
) {
  if (typeof window === 'undefined') return;
  try {
    const sanitizedPersons = entry.persons.map((p) => {
      if (p.photoKey && p.photoKey.startsWith('data:') && p.photoKey.length > 50000) {
        return { ...p, photoKey: null };
      }
      return p;
    });
    sessionStorage.setItem(
      `lineage_tree_${lineageId}`,
      JSON.stringify({ ...entry, persons: sanitizedPersons, timestamp: Date.now() }),
    );
  } catch {
    // storage quota or private window
  }
}

const USER_CACHE_KEY = 'lineage_user_cache';
const LINEAGES_CACHE_KEY = 'lineage_list_cache';

function getCachedUser(): User | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(USER_CACHE_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

function setCachedUser(user: User | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (user) {
      localStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
    } else {
      localStorage.removeItem(USER_CACHE_KEY);
    }
  } catch {
    // ignore
  }
}

function getCachedLineages(): Lineage[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = sessionStorage.getItem(LINEAGES_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Lineage[]) : [];
  } catch {
    return [];
  }
}

function setCachedLineages(lineages: Lineage[]): void {
  if (typeof window === 'undefined') return;
  try {
    sessionStorage.setItem(LINEAGES_CACHE_KEY, JSON.stringify(lineages));
  } catch {
    // ignore
  }
}

function getMyProposalsKey(
  lineageId: string,
  userId: string | null,
): string {
  return `lineage_my_proposals_${lineageId}_${userId ?? 'guest'}`;
}

function loadStoredProposals(
  lineageId: string | null,
  userId: string | null,
): Proposal[] {
  if (typeof window === 'undefined' || !lineageId) return [];
  try {
    const raw = localStorage.getItem(getMyProposalsKey(lineageId, userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Proposal[]) : [];
  } catch {
    return [];
  }
}

function persistStoredProposals(
  lineageId: string | null,
  userId: string | null,
  list: Proposal[],
) {
  if (typeof window === 'undefined' || !lineageId) return;
  try {
    if (list.length === 0) {
      localStorage.removeItem(getMyProposalsKey(lineageId, userId));
    } else {
      localStorage.setItem(
        getMyProposalsKey(lineageId, userId),
        JSON.stringify(list),
      );
    }
  } catch {
    // storage quota or private window
  }
}

function getSeenBinKey(lineageId: string, userId: string | null): string {
  return `lineage_bin_seen_${lineageId}_${userId ?? 'guest'}`;
}

function loadSeenBinCount(
  lineageId: string | null,
  userId: string | null,
): number {
  if (typeof window === 'undefined' || !lineageId) return 0;
  let maxSeen = 0;
  try {
    const keys = [
      getSeenBinKey(lineageId, userId),
      `lineage_bin_seen_${lineageId}`,
      `lineage_bin_seen_${lineageId}_guest`,
    ];
    for (const key of keys) {
      const raw = localStorage.getItem(key);
      if (raw !== null) {
        const parsed = parseInt(raw, 10);
        if (!Number.isNaN(parsed) && parsed > maxSeen) {
          maxSeen = parsed;
        }
      }
    }
  } catch {
    // storage quota or private window
  }
  return maxSeen;
}

function persistSeenBinCount(
  lineageId: string | null,
  userId: string | null,
  count: number,
) {
  if (typeof window === 'undefined' || !lineageId) return;
  const val = String(Math.max(0, count));
  try {
    localStorage.setItem(getSeenBinKey(lineageId, userId), val);
    localStorage.setItem(`lineage_bin_seen_${lineageId}`, val);
    if (userId) {
      localStorage.setItem(`lineage_bin_seen_${lineageId}_guest`, val);
    }
  } catch {
    // storage quota or private window
  }
}

export function App() {
  const { t } = useLocale();
  const initialRouteInfo = useRef(parseInitialRoute());
  const initialTargetId = useMemo(() => initialRouteInfo.current.lineageId, []);
  const cachedInitial = useMemo(() => {
    return initialTargetId ? getInitialHydratedData(initialTargetId) : null;
  }, [initialTargetId]);

  const [route, setRoute] = useState<AppRoute>(initialRouteInfo.current.route);
  const [guestHistory, setGuestHistory] = useState<GuestHistoryEntry[]>(() => getGuestHistory());
  const [config, setConfig] = useState<AppConfig | null>(() => cachedInitial?.config ?? null);
  const [user, setUser] = useState<User | null>(() => cachedInitial?.user ?? getCachedUser());
  const [authChecking, setAuthChecking] = useState<boolean>(() => cachedInitial?.user === undefined);
  const [lineages, setLineages] = useState<Lineage[]>(() => getCachedLineages());
  const [current, setCurrent] = useState<Lineage | null>(() => cachedInitial?.lineage ?? null);
  const [persons, setPersons] = useState<Person[]>(() => cachedInitial?.persons ?? []);
  const [relationships, setRelationships] = useState<Relationship[]>(
    () => cachedInitial?.relationships ?? [],
  );
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [myProposals, setMyProposals] = useState<Proposal[]>([]);
  const [proposalPositions, setProposalPositions] = useState<
    Record<string, { x: number; y: number }>
  >({});
  const [role, setRole] = useState<LineageRole>(() => cachedInitial?.role ?? null);
  const [permissions, setPermissions] = useState<AdminPermissions>(
    () => cachedInitial?.permissions ?? NO_PERMISSIONS,
  );
  const [demoMode, setDemoMode] = useState(false);
  const [booting, setBooting] = useState(() => !cachedInitial?.lineage);
  const [loadingTree, setLoadingTree] = useState(
    () =>
      Boolean(
        initialTargetId &&
          (!cachedInitial?.persons || cachedInitial.persons.length === 0),
      ),
  );
  const [autoAlignSignal, setAutoAlignSignal] = useState(0);
  const [showRelationships, setShowRelationships] = useState(false);
  const [editMode, setEditMode] = useState(false);

  useEffect(() => {
    setEditMode(false);
  }, [current?.id]);
  const [showBirthOrder, setShowBirthOrder] = useState(true);
  const [viewingRelationshipProposal, setViewingRelationshipProposal] =
    useState<Proposal | null>(null);
  const [nameDisplayMode, setNameDisplayMode] = useState<
    'primary' | 'both' | 'secondary'
  >('primary');
  const [notice, setNotice] = useState<Notice>(null);
  const [binOpen, setBinOpen] = useState(false);
  const [binItems, setBinItems] = useState<BinnedPerson[]>([]);
  const [binCount, setBinCount] = useState<number>(() => cachedInitial?.binCount ?? 0);
  const [seenBinCount, setSeenBinCount] = useState<number>(() =>
    loadSeenBinCount(
      initialTargetId,
      cachedInitial?.user?.id ?? getCachedUser()?.id ?? null,
    ),
  );
  const [binBusyId, setBinBusyId] = useState<string | null>(null);
  const [binEmptying, setBinEmptying] = useState(false);
  const [demoBinned, setDemoBinned] = useState<BinnedPerson[]>([]);

  const effectiveSeenBinCount = Math.min(seenBinCount, binCount);
  const unseenBinCount = Math.max(0, binCount - effectiveSeenBinCount);

  const lastLoadedTreeIdRef = useRef<string | null>(
    cachedInitial && cachedInitial.persons && cachedInitial.persons.length > 0
      ? cachedInitial.lineage.id
      : null,
  );

  const [inspector, setInspector] = useState<InspectorTarget | null>(null);
  const [canvasPick, setCanvasPick] = useState<{
    personId: string;
    relation: 'parent' | 'child' | 'spouse' | 'sibling' | 'guardian';
  } | null>(null);
  const [myProposalsOpen, setMyProposalsOpen] = useState(false);
  const [proposalBusyId, setProposalBusyId] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [adminsOpen, setAdminsOpen] = useState(false);
  const [lineageModalOpen, setLineageModalOpen] = useState(false);
  const [lineageToEdit, setLineageToEdit] = useState<Lineage | null>(null);
  const [planComparisonOpen, setPlanComparisonOpen] = useState(false);

  const handlePlanChange = useCallback(async (updatedUser?: User) => {
    if (updatedUser) {
      setUser(updatedUser);
      setCachedUser(updatedUser);
    }
    try {
      const me = await api.getMe();
      if (me.user) {
        setUser(me.user);
        setCachedUser(me.user);
      }
      const list = await api.listLineages();
      setLineages(list.lineages);
      setCachedLineages(list.lineages);
      if (current) {
        const updatedCurrent = list.lineages.find((l) => l.id === current.id);
        if (updatedCurrent) setCurrent(updatedCurrent);
      }
    } catch {
      // ignore
    }
  }, [current]);

  const notify = useCallback(
    (text: string, kind: 'error' | 'success' | 'info' = 'success') => {
      setNotice({ kind, text });
    },
    [],
  );

  const goHome = useCallback(() => {
    setInspector(null);
    setCurrent(null);
    lastLoadedTreeIdRef.current = null;
    setPersons([]);
    setRelationships([]);
    setProposals([]);
    setRole(null);
    setPermissions(NO_PERMISSIONS);
    setRoute('home');
    if (typeof window !== 'undefined' && window.location.pathname !== '/home') {
      window.history.pushState(null, '', '/home');
    }
  }, []);

  const goLanding = useCallback(() => {
    setInspector(null);
    setCurrent(null);
    lastLoadedTreeIdRef.current = null;
    setPersons([]);
    setRelationships([]);
    setProposals([]);
    setRole(null);
    setPermissions(NO_PERMISSIONS);
    setRoute('landing');
    if (typeof window !== 'undefined' && window.location.pathname !== '/') {
      window.history.pushState(null, '', '/');
    }
  }, []);

  const goPricing = useCallback(() => {
    setRoute('pricing');
    if (typeof window !== 'undefined' && window.location.pathname !== '/pricing') {
      window.history.pushState(null, '', '/pricing');
    }
  }, []);

  const handleBrandClick = useCallback(() => {
    if (route === 'home' || route === 'pricing') {
      goLanding();
    } else if (user || guestHistory.length > 0) {
      goHome();
    } else {
      goLanding();
    }
  }, [route, user, guestHistory.length, goHome, goLanding]);

  const setBrowserUrl = (lineageId: string | null) => {
    if (typeof window === 'undefined') return;
    const target = lineageId
      ? `/l/${lineageId}`
      : route === 'pricing'
        ? '/pricing'
        : route === 'home'
          ? '/home'
          : '/';
    if (window.location.pathname !== target || window.location.search) {
      window.history.replaceState({}, '', target);
    }
  };

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (user) {
      window.minilytics?.('identify', {
        user_id: user.id,
        email: user.email,
        name: user.name,
      });
    }
  }, [user]);

  useEffect(() => {
    if (!current) {
      if (!user) setMyProposals([]);
      return;
    }
    const ownerId = user?.id ?? null;
    const stored = loadStoredProposals(current.id, ownerId);
    const guestStored = user ? loadStoredProposals(current.id, null) : [];
    setMyProposals((prev) => {
      const map = new Map<string, Proposal>();
      for (const p of guestStored) map.set(p.id, p);
      for (const p of stored) map.set(p.id, p);
      for (const p of prev) map.set(p.id, p);
      const merged = Array.from(map.values());
      persistStoredProposals(current.id, ownerId, merged);
      return merged;
    });
  }, [current?.id, user?.id]);

  const pruneFulfilledProposals = useCallback(
    (
      officialPersons: Person[],
      currentLineageId: string,
      currentUser: User | null,
    ) => {
      setMyProposals((prev) => {
        if (prev.length === 0) return prev;
        const next = prev.filter((prop) => {
          if (prop.status !== 'approved') return true;
          const createChange = prop.changes?.find(
            (c) => c.action === 'create' && c.entity === 'person',
          );
          if (createChange && createChange.payload) {
            const proposedName =
              typeof createChange.payload.name === 'string'
                ? createChange.payload.name.trim().toLowerCase()
                : '';
            if (
              proposedName &&
              officialPersons.some(
                (p) => p.name.trim().toLowerCase() === proposedName,
              )
            ) {
              return false;
            }
          }
          return true;
        });
        if (currentLineageId) {
          persistStoredProposals(currentLineageId, currentUser?.id ?? null, next);
        }
        return next;
      });
    },
    [],
  );

  const loadTreeData = useCallback(async (lineageId: string) => {
    if (lastLoadedTreeIdRef.current !== lineageId) {
      setProposalPositions({});
    }
    lastLoadedTreeIdRef.current = lineageId;
    const data = await api.getTree(lineageId);
    setPersons(data.persons);
    setRelationships(data.relationships);
    const bCount = data.binCount ?? 0;
    setBinCount(bCount);
    if (binOpen) {
      setSeenBinCount(bCount);
      persistSeenBinCount(lineageId, user?.id ?? null, bCount);
      api
        .getBin(lineageId)
        .then((result) => {
          setBinItems(result.bin);
          setBinCount(result.bin.length);
          setSeenBinCount(result.bin.length);
          persistSeenBinCount(lineageId, user?.id ?? null, result.bin.length);
        })
        .catch(() => {});
    } else {
      const storedSeen = loadSeenBinCount(lineageId, user?.id ?? null);
      setSeenBinCount((prev) => Math.max(prev, storedSeen));
    }
    if (!user) {
      saveGuestHistory(data.lineage);
      setGuestHistory(getGuestHistory());
    }
    pruneFulfilledProposals(data.persons, data.lineage.id, user);
    setRole(data.role ?? null);
    setPermissions(data.permissions ?? NO_PERMISSIONS);
    setCurrent((previous) =>
      previous && previous.id === data.lineage.id
        ? { ...previous, ...data.lineage }
        : data.lineage,
    );
    setTreeInCache(data.lineage.id, {
      lineage: data.lineage,
      role: data.role ?? null,
      permissions: data.permissions ?? NO_PERMISSIONS,
      persons: data.persons,
      relationships: data.relationships,
      binCount: bCount,
    });
    if (data.role === 'owner' || data.role === 'admin') {
      const result = await api.listProposals(lineageId);
      setProposals(result.proposals);
    } else {
      setProposals([]);
    }
    if (user) {
      try {
        const mine = await api.getMyProposals(lineageId);
        const guestStored = loadStoredProposals(lineageId, null);
        const map = new Map<string, Proposal>();
        for (const p of guestStored) map.set(p.id, p);
        for (const p of mine.proposals) map.set(p.id, p);
        const merged = Array.from(map.values());
        setMyProposals(merged);
        persistStoredProposals(lineageId, user.id, merged);
      } catch (error) {
        console.debug('Failed to load my proposals', error);
      }
    } else {
      const stored = loadStoredProposals(lineageId, null);
      if (stored.length === 0) {
        setMyProposals([]);
      } else {
        setMyProposals(stored);
        try {
          const status = await api.getGuestProposalsStatus(
            lineageId,
            stored.map((proposal) => proposal.id),
          );
          const statusById = new Map(
            status.proposals.map((proposal) => [proposal.id, proposal]),
          );
          const next = stored.map(
            (proposal) => statusById.get(proposal.id) ?? proposal,
          );
          setMyProposals(next);
          persistStoredProposals(lineageId, null, next);
        } catch (error) {
          console.debug('Failed to refresh guest proposals', error);
        }
      }
    }

  }, [binOpen, pruneFulfilledProposals, user]);

  useEffect(() => {
    let cancelled = false;
    const param = parseInitialLineageId();

    (async () => {
      try {
        const hasCachedPersons = Boolean(
          cachedInitial &&
            cachedInitial.persons &&
            cachedInitial.persons.length > 0 &&
            (!param || cachedInitial.lineage.id === param),
        );
        const hasHydratedUser = cachedInitial?.user !== undefined;
        const hasHydratedConfig = Boolean(cachedInitial?.config);

        const configPromise = hasHydratedConfig
          ? Promise.resolve(cachedInitial!.config!)
          : api.getConfig().catch(() => null);

        const mePromise = hasHydratedUser
          ? Promise.resolve({ user: cachedInitial!.user ?? null })
          : api.getMe().catch(() => ({ user: null }));

        const treePromise = hasCachedPersons
          ? Promise.resolve({
              lineage: cachedInitial!.lineage,
              persons: cachedInitial!.persons!,
              relationships: cachedInitial!.relationships!,
              role: cachedInitial!.role,
              permissions: cachedInitial!.permissions,
              binCount: cachedInitial?.binCount ?? 0,
            })
          : param
            ? api.getTree(param).catch((err) => {
                console.debug('Failed to pre-fetch tree', err);
                return null;
              })
            : Promise.resolve(null);

        const [configResult, meResult, treeResult] = await Promise.all([
          configPromise,
          mePromise,
          treePromise,
        ]);

        if (cancelled) return;
        if (configResult) setConfig(configResult);
        setUser(meResult.user);
        setCachedUser(meResult.user);
        setAuthChecking(false);

        // Defer lineage list fetching to idle time so it never competes with initial tree paint
        if (meResult.user) {
          const fetchList = () => {
            api
              .listLineages()
              .then((r) => {
                if (cancelled) return;
                setLineages(r.lineages);
                setCachedLineages(r.lineages);
              })
              .catch(() => {});
          };
          if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
            (window as any).requestIdleCallback(fetchList, { timeout: 3000 });
          } else {
            setTimeout(fetchList, 1500);
          }
        } else {
          setLineages([]);
          setCachedLineages([]);
        }

        const signupParam = new URLSearchParams(window.location.search).get(
          'signup',
        );
        if (signupParam === 'true') {
          window.minilytics?.('goal', 'signup_completed');
          window.history.replaceState(null, '', window.location.pathname);
        }

        if (meResult.user && getGuestHistory().length > 0) {
          const guestItems = getGuestHistory();
          await Promise.all(guestItems.map(item => api.getTree(item.id).catch(() => null)));
          const refreshed = await api.listLineages().catch(() => ({ lineages: [] }));
          if (cancelled) return;
          setLineages(refreshed.lineages);
          clearGuestHistory();
          setGuestHistory([]);
        }

        if (treeResult) {
          lastLoadedTreeIdRef.current = treeResult.lineage.id;
          setCurrent(treeResult.lineage);
          setPersons(treeResult.persons);
          setRelationships(treeResult.relationships);
          const bCount = treeResult.binCount ?? 0;
          setBinCount(bCount);
          const storedSeen = loadSeenBinCount(
            treeResult.lineage.id,
            meResult.user?.id ?? null,
          );
          setSeenBinCount((prev) => Math.max(prev, storedSeen));
          pruneFulfilledProposals(
            treeResult.persons,
            treeResult.lineage.id,
            meResult.user,
          );
          setRole(treeResult.role ?? null);
          setPermissions(treeResult.permissions ?? NO_PERMISSIONS);
          setRoute('tree');
          setBrowserUrl(treeResult.lineage.id);
          if (meResult.user) {
            setLineages((existing) =>
              existing.some((l) => l.id === treeResult.lineage.id)
                ? existing
                : [treeResult.lineage, ...existing],
            );
          } else {
            saveGuestHistory(treeResult.lineage);
            setGuestHistory(getGuestHistory());
          }
          setTreeInCache(treeResult.lineage.id, {
            lineage: treeResult.lineage,
            role: treeResult.role ?? null,
            permissions: treeResult.permissions ?? NO_PERMISSIONS,
            persons: treeResult.persons,
            relationships: treeResult.relationships,
            binCount: bCount,
          });

          if (treeResult.role === 'owner' || treeResult.role === 'admin') {
            api
              .listProposals(treeResult.lineage.id)
              .then((r) => {
                if (!cancelled) setProposals(r.proposals);
              })
              .catch(() => {});
          }
          if (meResult.user) {
            api
              .getMyProposals(treeResult.lineage.id)
              .then((r) => {
                if (cancelled) return;
                const guestStored = loadStoredProposals(
                  treeResult.lineage.id,
                  null,
                );
                const map = new Map<string, Proposal>();
                for (const p of guestStored) map.set(p.id, p);
                for (const p of r.proposals) map.set(p.id, p);
                const merged = Array.from(map.values());
                setMyProposals(merged);
                persistStoredProposals(
                  treeResult.lineage.id,
                  meResult.user!.id,
                  merged,
                );
              })
              .catch(() => {});
          } else {
            const stored = loadStoredProposals(treeResult.lineage.id, null);
            if (stored.length > 0) {
              api
                .getGuestProposalsStatus(
                  treeResult.lineage.id,
                  stored.map((proposal) => proposal.id),
                )
                .then((status) => {
                  if (cancelled) return;
                  const statusById = new Map(
                    status.proposals.map((proposal) => [proposal.id, proposal]),
                  );
                  const next = stored.map(
                    (proposal) => statusById.get(proposal.id) ?? proposal,
                  );
                  setMyProposals(next);
                  persistStoredProposals(treeResult.lineage.id, null, next);
                })
                .catch(() => {});
            } else {
              setMyProposals([]);
            }
          }
        } else if (param) {
          const initial = getCachedLineages().find(
            (lineage: Lineage) => lineage.id === param,
          );

          if (initial) {
            setCurrent(initial);
            setRoute('tree');
            setBrowserUrl(initial.id);
          }
        } else if (initialRouteInfo.current.route === 'pricing') {
          setRoute('pricing');
        } else if (initialRouteInfo.current.route === 'home') {
          setRoute('home');
        } else {
          setRoute('landing');
        }

        if (hasCachedPersons && param) {
          api
            .getTree(param)
            .then((fresh) => {
              if (cancelled || !fresh) return;
              setPersons(fresh.persons);
              setRelationships(fresh.relationships);
              setRole(fresh.role ?? null);
              setPermissions(fresh.permissions ?? NO_PERMISSIONS);
              const freshBinCount = fresh.binCount ?? 0;
              setBinCount(freshBinCount);
              const storedSeen = loadSeenBinCount(
                param,
                meResult.user?.id ?? user?.id ?? null,
              );
              setSeenBinCount((prev) => Math.max(prev, storedSeen));
              setTreeInCache(param, {
                lineage: fresh.lineage,
                role: fresh.role ?? null,
                permissions: fresh.permissions ?? NO_PERMISSIONS,
                persons: fresh.persons,
                relationships: fresh.relationships,
                binCount: freshBinCount,
              });
            })
            .catch(() => {});
        }
      } catch (error) {
        if (!cancelled) {
          setNotice({ kind: 'error', text: errorMessage(error) });
        }
      } finally {
        if (!cancelled) {
          setBooting(false);
          setLoadingTree(false);
          setAuthChecking(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!current || demoMode) return;
    if (lastLoadedTreeIdRef.current === current.id) return;

    let cancelled = false;
    setLoadingTree(true);
    (async () => {
      try {
        await loadTreeData(current.id);
      } catch (error) {
        if (cancelled) return;
        setNotice({ kind: 'error', text: errorMessage(error) });
        if (error instanceof ApiError && error.status === 403) {
          setCurrent(null);
          setPersons([]);
          setRelationships([]);
          setRole(null);
          setPermissions(NO_PERMISSIONS);
          setProposals([]);
          lastLoadedTreeIdRef.current = null;
        }
      } finally {
        if (!cancelled) setLoadingTree(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [current?.id, demoMode, loadTreeData]);

  const loadDemo = useCallback(() => {
    const data = createDemoData();
    setDemoMode(true);
    setRoute('tree');
    setCurrent(data.lineage);
    setPersons(data.persons);
    setRelationships(data.relationships);
    setProposals(data.proposals);
    setRole('owner');
    setPermissions(DEMO_PERMISSIONS);
    setBinItems([]);
    setBinCount(0);
    setSeenBinCount(0);
    setDemoBinned([]);
    setBinOpen(false);
    setInspector(null);
    setAdminsOpen(false);
    setBrowserUrl(null);
    notify('Sample family tree loaded.', 'success');
  }, [notify]);

  const exitDemo = useCallback(() => {
    setDemoMode(false);
    setProposals([]);
    setRole(null);
    setPermissions(NO_PERMISSIONS);
    setPersons([]);
    setRelationships([]);
    setBinItems([]);
    setBinCount(0);
    setSeenBinCount(0);
    setDemoBinned([]);
    setBinOpen(false);
    setInspector(null);
    lastLoadedTreeIdRef.current = null;
    const first = lineages[0];
    if (first) {
      const cached = getTreeFromCache(first.id);
      if (cached) {
        setPersons(cached.persons);
        setRelationships(cached.relationships);
        setRole(cached.role ?? null);
        setPermissions(cached.permissions ?? NO_PERMISSIONS);
        setLoadingTree(false);
      } else {
        setLoadingTree(true);
      }
      setCurrent(first);
      setBrowserUrl(first.id);
      loadTreeData(first.id)
        .catch((error) => {
          setNotice({ kind: 'error', text: errorMessage(error) });
        })
        .finally(() => {
          setLoadingTree(false);
        });
    } else {
      setCurrent(null);
      setBrowserUrl(null);
    }
  }, [lineages, loadTreeData]);

  const selectLineage = useCallback(
    (lineageId: string) => {
      if (!lineageId) {
        goHome();
        return;
      }
      if (lineageId === 'demo') {
        loadDemo();
        return;
      }
      setRoute('tree');
      const found = lineages.find((lineage) => lineage.id === lineageId);
      setDemoMode(false);
      setProposals([]);
      setRole(null);
      setPermissions(NO_PERMISSIONS);

      const cached = getTreeFromCache(lineageId);
      if (cached) {
        setPersons(cached.persons);
        setRelationships(cached.relationships);
        setRole(cached.role ?? null);
        setPermissions(cached.permissions ?? NO_PERMISSIONS);
        setLoadingTree(false);
      } else {
        setPersons([]);
        setRelationships([]);
        setLoadingTree(true);
      }

      setBinItems([]);
      setBinCount(cached?.binCount ?? 0);
      setSeenBinCount(loadSeenBinCount(lineageId, user?.id ?? null));
      setDemoBinned([]);
      setBinOpen(false);
      setInspector(null);
      if (found) {
        setCurrent(found);
      } else if (cached) {
        setCurrent(cached.lineage);
      }
      setShareOpen(false);
      setAdminsOpen(false);
      setBrowserUrl(lineageId);

      lastLoadedTreeIdRef.current = null;
      loadTreeData(lineageId)
        .catch((error) => {
          setNotice({ kind: 'error', text: errorMessage(error) });
        })
        .finally(() => {
          setLoadingTree(false);
        });
    },
    [lineages, loadDemo, goHome, loadTreeData],
  );

  useEffect(() => {
    const handlePopState = () => {
      const targetId = parseInitialLineageId();
      if (targetId) {
        setRoute('tree');
        selectLineage(targetId);
      } else if (window.location.pathname === '/pricing') {
        setCurrent(null);
        setRoute('pricing');
      } else if (window.location.pathname === '/home') {
        setCurrent(null);
        setRoute('home');
      } else {
        setCurrent(null);
        setRoute('landing');
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [selectLineage]);

  const handleRemoveFromHistory = useCallback(
    async (lineageId: string) => {
      if (user) {
        try {
          await api.removeLineageHistory(lineageId);
          setLineages((prev) => prev.filter((l) => l.id !== lineageId));
          if (current?.id === lineageId) {
            goHome();
          }
          notify('Removed from your lineages.', 'success');
        } catch (error) {
          notify(errorMessage(error), 'error');
        }
      } else {
        removeGuestHistory(lineageId);
        setGuestHistory(getGuestHistory());
        if (current?.id === lineageId) {
          goHome();
        }
        notify('Removed from device history.', 'success');
      }
    },
    [user, current?.id, goHome, notify],
  );

  const handleDevSignIn = async () => {
    try {
      const result = await api.devLogin();
      setUser(result.user);
      setCachedUser(result.user);
      setAuthChecking(false);
      window.minilytics?.('identify', {
        user_id: result.user.id,
        email: result.user.email,
        name: result.user.name,
      });
      window.minilytics?.('goal', 'signup_completed');
      const list = await api.listLineages();
      setLineages(list.lineages);
      setCachedLineages(list.lineages);

      if (getGuestHistory().length > 0) {
        const guestItems = getGuestHistory();
        await Promise.all(guestItems.map(item => api.getTree(item.id).catch(() => null)));
        const refreshed = await api.listLineages().catch(() => ({ lineages: [] }));
        setLineages(refreshed.lineages);
        setCachedLineages(refreshed.lineages);
        clearGuestHistory();
        setGuestHistory([]);
      }

      if (current && !demoMode) await loadTreeData(current.id);
      notify('Signed in with a developer account.', 'success');
    } catch (error) {
      notify(errorMessage(error), 'error');
    }
  };

  const handleSignIn = () => {
    window.location.href = '/api/auth/google';
  };

  const handleLogout = async () => {
    try {
      await api.logout();
      setUser(null);
      setCachedUser(null);
      setLineages([]);
      setCachedLineages([]);
      setAuthChecking(false);
      if (!demoMode) {
        setCurrent(null);
        lastLoadedTreeIdRef.current = null;
        setPersons([]);
        setRelationships([]);
        setRole(null);
        setPermissions(NO_PERMISSIONS);
        setProposals([]);
        setRoute('landing');
        setBrowserUrl(null);
      }
      notify('Signed out.', 'success');
    } catch (error) {
      notify(errorMessage(error), 'error');
    }
  };

  const handleCreateLineage = async (input: {
    name: string;
    description: string;
    visibility: Visibility;
    primaryLanguage: string;
    secondaryLanguage: string;
    coverImageKey?: string | null;
  }) => {
    const result = await api.createLineage(input);
    const created = { ...result.lineage, role: 'owner' as const };
    setLineages((currentList) => [created, ...currentList]);
    setDemoMode(false);
    lastLoadedTreeIdRef.current = created.id;
    setCurrent(created);
    setPersons([]);
    setRelationships([]);
    setProposals([]);
    setRole('owner');
    setPermissions(created.permissions ?? DEMO_PERMISSIONS);
    setRoute('tree');
    setBrowserUrl(created.id);
    notify('Lineage created. Add the first person to begin.', 'success');
  };

  const handleUpdateLineage = async (input: {
    name: string;
    description: string;
    visibility: Visibility;
    primaryLanguage: string;
    secondaryLanguage: string;
    coverImageKey?: string | null;
  }) => {
    if (!current) return;
    const result = await api.updateLineage(current.id, input);
    setCurrent(result.lineage);
    setLineages((existing) =>
      existing.map((item) =>
        item.id === result.lineage.id ? result.lineage : item,
      ),
    );
    notify('Lineage name and settings updated.', 'success');
  };

  const removeDraftPerson = useCallback((draftId: string) => {
    setPersons((currentPersons) =>
      currentPersons.filter((person) => person.id !== draftId),
    );
    setRelationships((currentRelationships) =>
      currentRelationships.filter(
        (relationship) =>
          relationship.fromPersonId !== draftId &&
          relationship.toPersonId !== draftId,
      ),
    );
  }, []);

  const handleAddRelation = (
    anchorPersonId: string,
    relation: RelationKind,
    gender?: 'male' | 'female',
  ) => {
    if (!current) return;
    const anchor = persons.find((person) => person.id === anchorPersonId) ?? null;
    if (!anchor) return;

    const now = new Date().toISOString();
    const draftGender: Person['gender'] = gender ?? 'unknown';
    const currentPositions = layoutFamilyTree(persons, relationships);
    const positionedPersons = persons.map((p) => ({
      ...p,
      positionX: p.positionX ?? currentPositions[p.id]?.x ?? 0,
      positionY: p.positionY ?? currentPositions[p.id]?.y ?? 0,
    }));
    const positionedAnchor = {
      ...anchor,
      positionX: anchor.positionX ?? currentPositions[anchor.id]?.x ?? 0,
      positionY: anchor.positionY ?? currentPositions[anchor.id]?.y ?? 0,
    };
    const anchorX = positionedAnchor.positionX ?? 0;
    const anchorY = positionedAnchor.positionY ?? 0;

    const calculatedPos = calculateRelationPosition(
      positionedAnchor,
      relation,
      draftGender,
      positionedPersons,
      relationships,
    );
    const draftX = calculatedPos?.x ?? anchorX;
    const draftY = calculatedPos?.y ?? anchorY;

    const draftPerson: Person = {
      id: `draft-${crypto.randomUUID()}`,
      lineageId: current.id,
      name: '',
      nameAlt: null,
      maidenName: null,
      maidenNameAlt: null,
      gender: draftGender,
      birthDate: null,
      deathDate: null,
      birthPlace: null,
      deathPlace: null,
      bio: null,
      photoKey: null,
      positionX: draftX,
      positionY: draftY,
      createdBy: user?.id ?? null,
      createdAt: now,
      updatedAt: now,
      isDraft: true,
      draftLabel: draftLabelFor(relation, draftGender),
      draftRelation: relation,
      draftAnchorId: anchor.id,
    };
    const draftRelationship = buildDraftRelationship(
      current.id,
      anchor.id,
      draftPerson.id,
      relation,
    );

    setPersons((currentPersons) => [...currentPersons, draftPerson]);
    setRelationships((currentRelationships) => [
      ...currentRelationships,
      draftRelationship,
    ]);
    setAutoAlignSignal((s) => s + 1);
    setInspector({
      person: draftPerson,
      isDraft: true,
      relation,
      anchorPersonId: anchor.id,
      proposal: null,
    });
  };

  const handleAddIndependent = () => {
    if (!current) return;
    const now = new Date().toISOString();
    const rightmostX = persons.reduce(
      (rightmost, person) => Math.max(rightmost, person.positionX ?? 0),
      0,
    );
    const draftPerson: Person = {
      id: `draft-${crypto.randomUUID()}`,
      lineageId: current.id,
      name: '',
      nameAlt: null,
      maidenName: null,
      maidenNameAlt: null,
      gender: 'unknown',
      birthDate: null,
      deathDate: null,
      birthPlace: null,
      deathPlace: null,
      bio: null,
      photoKey: null,
      positionX:
        persons.length === 0 ? 0 : rightmostX + NODE_WIDTH + 56,
      positionY: 0,
      createdBy: user?.id ?? null,
      createdAt: now,
      updatedAt: now,
      isDraft: true,
      draftLabel: '+ Add Details',
    };
    setPersons((currentPersons) => [...currentPersons, draftPerson]);
    setAutoAlignSignal((s) => s + 1);
    setInspector({
      person: draftPerson,
      isDraft: true,
      relation: null,
      anchorPersonId: null,
      proposal: null,
    });
  };

  const handleDiscardBranch = () => {
    const draftIds = new Set(
      persons.filter((person) => person.isDraft).map((person) => person.id),
    );
    if (draftIds.size === 0) return;
    setPersons((currentPersons) =>
      currentPersons.filter((person) => !draftIds.has(person.id)),
    );
    setRelationships((currentRelationships) =>
      currentRelationships.filter(
        (relationship) =>
          !draftIds.has(relationship.fromPersonId) &&
          !draftIds.has(relationship.toPersonId),
      ),
    );
    setInspector(null);
    setAutoAlignSignal((s) => s + 1);
    notify('Draft branch discarded.', 'info');
  };

  const handleSubmitBranch = async () => {
    if (!current) return;
    const drafts = persons.filter((person) => person.isDraft);
    if (drafts.length === 0) return;
    if (drafts.some((person) => !person.name.trim())) {
      notify('Add a name for every drafted relative before submitting.', 'error');
      return;
    }

    const draftIds = new Set(drafts.map((person) => person.id));
    const draftRelationships = relationships.filter(
      (relationship) =>
        draftIds.has(relationship.fromPersonId) ||
        draftIds.has(relationship.toPersonId),
    );
    const directEdit =
      demoMode ||
      ((role === 'owner' || role === 'admin') && permissions.canEdit);

    try {
      if (directEdit) {
        const idMap = new Map<string, string>();
        const createdPersons: Person[] = [];

        for (const draftPerson of drafts) {
          if (demoMode) {
            const created: Person = {
              ...draftPerson,
              id: crypto.randomUUID(),
              isDraft: false,
              draftLabel: undefined,
              draftRelation: undefined,
              draftAnchorId: undefined,
            };
            idMap.set(draftPerson.id, created.id);
            createdPersons.push(created);
          } else {
            const result = await api.createPerson(
              current.id,
              personDraftFromPerson(draftPerson),
            );
            idMap.set(draftPerson.id, result.person.id);
          }
        }

        const createdRelationships: Relationship[] = [];
        for (const relationship of draftRelationships) {
          const fromPersonId =
            idMap.get(relationship.fromPersonId) ?? relationship.fromPersonId;
          const toPersonId =
            idMap.get(relationship.toPersonId) ?? relationship.toPersonId;
          if (!fromPersonId || !toPersonId || fromPersonId === toPersonId) {
            continue;
          }
          if (demoMode) {
            createdRelationships.push({
              ...relationship,
              id: crypto.randomUUID(),
              fromPersonId,
              toPersonId,
            });
          } else {
            await api.createRelationship(current.id, {
              fromPersonId,
              toPersonId,
              type: relationship.type,
            });
          }
        }

        if (demoMode) {
          const nextPersons = [
            ...persons.filter((person) => !draftIds.has(person.id)),
            ...createdPersons,
          ];
          const nextRelationships = [
            ...relationships.filter(
              (relationship) =>
                !draftIds.has(relationship.fromPersonId) &&
                !draftIds.has(relationship.toPersonId),
            ),
            ...createdRelationships,
          ];
          setPersons(layoutPersons(nextPersons, nextRelationships));
          setRelationships(nextRelationships);
        } else {
          await loadTreeData(current.id);
        }
        setAutoAlignSignal((s) => s + 1);

        setInspector(null);
        notify(
          `${drafts.length} relative${drafts.length === 1 ? '' : 's'} added to the tree.`,
          'success',
        );
        return;
      }

      const tempIdOf = (id: string) => `temp:${id}`;
      const changes: ProposalChange[] = [];

      for (const draftPerson of drafts) {
        const tempId = tempIdOf(draftPerson.id);
        changes.push({
          entity: 'person',
          action: 'create',
          entityId: tempId,
          payload: {
            ...personDraftFromPerson(draftPerson),
            tempId,
          },
        });
      }

      for (const relationship of draftRelationships) {
        changes.push({
          entity: 'relationship',
          action: 'create',
          entityId: null,
          payload: {
            fromPersonId: draftIds.has(relationship.fromPersonId)
              ? tempIdOf(relationship.fromPersonId)
              : relationship.fromPersonId,
            toPersonId: draftIds.has(relationship.toPersonId)
              ? tempIdOf(relationship.toPersonId)
              : relationship.toPersonId,
            type: relationship.type,
          },
        });
      }

      const note = 'Proposed branch addition from the family tree canvas.';
      const result = await api.submitProposal(current.id, {
        changes,
        submitterName: user?.name,
        submitterEmail: user?.email,
        note,
      });

      const createdProposal: Proposal = {
        id: result.proposal.id,
        lineageId: current.id,
        userId: user?.id ?? null,
        submitterName: user?.name ?? 'Anonymous contributor',
        submitterEmail: user?.email ?? null,
        note,
        status: 'pending',
        turnstileVerified: true,
        reviewedBy: null,
        reviewedAt: null,
        rejectReason: null,
        createdAt: result.proposal.createdAt || new Date().toISOString(),
        updatedAt: result.proposal.updatedAt || new Date().toISOString(),
        changes,
      };

      setMyProposals((prev) => {
        const next = [
          ...prev.filter((proposal) => proposal.id !== createdProposal.id),
          createdProposal,
        ];
        persistStoredProposals(current.id, user?.id ?? null, next);
        return next;
      });

      handleDiscardBranch();
      setAutoAlignSignal((s) => s + 1);
      notify(
        `Branch proposal with ${drafts.length} relative${drafts.length === 1 ? '' : 's'} submitted for review.`,
        'success',
      );
    } catch (caught) {
      notify(
        caught instanceof Error ? caught.message : 'Unable to submit this branch',
        'error',
      );
    }
  };

  const handleStartCanvasPick = (
    personId: string,
    relation: 'parent' | 'child' | 'spouse' | 'sibling' | 'guardian',
  ) => {
    setCanvasPick({ personId, relation });
    setInspector(null);
  };

  const handlePickPerson = async (targetPersonId: string) => {
    if (!canvasPick) return;
    const { personId, relation } = canvasPick;
    setCanvasPick(null);
    if (targetPersonId === personId) {
      notify('Cannot connect a relative to themselves.', 'error');
      return;
    }

    const targetPerson = persons.find((person) => person.id === targetPersonId);
    if (targetPerson?.isDraft || targetPerson?.isProposedNew) {
      notify('Choose an existing relative on the canvas.', 'info');
      return;
    }

    let fromPersonId = personId;
    let toPersonId = targetPersonId;
    let type: RelationshipType =
      relation === 'child' ? 'parent' : relation;
    if (relation === 'parent') {
      fromPersonId = targetPersonId;
      toPersonId = personId;
    }

    await handleConnectRelative(fromPersonId, toPersonId, type);
  };

  const handleOpenPerson = (person: Person) => {
    setInspector({
      person,
      isDraft: Boolean(person.isDraft),
      relation: person.draftRelation ?? null,
      anchorPersonId: person.draftAnchorId ?? null,
      proposal: person.pendingProposal ?? null,
    });
  };

  const handleOpenRelationshipProposal = (proposal: Proposal) => {
    const hasPerson = proposal.changes?.some((c) => c.entity === 'person');
    if (!hasPerson) {
      setViewingRelationshipProposal(proposal);
      return;
    }
    let targetPerson: Person | null = null;
    for (const change of proposal.changes ?? []) {
      if (change.entity === 'person' && change.entityId) {
        targetPerson = canvasPersons.find((p) => p.id === change.entityId) ?? null;
        if (targetPerson) break;
      }
      if (change.entity === 'relationship' && change.payload) {
        const payload = change.payload as Record<string, unknown>;
        const pId =
          typeof payload.fromPersonId === 'string'
            ? payload.fromPersonId
            : typeof payload.toPersonId === 'string'
              ? payload.toPersonId
              : null;
        if (pId) {
          targetPerson = canvasPersons.find((p) => p.id === pId) ?? null;
          if (targetPerson) break;
        }
      }
    }
    if (!targetPerson && canvasPersons.length > 0) {
      targetPerson = canvasPersons.find((p) => p.id === proposal.id) ?? canvasPersons[0];
    }
    if (targetPerson) {
      setInspector({
        person: targetPerson,
        isDraft: false,
        relation: null,
        anchorPersonId: null,
        proposal,
      });
    } else {
      setViewingRelationshipProposal(proposal);
    }
  };

  const handleSavePerson = async (
    draft: PersonDraft,
    anchorPersonId: string | null,
    relation: RelationKind | null,
    turnstileToken?: string,
  ) => {
    if (!current) return;
    const draftId = inspector?.isDraft ? inspector.person?.id ?? null : null;

    if (demoMode) {
      const now = new Date().toISOString();
      const newPerson: Person = {
        id: crypto.randomUUID(),
        lineageId: current.id,
        name: draft.name,
        nameAlt: draft.nameAlt || null,
        maidenName: draft.maidenName || null,
        maidenNameAlt: draft.maidenNameAlt || null,
        gender: draft.gender,
        birthDate: draft.birthDate || null,
        deathDate: draft.deathDate || null,
        birthPlace: draft.birthPlace || null,
        deathPlace: draft.deathPlace || null,
        bio: draft.bio || null,
        photoKey: draft.photoKey,
        birthOrder: draft.birthOrder ?? null,
        positionX: null,
        positionY: null,
        createdBy: user?.id ?? 'demo-user',
        createdAt: now,
        updatedAt: now,
      };

      let newRelationship: Relationship | null = null;
      if (anchorPersonId && relation) {
        let fromPersonId = newPerson.id;
        let toPersonId = anchorPersonId;
        let type: Relationship['type'] = 'parent';
        if (relation === 'child') {
          fromPersonId = anchorPersonId;
          toPersonId = newPerson.id;
        } else if (relation === 'spouse') {
          type = 'spouse';
        } else if (relation === 'sibling') {
          type = 'sibling';
        }
        newRelationship = {
          id: crypto.randomUUID(),
          lineageId: current.id,
          fromPersonId,
          toPersonId,
          type,
          label: null,
          createdAt: now,
          updatedAt: now,
        };
      }

      const nextPersons = [
        ...persons.filter((person) => person.id !== draftId),
        newPerson,
      ];
      const nextRelationships = [
        ...relationships.filter(
          (relationship) =>
            !draftId ||
            (relationship.fromPersonId !== draftId &&
              relationship.toPersonId !== draftId),
        ),
        ...(newRelationship ? [newRelationship] : []),
      ];
      setPersons(layoutPersons(nextPersons, nextRelationships));
      setRelationships(nextRelationships);
      notify(`${newPerson.name} added to the demo tree.`, 'success');
      return;
    }

    if (canEdit) {
      await api.createPerson(
        current.id,
        draft,
        anchorPersonId && relation
          ? { type: relation, anchorPersonId }
          : undefined,
      );
      if (draftId) removeDraftPerson(draftId);
      await loadTreeData(current.id);
      setAutoAlignSignal((s) => s + 1);
      notify(`${draft.name} added to the tree.`, 'success');
      return;
    }

    const result = await api.submitProposal(current.id, {
      changes: [
        {
          entity: 'person',
          action: 'create',
          payload: {
            ...draft,
            ...(anchorPersonId && relation
              ? { relation: { type: relation, anchorPersonId } }
              : {}),
          },
        },
      ],
      submitterName: user?.name,
      submitterEmail: user?.email,
      turnstileToken,
      note: 'Proposed addition from the family tree canvas.',
    });
    if (draftId) removeDraftPerson(draftId);

    const createdProposal: Proposal = {
      id: result.proposal.id,
      lineageId: current.id,
      userId: user?.id ?? null,
      submitterName: user?.name ?? 'Anonymous contributor',
      submitterEmail: user?.email ?? null,
      note: 'Proposed addition from the family tree canvas.',
      status: 'pending',
      turnstileVerified: true,
      reviewedBy: null,
      reviewedAt: null,
      rejectReason: null,
      createdAt: result.proposal.createdAt || new Date().toISOString(),
      updatedAt: result.proposal.updatedAt || new Date().toISOString(),
      changes: [
        {
          entity: 'person',
          action: 'create',
          entityId: null,
          payload: {
            ...draft,
            ...(anchorPersonId && relation
              ? { relation: { type: relation, anchorPersonId } }
              : {}),
          },
        },
      ],
    };

    setMyProposals((prev) => {
      const next = [
        ...prev.filter((p) => p.id !== createdProposal.id),
        createdProposal,
      ];
      if (current) {
        persistStoredProposals(current.id, user?.id ?? null, next);
      }
      return next;
    });

    setInspector(null);
    setAutoAlignSignal((s) => s + 1);
    notify(
      'Proposal submitted. It will appear on your canvas and will be permanently shared once approved.',
      'success',
    );
  };

  const handleSaveEdits = async (
    person: Person,
    draft: PersonDraft,
    turnstileToken?: string,
  ) => {
    if (!current) return;

    if (demoMode) {
      const now = new Date().toISOString();
      setPersons((currentPersons) =>
        currentPersons.map((existing) =>
          existing.id === person.id
            ? {
                ...existing,
                name: draft.name,
                nameAlt: draft.nameAlt || null,
                maidenName: draft.maidenName || null,
                maidenNameAlt: draft.maidenNameAlt || null,
                gender: draft.gender,
                birthDate: draft.birthDate || null,
                deathDate: draft.deathDate || null,
                birthPlace: draft.birthPlace || null,
                deathPlace: draft.deathPlace || null,
                bio: draft.bio || null,
                photoKey: draft.photoKey,
                birthOrder: draft.birthOrder ?? null,
                updatedAt: now,
              }
            : existing,
        ),
      );
      notify(`${draft.name} updated.`, 'success');
      return;
    }

    if (canEdit) {
      await api.updatePerson(current.id, person.id, draft);
      await loadTreeData(current.id);
      notify(`${draft.name} updated.`, 'success');
      return;
    }

    const editFields = [
      'name',
      'nameAlt',
      'maidenName',
      'maidenNameAlt',
      'gender',
      'birthDate',
      'birthOrder',
      'deathDate',
      'birthPlace',
      'deathPlace',
      'bio',
      'photoKey',
    ] as const;
    const normalize = (value: unknown): string | null => {
      if (value === undefined || value === null) return null;
      if (typeof value === 'string') {
        const trimmed = value.trim();
        return trimmed.length > 0 ? trimmed : null;
      }
      return String(value);
    };
    const payload: Record<string, unknown> = {};
    for (const key of editFields) {
      if (normalize(draft[key]) !== normalize(person[key])) {
        payload[key] = draft[key];
      }
    }
    if (Object.keys(payload).length === 0) {
      notify('No changes were made.', 'info');
      return;
    }

    const result = await api.submitProposal(current.id, {
      changes: [
        {
          entity: 'person',
          action: 'update',
          entityId: person.id,
          payload,
        },
      ],
      submitterName: user?.name,
      submitterEmail: user?.email,
      turnstileToken,
      note: 'Proposed edit from the family tree canvas.',
    });

    const createdProposal: Proposal = {
      id: result.proposal.id,
      lineageId: current.id,
      userId: user?.id ?? null,
      submitterName: user?.name ?? 'Anonymous contributor',
      submitterEmail: user?.email ?? null,
      note: 'Proposed edit from the family tree canvas.',
      status: 'pending',
      turnstileVerified: true,
      reviewedBy: null,
      reviewedAt: null,
      rejectReason: null,
      createdAt: result.proposal.createdAt || new Date().toISOString(),
      updatedAt: result.proposal.updatedAt || new Date().toISOString(),
      changes: [
        {
          entity: 'person',
          action: 'update',
          entityId: person.id,
          payload,
        },
      ],
    };

    setMyProposals((prev) => {
      const next = [
        ...prev.filter((p) => p.id !== createdProposal.id),
        createdProposal,
      ];
      if (current) {
        persistStoredProposals(current.id, user?.id ?? null, next);
      }
      return next;
    });

    setInspector(null);
    setAutoAlignSignal((s) => s + 1);
    notify('Edit proposal submitted for review.', 'success');
  };

  const handlePersonUpdatedFromHistory = useCallback((updated: Person) => {
    setPersons((currentPersons) =>
      currentPersons.map((existing) =>
        existing.id === updated.id ? { ...existing, ...updated } : existing,
      ),
    );
    setInspector((currentInspector) =>
      currentInspector?.person?.id === updated.id
        ? {
            ...currentInspector,
            person: { ...currentInspector.person, ...updated },
          }
        : currentInspector,
    );
  }, []);

  const handleDiscardDraft = () => {
    if (inspector?.isDraft && inspector.person?.id) {
      removeDraftPerson(inspector.person.id);
    }
    setInspector(null);
  };

  const handleDeletePerson = async (personId: string) => {
    if (!current) return;
    if (demoMode) {
      const removed = persons.find((person) => person.id === personId) ?? null;
      setPersons((currentPersons) =>
        currentPersons.filter((person) => person.id !== personId),
      );
      setRelationships((currentRelationships) =>
        currentRelationships.filter(
          (relationship) =>
            relationship.fromPersonId !== personId &&
            relationship.toPersonId !== personId,
        ),
      );
      if (removed) {
        const now = new Date().toISOString();
        setDemoBinned((currentBinned) => [
          {
            id: removed.id,
            name: removed.name,
            gender: removed.gender,
            birthDate: removed.birthDate,
            deathDate: removed.deathDate,
            photoKey: removed.photoKey,
            deletedAt: now,
            deletedBy: user?.id ?? null,
            deleterName: user?.name ?? 'Demo user',
            deleterEmail: user?.email ?? null,
            deleterAvatarUrl: user?.avatarUrl ?? null,
          },
          ...currentBinned,
        ]);
      }
      setBinCount((value) => value + 1);
      setSeenBinCount((value) => value + 1);
      setInspector(null);
      notify('Person moved to the recycle bin.', 'success');
      return;
    }
    await api.deletePerson(current.id, personId);
    setInspector(null);
    setBinCount((prev) => prev + 1);
    setSeenBinCount((prev) => {
      const next = prev + 1;
      persistSeenBinCount(current.id, user?.id ?? null, next);
      return next;
    });
    await loadTreeData(current.id);
    notify('Person moved to the recycle bin.', 'success');
  };

  const handleLoadBin = useCallback(async () => {
    if (!current) return;
    try {
      const result = await api.getBin(current.id);
      setBinItems(result.bin);
      setBinCount(result.bin.length);
      setSeenBinCount(result.bin.length);
      persistSeenBinCount(current.id, user?.id ?? null, result.bin.length);
    } catch (error) {
      notify(errorMessage(error), 'error');
    }
  }, [current, notify, user?.id]);

  const handleOpenBin = useCallback(() => {
    setBinOpen(true);
    const targetCount = Math.max(binCount, seenBinCount);
    setSeenBinCount(targetCount);
    if (current) {
      persistSeenBinCount(current.id, user?.id ?? null, targetCount);
    }
    if (demoMode) {
      setBinItems(demoBinned);
      return;
    }
    handleLoadBin();
  }, [binCount, current, demoBinned, demoMode, handleLoadBin, seenBinCount, user?.id]);

  const handleRestoreFromBin = async (personId: string) => {
    if (!current) return;
    setBinBusyId(personId);
    try {
      if (demoMode) {
        const restored = demoBinned.find((item) => item.id === personId) ?? null;
        setDemoBinned((currentItems) =>
          currentItems.filter((item) => item.id !== personId),
        );
        setBinItems((currentItems) =>
          currentItems.filter((item) => item.id !== personId),
        );
        if (restored) {
          setPersons((currentPersons) => [
            ...currentPersons,
            {
              id: restored.id,
              lineageId: current.id,
              name: restored.name,
              maidenName: null,
              gender: restored.gender,
              birthDate: restored.birthDate,
              deathDate: restored.deathDate,
              birthPlace: null,
              deathPlace: null,
              bio: null,
              photoKey: restored.photoKey,
              positionX: null,
              positionY: null,
              createdBy: user?.id ?? 'demo-user',
              createdAt: new Date().toISOString(),
              updatedAt: new Date().toISOString(),
            },
          ]);
        }
        setBinCount((value) => {
          const next = Math.max(0, value - 1);
          setSeenBinCount((seen) => Math.min(seen, next));
          if (current) {
            persistSeenBinCount(current.id, user?.id ?? null, next);
          }
          return next;
        });
      } else {
        await api.restorePerson(current.id, personId);
        await loadTreeData(current.id);
      }
      notify('Person restored from the bin.', 'success');
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      setBinBusyId(null);
    }
  };

  const handlePurgeFromBin = async (personId: string) => {
    if (!current) return;
    setBinBusyId(personId);
    try {
      if (demoMode) {
        setDemoBinned((currentItems) =>
          currentItems.filter((item) => item.id !== personId),
        );
        setBinItems((currentItems) =>
          currentItems.filter((item) => item.id !== personId),
        );
        setBinCount((value) => {
          const next = Math.max(0, value - 1);
          setSeenBinCount((seen) => Math.min(seen, next));
          if (current) {
            persistSeenBinCount(current.id, user?.id ?? null, next);
          }
          return next;
        });
      } else {
        await api.purgePerson(current.id, personId);
        setBinItems((currentItems) =>
          currentItems.filter((item) => item.id !== personId),
        );
        await loadTreeData(current.id);
      }
      notify('Record permanently deleted.', 'success');
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      setBinBusyId(null);
    }
  };

  const handleEmptyBin = async () => {
    if (!current) return;
    setBinEmptying(true);
    try {
      if (demoMode) {
        setDemoBinned([]);
        setBinItems([]);
        setBinCount(0);
        setSeenBinCount(0);
        if (current) {
          persistSeenBinCount(current.id, user?.id ?? null, 0);
        }
      } else {
        await api.emptyBin(current.id);
        setBinItems([]);
        setBinCount(0);
        setSeenBinCount(0);
        if (current) {
          persistSeenBinCount(current.id, user?.id ?? null, 0);
        }
        await loadTreeData(current.id);
      }
      notify('Recycle bin emptied.', 'success');
    } catch (error) {
      notify(errorMessage(error), 'error');
    } finally {
      setBinEmptying(false);
    }
  };

  const handleConnectRelative = async (
    fromPersonId: string,
    toPersonId: string,
    type: RelationshipType,
  ) => {
    if (!current) return;
    if (fromPersonId === toPersonId) {
      notify('Cannot connect a relative to themselves.', 'error');
      return;
    }

    const label =
      type === 'spouse'
        ? 'Spouse'
        : type === 'sibling'
          ? 'Sibling'
          : type === 'guardian'
            ? 'Guardian'
            : 'Parent';

    // Prevent duplicate connections
    const alreadyConnected = relationships.some(
      (rel) =>
        ((rel.fromPersonId === fromPersonId && rel.toPersonId === toPersonId) ||
          ((type === 'spouse' || type === 'sibling') &&
            rel.fromPersonId === toPersonId &&
            rel.toPersonId === fromPersonId)) &&
        rel.type === type,
    );
    if (alreadyConnected) {
      notify(
        `These relatives are already connected as ${label.toLowerCase()}.`,
        'info',
      );
      return;
    }

    // Infer parent-child connections automatically for siblings or parents
    const inferredLinks: Array<{
      fromPersonId: string;
      toPersonId: string;
      type: RelationshipType;
    }> = [];

    if (type === 'sibling') {
      const parentsOfFrom = relationships
        .filter((r) => r.type === 'parent' && r.toPersonId === fromPersonId)
        .map((r) => r.fromPersonId);
      for (const pId of parentsOfFrom) {
        if (
          pId !== toPersonId &&
          !relationships.some(
            (r) =>
              r.type === 'parent' &&
              r.fromPersonId === pId &&
              r.toPersonId === toPersonId,
          ) &&
          !inferredLinks.some(
            (l) => l.fromPersonId === pId && l.toPersonId === toPersonId,
          )
        ) {
          inferredLinks.push({ fromPersonId: pId, toPersonId, type: 'parent' });
        }
      }

      const parentsOfTo = relationships
        .filter((r) => r.type === 'parent' && r.toPersonId === toPersonId)
        .map((r) => r.fromPersonId);
      for (const pId of parentsOfTo) {
        if (
          pId !== fromPersonId &&
          !relationships.some(
            (r) =>
              r.type === 'parent' &&
              r.fromPersonId === pId &&
              r.toPersonId === fromPersonId,
          ) &&
          !inferredLinks.some(
            (l) => l.fromPersonId === pId && l.toPersonId === fromPersonId,
          )
        ) {
          inferredLinks.push({
            fromPersonId: pId,
            toPersonId: fromPersonId,
            type: 'parent',
          });
        }
      }
    } else if (type === 'parent') {
      const siblings = relationships
        .filter(
          (r) =>
            r.type === 'sibling' &&
            (r.fromPersonId === toPersonId || r.toPersonId === toPersonId),
        )
        .map((r) =>
          r.fromPersonId === toPersonId ? r.toPersonId : r.fromPersonId,
        );
      for (const sibId of siblings) {
        if (
          sibId !== fromPersonId &&
          !relationships.some(
            (r) =>
              r.type === 'parent' &&
              r.fromPersonId === fromPersonId &&
              r.toPersonId === sibId,
          ) &&
          !inferredLinks.some(
            (l) => l.fromPersonId === fromPersonId && l.toPersonId === sibId,
          )
        ) {
          inferredLinks.push({
            fromPersonId,
            toPersonId: sibId,
            type: 'parent',
          });
        }
      }

      // Also connect spouse of parent to child
      const spousesOfParent = relationships
        .filter(
          (r) =>
            r.type === 'spouse' &&
            (r.fromPersonId === fromPersonId || r.toPersonId === fromPersonId),
        )
        .map((r) =>
          r.fromPersonId === fromPersonId ? r.toPersonId : r.fromPersonId,
        );
      for (const spId of spousesOfParent) {
        if (
          spId !== toPersonId &&
          !relationships.some(
            (r) =>
              r.type === 'parent' &&
              r.fromPersonId === spId &&
              r.toPersonId === toPersonId,
          ) &&
          !inferredLinks.some(
            (l) => l.fromPersonId === spId && l.toPersonId === toPersonId,
          )
        ) {
          inferredLinks.push({ fromPersonId: spId, toPersonId: toPersonId, type: 'parent' });
        }
      }

      // Auto-link other children of fromPersonId (and spouse) as siblings to toPersonId
      const allParentIds = [fromPersonId, ...spousesOfParent];
      const otherChildren = relationships
        .filter(
          (r) =>
            r.type === 'parent' &&
            allParentIds.includes(r.fromPersonId) &&
            r.toPersonId !== toPersonId,
        )
        .map((r) => r.toPersonId);

      for (const otherChildId of otherChildren) {
        if (
          !relationships.some(
            (r) =>
              r.type === 'sibling' &&
              ((r.fromPersonId === otherChildId && r.toPersonId === toPersonId) ||
                (r.fromPersonId === toPersonId && r.toPersonId === otherChildId)),
          ) &&
          !inferredLinks.some(
            (l) =>
              l.type === 'sibling' &&
              ((l.fromPersonId === otherChildId && l.toPersonId === toPersonId) ||
                (l.fromPersonId === toPersonId && l.toPersonId === otherChildId)),
          )
        ) {
          inferredLinks.push({
            fromPersonId: otherChildId,
            toPersonId: toPersonId,
            type: 'sibling',
          });
        }
      }
    }

    if (demoMode) {
      const now = new Date().toISOString();
      const newRels: Relationship[] = [
        {
          id: crypto.randomUUID(),
          lineageId: current.id,
          fromPersonId,
          toPersonId,
          type,
          label: null,
          createdAt: now,
          updatedAt: now,
        },
        ...inferredLinks.map((link) => ({
          id: crypto.randomUUID(),
          lineageId: current.id,
          fromPersonId: link.fromPersonId,
          toPersonId: link.toPersonId,
          type: link.type,
          label: null,
          createdAt: now,
          updatedAt: now,
        })),
      ];
      setRelationships((currentRelationships) => [
        ...currentRelationships,
        ...newRels,
      ]);
      notify(`Connected as ${label.toLowerCase()}.`, 'success');
      return;
    }

    const canDirectEdit = isAdminOrOwner && permissions.canEdit;

    if (canDirectEdit) {
      try {
        await api.createRelationship(current.id, {
          fromPersonId,
          toPersonId,
          type,
        });
        await loadTreeData(current.id);
        notify(`Connected as ${label.toLowerCase()}.`, 'success');
      } catch (caught) {
        notify(
          caught instanceof Error
            ? caught.message
            : 'Unable to connect relatives',
          'error',
        );
      }
    } else {
      try {
        const changes = [
          {
            entity: 'relationship' as const,
            action: 'create' as const,
            payload: {
              fromPersonId,
              toPersonId,
              type,
            },
          },
          ...inferredLinks.map((link) => ({
            entity: 'relationship' as const,
            action: 'create' as const,
            payload: link,
          })),
        ];

        const result = await api.submitProposal(current.id, {
          changes,
          submitterName: user?.name,
          submitterEmail: user?.email,
        });

        const proposalWithChanges: Proposal = {
          ...result.proposal,
          changes:
            result.proposal.changes ??
            changes.map((ch, idx) => ({
              id: `temp-ch-${idx}`,
              proposalId: result.proposal.id,
              entity: ch.entity,
              action: ch.action,
              entityId: null,
              payload: ch.payload,
              createdAt: new Date().toISOString(),
            })),
        };

        setMyProposals((prev) => {
          const next = [
            ...prev.filter((p) => p.id !== result.proposal.id),
            proposalWithChanges,
          ];
          if (current) {
            persistStoredProposals(current.id, user?.id ?? null, next);
          }
          return next;
        });

        notify(
          `Proposed ${label.toLowerCase()} connection submitted for admin review.`,
          'success',
        );
      } catch (caught) {
        notify(
          caught instanceof Error
            ? caught.message
            : 'Unable to submit connection proposal',
          'error',
        );
      }
    }
  };

  const handleUnlinkRelative = async (relationshipId: string) => {
    if (!current) return;
    if (demoMode) {
      setRelationships((currentRelationships) => {
        const target = currentRelationships.find(
          (relationship) => relationship.id === relationshipId,
        );
        const isSymmetric =
          target && (target.type === 'spouse' || target.type === 'sibling');
        return currentRelationships.filter((relationship) => {
          if (relationship.id === relationshipId) return false;
          if (
            isSymmetric &&
            relationship.type === target.type &&
            relationship.fromPersonId === target.toPersonId &&
            relationship.toPersonId === target.fromPersonId
          ) {
            return false;
          }
          return true;
        });
      });
      notify('Relatives unlinked.', 'success');
      return;
    }

    const canDirectEdit = isAdminOrOwner && permissions.canEdit;
    if (canDirectEdit) {
      await api.deleteRelationship(current.id, relationshipId);
      await loadTreeData(current.id);
      notify('Relatives unlinked.', 'success');
    } else {
      const targetRel = relationships.find((r) => r.id === relationshipId);
      try {
        const result = await api.submitProposal(current.id, {
          changes: [
            {
              entity: 'relationship',
              action: 'delete',
              entityId: relationshipId,
              payload: targetRel
                ? {
                    fromPersonId: targetRel.fromPersonId,
                    toPersonId: targetRel.toPersonId,
                    type: targetRel.type,
                  }
                : null,
            },
          ],
          submitterName: user?.name,
          submitterEmail: user?.email,
          note: 'Proposed removal of relationship.',
        });

        const proposalWithChanges: Proposal = {
          ...result.proposal,
          changes: result.proposal.changes ?? [
            {
              id: crypto.randomUUID(),
              proposalId: result.proposal.id,
              entity: 'relationship',
              action: 'delete',
              entityId: relationshipId,
              payload: targetRel
                ? {
                    fromPersonId: targetRel.fromPersonId,
                    toPersonId: targetRel.toPersonId,
                    type: targetRel.type,
                  }
                : null,
              createdAt: new Date().toISOString(),
            },
          ],
        };

        setMyProposals((prev) => {
          const next = [
            ...prev.filter((p) => p.id !== result.proposal.id),
            proposalWithChanges,
          ];
          if (current) {
            persistStoredProposals(current.id, user?.id ?? null, next);
          }
          return next;
        });

        notify('Proposed unlinking submitted for admin review.', 'success');
      } catch (caught) {
        notify(
          caught instanceof Error
            ? caught.message
            : 'Unable to submit unlinking proposal',
          'error',
        );
      }
    }
  };

  const handleApproveProposal = async (proposalId: string, note?: string) => {
    const proposal =
      proposals.find((item) => item.id === proposalId) ??
      myProposals.find((item) => item.id === proposalId);
    if (!proposal) return;

    if (demoMode) {
      let nextPersons = persons;
      let nextRelationships = relationships;
      let createdPerson = false;
      const now = new Date().toISOString();

      for (const change of proposal.changes ?? []) {
        const payload = change.payload ?? {};

        if (change.entity === 'person') {
          if (change.action === 'create') {
            const person = demoPersonFromPayload(payload);
            nextPersons = [...nextPersons, person];
            createdPerson = true;
            const relation = buildDemoRelationship(payload.relation, person.id);
            if (relation) nextRelationships = [...nextRelationships, relation];
          } else if (change.action === 'update' && change.entityId) {
            nextPersons = nextPersons.map((person) =>
              person.id === change.entityId
                ? {
                    ...person,
                    ...(payload as Partial<Person>),
                    updatedAt: now,
                  }
                : person,
            );
          } else if (change.action === 'delete' && change.entityId) {
            nextPersons = nextPersons.filter(
              (person) => person.id !== change.entityId,
            );
            nextRelationships = nextRelationships.filter(
              (relationship) =>
                relationship.fromPersonId !== change.entityId &&
                relationship.toPersonId !== change.entityId,
            );
          }
        } else if (change.action === 'create') {
          if (
            typeof payload.fromPersonId === 'string' &&
            typeof payload.toPersonId === 'string'
          ) {
            nextRelationships = [
              ...nextRelationships,
              {
                id: crypto.randomUUID(),
                lineageId: 'demo-lineage',
                fromPersonId: payload.fromPersonId,
                toPersonId: payload.toPersonId,
                type:
                  payload.type === 'spouse' ||
                  payload.type === 'sibling' ||
                  payload.type === 'guardian'
                    ? payload.type
                    : 'parent',
                label: typeof payload.label === 'string' ? payload.label : null,
                createdAt: now,
                updatedAt: now,
              },
            ];
          }
        } else if (change.action === 'update' && change.entityId) {
          nextRelationships = nextRelationships.map((relationship) =>
            relationship.id === change.entityId
              ? {
                  ...relationship,
                  ...(payload as Partial<Relationship>),
                  updatedAt: now,
                }
              : relationship,
          );
        } else if (change.action === 'delete' && change.entityId) {
          nextRelationships = nextRelationships.filter(
            (relationship) => relationship.id !== change.entityId,
          );
        }
      }

      setPersons(
        createdPerson ? layoutPersons(nextPersons, nextRelationships) : nextPersons,
      );
      setRelationships(nextRelationships);
      setProposals((currentProposals) =>
        currentProposals.filter((item) => item.id !== proposalId),
      );
      setAutoAlignSignal((s) => s + 1);
      notify('Proposal approved and applied to the demo tree.', 'success');
      return;
    }

    await api.approveProposal(proposalId, note);
    setMyProposals((currentProposals) => {
      const next = currentProposals.filter((item) => item.id !== proposalId);
      if (current) persistStoredProposals(current.id, user?.id ?? null, next);
      return next;
    });
    if (current) await loadTreeData(current.id);
    setAutoAlignSignal((s) => s + 1);
    notify('Proposal approved and applied.', 'success');
  };

  const handleRejectProposal = async (proposalId: string, reason?: string) => {
    if (demoMode) {
      setProposals((currentProposals) =>
        currentProposals.filter((item) => item.id !== proposalId),
      );
      notify('Proposal rejected.', 'success');
      return;
    }
    await api.rejectProposal(proposalId, reason);
    setProposals((currentProposals) =>
      currentProposals.filter((item) => item.id !== proposalId),
    );
    setMyProposals((currentProposals) => {
      const next = currentProposals.map((item) =>
        item.id === proposalId
          ? {
              ...item,
              status: 'rejected' as const,
              rejectReason: reason ?? null,
              reviewNote: reason ?? null,
              reviewedBy: user?.id ?? null,
              reviewedAt: new Date().toISOString(),
            }
          : item,
      );
      if (current) persistStoredProposals(current.id, user?.id ?? null, next);
      return next;
    });
    notify('Proposal rejected.', 'success');
  };

  const handleDismissProposal = async (proposalId: string) => {
    if (!current) return;
    setProposalBusyId(proposalId);
    try {
      if (!demoMode && user) {
        await api.dismissMyProposal(current.id, proposalId);
      }
      setMyProposals((currentProposals) => {
        const next = currentProposals.filter((item) => item.id !== proposalId);
        if (current) persistStoredProposals(current.id, user?.id ?? null, next);
        return next;
      });
      if (inspector?.proposal?.id === proposalId) {
        setInspector(null);
      }
      if (viewingRelationshipProposal?.id === proposalId) {
        setViewingRelationshipProposal(null);
      }
      notify('Proposal dismissed.', 'success');
    } finally {
      setProposalBusyId(null);
    }
  };

  const handleResendProposal = async (
    targetProposal: Proposal,
    draft: PersonDraft,
    turnstileToken?: string,
  ) => {
    if (!current) return;
    const change = targetProposal.changes?.[0];
    const isCreate = change?.action === 'create';
    const relation = change?.payload?.relation;

    let changes: Array<{
      entity: 'person' | 'relationship';
      action: 'create' | 'update' | 'delete';
      entityId?: string | null;
      payload?: Record<string, unknown> | null;
    }> = [];

    if (isCreate) {
      changes = [
        {
          entity: 'person',
          action: 'create',
          payload: {
            ...draft,
            ...(relation ? { relation } : {}),
          },
        },
      ];
    } else {
      changes = [
        {
          entity: 'person',
          action: 'update',
          entityId: change?.entityId ?? null,
          payload: { ...draft },
        },
      ];
    }

    if (demoMode) {
      const updated: Proposal = {
        ...targetProposal,
        status: 'pending',
        rejectReason: null,
        reviewNote: null,
        reviewedBy: null,
        reviewedAt: null,
        updatedAt: new Date().toISOString(),
        changes: changes.map((ch, idx) => ({
          id: `demo-ch-${idx}`,
          proposalId: targetProposal.id,
          entity: ch.entity,
          action: ch.action,
          entityId: ch.entityId ?? null,
          payload: ch.payload ?? {},
          createdAt: new Date().toISOString(),
        })),
      };
      setMyProposals((prev) => {
        const next = prev.map((p) =>
          p.id === targetProposal.id ? updated : p,
        );
        if (current) persistStoredProposals(current.id, user?.id ?? null, next);
        return next;
      });
      setInspector(null);
      notify(targetProposal.status === 'pending' ? 'Proposal updated.' : 'Proposal resubmitted for review.', 'success');
      return;
    }

    const result = await api.resubmitProposal(current.id, targetProposal.id, {
      changes,
      turnstileToken,
    });

    const updatedChanges: ProposalChange[] = changes.map((ch, idx) => ({
      id: ch.entityId ?? `change-${idx}`,
      proposalId: targetProposal.id,
      entity: ch.entity,
      action: ch.action,
      entityId: ch.entityId ?? null,
      payload: ch.payload ?? null,
      createdAt: new Date().toISOString(),
    }));

    const updatedProposal: Proposal = {
      ...result.proposal,
      changes: result.proposal.changes ?? updatedChanges,
    };

    setMyProposals((prev) => {
      const next = prev.map((p) =>
        p.id === targetProposal.id ? updatedProposal : p,
      );
      if (current) persistStoredProposals(current.id, user?.id ?? null, next);
      return next;
    });

    setInspector(null);
    setAutoAlignSignal((s) => s + 1);
    notify(targetProposal.status === 'pending' ? 'Proposal updated.' : 'Proposal resubmitted for review.', 'success');
  };

  const handleVisibilityChange = async (visibility: Visibility) => {
    if (!current) return;
    const isOwnerUser = role === 'owner' || Boolean(user?.id && current.createdBy === user.id);
    if (!isOwnerUser) {
      notify('Only the lineage creator/owner can change the share link type.', 'error');
      return;
    }
    if (demoMode) {
      setCurrent((previous) =>
        previous ? { ...previous, visibility } : previous,
      );
      notify('Demo visibility updated.', 'success');
      return;
    }
    const result = await api.updateLineage(current.id, { visibility });
    setCurrent((previous) =>
      previous ? { ...previous, ...result.lineage } : previous,
    );
    setLineages((currentList) =>
      currentList.map((lineage) =>
        lineage.id === result.lineage.id
          ? { ...lineage, ...result.lineage }
          : lineage,
      ),
    );
    notify('Visibility updated.', 'success');
  };

  const handleCoverImageChange = useCallback(
    async (coverImageKey: string | null) => {
      if (!current) return;
      const isOwnerUser = role === 'owner' || Boolean(user?.id && current.createdBy === user.id);
      if (!isOwnerUser) {
        notify('Only the lineage creator/owner can change the lineage photo.', 'error');
        return;
      }
      if (demoMode) {
        setCurrent((previous) =>
          previous ? { ...previous, coverImageKey } : previous,
        );
        notify('Cover image updated.', 'success');
        return;
      }
      try {
        const result = await api.updateLineage(current.id, {
          coverImageKey,
        });
        setCurrent(result.lineage);
        setLineages((existing) =>
          existing.map((item) =>
            item.id === result.lineage.id ? result.lineage : item,
          ),
        );
        notify('Cover image updated.', 'success');
      } catch (error) {
        notify(errorMessage(error), 'error');
      }
    },
    [current, demoMode, notify, role, user?.id],
  );

  const isAdminOrOwner = role === 'owner' || role === 'admin';
  const activeProposals = isAdminOrOwner ? proposals : myProposals;
  const pendingCount = activeProposals.filter(
    (proposal) => proposal.status === 'pending',
  ).length;
  const canApprove =
    demoMode || (isAdminOrOwner && permissions.canApprove);
  const canEdit = demoMode || (isAdminOrOwner && permissions.canEdit);
  const canDelete = Boolean(
    demoMode || (isAdminOrOwner && permissions.canDelete),
  );
  const draftPersons = persons.filter((person) => person.isDraft);
  const canvasPickName = canvasPick
    ? persons.find((person) => person.id === canvasPick.personId)?.name ||
      'this relative'
    : '';
  const isCreator = Boolean(
    current && user && current.createdBy === user.id,
  );
  const inspectorAnchor = inspector?.anchorPersonId
    ? persons.find((person) => person.id === inspector.anchorPersonId) ?? null
    : null;
  const showProposals = Boolean(current) && (demoMode || (isAdminOrOwner && canApprove));
  const showAdmins = Boolean(current) && (demoMode || isAdminOrOwner);

  const pendingProposals = activeProposals.filter(
    (proposal) => proposal.status === 'pending',
  );
  const pendingUpdateByPerson = new Map<string, Proposal>();
  const proposedCreates: Array<{
    proposal: Proposal;
    payload: Record<string, unknown>;
  }> = [];

  for (const proposal of pendingProposals) {
    let addedCreate = false;
    for (const change of proposal.changes ?? []) {
      if (change.entity !== 'person') continue;
      if (change.action === 'update' && change.entityId) {
        if (!pendingUpdateByPerson.has(change.entityId)) {
          pendingUpdateByPerson.set(change.entityId, proposal);
        }
      } else if (change.action === 'create' && !addedCreate) {
        proposedCreates.push({ proposal, payload: change.payload ?? {} });
        addedCreate = true;
      }
    }
  }

  const rejectedUpdateByPerson = new Map<string, Proposal>();
  const rejectedCreates: Array<{
    proposal: Proposal;
    payload: Record<string, unknown>;
  }> = [];

  for (const proposal of myProposals) {
    if (proposal.status !== 'rejected') continue;
    let addedCreate = false;
    for (const change of proposal.changes ?? []) {
      if (change.entity !== 'person') continue;
      if (change.action === 'update' && change.entityId) {
        if (!rejectedUpdateByPerson.has(change.entityId)) {
          rejectedUpdateByPerson.set(change.entityId, proposal);
        }
      } else if (change.action === 'create' && !addedCreate) {
        rejectedCreates.push({ proposal, payload: change.payload ?? {} });
        addedCreate = true;
      }
    }
  }

  const createProposals = [...proposedCreates, ...rejectedCreates];

  const parseChangePayload = (payload: unknown): Record<string, unknown> => {
    if (!payload) return {};
    if (typeof payload === 'string') {
      try {
        const parsed = JSON.parse(payload);
        return typeof parsed === 'object' && parsed !== null ? parsed : {};
      } catch {
        return {};
      }
    }
    return typeof payload === 'object' && payload !== null
      ? (payload as Record<string, unknown>)
      : {};
  };

  const textOrNull = (value: unknown): string | null =>
    typeof value === 'string' && value.length > 0 ? value : null;
  const genderOf = (value: unknown): Person['gender'] =>
    value === 'male' || value === 'female' || value === 'other'
      ? value
      : 'unknown';

  const canvasPersons: Person[] = [
    ...persons.map((person) => {
      const proposal = pendingUpdateByPerson.get(person.id);
      const rejected = rejectedUpdateByPerson.get(person.id);
      const activeUpdateProposal = proposal ?? rejected;
      if (activeUpdateProposal) {
        const change = activeUpdateProposal.changes?.find(
          (c) =>
            c.entity === 'person' &&
            (c.entityId === person.id || c.action === 'update'),
        );
        const changePayload = change ? parseChangePayload(change.payload) : {};
        const proposedPhotoKey =
          typeof changePayload.photoKey === 'string' &&
          changePayload.photoKey.trim().length > 0
            ? changePayload.photoKey.trim()
            : changePayload.photoKey === null
              ? null
              : person.photoKey;

        const proposedName =
          typeof changePayload.name === 'string' &&
          changePayload.name.trim().length > 0
            ? changePayload.name.trim()
            : person.name;

        const proposedNameAlt =
          typeof changePayload.nameAlt === 'string'
            ? textOrNull(changePayload.nameAlt)
            : person.nameAlt;

        const proposedMaidenName =
          typeof changePayload.maidenName === 'string'
            ? textOrNull(changePayload.maidenName)
            : person.maidenName;

        const proposedMaidenNameAlt =
          typeof changePayload.maidenNameAlt === 'string'
            ? textOrNull(changePayload.maidenNameAlt)
            : person.maidenNameAlt;

        const proposedGender =
          typeof changePayload.gender === 'string' &&
          ['male', 'female', 'other', 'unknown'].includes(changePayload.gender)
            ? (changePayload.gender as Person['gender'])
            : person.gender;

        const proposedBirthDate =
          typeof changePayload.birthDate === 'string'
            ? textOrNull(changePayload.birthDate)
            : person.birthDate;

        const proposedDeathDate =
          typeof changePayload.deathDate === 'string'
            ? textOrNull(changePayload.deathDate)
            : person.deathDate;

        const proposedBirthPlace =
          typeof changePayload.birthPlace === 'string'
            ? textOrNull(changePayload.birthPlace)
            : person.birthPlace;

        const proposedDeathPlace =
          typeof changePayload.deathPlace === 'string'
            ? textOrNull(changePayload.deathPlace)
            : person.deathPlace;

        const proposedBio =
          typeof changePayload.bio === 'string'
            ? textOrNull(changePayload.bio)
            : person.bio;

        return {
          ...person,
          name: proposedName,
          nameAlt: proposedNameAlt,
          maidenName: proposedMaidenName,
          maidenNameAlt: proposedMaidenNameAlt,
          gender: proposedGender,
          birthDate: proposedBirthDate,
          deathDate: proposedDeathDate,
          birthPlace: proposedBirthPlace,
          deathPlace: proposedDeathPlace,
          bio: proposedBio,
          photoKey: proposedPhotoKey,
          hasPendingUpdate: Boolean(proposal),
          hasRejectedUpdate: Boolean(rejected),
          pendingProposal: activeUpdateProposal,
        };
      }
      return person;
    }),
    ...createProposals.map(({ proposal, payload: rawPayload }) => {
      const payload = parseChangePayload(rawPayload);
      const isRejected = proposal.status === 'rejected';
      const relation = payload.relation;
      const anchorId =
        isRecord(relation) && typeof relation.anchorPersonId === 'string'
          ? relation.anchorPersonId
          : null;
      const anchor = anchorId
        ? persons.find((person) => person.id === anchorId) ?? null
        : null;
      const relType =
        isRecord(relation) && typeof relation.type === 'string'
          ? relation.type
          : 'child';
      const savedPos = proposalPositions[proposal.id];
      const layoutPositions = layoutFamilyTree(persons, relationships);
      const positionedPersons = persons.map((p) => ({
        ...p,
        positionX: p.positionX ?? layoutPositions[p.id]?.x ?? 0,
        positionY: p.positionY ?? layoutPositions[p.id]?.y ?? 0,
      }));
      const positionedAnchor = anchor
        ? {
            ...anchor,
            positionX: anchor.positionX ?? layoutPositions[anchor.id]?.x ?? 0,
            positionY: anchor.positionY ?? layoutPositions[anchor.id]?.y ?? 0,
          }
        : null;
      let posX: number | null = savedPos?.x ?? null;
      let posY: number | null = savedPos?.y ?? null;

      if ((posX == null || posY == null) && positionedAnchor) {
        const calculated = calculateRelationPosition(
          positionedAnchor,
          relType,
          genderOf(payload.gender),
          positionedPersons,
          relationships,
        );
        if (calculated) {
          if (posX == null) posX = calculated.x;
          if (posY == null) posY = calculated.y;
        }
      }
      return {
        id: proposal.id,
        lineageId: current?.id ?? '',
        name:
          typeof payload.name === 'string' &&
          payload.name.trim().length > 0
            ? payload.name.trim()
            : 'New Person',
        maidenName: textOrNull(payload.maidenName),
        nameAlt: textOrNull(payload.nameAlt),
        maidenNameAlt: textOrNull(payload.maidenNameAlt),
        gender: genderOf(payload.gender),
        birthDate: textOrNull(payload.birthDate),
        deathDate: textOrNull(payload.deathDate),
        birthPlace: textOrNull(payload.birthPlace),
        deathPlace: textOrNull(payload.deathPlace),
        bio: textOrNull(payload.bio),
        photoKey: textOrNull(payload.photoKey),
        positionX: posX,
        positionY: posY,
        createdBy: proposal.userId,
        createdAt: proposal.createdAt,
        updatedAt: proposal.updatedAt,
        isProposedNew: !isRejected,
        isProposedRejected: isRejected,
        pendingProposal: proposal,
      };
    }),
  ];

  const proposedRelationships: Relationship[] = [];
  for (const { proposal, payload } of createProposals) {
    const relation = payload.relation;
    if (!isRecord(relation) || typeof relation.anchorPersonId !== 'string') {
      continue;
    }
    let fromPersonId = proposal.id;
    let toPersonId = relation.anchorPersonId;
    let type: Relationship['type'] = 'parent';
    if (relation.type === 'child') {
      fromPersonId = relation.anchorPersonId;
      toPersonId = proposal.id;
    } else if (relation.type === 'spouse') {
      type = 'spouse';
    } else if (relation.type === 'sibling') {
      type = 'sibling';
    }
    proposedRelationships.push({
      id: `proposal-rel-${proposal.id}`,
      lineageId: current?.id ?? '',
      fromPersonId,
      toPersonId,
      type,
      label:
        type === 'spouse'
          ? 'Spouse'
          : type === 'sibling'
            ? 'Sibling'
            : relation.type === 'child'
              ? 'Child'
              : 'Parent',
      createdAt: proposal.createdAt,
      updatedAt: proposal.updatedAt,
      isProposed: proposal.status !== 'rejected',
      isProposedRejected: proposal.status === 'rejected',
      proposalId: proposal.id,
      proposal,
    });
  }

  for (const proposal of pendingProposals) {
    for (const change of proposal.changes ?? []) {
      if (change.entity === 'relationship' && change.action === 'create') {
        const payload = (change.payload ?? {}) as Record<string, unknown>;
        let fromPersonId =
          typeof payload.fromPersonId === 'string'
            ? payload.fromPersonId
            : null;
        let toPersonId =
          typeof payload.toPersonId === 'string' ? payload.toPersonId : null;
        if (fromPersonId && fromPersonId.startsWith('temp:')) {
          const match = proposal.changes?.find(
            (c) =>
              c.entity === 'person' &&
              (c.entityId === fromPersonId ||
                (c.payload as Record<string, unknown>)?.tempId === fromPersonId),
          );
          if (match) fromPersonId = proposal.id;
        }
        if (toPersonId && toPersonId.startsWith('temp:')) {
          const match = proposal.changes?.find(
            (c) =>
              c.entity === 'person' &&
              (c.entityId === toPersonId ||
                (c.payload as Record<string, unknown>)?.tempId === toPersonId),
          );
          if (match) toPersonId = proposal.id;
        }
        const type = (typeof payload.type === 'string'
          ? payload.type
          : 'parent') as RelationshipType;
        if (fromPersonId && toPersonId) {
          proposedRelationships.push({
            id: `proposal-rel-${proposal.id}-${change.id ?? 'standalone'}`,
            lineageId: current?.id ?? '',
            fromPersonId,
            toPersonId,
            type,
            label:
              type === 'spouse'
                ? 'Spouse'
                : type === 'sibling'
                  ? 'Sibling'
                  : type === 'guardian'
                    ? 'Guardian'
                    : 'Parent',
            createdAt: proposal.createdAt,
            updatedAt: proposal.updatedAt,
            isProposed: true,
            proposalId: proposal.id,
            proposal,
          });
        }
      }
    }
  }

  const rejectedRelationshipProposals = myProposals.filter(
    (proposal) => proposal.status === 'rejected',
  );

  for (const proposal of rejectedRelationshipProposals) {
    for (const change of proposal.changes ?? []) {
      if (change.entity === 'relationship' && change.action === 'create') {
        const payload = (change.payload ?? {}) as Record<string, unknown>;
        let fromPersonId =
          typeof payload.fromPersonId === 'string'
            ? payload.fromPersonId
            : null;
        let toPersonId =
          typeof payload.toPersonId === 'string' ? payload.toPersonId : null;
        if (fromPersonId && fromPersonId.startsWith('temp:')) {
          const match = proposal.changes?.find(
            (c) =>
              c.entity === 'person' &&
              (c.entityId === fromPersonId ||
                (c.payload as Record<string, unknown>)?.tempId === fromPersonId),
          );
          if (match) fromPersonId = proposal.id;
        }
        if (toPersonId && toPersonId.startsWith('temp:')) {
          const match = proposal.changes?.find(
            (c) =>
              c.entity === 'person' &&
              (c.entityId === toPersonId ||
                (c.payload as Record<string, unknown>)?.tempId === toPersonId),
          );
          if (match) toPersonId = proposal.id;
        }
        const type = (typeof payload.type === 'string'
          ? payload.type
          : 'parent') as RelationshipType;
        if (fromPersonId && toPersonId) {
          proposedRelationships.push({
            id: `proposal-rel-${proposal.id}-${change.id ?? 'standalone'}`,
            lineageId: current?.id ?? '',
            fromPersonId,
            toPersonId,
            type,
            label:
              type === 'spouse'
                ? 'Spouse'
                : type === 'sibling'
                  ? 'Sibling'
                  : type === 'guardian'
                    ? 'Guardian'
                    : 'Parent',
            createdAt: proposal.createdAt,
            updatedAt: proposal.updatedAt,
            isProposed: false,
            isProposedRejected: true,
            proposalId: proposal.id,
            proposal,
          });
        }
      }
    }
  }

  const deletionProposalByRelId = new Map<string, Proposal>();
  for (const proposal of [
    ...pendingProposals,
    ...rejectedRelationshipProposals,
  ]) {
    for (const change of proposal.changes ?? []) {
      if (
        change.entity === 'relationship' &&
        change.action === 'delete' &&
        change.entityId
      ) {
        deletionProposalByRelId.set(change.entityId, proposal);
      }
    }
  }

  const canvasRelationships: Relationship[] = [
    ...relationships.map((rel) => {
      const delProposal = deletionProposalByRelId.get(rel.id);
      if (delProposal) {
        return {
          ...rel,
          isProposedDeletion: true,
          isProposed: delProposal.status === 'pending',
          isProposedRejected: delProposal.status === 'rejected',
          proposalId: delProposal.id,
          proposal: delProposal,
        };
      }
      return rel;
    }),
    ...proposedRelationships,
  ];

  const handleViewProposal = (proposal: Proposal) => {
    const relChange = proposal.changes?.find(
      (change) => change.entity === 'relationship',
    );
    const personChange = proposal.changes?.find(
      (change) => change.entity === 'person',
    );

    if (relChange && !personChange) {
      setViewingRelationshipProposal(proposal);
      setMyProposalsOpen(false);
      return;
    }

    const targetId =
      personChange?.action === 'create'
        ? proposal.id
        : personChange?.entityId ?? null;
    const target =
      (targetId
        ? canvasPersons.find((person) => person.id === targetId)
        : null) ?? null;
    if (target) {
      setInspector({
        person: target,
        isDraft: false,
        relation: null,
        anchorPersonId: null,
        proposal,
      });
    }
    setMyProposalsOpen(false);
  };

  const handleUpdateBirthOrder = async (personId: string, newOrder: number) => {
    if (demoMode) {
      setPersons((prev) =>
        prev.map((p) =>
          p.id === personId ? { ...p, birthOrder: newOrder } : p,
        ),
      );
      setAutoAlignSignal((s) => s + 1);
      notify('Birth order updated.', 'success');
      return;
    }
    if (!current) return;
    try {
      await api.updatePerson(current.id, personId, { birthOrder: newOrder });
      setPersons((prev) =>
        prev.map((p) =>
          p.id === personId ? { ...p, birthOrder: newOrder } : p,
        ),
      );
      setAutoAlignSignal((s) => s + 1);
      notify('Birth order updated.', 'success');
    } catch (e) {
      notify(errorMessage(e), 'error');
    }
  };

  const handleResendRelationshipProposal = async (
    targetProposal: Proposal,
    newType: RelationshipType,
    note?: string,
  ) => {
    if (!current) return;
    const relChange = targetProposal.changes?.find(
      (c) => c.entity === 'relationship',
    );
    const payload = (relChange?.payload ?? {}) as Record<string, unknown>;

    const changes = [
      {
        entity: 'relationship' as const,
        action: (relChange?.action ?? 'create') as
          | 'create'
          | 'update'
          | 'delete',
        entityId: relChange?.entityId ?? null,
        payload: {
          ...payload,
          type: newType,
        },
      },
    ];

    if (demoMode) {
      const updated: Proposal = {
        ...targetProposal,
        status: 'pending',
        rejectReason: null,
        reviewNote: null,
        reviewedBy: null,
        reviewedAt: null,
        note: note ?? targetProposal.note,
        updatedAt: new Date().toISOString(),
        changes: changes.map((ch, idx) => ({
          id: `demo-ch-${idx}`,
          proposalId: targetProposal.id,
          entity: ch.entity,
          action: ch.action,
          entityId: ch.entityId ?? null,
          payload: ch.payload ?? {},
          createdAt: new Date().toISOString(),
        })),
      };
      setMyProposals((prev) =>
        prev.map((p) => (p.id === targetProposal.id ? updated : p)),
      );
      setViewingRelationshipProposal(null);
      notify('Relationship proposal resubmitted.', 'success');
      return;
    }

    const result = await api.resubmitProposal(current.id, targetProposal.id, {
      changes,
      note,
    });

    const updatedProposal: Proposal = {
      ...result.proposal,
      changes:
        result.proposal.changes ??
        changes.map((ch, idx) => ({
          id: `change-${idx}`,
          proposalId: targetProposal.id,
          entity: ch.entity,
          action: ch.action,
          entityId: ch.entityId ?? null,
          payload: ch.payload ?? null,
          createdAt: new Date().toISOString(),
        })),
    };

    setMyProposals((prev) => {
      const next = prev.map((p) =>
        p.id === targetProposal.id ? updatedProposal : p,
      );
      if (current) {
        persistStoredProposals(current.id, user?.id ?? null, next);
      }
      return next;
    });

    setViewingRelationshipProposal(null);
    notify('Relationship proposal resubmitted.', 'success');
  };

  const myProposalPendingCount = myProposals.filter(
    (proposal) => proposal.status === 'pending',
  ).length;
  const myProposalRejectedCount = myProposals.filter(
    (proposal) => proposal.status === 'rejected',
  ).length;

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-parchment text-ink dark:bg-[#090909] dark:text-zinc-100">
      <Navbar
        user={user}
        authChecking={authChecking}
        lineages={lineages}
        current={current}
        route={route}
        guestHistoryCount={guestHistory.length}
        onBrandClick={handleBrandClick}
        showAdmins={showAdmins}
        environment={config?.environment ?? 'production'}
        canEdit={canEdit && Boolean(current)}
        canDelete={canDelete && Boolean(current)}
        isNonAdmin={!isAdminOrOwner}
        editMode={editMode}
        onToggleEditMode={() => setEditMode((prev) => !prev)}
        binCount={binCount}
        unseenBinCount={unseenBinCount}
        myProposalPendingCount={myProposalPendingCount}
        myProposalRejectedCount={myProposalRejectedCount}
        onOpenMyProposals={
          current ? () => setMyProposalsOpen(true) : undefined
        }
        onExport={() => setExportOpen(true)}
        onGoHome={goHome}
        onGoLanding={goLanding}
        onGoPricing={goPricing}
        onSelectLineage={selectLineage}
        onCreateLineage={() => {
          setLineageToEdit(null);
          setLineageModalOpen(true);
        }}
        onEditLineage={
          canEdit && current && !demoMode
            ? () => {
                setLineageToEdit(current);
                setLineageModalOpen(true);
              }
            : undefined
        }
        onOpenBin={handleOpenBin}
        onAutoAlign={() => setAutoAlignSignal((value) => value + 1)}
        showRelationships={showRelationships}
        onToggleRelationships={() => setShowRelationships((value) => !value)}
        nameDisplayMode={nameDisplayMode}
        onNameDisplayChange={setNameDisplayMode}
        onShare={() => setShareOpen(true)}
        onOpenAdmins={() => setAdminsOpen(true)}
        onSignIn={handleSignIn}
        onDevSignIn={handleDevSignIn}
        onLogout={handleLogout}
      />

      <main className={cn('relative min-h-0 flex-1', route === 'pricing' && 'overflow-y-auto')}>
        {booting ? (
          <div className="flex h-full items-center justify-center">
            <div className="flex flex-col items-center gap-3 text-ink/50 dark:text-zinc-400">
              <Loader2 className="h-6 w-6 animate-spin" />
              <p className="text-xs uppercase tracking-[0.24em]">Opening lineage</p>
            </div>
          </div>
        ) : route === 'pricing' ? (
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-ink/40 dark:text-zinc-500" />
              </div>
            }
          >
            <PricingPage
              currentPlan={user?.plan ?? 'free'}
              user={user}
              onPlanChange={handlePlanChange}
              onGoBack={() => {
                if (current) {
                  setRoute('tree');
                  setBrowserUrl(current.id);
                } else if (user || guestHistory.length > 0) {
                  goHome();
                } else {
                  goLanding();
                }
              }}
              onSignIn={handleSignIn}
            />
          </Suspense>
        ) : route === 'home' ? (
          <Suspense
            fallback={
              <div className="flex h-full items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-ink/40 dark:text-zinc-500" />
              </div>
            }
          >
            <HomeDashboard
              user={user}
              authChecking={authChecking}
              lineages={lineages}
              guestHistory={guestHistory}
              onStartLineage={() => {
                setLineageToEdit(null);
                setLineageModalOpen(true);
              }}
              onOpenLineage={(lineage) => selectLineage(lineage.id)}
              onRemoveFromHistory={handleRemoveFromHistory}
              onSignIn={handleSignIn}
            />
          </Suspense>
        ) : route === 'tree' ? (
          (loadingTree || (!current && !demoMode)) ? (
            <div className="flex h-full items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-ink/40 dark:text-zinc-500" />
            </div>
          ) : canvasPersons.length === 0 ? (
            <EmptyTree
              canEdit={canEdit}
              signedIn={Boolean(user)}
              onAdd={() =>
                setInspector({
                  person: null,
                  isDraft: true,
                  relation: null,
                  anchorPersonId: null,
                  proposal: null,
                })
              }
              onSignIn={handleSignIn}
            />
          ) : (
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center">
                  <Loader2 className="h-6 w-6 animate-spin text-ink/40 dark:text-zinc-500" />
                </div>
              }
            >
              <FamilyTreeCanvas
                persons={canvasPersons}
                relationships={canvasRelationships}
                proposals={activeProposals}
                canEdit={canEdit}
                canApprove={canApprove}
                isAdminOrOwner={isAdminOrOwner}
                editMode={editMode}
                onToggleEditMode={() => setEditMode((prev) => !prev)}
                autoAlignSignal={autoAlignSignal}
                showRelationships={showRelationships}
                showBirthOrder={showBirthOrder}
                nameDisplayMode={nameDisplayMode}
                onAddRelation={handleAddRelation}
                onAddIndependent={handleAddIndependent}
                onConnectRelative={handleConnectRelative}
                connectPickMode={Boolean(canvasPick)}
                onPickPerson={handlePickPerson}
                onApproveProposal={canApprove ? handleApproveProposal : undefined}
                onRejectProposal={canApprove ? handleRejectProposal : undefined}
                onOpenPerson={handleOpenPerson}
                onDismissProposal={handleDismissProposal}
                onOpenRelationshipProposal={handleOpenRelationshipProposal}
                onUpdateBirthOrder={handleUpdateBirthOrder}
                onPositionChange={(personId, x, y) => {
                  setProposalPositions((prev) => ({ ...prev, [personId]: { x, y } }));
                  setPersons((currentPersons) =>
                    currentPersons.map((person) =>
                      person.id === personId
                        ? { ...person, positionX: x, positionY: y }
                        : person,
                    ),
                  );
                }}
                onPositionsChange={(positions) => {
                  setProposalPositions((prev) => ({ ...prev, ...positions }));
                  setPersons((currentPersons) =>
                    currentPersons.map((person) => {
                      const position = positions[person.id];
                      return position
                        ? {
                            ...person,
                            positionX: position.x,
                            positionY: position.y,
                          }
                        : person;
                    }),
                  );
                }}
              />
            </Suspense>
          )
        ) : (
          <Landing
            signedIn={Boolean(user)}
            authChecking={authChecking}
            guestHistoryCount={guestHistory.length}
            canDevSignIn={(config?.environment ?? 'production') !== 'production'}
            onCreateLineage={() => {
              setLineageToEdit(null);
              setLineageModalOpen(true);
            }}
            onGoDashboard={goHome}
            onGoPricing={goPricing}
            onSignIn={handleSignIn}
            onDevSignIn={handleDevSignIn}
          />
        )}

        {canvasPick && (
          <div className="fixed left-1/2 top-4 z-[60] flex -translate-x-1/2 items-center gap-3 rounded-full border border-ink/10 bg-white/95 px-4 py-2.5 shadow-xl backdrop-blur dark:border-zinc-700 dark:bg-zinc-900/95">
            <p className="text-xs font-medium text-ink dark:text-zinc-100">
              {t('canvas.pickTarget', { name: canvasPickName })}
            </p>
            <button
              type="button"
              onClick={() => setCanvasPick(null)}
              className="rounded-full border border-ink/15 px-3 py-1 text-[11px] font-semibold text-ink/70 transition hover:bg-ink/5 dark:border-zinc-600 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {t('common.cancel')}
            </button>
          </div>
        )}


        {notice && (
          <div
            className={
              notice.kind === 'error'
                ? 'fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-red-600 px-4 py-2 text-xs font-medium text-white shadow-lg'
                : notice.kind === 'info'
                  ? 'fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-amber-600 px-4 py-2 text-xs font-medium text-white shadow-lg'
                  : 'fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 rounded-full bg-ink px-4 py-2 text-xs font-medium text-parchment shadow-lg dark:bg-zinc-100 dark:text-zinc-900'
            }
          >
            {notice.text}
          </div>
        )}
      </main>

      {Boolean(inspector) && (
        <Suspense fallback={null}>
          <PersonInspectorDrawer
            open={Boolean(inspector)}
            onClose={() => setInspector(null)}
            person={inspector?.person ?? null}
            isDraft={Boolean(inspector?.isDraft)}
            draftRelation={inspector?.relation ?? null}
            anchorPerson={inspectorAnchor}
            canEdit={canEdit}
            canDelete={canDelete}
            user={user}
            lineageId={current?.id ?? null}
            turnstileSiteKey={config?.turnstileSiteKey ?? null}
            persons={persons}
            relationships={relationships}
            proposal={inspector?.proposal ?? null}
            isAdminOrOwner={isAdminOrOwner}
            isOwner={role === 'owner'}
            onPersonUpdated={handlePersonUpdatedFromHistory}
            onApproveProposal={handleApproveProposal}
            onRejectProposal={handleRejectProposal}
            onDismissProposal={handleDismissProposal}
            onResendProposal={handleResendProposal}
            onSavePerson={handleSavePerson}
            onSaveEdits={handleSaveEdits}
            onDeletePerson={canDelete ? handleDeletePerson : undefined}
            onDiscardDraft={handleDiscardDraft}
            onConnectRelative={handleConnectRelative}
            onUnlinkRelative={handleUnlinkRelative}
            onSelectOnCanvas={handleStartCanvasPick}
          />
        </Suspense>
      )}

      {Boolean(viewingRelationshipProposal) && (
        <Suspense fallback={null}>
          <RelationshipProposalModal
            open={Boolean(viewingRelationshipProposal)}
            onClose={() => setViewingRelationshipProposal(null)}
            proposal={viewingRelationshipProposal}
            persons={canvasPersons}
            relationships={relationships}
            canApprove={canApprove}
            onApprove={handleApproveProposal}
            onReject={handleRejectProposal}
            onDismiss={handleDismissProposal}
            onResubmit={handleResendRelationshipProposal}
          />
        </Suspense>
      )}

      {myProposalsOpen && (
        <Suspense fallback={null}>
          <MyProposalsModal
            open={myProposalsOpen}
            onClose={() => setMyProposalsOpen(false)}
            proposals={myProposals}
            persons={persons}
            busyId={proposalBusyId}
            onViewOnCanvas={handleViewProposal}
            onDismiss={handleDismissProposal}
          />
        </Suspense>
      )}

      {binOpen && (
        <Suspense fallback={null}>
          <RecycleBinModal
            open={binOpen}
            onClose={() => setBinOpen(false)}
            items={binItems}
            isCreator={isCreator}
            busyId={binBusyId}
            emptying={binEmptying}
            onLoad={demoMode ? () => setBinItems(demoBinned) : handleLoadBin}
            onRestore={handleRestoreFromBin}
            onPurge={handlePurgeFromBin}
            onEmpty={handleEmptyBin}
          />
        </Suspense>
      )}

      {shareOpen && (
        <Suspense fallback={null}>
          <ShareModal
            open={shareOpen}
            onClose={() => setShareOpen(false)}
            lineage={current}
            canEdit={canEdit}
            isOwner={role === 'owner' || isCreator}
            onVisibilityChange={handleVisibilityChange}
            onCoverImageChange={handleCoverImageChange}
          />
        </Suspense>
      )}

      {exportOpen && (
        <Suspense fallback={null}>
          <ExportModal
            open={exportOpen}
            onClose={() => setExportOpen(false)}
            lineage={current}
            persons={canvasPersons}
            relationships={canvasRelationships}
            user={user}
            onUpgradePlan={() => {
              setExportOpen(false);
              setPlanComparisonOpen(true);
            }}
          />
        </Suspense>
      )}

      {showAdmins && adminsOpen && (
        <Suspense fallback={null}>
          <ManageAdminsModal
            open={adminsOpen}
            onClose={() => setAdminsOpen(false)}
            lineage={current}
            currentUserId={user?.id ?? null}
            isOwner={role === 'owner'}
            canInvite={role === 'owner' || permissions.canAddAdmin}
            demoMode={demoMode}
          />
        </Suspense>
      )}

      {lineageModalOpen && (
        <Suspense fallback={null}>
          <LineageModal
            open={lineageModalOpen}
            onClose={() => {
              setLineageModalOpen(false);
              setLineageToEdit(null);
            }}
            onCreate={handleCreateLineage}
            onUpdate={handleUpdateLineage}
            lineageToEdit={lineageToEdit}
            signedIn={Boolean(user)}
            isOwner={
              !lineageToEdit ||
              lineageToEdit.role === 'owner' ||
              (Boolean(user?.id) && lineageToEdit.createdBy === user?.id)
            }
            onSignIn={handleSignIn}
            onUpgradePlan={() => setPlanComparisonOpen(true)}
          />
        </Suspense>
      )}

      {planComparisonOpen && (
        <Suspense fallback={null}>
          <PlanComparisonModal
            open={planComparisonOpen}
            onClose={() => setPlanComparisonOpen(false)}
            currentPlan={user?.plan ?? 'free'}
            user={user}
            onPlanChange={handlePlanChange}
            onSignIn={handleSignIn}
          />
        </Suspense>
      )}
    </div>
  );
}

function EmptyTree({
  canEdit,
  signedIn,
  onAdd,
  onSignIn,
}: {
  canEdit: boolean;
  signedIn: boolean;
  onAdd: () => void;
  onSignIn: () => void;
}) {
  return (
    <div className="flex h-full items-center justify-center px-6">
      <div className="w-full max-w-md rounded-3xl border border-ink/10 bg-white/70 p-8 text-center shadow-xl backdrop-blur dark:border-zinc-700 dark:bg-zinc-900/80">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sepia/10 text-sepia dark:bg-sepia/20">
          <TreePine className="h-7 w-7" />
        </span>
        <h2 className="mt-4 font-display text-2xl font-semibold text-ink dark:text-zinc-100">
          A tree waiting to grow
        </h2>
        <p className="mt-1.5 text-sm text-ink/55 dark:text-zinc-400">
          Add the first person to begin growing this lineage.
        </p>
        <div className="mt-5 flex flex-col gap-2">
          {canEdit || signedIn ? (
            <button
              type="button"
              onClick={onAdd}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-ink px-4 py-2.5 text-sm font-medium text-parchment transition hover:bg-ink/90 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              <Plus className="h-4 w-4" /> {canEdit ? 'Add the first person' : 'Propose the first person'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center justify-center gap-2 rounded-full bg-ink px-4 py-2.5 text-sm font-medium text-parchment transition hover:bg-ink/90 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              Sign in to contribute
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function Landing({
  signedIn,
  authChecking = false,
  guestHistoryCount = 0,
  canDevSignIn,
  onCreateLineage,
  onGoDashboard,
  onGoPricing,
  onSignIn,
  onDevSignIn,
}: {
  signedIn: boolean;
  authChecking?: boolean;
  guestHistoryCount?: number;
  canDevSignIn: boolean;
  onCreateLineage: () => void;
  onGoDashboard?: () => void;
  onGoPricing?: () => void;
  onSignIn: () => void;
  onDevSignIn: () => void;
}) {
  const { t } = useLocale();

  return (
    <div className="relative flex h-full items-center justify-center overflow-y-auto px-6 py-10">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(139,111,71,0.12),transparent_45%),radial-gradient(circle_at_80%_70%,rgba(196,179,149,0.35),transparent_50%)] dark:bg-[radial-gradient(circle_at_20%_20%,rgba(139,111,71,0.18),transparent_45%),radial-gradient(circle_at_80%_70%,rgba(63,63,70,0.35),transparent_50%)]" />
      <div className="relative z-10 grid w-full max-w-4xl gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
        <div>
          <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.28em] text-sepia">
            <GitBranch className="h-3.5 w-3.5" /> {t('landing.badge')}
          </p>
          <h1 className="mt-4 font-display text-4xl font-semibold leading-[1.05] tracking-tight text-ink dark:text-zinc-100 sm:text-5xl">
            {t('landing.heroTitle')}
          </h1>
          <p className="mt-4 max-w-lg text-sm leading-6 text-ink/60 dark:text-zinc-400">
            {t('landing.heroSubtitle')}
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onCreateLineage}
              data-ml-goal="start_lineage_click"
              className="inline-flex items-center gap-2 rounded-full bg-ink px-5 py-2.5 text-sm font-medium text-parchment shadow-lg shadow-ink/10 transition hover:bg-ink/90 dark:bg-zinc-100 dark:text-zinc-900 dark:shadow-black/40 dark:hover:bg-zinc-200"
            >
              <Plus className="h-4 w-4" /> {t('landing.startLineage')}
            </button>
            {onGoDashboard && (
              <button
                type="button"
                onClick={onGoDashboard}
                className="inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white/80 px-5 py-2.5 text-sm font-medium text-ink transition hover:bg-white dark:border-zinc-700 dark:bg-zinc-900/80 dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                <LayoutGrid className="h-4 w-4" />
                {signedIn
                  ? t('landing.goToDashboard')
                  : guestHistoryCount > 0
                    ? `${t('dashboard.recentlyViewed')} (${guestHistoryCount})`
                    : t('landing.goToDashboard')}
              </button>
            )}
            {!signedIn && !authChecking && (
              <button
                type="button"
                onClick={onSignIn}
                data-ml-goal="signup_click"
                className="inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white/80 px-5 py-2.5 text-sm font-medium text-ink transition hover:bg-white dark:border-zinc-700 dark:bg-zinc-900/80 dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                <GoogleIcon className="h-[18px] w-[18px]" />
                {t('common.signInWithGoogle')}
              </button>
            )}
          </div>
          {!signedIn && !authChecking && (
            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-ink/45 dark:text-zinc-500">
              <span>{t('landing.wantToSave')}</span>
              <button
                type="button"
                onClick={onSignIn}
                className="font-medium text-sepia underline-offset-2 hover:underline"
              >
                {t('common.signInWithGoogle')}
              </button>
              {onGoPricing && (
                <>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={onGoPricing}
                    data-ml-goal="pricing_view_click"
                    className="font-medium text-sepia underline-offset-2 hover:underline"
                  >
                    View plans &amp; pricing
                  </button>
                </>
              )}
              {canDevSignIn && (
                <>
                  <span>·</span>
                  <button
                    type="button"
                    onClick={onDevSignIn}
                    className="font-medium text-ink/50 underline-offset-2 hover:underline dark:text-zinc-400"
                  >
                    use developer login
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="relative">
          <div className="rotate-2 rounded-3xl border border-ink/10 bg-white p-4 shadow-2xl shadow-ink/10 dark:border-zinc-700 dark:bg-zinc-900 dark:shadow-black/40">
            <div className="aspect-[4/3] overflow-hidden rounded-2xl bg-gradient-to-br from-[#e7ddca] via-[#d9cbb4] to-[#c4b395] p-4 dark:from-zinc-800 dark:via-zinc-800 dark:to-zinc-700">
              <div className="flex h-full flex-col justify-between">
                <div className="flex items-center gap-2">
                  <Users className="h-4 w-4 text-ink/50 dark:text-zinc-400" />
                  <span className="text-[10px] uppercase tracking-[0.2em] text-ink/50 dark:text-zinc-400">
                    Three generations
                  </span>
                </div>
                <div className="space-y-2">
                  {[
                    ['Arthur & Margaret', 'w-24'],
                    ['James · Priya · Sarah', 'w-32'],
                    ['Emily · Noah · Grace', 'w-24'],
                  ].map(([label, width], index) => (
                    <div key={label} className="flex items-center gap-2">
                      <span
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/70 font-display text-[11px] font-semibold text-ink/60 dark:bg-zinc-700/70 dark:text-zinc-300"
                        style={{ marginLeft: index * 12 }}
                      >
                        {index + 1}
                      </span>
                      <div className={`rounded-full bg-white/60 px-3 py-1.5 dark:bg-zinc-700/60 ${width}`}>
                        <span className="text-[10px] font-medium text-ink/60 dark:text-zinc-300">
                          {label}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="flex items-center justify-between rounded-xl bg-ink/80 px-3 py-2 text-parchment dark:bg-zinc-100/90 dark:text-zinc-900">
                  <span className="text-[10px]">Auto-layout ready</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </div>
              </div>
            </div>
          </div>
          <div className="absolute -bottom-3 -left-3 -rotate-3 rounded-2xl bg-amber-100 px-3 py-2 text-[10px] font-medium text-amber-800 shadow-lg dark:bg-amber-950/80 dark:text-amber-300">
            2 proposals awaiting review
          </div>
        </div>
      </div>
    </div>
  );
}
