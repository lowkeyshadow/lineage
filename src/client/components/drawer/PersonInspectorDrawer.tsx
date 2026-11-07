import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';import {
  Camera,
  Check,
  Clock,
  Link2,
  Link2Off,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import type { CroppedImage } from '../../lib/crop';
import type {
  Person,
  PersonDraft,
  PersonHistoryEntry,
  Proposal,
  ProposalChange,
  Relationship,
  RelationKind,
  RelationshipType,
  User,
} from '../../lib/types';
import { cn, getPhotoUrl, initials, lifeSpan } from '../../lib/utils';
import { PhotoCropModal } from '../modals/PhotoCropModal';
import { PhotoViewerModal } from '../modals/PhotoViewerModal';
import { TurnstileWidget } from '../ui/TurnstileWidget';
import { useLocale } from '../../hooks/useLocale';
import { getScriptNotice } from '../../lib/scriptCheck';
import { checkImageNsfw, warmupNsfwModel } from '../../lib/nsfwCheck';

interface PersonInspectorDrawerProps {
  open: boolean;
  onClose: () => void;
  person: Person | null;
  isDraft: boolean;
  draftRelation: RelationKind | null;
  anchorPerson: Person | null;
  canEdit: boolean;
  canDelete: boolean;
  user: User | null;
  lineageId: string | null;
  turnstileSiteKey: string | null;
  persons: Person[];
  relationships: Relationship[];
  proposal?: Proposal | null;
  isAdminOrOwner?: boolean;
  isOwner?: boolean;
  onPersonUpdated?: (updated: Person) => void;
  onApproveProposal?: (proposalId: string, note?: string) => Promise<void>;
  onRejectProposal?: (proposalId: string, reason?: string) => Promise<void>;
  onDismissProposal?: (proposalId: string) => Promise<void> | void;
  onResendProposal?: (
    proposal: Proposal,
    draft: PersonDraft,
    turnstileToken?: string,
  ) => Promise<void>;
  onSavePerson: (
    draft: PersonDraft,
    anchorPersonId: string | null,
    relation: RelationKind | null,
    turnstileToken?: string,
  ) => Promise<void>;
  onSaveEdits: (
    person: Person,
    draft: PersonDraft,
    turnstileToken?: string,
  ) => Promise<void>;
  onDeletePerson?: (personId: string) => Promise<void>;
  onDiscardDraft?: () => void;
  onConnectRelative?: (
    fromPersonId: string,
    toPersonId: string,
    type: RelationshipType,
  ) => Promise<void>;
  onUnlinkRelative?: (relationshipId: string) => Promise<void>;
  onSelectOnCanvas?: (
    personId: string,
    relation: 'parent' | 'child' | 'spouse' | 'sibling' | 'guardian',
  ) => void;
}

const GENDERS: Array<{ value: PersonDraft['gender']; label: string }> = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
  { value: 'unknown', label: 'Unknown' },
];

const emptyDraft: PersonDraft = {
  name: '',
  nameAlt: '',
  maidenName: '',
  maidenNameAlt: '',
  gender: 'unknown',
  birthDate: '',
  birthOrder: null,
  deathDate: '',
  birthPlace: '',
  deathPlace: '',
  bio: '',
  photoKey: null,
};

function normalizeValue(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return String(value);
}

function valueText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string') return value;
  return String(value);
}

function relationLabel(
  relation: RelationKind | null,
  anchor: Person | null,
  gender: PersonDraft['gender'],
): string | null {
  if (!anchor || !relation) return null;
  if (relation === 'parent') {
    return gender === 'male' ? 'father' : gender === 'female' ? 'mother' : 'parent';
  }
  if (relation === 'child') {
    return gender === 'male' ? 'son' : gender === 'female' ? 'daughter' : 'child';
  }
  if (relation === 'spouse') return 'spouse / partner';
  return 'sibling';
}

export function PersonInspectorDrawer({
  open,
  onClose,
  person,
  isDraft,
  draftRelation,
  anchorPerson,
  canEdit,
  canDelete,
  user,
  lineageId,
  turnstileSiteKey,
  persons,
  relationships,
  proposal = null,
  isAdminOrOwner = false,
  isOwner = false,
  onPersonUpdated,
  onApproveProposal,
  onRejectProposal,
  onDismissProposal,
  onResendProposal,
  onSavePerson,
  onSaveEdits,
  onDeletePerson,
  onDiscardDraft,
  onConnectRelative,
  onUnlinkRelative,
  onSelectOnCanvas,
}: PersonInspectorDrawerProps) {
  const [draft, setDraft] = useState<PersonDraft>(emptyDraft);
  const [originalDraft, setOriginalDraft] = useState<PersonDraft | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [proposalBusy, setProposalBusy] = useState<'approve' | 'reject' | null>(
    null,
  );
  const [proposalError, setProposalError] = useState<string | null>(null);
  const [reviewMessage, setReviewMessage] = useState('');
  const [dismissing, setDismissing] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<PersonHistoryEntry[] | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [photoViewerOpen, setPhotoViewerOpen] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [linkKind, setLinkKind] = useState<
    'parent' | 'child' | 'spouse' | 'sibling' | 'guardian'
  >('parent');
  const [linkTargetId, setLinkTargetId] = useState<string>('');
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkIdBusy, setLinkIdBusy] = useState<string | null>(null);
  const [linkError, setLinkError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { t, isHindi } = useLocale();

  const primaryNotice = getScriptNotice('primary', draft.name, isHindi);
  const secondaryNotice = getScriptNotice('secondary', draft.nameAlt, isHindi);

  useEffect(() => {
    if (open) warmupNsfwModel();
  }, [open]);

  const connectedRelationships = useMemo(() => {
    if (!person || isDraft) return [];
    const seen = new Set<string>();
    const result: Relationship[] = [];
    for (const relationship of relationships) {
      if (
        relationship.fromPersonId !== person.id &&
        relationship.toPersonId !== person.id
      ) {
        continue;
      }
      const otherPersonId =
        relationship.fromPersonId === person.id
          ? relationship.toPersonId
          : relationship.fromPersonId;
      const key = `${otherPersonId}:${relationship.type}`;
      if (seen.has(key)) continue;
      seen.add(key);
      result.push(relationship);
    }
    return result;
  }, [person, isDraft, relationships]);

  const hasSiblings = useMemo(() => {
    if (!person) return false;
    // Check direct sibling relationships
    const isDirectSibling = relationships.some(
      (r) =>
        r.type === 'sibling' &&
        (r.fromPersonId === person.id || r.toPersonId === person.id),
    );
    if (isDirectSibling) return true;

    // Check shared parents with another person in the tree
    const myParents = relationships
      .filter((r) => r.type === 'parent' && r.toPersonId === person.id)
      .map((r) => r.fromPersonId);
    if (myParents.length > 0) {
      const sharesParent = relationships.some(
        (r) =>
          r.type === 'parent' &&
          myParents.includes(r.fromPersonId) &&
          r.toPersonId !== person.id,
      );
      if (sharesParent) return true;
    }

    if (isDraft) {
      if (draftRelation === 'sibling') return true;
      if (draftRelation === 'child' && anchorPerson) {
        const otherChildren = relationships.some(
          (r) => r.type === 'parent' && r.fromPersonId === anchorPerson.id,
        );
        if (otherChildren) return true;
      }
    }

    return false;
  }, [person, relationships, isDraft, draftRelation, anchorPerson]);

  const linkCandidates = useMemo(() => {
    if (!person || isDraft) return [];
    return persons.filter(
      (candidate) =>
        candidate.id !== person.id &&
        !candidate.isDraft &&
        !candidate.isProposedNew,
    );
  }, [person, isDraft, persons]);

  const hasChanged = useMemo(() => {
    if (!originalDraft) return false;
    return (
      (draft.name ?? '').trim() !== (originalDraft.name ?? '').trim() ||
      (draft.nameAlt ?? '').trim() !== (originalDraft.nameAlt ?? '').trim() ||
      (draft.maidenName ?? '').trim() !== (originalDraft.maidenName ?? '').trim() ||
      (draft.maidenNameAlt ?? '').trim() !== (originalDraft.maidenNameAlt ?? '').trim() ||
      draft.gender !== originalDraft.gender ||
      (draft.birthDate ?? '').trim() !== (originalDraft.birthDate ?? '').trim() ||
      (draft.birthOrder ?? null) !== (originalDraft.birthOrder ?? null) ||
      (draft.deathDate ?? '').trim() !== (originalDraft.deathDate ?? '').trim() ||
      (draft.birthPlace ?? '').trim() !== (originalDraft.birthPlace ?? '').trim() ||
      (draft.deathPlace ?? '').trim() !== (originalDraft.deathPlace ?? '').trim() ||
      (draft.bio ?? '').trim() !== (originalDraft.bio ?? '').trim() ||
      (draft.photoKey ?? null) !== (originalDraft.photoKey ?? null)
    );
  }, [draft, originalDraft]);

  const linkLabelFor = (relationship: Relationship): string | null => {
    if (!person) return null;
    const otherId =
      relationship.fromPersonId === person.id
        ? relationship.toPersonId
        : relationship.fromPersonId;
    const other = persons.find((candidate) => candidate.id === otherId);
    if (!other) return null;
    const base =
      relationship.type === 'spouse'
        ? t('relations.spouse')
        : relationship.type === 'sibling'
          ? t('relations.sibling')
          : relationship.type === 'guardian'
            ? t('relations.guardian')
            : relationship.fromPersonId === person.id
              ? t('relations.child')
              : t('relations.parent');
    return `${base} · ${other.name}`;
  };

  useEffect(() => {
    if (!open) return;
    if (!isDraft && person) {
      const change = proposal?.changes?.find(
        (c) =>
          c.entity === 'person' &&
          (c.action === 'create' || c.entityId === person.id),
      );
      const rawPayload = change?.payload;
      const payload =
        typeof rawPayload === 'string'
          ? (() => {
              try {
                const parsed = JSON.parse(rawPayload);
                return typeof parsed === 'object' && parsed !== null ? parsed : {};
              } catch {
                return {};
              }
            })()
          : (rawPayload ?? {}) as Record<string, unknown>;

      const proposedName =
        typeof payload.name === 'string' && payload.name.trim().length > 0
          ? payload.name
          : person.name;
      const proposedMaiden =
        typeof payload.maidenName === 'string'
          ? payload.maidenName
          : (person.maidenName ?? '');
      const proposedNameAlt =
        typeof payload.nameAlt === 'string'
          ? payload.nameAlt
          : (person.nameAlt ?? '');
      const proposedMaidenAlt =
        typeof payload.maidenNameAlt === 'string'
          ? payload.maidenNameAlt
          : (person.maidenNameAlt ?? '');
      const proposedGender =
        typeof payload.gender === 'string' &&
        ['male', 'female', 'other', 'unknown'].includes(payload.gender)
          ? (payload.gender as PersonDraft['gender'])
          : person.gender;
      const proposedBirthDate =
        typeof payload.birthDate === 'string'
          ? payload.birthDate
          : (person.birthDate ?? '');
      const proposedDeathDate =
        typeof payload.deathDate === 'string'
          ? payload.deathDate
          : (person.deathDate ?? '');
      const proposedBirthPlace =
        typeof payload.birthPlace === 'string'
          ? payload.birthPlace
          : (person.birthPlace ?? '');
      const proposedDeathPlace =
        typeof payload.deathPlace === 'string'
          ? payload.deathPlace
          : (person.deathPlace ?? '');
      const proposedBio =
        typeof payload.bio === 'string' ? payload.bio : (person.bio ?? '');
      const proposedPhotoKey =
        typeof payload.photoKey === 'string' && payload.photoKey.trim().length > 0
          ? payload.photoKey.trim()
          : person.photoKey;

      const initial: PersonDraft = {
        name: proposedName,
        nameAlt: proposedNameAlt,
        maidenName: proposedMaiden,
        maidenNameAlt: proposedMaidenAlt,
        gender: proposedGender,
        birthDate: proposedBirthDate,
        birthOrder:
          typeof payload.birthOrder === 'number'
            ? payload.birthOrder
            : (person.birthOrder ?? null),
        deathDate: proposedDeathDate,
        birthPlace: proposedBirthPlace,
        deathPlace: proposedDeathPlace,
        bio: proposedBio,
        photoKey: proposedPhotoKey,
        positionX: person.positionX,
        positionY: person.positionY,
      };
      setDraft(initial);
      setOriginalDraft(initial);
      setPhotoPreview(getPhotoUrl(proposedPhotoKey));
    } else {
      setDraft({
        ...emptyDraft,
        gender: person?.gender ?? 'unknown',
      });
      setOriginalDraft(null);
      setPhotoPreview(null);
    }
    setError(null);
    setSubmitting(false);
    setUploading(false);
    setCropOpen(false);
    setCropSrc(null);
    setTurnstileToken(null);
    setProposalBusy(null);
    setProposalError(null);
    setReviewMessage('');
    setDismissing(false);
    setHistoryOpen(false);
    setHistory(null);
    setHistoryError(null);
    setHistoryLoading(false);
    setConnecting(false);
    setLinkKind('parent');
    setLinkTargetId('');
    setLinkBusy(false);
    setLinkIdBusy(null);
    setLinkError(null);
  }, [open, person?.id, isDraft, proposal?.id]);

  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, onClose]);

  const setField = <K extends keyof PersonDraft>(key: K, value: PersonDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  const pickFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setCropSrc(String(reader.result));
      setCropOpen(true);
    };
    reader.onerror = () => setError('Unable to read that image.');
    reader.readAsDataURL(file);
  };

  const handleCropSave = async (image: CroppedImage) => {
    setPhotoPreview(image.dataUrl);
    setField('photoKey', image.dataUrl);
    setError(null);
    try {
      const result = await checkImageNsfw(image.dataUrl);
      if (result.isNsfw) {
        setPhotoPreview(null);
        setField('photoKey', null);
        setError('This photo appears to contain explicit content and cannot be uploaded. Please choose a different portrait.');
        return;
      }
    } catch {
      // pass-through on error
    }
    if (!lineageId || lineageId === 'demo' || lineageId === 'demo-lineage') return;
    setUploading(true);
    try {
      const uploaded = await api.uploadMedia(image.blob, 'portrait.jpg', lineageId);
      if (uploaded?.key) {
        setField('photoKey', uploaded.key);
      }
    } catch (caught) {
      console.warn('Backend photo upload failed, using local dataUrl', caught);
      setField('photoKey', image.dataUrl);
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    if (submitting || uploading) return;
    if (!draft.name.trim()) {
      setError('A name is required.');
      return;
    }
    if (turnstileSiteKey && !turnstileToken) {
      setError('Please complete the human verification challenge.');
      return;
    }
    const trimmed: PersonDraft = {
      ...draft,
      name: draft.name.trim(),
      nameAlt: draft.nameAlt.trim(),
      maidenName: draft.maidenName.trim(),
      maidenNameAlt: draft.maidenNameAlt.trim(),
      birthDate: draft.birthDate.trim(),
      deathDate: draft.deathDate.trim(),
      birthPlace: draft.birthPlace.trim(),
      deathPlace: draft.deathPlace.trim(),
      bio: draft.bio.trim(),
      photoKey: draft.photoKey || photoPreview || null,
      birthOrder: hasSiblings ? (draft.birthOrder ?? null) : null,
    };
    setSubmitting(true);
    setError(null);
    try {
      if (isDraft) {
        await onSavePerson(
          trimmed,
          anchorPerson?.id ?? null,
          draftRelation,
          turnstileToken ?? undefined,
        );
      } else if (person) {
        await onSaveEdits(person, trimmed, turnstileToken ?? undefined);
      }
      onClose();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Unable to save this person',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleToken = useCallback((token: string | null) => {
    setTurnstileToken(token);
  }, []);

  const toggleHistory = async () => {
    if (!person) return;
    if (historyOpen) {
      setHistoryOpen(false);
      return;
    }
    setHistoryOpen(true);
    if (history || !lineageId) return;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const result = await api.getPersonHistory(lineageId, person.id);
      setHistory(result.history);
    } catch (caught) {
      setHistoryError(
        caught instanceof Error ? caught.message : 'Unable to load history',
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  const actOnProposal = async (action: 'approve' | 'reject') => {
    if (!proposal || proposalBusy) return;
    setProposalBusy(action);
    setProposalError(null);
    const message = reviewMessage.trim();
    try {
      if (action === 'approve') {
        await onApproveProposal?.(proposal.id, message || undefined);
      } else {
        await onRejectProposal?.(proposal.id, message || undefined);
      }
      onClose();
    } catch (caught) {
      setProposalError(
        caught instanceof Error
          ? caught.message
          : `Unable to ${action} this proposal`,
      );
    } finally {
      setProposalBusy(null);
    }
  };

  const dismissRejectedProposal = async () => {
    if (!proposal || !onDismissProposal || dismissing) return;
    setDismissing(true);
    setProposalError(null);
    try {
      await onDismissProposal(proposal.id);
      onClose();
    } catch (caught) {
      setProposalError(
        caught instanceof Error
          ? caught.message
          : 'Unable to dismiss this proposal',
      );
    } finally {
      setDismissing(false);
    }
  };

  const handleResend = async () => {
    if (!proposal || !onResendProposal || submitting || uploading) return;
    if (!draft.name.trim()) {
      setError('A name is required.');
      return;
    }
    if (turnstileSiteKey && !user && !turnstileToken) {
      setError('Please complete the human verification challenge.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onResendProposal(
        proposal,
        {
          ...draft,
          name: draft.name.trim(),
          nameAlt: draft.nameAlt.trim(),
          maidenName: draft.maidenName.trim(),
          maidenNameAlt: draft.maidenNameAlt.trim(),
          birthDate: draft.birthDate.trim(),
          deathDate: draft.deathDate.trim(),
          birthPlace: draft.birthPlace.trim(),
          deathPlace: draft.deathPlace.trim(),
          bio: draft.bio.trim(),
          photoKey: draft.photoKey || photoPreview || null,
        },
        turnstileToken ?? undefined,
      );
      onClose();
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : 'Unable to resubmit proposal',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!person || !onDeletePerson) return;
    if (!window.confirm(`Remove ${person.name} from this lineage?`)) return;
    setSubmitting(true);
    setError(null);
    try {
      await onDeletePerson(person.id);
      onClose();
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Unable to remove this person',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const submitLink = async () => {
    if (!person || !linkTargetId || !onConnectRelative || linkBusy) return;
    setLinkBusy(true);
    setLinkError(null);
    try {
      let fromPersonId = person.id;
      let toPersonId = linkTargetId;
      let type: RelationshipType = linkKind === 'child' ? 'parent' : linkKind;
      if (linkKind === 'parent') {
        fromPersonId = linkTargetId;
        toPersonId = person.id;
      }
      await onConnectRelative(fromPersonId, toPersonId, type);
      setConnecting(false);
      setLinkTargetId('');
    } catch (caught) {
      setLinkError(
        caught instanceof Error ? caught.message : 'Unable to connect this relative',
      );
    } finally {
      setLinkBusy(false);
    }
  };

  const handleUnlink = async (relationshipId: string) => {
    if (!onUnlinkRelative || linkIdBusy) return;
    setLinkIdBusy(relationshipId);
    setLinkError(null);
    try {
      await onUnlinkRelative(relationshipId);
    } catch (caught) {
      setLinkError(
        caught instanceof Error ? caught.message : 'Unable to unlink this connection',
      );
    } finally {
      setLinkIdBusy(null);
    }
  };

  if (!open) return null;
  if (!isDraft && !person) return null;

  const related = relationLabel(draftRelation, anchorPerson, draft.gender);
  const title = isDraft
    ? canEdit
      ? t('drawer.addPersonTitle')
      : t('drawer.proposePersonTitle')
    : person?.name ?? t('drawer.personDefault');
  const description = isDraft
    ? anchorPerson
      ? `Connected to ${anchorPerson.name}${related ? ` as ${related}` : ''}.`
      : persons.length === 0
        ? 'Start this lineage with its first person.'
        : 'Create an independent relative in this family tree.'
    : person
      ? lifeSpan(person)
      : '';
  const primaryLabel = canEdit
    ? isDraft
      ? t('drawer.savePerson')
      : t('drawer.saveChanges')
    : t('drawer.submitProposal');

  const proposalChange = proposal?.changes?.find(
    (c) =>
      c.entity === 'person' &&
      (c.action === 'create' || c.entityId === person?.id),
  );
  const changePayload = (proposalChange?.payload ?? {}) as Record<string, unknown>;

  const isFieldModified = (key: string): boolean => {
    if (!proposal || person?.isProposedNew) return false;
    if (changePayload[key] === undefined) return false;
    const before = normalizeValue(
      (person as unknown as Record<string, unknown>)[key],
    );
    const after = normalizeValue(changePayload[key]);
    return before !== after;
  };

  const getPreviousField = (key: string): string => {
    const val = (person as unknown as Record<string, unknown>)[key];
    return normalizeValue(val) ?? 'Empty';
  };

  const isPhotoModified = isFieldModified('photoKey');

  const isRejected = proposal?.status === 'rejected';
  const isPending = proposal?.status === 'pending';
  const canEditOwnProposal = Boolean(
    (isRejected || isPending) && !isAdminOrOwner && onResendProposal,
  );
  // Keep canResubmitProposal as alias for backward compat
  const canResubmitProposal = canEditOwnProposal;
  const isFieldReadOnly = Boolean(proposal && !canEditOwnProposal);

  return (
    <>
      <div
        className="fixed inset-0 z-30 bg-ink/30 backdrop-blur-[2px] dark:bg-black/50"
        onClick={onClose}
        aria-hidden
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
         className="fixed inset-y-0 right-0 z-40 flex h-[100dvh] max-h-[100dvh] w-full flex-col border-l border-ink/10 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 sm:w-[420px]"
      >
        <header className="flex items-start justify-between gap-3 border-b border-ink/10 px-5 py-4 dark:border-zinc-800">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate font-display text-lg font-semibold text-ink dark:text-zinc-100">
                {title}
              </h2>
              {isDraft && (
                <span className="shrink-0 rounded-full bg-sepia/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-sepia dark:bg-sepia/20 dark:text-sepia/90">
                  Draft
                </span>
              )}
              {proposal && (
                <span
                  className={cn(
                    'shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
                    proposal.status === 'rejected'
                      ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                      : person?.isProposedNew
                        ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                        : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
                  )}
                >
                  {proposal.status === 'rejected'
                    ? 'Rejected'
                    : person?.isProposedNew
                      ? 'Proposed relative'
                      : 'Proposed edit'}
                </span>
              )}
            </div>
            {description && (
              <p className="mt-0.5 truncate text-xs text-ink/55 dark:text-zinc-400">
                {description}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {isAdminOrOwner && person && !isDraft && (
              <button
                type="button"
                onClick={toggleHistory}
                className={cn(
                  'inline-flex items-center gap-1 rounded-full border px-2.5 py-1.5 text-[11px] font-medium transition',
                  historyOpen
                    ? 'border-sepia bg-sepia text-parchment dark:border-sepia'
                    : 'border-ink/15 text-ink/60 hover:bg-ink/5 hover:text-ink dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100',
                )}
                aria-label="Toggle person history"
              >
                <Clock className="h-3.5 w-3.5" />
                {t('drawer.history')}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-2 flex items-center justify-center min-h-[44px] min-w-[44px] text-ink/50 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 touch-manipulation"
              aria-label="Close person inspector"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {isAdminOrOwner && historyOpen && person ? (
            <HistoryTimeline
              entries={history}
              loading={historyLoading}
              error={historyError}
              person={person}
              isOwner={isOwner}
              onPersonUpdated={onPersonUpdated}
              onBack={() => setHistoryOpen(false)}
            />
          ) : (
            <>
              {proposal && person && (
                <div className="rounded-2xl border border-ink/10 bg-parchment/60 p-3.5 dark:border-zinc-800 dark:bg-zinc-950/40">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-ink dark:text-zinc-100">
                        Proposed by{' '}
                        {proposal.submitterName ??
                          proposal.submitterEmail ??
                          'Anonymous contributor'}
                      </p>
                      <p className="text-[10px] text-ink/45 dark:text-zinc-500">
                        {new Date(proposal.createdAt).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </p>
                      {proposal.submitterName && proposal.submitterEmail && (
                        <p className="truncate text-[10px] text-ink/45 dark:text-zinc-500">
                          {proposal.submitterEmail}
                        </p>
                      )}
                    </div>
                    <span
                      className={cn(
                        'shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide',
                        person.isProposedNew
                          ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
                      )}
                    >
                      {person.isProposedNew
                        ? t('drawer.newRelativeProposal')
                        : t('drawer.editProposal')}
                    </span>
                  </div>
                  {proposal.note && (
                    <p className="mt-2 rounded-lg bg-white/70 px-2.5 py-1.5 text-[11px] italic text-ink/65 dark:bg-zinc-800/60 dark:text-zinc-300">
                      “{proposal.note}”
                    </p>
                  )}
                  {proposalError && (
                    <p className="mt-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
                      {proposalError}
                    </p>
                  )}
                  {isAdminOrOwner && proposal.status === 'pending' && (
                    <label className="mt-2 block space-y-1">
                      <span className="text-[10px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
                        {t('drawer.messageToSubmitter')}
                      </span>
                      <textarea
                        value={reviewMessage}
                        onChange={(event) => setReviewMessage(event.target.value)}
                        rows={2}
                        placeholder={t('drawer.messagePlaceholder')}
                        className={cn(inputClass, 'resize-none')}
                      />
                    </label>
                  )}
                </div>
              )}

              {proposal && proposal.status === 'rejected' && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  <p className="font-semibold">{t('canvas.proposalRejected')}</p>
                  {(proposal.reviewNote || proposal.rejectReason) && (
                    <p className="mt-1 whitespace-pre-wrap">
                      {t('drawer.noteFromReviewer')}{' '}
                      {proposal.reviewNote ?? proposal.rejectReason}
                    </p>
                  )}
                  {(proposal.reviewerName ||
                    proposal.reviewerEmail ||
                    proposal.reviewedAt) && (
                    <p className="mt-1 text-[10px] text-rose-700/70 dark:text-rose-300/70">
                      {proposal.reviewerName ??
                        proposal.reviewerEmail ??
                        'A lineage admin'}
                      {proposal.reviewedAt
                        ? ` · ${new Date(proposal.reviewedAt).toLocaleString()}`
                        : ''}
                    </p>
                  )}
                </div>
              )}

              {proposal && proposal.status === 'approved' && proposal.reviewNote && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                  <p className="font-semibold">{t('drawer.proposalApproved')}</p>
                  <p className="mt-1 whitespace-pre-wrap">
                    {t('drawer.noteFromReviewer')} {proposal.reviewNote}
                  </p>
                  {(proposal.reviewerName ||
                    proposal.reviewerEmail ||
                    proposal.reviewedAt) && (
                    <p className="mt-1 text-[10px] text-emerald-700/70 dark:text-emerald-300/70">
                      {proposal.reviewerName ??
                        proposal.reviewerEmail ??
                        'A lineage admin'}
                      {proposal.reviewedAt
                        ? ` · ${new Date(proposal.reviewedAt).toLocaleString()}`
                        : ''}
                    </p>
                  )}
                </div>
              )}

              {!canEdit && !proposal && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                  <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>
                    {isDraft
                      ? t('drawer.proposeAdditionNotice')
                      : t('drawer.proposeEditNotice')}
                  </span>
                </div>
              )}

              <div className="space-y-3">
                <div
                  className={cn(
                    "relative mx-auto aspect-[3/4] w-full max-w-[180px] overflow-hidden rounded-2xl border border-ink/10 bg-gradient-to-br from-zinc-800 to-zinc-700 shadow-inner dark:border-zinc-700 dark:from-zinc-800 dark:to-zinc-700",
                    photoPreview && !uploading && "cursor-zoom-in group",
                  )}
                  onClick={() => {
                    if (photoPreview && !uploading) setPhotoViewerOpen(true);
                  }}
                  role={photoPreview && !uploading ? "button" : undefined}
                  aria-label={photoPreview && !uploading ? "View full photo" : undefined}
                  tabIndex={photoPreview && !uploading ? 0 : undefined}
                  onKeyDown={(e) => {
                    if ((e.key === 'Enter' || e.key === ' ') && photoPreview && !uploading) {
                      e.preventDefault();
                      setPhotoViewerOpen(true);
                    }
                  }}
                >
                  {photoPreview ? (
                    <img
                      src={photoPreview}
                      alt="Portrait preview"
                      className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center font-display text-3xl text-zinc-400 dark:text-zinc-500">
                      {draft.name ? initials(draft.name) : <Camera className="h-7 w-7" />}
                    </div>
                  )}
                  {uploading && (
                    <div className="absolute inset-0 flex items-center justify-center bg-ink/40 text-parchment">
                      <Loader2 className="h-5 w-5 animate-spin" />
                    </div>
                  )}
                  {photoPreview && !uploading && (
                    <div className="absolute inset-0 flex items-end justify-center bg-gradient-to-t from-black/30 to-transparent pb-2 opacity-0 transition-opacity duration-200 group-hover:opacity-100 pointer-events-none">
                      <span className="rounded-full bg-black/50 px-2 py-0.5 text-[9px] font-medium text-white/90 backdrop-blur-sm">
                        View full photo
                      </span>
                    </div>
                  )}
                </div>

                {(!proposal || canResubmitProposal) && (
                  <>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif"
                      className="hidden"
                      onClick={(e) => { (e.currentTarget as HTMLInputElement).value = ''; }}
                      onChange={(event) => pickFile(event.target.files?.[0])}
                    />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      className="mx-auto flex items-center justify-center gap-1.5 rounded-full border border-ink/15 bg-white px-3 py-2 text-xs font-medium text-ink transition hover:bg-white/70 active:scale-[0.98] dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 touch-manipulation"
                    >
                      <Camera className="h-3.5 w-3.5" />
                      {photoPreview ? t('drawer.changePhoto') : t('drawer.uploadPhoto')}
                    </button>
                    <p className="text-center text-[10px] leading-4 text-ink/45 dark:text-zinc-500">
                      {t('drawer.cropHint')}
                    </p>
                  </>
                )}

                {proposal && person && !person.isProposedNew && isPhotoModified && (
                  <div className="space-y-1.5 text-center">
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                      {t('drawer.proposedNewPortrait')}
                    </span>
                    {person?.photoKey && (
                      <div className="mt-1 flex items-center justify-center gap-2">
                        <span className="text-[10px] text-ink/45 dark:text-zinc-500">
                          {t('drawer.currentPhoto')}
                        </span>
                        <div className="h-8 w-6 overflow-hidden rounded border border-ink/10 dark:border-zinc-700">
                          <img
                            src={getPhotoUrl(person.photoKey) ?? ''}
                            alt=""
                            className="h-full w-full object-cover"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <Field
                  label={t('drawer.fullName')}
                  required
                  previousValue={isFieldModified('name') ? getPreviousField('name') : undefined}
                >
                  <input
                    value={draft.name}
                    readOnly={isFieldReadOnly}
                    onChange={(event) => setField('name', event.target.value)}
                    placeholder={t('drawer.namePlaceholder')}
                    autoFocus={!proposal || canResubmitProposal}
                    className={cn(
                      inputClass,
                      isFieldModified('name') &&
                        'border-emerald-500 bg-emerald-50/20 ring-1 ring-emerald-500/30 dark:border-emerald-500/70 dark:bg-emerald-950/20',
                    )}
                  />
                  {!isFieldReadOnly && primaryNotice.hasWarning && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                      <span>ℹ</span>
                      <span>{primaryNotice.message}</span>
                    </p>
                  )}
                </Field>

                <Field
                  label={t('drawer.nativeName')}
                  previousValue={
                    isFieldModified('nameAlt') ? getPreviousField('nameAlt') : undefined
                  }
                >
                  <input
                    value={draft.nameAlt}
                    readOnly={isFieldReadOnly}
                    onChange={(event) => setField('nameAlt', event.target.value)}
                    className={cn(
                      inputClass,
                      isFieldModified('nameAlt') &&
                        'border-emerald-500 bg-emerald-50/20 ring-1 ring-emerald-500/30 dark:border-emerald-500/70 dark:bg-emerald-950/20',
                    )}
                  />
                  {!isFieldReadOnly && secondaryNotice.hasWarning && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                      <span>ℹ</span>
                      <span>{secondaryNotice.message}</span>
                    </p>
                  )}
                </Field>

                <Field
                  label={t('drawer.gender')}
                  previousValue={
                    isFieldModified('gender') ? getPreviousField('gender') : undefined
                  }
                >
                  <div className="flex flex-wrap gap-1.5">
                    {GENDERS.map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        disabled={isFieldReadOnly}
                        onClick={() => setField('gender', option.value)}
                        className={cn(
                          'rounded-full border px-3 py-1.5 text-xs font-medium transition min-h-[38px] touch-manipulation',
                          draft.gender === option.value
                            ? 'border-sepia bg-sepia text-parchment'
                            : 'border-ink/15 bg-white text-ink/70 hover:border-sepia/50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:border-sepia/60',
                          isFieldModified('gender') &&
                            draft.gender === option.value &&
                            'border-emerald-600 bg-emerald-700 text-white',
                        )}
                      >
                        {t(`drawer.${option.value}` as any) || option.label}
                      </button>
                    ))}
                  </div>
                </Field>

                {(draft.gender === 'female' ||
                  Boolean(draft.maidenName?.trim()) ||
                  Boolean(draft.maidenNameAlt?.trim())) && (
                  <>
                    <Field
                      label={t('drawer.maidenName')}
                      previousValue={
                        isFieldModified('maidenName') ? getPreviousField('maidenName') : undefined
                      }
                    >
                      <input
                        value={draft.maidenName}
                        readOnly={isFieldReadOnly}
                        onChange={(event) => setField('maidenName', event.target.value)}
                        className={cn(
                          inputClass,
                          isFieldModified('maidenName') &&
                            'border-emerald-500 bg-emerald-50/20 ring-1 ring-emerald-500/30 dark:border-emerald-500/70 dark:bg-emerald-950/20',
                        )}
                      />
                    </Field>

                    <Field
                      label={t('drawer.nativeMaidenName')}
                      previousValue={
                        isFieldModified('maidenNameAlt')
                          ? getPreviousField('maidenNameAlt')
                          : undefined
                      }
                    >
                      <input
                        value={draft.maidenNameAlt}
                        readOnly={isFieldReadOnly}
                        onChange={(event) => setField('maidenNameAlt', event.target.value)}
                        className={cn(
                          inputClass,
                          isFieldModified('maidenNameAlt') &&
                            'border-emerald-500 bg-emerald-50/20 ring-1 ring-emerald-500/30 dark:border-emerald-500/70 dark:bg-emerald-950/20',
                        )}
                      />
                    </Field>
                  </>
                )}

                <div className={cn('grid gap-2', hasSiblings ? 'grid-cols-3' : 'grid-cols-1')}>
                  <div className={hasSiblings ? 'col-span-2' : 'col-span-1'}>
                    <Field
                      label={t('drawer.birthDate')}
                      previousValue={
                        isFieldModified('birthDate') ? getPreviousField('birthDate') : undefined
                      }
                    >
                      <input
                        value={draft.birthDate}
                        readOnly={isFieldReadOnly}
                        onChange={(event) => setField('birthDate', event.target.value)}
                        placeholder="1958"
                        className={cn(
                          inputClass,
                          isFieldModified('birthDate') &&
                            'border-emerald-500 bg-emerald-50/20 ring-1 ring-emerald-500/30 dark:border-emerald-500/70 dark:bg-emerald-950/20',
                        )}
                      />
                    </Field>
                  </div>
                  {hasSiblings && (
                    <div>
                      <Field
                        label="Birth order"
                        previousValue={
                          isFieldModified('birthOrder')
                            ? (getPreviousField('birthOrder') === 'Empty'
                                ? 'Auto'
                                : `${getPreviousField('birthOrder')}`)
                            : undefined
                        }
                      >
                        <select
                          value={draft.birthOrder ?? ''}
                          disabled={isFieldReadOnly}
                          onChange={(e) =>
                            setField(
                              'birthOrder',
                              e.target.value ? Number(e.target.value) : null,
                            )
                          }
                          className={cn(
                            inputClass,
                            'px-1.5',
                            isFieldModified('birthOrder') &&
                              'border-emerald-500 bg-emerald-50/20 ring-1 ring-emerald-500/30 dark:border-emerald-500/70 dark:bg-emerald-950/20',
                          )}
                        >
                          <option value="">Auto (by birth date)</option>
                          <option value="1">1st born</option>
                          <option value="2">2nd born</option>
                          <option value="3">3rd born</option>
                          <option value="4">4th born</option>
                          <option value="5">5th born</option>
                          <option value="6">6th born</option>
                          <option value="7">7th born</option>
                          <option value="8">8th born</option>
                          <option value="9">9th born</option>
                          <option value="10">10th born</option>
                          <option value="11">11th born</option>
                          <option value="12">12th born</option>
                        </select>
                      </Field>
                    </div>
                  )}
                </div>

                <Field
                  label={t('drawer.birthPlace')}
                  previousValue={
                    isFieldModified('birthPlace') ? getPreviousField('birthPlace') : undefined
                  }
                >
                  <input
                    value={draft.birthPlace}
                    readOnly={isFieldReadOnly}
                    onChange={(event) => setField('birthPlace', event.target.value)}
                    className={cn(
                      inputClass,
                      isFieldModified('birthPlace') &&
                        'border-emerald-500 bg-emerald-50/20 ring-1 ring-emerald-500/30 dark:border-emerald-500/70 dark:bg-emerald-950/20',
                    )}
                  />
                </Field>

                <Field
                  label={t('drawer.bio')}
                  previousValue={isFieldModified('bio') ? getPreviousField('bio') : undefined}
                >
                  <textarea
                    value={draft.bio}
                    readOnly={isFieldReadOnly}
                    onChange={(event) => setField('bio', event.target.value)}
                    rows={4}
                    placeholder={t('drawer.bioPlaceholder')}
                    className={cn(
                      inputClass,
                      'resize-none',
                      isFieldModified('bio') &&
                        'border-emerald-500 bg-emerald-50/20 ring-1 ring-emerald-500/30 dark:border-emerald-500/70 dark:bg-emerald-950/20',
                    )}
                  />
                </Field>

                {!proposal && !isDraft && person && !person.isProposedNew && (
                  <div className="space-y-2">
                    <p className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
                      {t('drawer.connectedRelatives')}
                    </p>
                    {connectedRelationships.length === 0 ? (
                      <p className="text-[11px] italic text-ink/45 dark:text-zinc-500">
                        {t('drawer.noConnectionsYet')}
                      </p>
                    ) : (
                      <ul className="space-y-1.5">
                        {connectedRelationships.map((relationship) => (
                          <li
                            key={relationship.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-ink/15 bg-white px-3 py-2 dark:border-zinc-700 dark:bg-zinc-800"
                          >
                            <span className="flex min-w-0 items-center gap-1.5 text-xs text-ink dark:text-zinc-100">
                              <Link2 className="h-3.5 w-3.5 shrink-0 text-sepia" />
                              <span className="truncate">
                                {linkLabelFor(relationship) ?? 'Connected relative'}
                              </span>
                              {relationship.isProposed && (
                                <span className="rounded-full bg-sky-50 px-1.5 py-0.5 text-[9px] font-medium text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
                                  Proposed
                                </span>
                              )}
                              {relationship.isProposedRejected && (
                                <span className="rounded-full bg-rose-50 px-1.5 py-0.5 text-[9px] font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
                                  Rejected
                                </span>
                              )}
                              {relationship.isProposedDeletion && (
                                <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[9px] font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                                  Proposed removal
                                </span>
                              )}
                            </span>
                            {(canEdit || onUnlinkRelative) && (
                            <button
                              type="button"
                              onClick={() => handleUnlink(relationship.id)}
                              disabled={linkIdBusy === relationship.id}
                              title={canEdit ? 'Unlink connection' : 'Propose unlinking this relative'}
                              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-red-200 px-2 py-1 text-[10px] font-semibold text-red-700 transition hover:bg-red-50 disabled:opacity-50 dark:border-red-900/60 dark:text-red-300 dark:hover:bg-red-950/40"
                            >
                              {linkIdBusy === relationship.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Link2Off className="h-3 w-3" />
                              )}
                              {canEdit ? t('drawer.unlink') : 'Propose unlink'}
                            </button>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}

                    {onConnectRelative && (
                      connecting ? (
                        <div className="space-y-2 rounded-xl border border-ink/15 bg-parchment/60 p-3 dark:border-zinc-700 dark:bg-zinc-950/40">
                          <div className="grid grid-cols-2 gap-2">
                            <label className="block space-y-1">
                              <span className="text-[10px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
                                {t('drawer.relation')}
                              </span>
                              <select
                                value={linkKind}
                                onChange={(event) =>
                                  setLinkKind(
                                    event.target.value as typeof linkKind,
                                  )
                                }
                                className="w-full rounded-lg border border-ink/15 bg-white px-2 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                              >
                                <option value="parent">{t('relations.parent')}</option>
                                <option value="child">{t('relations.child')}</option>
                                <option value="spouse">{t('relations.spouse')}</option>
                                <option value="sibling">{t('relations.sibling')}</option>
                                <option value="guardian">{t('relations.guardian')}</option>
                              </select>
                            </label>
                            <label className="block space-y-1">
                              <span className="text-[10px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
                                {t('drawer.relative')}
                              </span>
                              <select
                                value={linkTargetId}
                                onChange={(event) => setLinkTargetId(event.target.value)}
                                className="w-full rounded-lg border border-ink/15 bg-white px-2 py-1.5 text-xs dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                              >
                                <option value="">{t('drawer.selectPerson')}</option>
                                {linkCandidates.map((candidate) => (
                                  <option key={candidate.id} value={candidate.id}>
                                    {candidate.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setConnecting(false);
                                setLinkError(null);
                              }}
                              className="rounded-full border border-ink/15 px-3 py-1.5 text-[10px] font-medium text-ink/60 transition hover:bg-ink/5 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                            >
                              {t('common.cancel')}
                            </button>
                            {onSelectOnCanvas && (
                              <button
                                type="button"
                                onClick={() =>
                                  onSelectOnCanvas(person.id, linkKind)
                                }
                                className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-ink/25 px-3 py-1.5 text-[10px] font-medium text-ink/60 transition hover:border-sepia/60 hover:text-ink dark:border-zinc-600 dark:text-zinc-300 dark:hover:border-sepia/60"
                              >
                                <Link2 className="h-3 w-3" />
                                {t('drawer.selectOnCanvas')}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={submitLink}
                              disabled={!linkTargetId || linkBusy}
                              className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-3 py-1.5 text-[10px] font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
                            >
                              {linkBusy ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Link2 className="h-3 w-3" />
                              )}
                              {canEdit
                                ? t('drawer.connect')
                                : t('drawer.proposeConnection')}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConnecting(true)}
                          className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-ink/25 px-3 py-1.5 text-[11px] font-medium text-ink/60 transition hover:border-sepia/60 hover:text-ink dark:border-zinc-600 dark:text-zinc-300 dark:hover:border-sepia/60"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {canEdit
                            ? t('drawer.connectRelative')
                            : t('drawer.proposeConnection')}
                        </button>
                      )
                    )}

                    {linkError && (
                      <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
                        {linkError}
                      </p>
                    )}
                  </div>
                )}

                {(!proposal || (canEditOwnProposal && !user)) && (
                  <TurnstileWidget siteKey={turnstileSiteKey} onToken={handleToken} />
                )}

                {!canEdit && (!proposal || canEditOwnProposal) && user && (
                  <p className="text-[11px] text-ink/45 dark:text-zinc-500">
                    Submitting as {user.name}.
                  </p>
                )}

                {error && (
                  <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
                    {error}
                  </p>
                )}
              </div>
            </>
          )}
        </div>

        <footer className="flex items-center justify-between gap-2 border-t border-ink/10 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-zinc-800 dark:bg-zinc-900 sm:px-5 sm:py-3.5">
          {isAdminOrOwner && historyOpen ? (
            <>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="inline-flex min-h-[38px] touch-manipulation items-center gap-1.5 rounded-full border border-ink/15 bg-white px-4 py-2 text-xs font-medium text-ink transition hover:bg-white/70 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
              >
                {t('drawer.backToDetails')}
              </button>
              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[38px] touch-manipulation rounded-full border border-ink/15 bg-white px-4 py-2 text-xs font-medium text-ink transition hover:bg-white/70 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  {t('common.close')}
                </button>
              </div>
            </>
          ) : proposal ? (
            proposal.status === 'rejected' ? (
              <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-rose-600 dark:text-rose-400">
                  <X className="h-3.5 w-3.5" /> Proposal rejected
                </span>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={dismissing || submitting}
                    className="min-h-[38px] touch-manipulation rounded-full border border-ink/15 bg-white px-4 py-2 text-xs font-medium text-ink transition hover:bg-white/70 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                  >
                    {t('common.close')}
                  </button>
                  {onDismissProposal && (
                    <button
                      type="button"
                      onClick={dismissRejectedProposal}
                      disabled={dismissing || submitting}
                      className="inline-flex min-h-[38px] touch-manipulation items-center gap-1.5 rounded-full border border-rose-200 px-3 py-2 text-xs font-medium text-rose-600 transition hover:bg-rose-50 disabled:opacity-60 dark:border-rose-900/60 dark:text-rose-400 dark:hover:bg-rose-950/40"
                    >
                      {dismissing && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      {t('drawer.dismissProposal')}
                    </button>
                  )}
                  {canResubmitProposal && (
                    <button
                      type="button"
                      onClick={handleResend}
                      disabled={
                        !hasChanged ||
                        !draft.name.trim() ||
                        submitting ||
                        uploading ||
                        (Boolean(turnstileSiteKey) && !user && !turnstileToken)
                      }
                      title={
                        !hasChanged
                          ? t('drawer.makeChangesToResend')
                          : undefined
                      }
                      className="inline-flex min-h-[38px] touch-manipulation items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {submitting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      {t('drawer.resend')}
                    </button>
                  )}
                </div>
              </div>
            ) : isAdminOrOwner ? (
              <>
                <button
                  type="button"
                  onClick={() => actOnProposal('reject')}
                  disabled={Boolean(proposalBusy)}
                  className="inline-flex min-h-[38px] touch-manipulation items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-60 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
                >
                  {proposalBusy === 'reject' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <X className="h-3.5 w-3.5" />
                  )}
                  {t('drawer.reject')}
                </button>
                <div className="ml-auto flex items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={Boolean(proposalBusy)}
                    className="min-h-[38px] touch-manipulation rounded-full border border-ink/15 bg-white px-4 py-2 text-xs font-medium text-ink transition hover:bg-white/70 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                  >
                    {t('common.close')}
                  </button>
                  <button
                    type="button"
                    onClick={() => actOnProposal('approve')}
                    disabled={Boolean(proposalBusy)}
                    className="inline-flex min-h-[38px] touch-manipulation items-center gap-1.5 rounded-full bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
                  >
                    {proposalBusy === 'approve' ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    {t('drawer.approve')}
                  </button>
                </div>
              </>
            ) : (
              <div className="flex w-full flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-600 dark:text-amber-400">
                  <Clock className="h-3.5 w-3.5" /> {t('drawer.pendingReview')}
                </span>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={submitting}
                    className="min-h-[38px] touch-manipulation rounded-full border border-ink/15 bg-white px-4 py-2 text-xs font-medium text-ink transition hover:bg-white/70 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                  >
                    {t('common.close')}
                  </button>
                  {canEditOwnProposal && (
                    <button
                      type="button"
                      onClick={handleResend}
                      disabled={
                        !hasChanged ||
                        !draft.name.trim() ||
                        submitting ||
                        uploading ||
                        (Boolean(turnstileSiteKey) && !user && !turnstileToken)
                      }
                      title={
                        !hasChanged
                          ? t('drawer.makeChangesToResend')
                          : undefined
                      }
                      className="inline-flex min-h-[38px] touch-manipulation items-center gap-1.5 rounded-full bg-amber-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      {submitting ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      Update proposal
                    </button>
                  )}
                </div>
              </div>
            )
          ) : isDraft ? (
            <div className="flex w-full items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => {
                  onDiscardDraft?.();
                  onClose();
                }}
                disabled={submitting}
                className="inline-flex min-h-[40px] touch-manipulation items-center justify-center rounded-full border border-red-200 bg-red-50/70 px-4 py-2 text-xs font-semibold text-red-600 transition hover:border-red-300 hover:bg-red-100 disabled:opacity-60 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400 dark:hover:bg-red-950/70"
              >
                {t('drawer.discard')}
              </button>
              <button
                type="button"
                onClick={submit}
                disabled={
                  submitting ||
                  uploading ||
                  (Boolean(turnstileSiteKey) && !turnstileToken)
                }
                className="inline-flex min-h-[40px] touch-manipulation items-center justify-center gap-1.5 rounded-full bg-ink px-5 py-2 text-xs font-semibold text-parchment shadow-md transition hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                {(submitting || uploading) && (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                )}
                {primaryLabel}
              </button>
            </div>
          ) : (
            <div className="flex w-full items-center justify-between gap-3">
              <div>
                {canDelete && person && onDeletePerson && (
                  <button
                    type="button"
                    onClick={handleDelete}
                    disabled={submitting}
                    className="inline-flex min-h-[40px] touch-manipulation items-center gap-1.5 rounded-full border border-red-200/80 bg-red-50/60 px-3.5 py-2 text-xs font-medium text-red-600 transition hover:bg-red-100 disabled:opacity-60 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-400 dark:hover:bg-red-950/70"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> {t('common.delete')}
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={submitting}
                  className="inline-flex min-h-[40px] touch-manipulation items-center justify-center rounded-full border border-ink/15 bg-white px-4 py-2 text-xs font-medium text-ink transition hover:bg-ink/5 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  {t('common.cancel')}
                </button>
                <button
                  type="button"
                  onClick={submit}
                  disabled={
                    submitting ||
                    uploading ||
                    (Boolean(turnstileSiteKey) && !turnstileToken)
                  }
                  className="inline-flex min-h-[40px] touch-manipulation items-center justify-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-parchment shadow-md transition hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                >
                  {(submitting || uploading) && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  {primaryLabel}
                </button>
              </div>
            </div>
          )}
        </footer>
      </aside>

      <PhotoCropModal
        open={cropOpen}
        imageSrc={cropSrc}
        onClose={() => setCropOpen(false)}
        onSave={handleCropSave}
      />
      {photoViewerOpen && photoPreview && (
        <PhotoViewerModal
          src={photoPreview}
          alt={draft.name || 'Portrait'}
          onClose={() => setPhotoViewerOpen(false)}
        />
      )}
    </>
  );
}

const FIELD_LABELS: Record<string, string> = {
  name: 'drawer.fullName',
  maidenName: 'drawer.maidenName',
  gender: 'drawer.gender',
  birthDate: 'drawer.birthDate',
  birthOrder: 'Birth order',
  deathDate: 'drawer.deathDate',
  birthPlace: 'drawer.birthPlace',
  deathPlace: 'drawer.deathPlace',
  bio: 'drawer.bio',
  photoKey: 'drawer.currentPhoto',
};


function PhotoThumb({
  src,
  label,
  name,
}: {
  src: string | null;
  label: string;
  name: string;
}) {
  return (
    <div className="space-y-1">
      <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-ink/40 dark:text-zinc-500">
        {label}
      </p>
      <div className="aspect-[3/4] w-full overflow-hidden rounded-lg border border-ink/10 bg-gradient-to-br from-zinc-800 to-zinc-700 dark:border-zinc-700 dark:from-zinc-800 dark:to-zinc-700">
        {src ? (
          <img src={src} alt={name} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center font-display text-lg text-zinc-400 dark:text-zinc-500">
            {initials(name)}
          </div>
        )}
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: PersonHistoryEntry['status'] }) {
  const classes =
    status === 'approved'
      ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
      : status === 'rejected'
        ? 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-300'
        : status === 'pending'
          ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
          : 'bg-ink/5 text-ink/50 dark:bg-zinc-700 dark:text-zinc-400';
  return (
    <span
      className={cn(
        'shrink-0 rounded-full px-2 py-0.5 text-[9px] font-medium uppercase tracking-wide',
        classes,
      )}
    >
      {status}
    </span>
  );
}

function RoleBadge({
  role,
}: {
  role?: 'owner' | 'admin' | 'contributor' | null;
}) {
  if (!role) return null;
  const label =
    role === 'owner' ? 'Creator' : role === 'admin' ? 'Admin' : 'Contributor';
  const classes =
    role === 'owner'
      ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300'
      : role === 'admin'
        ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300'
        : 'bg-ink/5 text-ink/50 dark:bg-zinc-700 dark:text-zinc-400';
  return (
    <span
      className={cn(
        'shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide',
        classes,
      )}
    >
      {label}
    </span>
  );
}

const HISTORY_FIELDS = [  'name',
  'maidenName',
  'gender',
  'birthDate',
  'deathDate',
  'birthPlace',
  'deathPlace',
  'bio',
] as const;

interface HistoryDiff {
  changedFields: Array<{ key: string; before: unknown; after: unknown }>;
  photoBefore: string | null;
  photoAfter: string | null;
  photoChanged: boolean;
}

function replayHistory(entries: PersonHistoryEntry[]): Map<string, HistoryDiff> {
  const diffs = new Map<string, HistoryDiff>();
  let state: Record<string, unknown> = {};

  for (const entry of entries) {
    const payload = entry.payload ?? {};
    const changedFields: HistoryDiff['changedFields'] = [];

    for (const key of HISTORY_FIELDS) {
      const before = normalizeValue(state[key]);
      const afterValue = payload[key] !== undefined ? payload[key] : state[key];
      const after = normalizeValue(afterValue);
      if (before !== after) {
        changedFields.push({ key, before: state[key], after: afterValue });
      }
    }

    const photoBefore = normalizeValue(state.photoKey);
    const photoAfter =
      payload.photoKey !== undefined
        ? normalizeValue(payload.photoKey)
        : photoBefore;

    diffs.set(entry.changeId, {
      changedFields,
      photoBefore,
      photoAfter,
      photoChanged: photoBefore !== photoAfter,
    });

    if (entry.status === 'approved') {
      state = { ...state, ...payload };
    }
  }

  return diffs;
}

const APPLY_INFO_KEYS = [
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
] as const;

function HistoryTimeline({
  entries,
  loading,
  error,
  person,
  isOwner = false,
  onPersonUpdated,
  onBack,
}: {
  entries: PersonHistoryEntry[] | null;
  loading: boolean;
  error: string | null;
  person: Person;
  isOwner?: boolean;
  onPersonUpdated?: (updated: Person) => void;
  onBack?: () => void;
}) {
  const { t } = useLocale();
  const rows = entries ?? [];
  const diffs = replayHistory([...rows].reverse());
  const [applying, setApplying] = useState<string | null>(null);
  const [applyMessage, setApplyMessage] = useState<string | null>(null);
  const [applyError, setApplyError] = useState<string | null>(null);

  const handleApply = async (
    changeId: string,
    mode: 'photo' | 'info',
    label: string,
  ) => {
    setApplying(`${changeId}:${mode}`);
    setApplyMessage(null);
    setApplyError(null);
    try {
      const result = await api.applyPersonHistory(
        person.lineageId,
        person.id,
        changeId,
        mode,
      );
      onPersonUpdated?.(result.person);
      setApplyMessage(`${label} applied successfully.`);
    } catch (err) {
      setApplyError(
        err instanceof Error ? err.message : 'Could not apply historical change',
      );
    } finally {
      setApplying(null);
    }
  };

  return (
    <div className="rounded-xl border border-ink/10 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-800/60">
      <p className="flex items-center gap-1.5 text-xs font-semibold text-ink dark:text-zinc-100">
        <Clock className="h-3.5 w-3.5" /> Person history
      </p>

      {loading && (
        <p className="mt-2 flex items-center gap-1.5 text-[11px] text-ink/50 dark:text-zinc-400">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading audit log…
        </p>
      )}

      {error && (
        <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}

      {applyMessage && (
        <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300">
          {applyMessage}
        </p>
      )}

      {applyError && (
        <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {applyError}
        </p>
      )}

      {!loading && !error && rows.length === 0 && (
        <p className="mt-2 text-[11px] italic text-ink/45 dark:text-zinc-500">
          No recorded changes for this person yet.
        </p>
      )}

      <div className="mt-2 space-y-2">
        {rows.map((entry) => {
          const when = entry.proposalCreatedAt ?? entry.changeCreatedAt;
          const author =
            entry.submitterName ??
            entry.submitterEmail ??
            'Anonymous contributor';
          const diff = diffs.get(entry.changeId) ?? {
            changedFields: [],
            photoBefore: null,
            photoAfter: null,
            photoChanged: false,
          };
          const hasChanges =
            diff.changedFields.length > 0 || diff.photoChanged;
          const entryPayload = entry.payload ?? {};
          const hasPhoto = diff.photoChanged || 'photoKey' in entryPayload;
          const hasInfo =
            diff.changedFields.length > 0 ||
            APPLY_INFO_KEYS.some((key) => key in entryPayload);

          return (
            <article
              key={entry.changeId}
              className="rounded-lg border border-ink/10 bg-parchment/50 p-2.5 dark:border-zinc-700 dark:bg-zinc-900/40"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-[11px] font-semibold text-ink dark:text-zinc-100">
                      {author}
                    </p>
                    <RoleBadge role={entry.submitterRole} />
                  </div>
                  <p className="text-[10px] text-ink/45 dark:text-zinc-500">
                    {when
                      ? new Date(when).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })
                      : 'Unknown date'}
                  </p>
                  {entry.submitterEmail && (
                    <p className="truncate text-[10px] text-ink/45 dark:text-zinc-500">
                      {entry.submitterEmail}
                    </p>
                  )}
                </div>
                <StatusBadge status={entry.status} />
              </div>

              <p className="mt-1.5 text-[10px] font-medium uppercase tracking-wide text-ink/45 dark:text-zinc-500">
                {entry.entity} · {entry.action}
              </p>

              {diff.photoChanged && (
                <div className="mt-1.5 flex gap-2">
                  {diff.photoBefore && (
                    <div className="w-16">
                      <PhotoThumb
                        src={getPhotoUrl(diff.photoBefore)}
                        label="Previous"
                        name={person.name}
                      />
                    </div>
                  )}
                  <div className="w-16">
                    <PhotoThumb
                      src={getPhotoUrl(diff.photoAfter)}
                      label={
                        entry.action === 'create' ? 'New portrait' : 'Proposed'
                      }
                      name={person.name}
                    />
                  </div>
                </div>
              )}

              {diff.changedFields.length > 0 && (
                <dl className="mt-1 space-y-1">
                  {diff.changedFields.map(({ key, before, after }) => {
                    const showBefore =
                      entry.action !== 'create' &&
                      normalizeValue(before) !== null;
                    return (
                      <div
                        key={key}
                        className="grid grid-cols-[72px_1fr] gap-1.5 text-[10px]"
                      >
                        <dt className="text-ink/40 dark:text-zinc-500">
                          {t((FIELD_LABELS[key] ?? key) as any)}
                        </dt>
                        <dd className="space-y-0.5">
                          {showBefore && (
                            <span className="block text-ink/45 line-through decoration-red-300/70 dark:text-zinc-500 dark:decoration-red-400/50">
                              {valueText(before)}
                            </span>
                          )}
                          <span className="block font-medium text-emerald-700 dark:text-emerald-400">
                            {valueText(after)}
                          </span>
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              )}

              {!hasChanges && (
                <p className="mt-1 text-[10px] italic text-ink/45 dark:text-zinc-500">
                  No field values changed.
                </p>
              )}

              {entry.note && (
                <p className="mt-1 rounded bg-parchment/70 px-2 py-1 text-[10px] italic text-ink/60 dark:bg-zinc-900/50 dark:text-zinc-300">
                  “{entry.note}”
                </p>
              )}

              {(entry.reviewerName || entry.reviewerEmail) && (
                <p className="mt-1 flex flex-wrap items-center gap-1 text-[10px] text-ink/50 dark:text-zinc-400">
                  <span>
                    {entry.status === 'rejected' ? 'Rejected by' : 'Approved by'}{' '}
                    {entry.reviewerName ?? entry.reviewerEmail}
                  </span>
                  {entry.reviewerName && entry.reviewerEmail && (
                    <span className="truncate">({entry.reviewerEmail})</span>
                  )}
                  <RoleBadge role={entry.reviewerRole} />
                </p>
              )}

              {entry.reviewNote && entry.reviewNote !== entry.note && (
                <p className="mt-1 text-[10px] text-ink/55 dark:text-zinc-400">
                  <span className="font-medium">Reviewer note:</span>{' '}
                  {entry.reviewNote}
                </p>
              )}

              {entry.rejectReason && (
                <p className="mt-1 text-[10px] text-red-600 dark:text-red-400">
                  Reason: {entry.rejectReason}
                </p>
              )}

              {isOwner && (hasPhoto || hasInfo) && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {hasPhoto && (
                    <button
                      type="button"
                      onClick={() =>
                        handleApply(entry.changeId, 'photo', 'Photo')
                      }
                      disabled={applying !== null}
                      className="inline-flex items-center gap-1 rounded-full border border-sky-300 bg-sky-50 px-2.5 py-1 text-[10px] font-medium text-sky-700 transition hover:bg-sky-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300 dark:hover:bg-sky-900/60"
                    >
                      {applying === `${entry.changeId}:photo` ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Camera className="h-3 w-3" />
                      )}
                      Apply photo
                    </button>
                  )}
                  {hasInfo && (
                    <button
                      type="button"
                      onClick={() =>
                        handleApply(entry.changeId, 'info', 'Info')
                      }
                      disabled={applying !== null}
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[10px] font-medium text-emerald-700 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300 dark:hover:bg-emerald-900/60"
                    >
                      {applying === `${entry.changeId}:info` ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Check className="h-3 w-3" />
                      )}
                      Apply info
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}

const inputClass =
  'w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-base sm:text-sm text-ink outline-none transition placeholder:text-ink/30 focus:border-sepia focus:ring-2 focus:ring-sepia/20 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-sepia';

function Field({
  label,
  children,
  required,
  previousValue,
}: {
  label: string;
  children: ReactNode;
  required?: boolean;
  previousValue?: string;
}) {
  const { t } = useLocale();
  return (
    <label className="block space-y-1">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
          {label}
          {required && <span className="ml-0.5 text-red-500">*</span>}
        </span>
        {previousValue !== undefined && (
          <span className="text-[10px] text-ink/45 dark:text-zinc-500">
            {t('drawer.previously')}: <span className="line-through decoration-red-400/80">{previousValue}</span>
          </span>
        )}
      </div>
      {children}
    </label>
  );
}
