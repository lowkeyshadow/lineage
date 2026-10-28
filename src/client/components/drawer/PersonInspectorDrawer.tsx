import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Camera,
  Check,
  Clock,
  Loader2,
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
  RelationKind,
  User,
} from '../../lib/types';
import { cn, getPhotoUrl, initials, lifeSpan } from '../../lib/utils';
import { PhotoCropModal } from '../modals/PhotoCropModal';
import { TurnstileWidget } from '../ui/TurnstileWidget';

interface PersonInspectorDrawerProps {
  open: boolean;
  onClose: () => void;
  person: Person | null;
  isDraft: boolean;
  draftRelation: RelationKind | null;
  anchorPerson: Person | null;
  canEdit: boolean;
  user: User | null;
  lineageId: string | null;
  turnstileSiteKey: string | null;
  proposal?: Proposal | null;
  isAdminOrOwner?: boolean;
  onApproveProposal?: (proposalId: string) => Promise<void>;
  onRejectProposal?: (proposalId: string) => Promise<void>;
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
}

const GENDERS: Array<{ value: PersonDraft['gender']; label: string }> = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
  { value: 'unknown', label: 'Unknown' },
];

const emptyDraft: PersonDraft = {
  name: '',
  maidenName: '',
  gender: 'unknown',
  birthDate: '',
  deathDate: '',
  birthPlace: '',
  deathPlace: '',
  bio: '',
  photoKey: null,
};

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
  user,
  lineageId,
  turnstileSiteKey,
  proposal = null,
  isAdminOrOwner = false,
  onApproveProposal,
  onRejectProposal,
  onSavePerson,
  onSaveEdits,
  onDeletePerson,
  onDiscardDraft,
}: PersonInspectorDrawerProps) {
  const [draft, setDraft] = useState<PersonDraft>(emptyDraft);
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
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<PersonHistoryEntry[] | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    if (!isDraft && person) {
      setDraft({
        name: person.name,
        maidenName: person.maidenName ?? '',
        gender: person.gender,
        birthDate: person.birthDate ?? '',
        deathDate: person.deathDate ?? '',
        birthPlace: person.birthPlace ?? '',
        deathPlace: person.deathPlace ?? '',
        bio: person.bio ?? '',
        photoKey: person.photoKey,
        positionX: person.positionX,
        positionY: person.positionY,
      });
      setPhotoPreview(getPhotoUrl(person.photoKey));
    } else {
      setDraft({
        ...emptyDraft,
        gender: person?.gender ?? 'unknown',
      });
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
    setHistoryOpen(false);
    setHistory(null);
    setHistoryError(null);
    setHistoryLoading(false);
  }, [open, person?.id, isDraft]);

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
      maidenName: draft.maidenName.trim(),
      birthDate: draft.birthDate.trim(),
      deathDate: draft.deathDate.trim(),
      birthPlace: draft.birthPlace.trim(),
      deathPlace: draft.deathPlace.trim(),
      bio: draft.bio.trim(),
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
    try {
      if (action === 'approve') {
        await onApproveProposal?.(proposal.id);
      } else {
        await onRejectProposal?.(proposal.id);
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

  if (!open) return null;
  if (!isDraft && !person) return null;

  const related = relationLabel(draftRelation, anchorPerson, draft.gender);
  const title = isDraft
    ? canEdit
      ? 'Add a person'
      : 'Propose a person'
    : person?.name ?? 'Person';
  const description = isDraft
    ? anchorPerson
      ? `Connected to ${anchorPerson.name}${related ? ` as ${related}` : ''}.`
      : 'Start this lineage with its first person.'
    : person
      ? lifeSpan(person)
      : '';
  const primaryLabel = canEdit
    ? isDraft
      ? 'Save person'
      : 'Save changes'
    : 'Submit proposal';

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
        className="fixed inset-y-0 right-0 z-40 flex w-full flex-col border-l border-ink/10 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900 sm:w-[420px]"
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
                    person?.isProposedNew
                      ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                      : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
                  )}
                >
                  {person?.isProposedNew ? 'Proposed relative' : 'Proposed edit'}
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
                History
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 text-ink/50 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              aria-label="Close person inspector"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {isAdminOrOwner && historyOpen && person && (
            <HistoryTimeline
              entries={history}
              loading={historyLoading}
              error={historyError}
            />
          )}

          {proposal && person ? (
            <ProposalReviewSection
              proposal={proposal}
              person={person}
              error={proposalError}
            />
          ) : (
            <>
          {!canEdit && (
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {isDraft
                  ? 'You are proposing this addition. A lineage admin will review it before it appears in the shared tree.'
                  : 'Your edits become a proposal. A lineage admin will review it before the change is applied.'}
              </span>
            </div>
          )}

          <div className="space-y-3">
            <div className="relative mx-auto aspect-[3/4] w-full max-w-[180px] overflow-hidden rounded-2xl border border-ink/10 bg-gradient-to-br from-[#e7ddca] to-[#c4b395] shadow-inner dark:border-zinc-700 dark:from-zinc-800 dark:to-zinc-700">
              {photoPreview ? (
                <img
                  src={photoPreview}
                  alt="Portrait preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center font-display text-3xl text-ink/35 dark:text-zinc-500">
                  {draft.name ? initials(draft.name) : <Camera className="h-7 w-7" />}
                </div>
              )}
              {uploading && (
                <div className="absolute inset-0 flex items-center justify-center bg-ink/40 text-parchment">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(event) => pickFile(event.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="mx-auto flex items-center justify-center gap-1.5 rounded-full border border-ink/15 bg-white px-3 py-2 text-xs font-medium text-ink transition hover:bg-white/70 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
            >
              <Camera className="h-3.5 w-3.5" />
              {photoPreview ? 'Change photo' : 'Upload photo'}
            </button>
            <p className="text-center text-[10px] leading-4 text-ink/45 dark:text-zinc-500">
              3:4 portrait crop
            </p>
          </div>

          <div className="space-y-3">
            <Field label="Full name" required>
              <input
                value={draft.name}
                onChange={(event) => setField('name', event.target.value)}
                placeholder="e.g. Margaret Clarke"
                autoFocus
                className={inputClass}
              />
            </Field>

            <Field label="Maiden / former name">
              <input
                value={draft.maidenName}
                onChange={(event) => setField('maidenName', event.target.value)}
                className={inputClass}
              />
            </Field>

            <Field label="Gender">
              <div className="flex flex-wrap gap-1.5">
                {GENDERS.map((option) => (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setField('gender', option.value)}
                    className={cn(
                      'rounded-full border px-3 py-1.5 text-xs font-medium transition',
                      draft.gender === option.value
                        ? 'border-sepia bg-sepia text-parchment'
                        : 'border-ink/15 bg-white text-ink/70 hover:border-sepia/50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:border-sepia/60',
                    )}
                  >
                    {option.label}
                  </button>
                ))}
              </div>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Birth date">
                <input
                  value={draft.birthDate}
                  onChange={(event) => setField('birthDate', event.target.value)}
                  placeholder="1958"
                  className={inputClass}
                />
              </Field>
              <Field label="Death date">
                <input
                  value={draft.deathDate}
                  onChange={(event) => setField('deathDate', event.target.value)}
                  placeholder="Optional"
                  className={inputClass}
                />
              </Field>
            </div>

            <Field label="Birth place">
              <input
                value={draft.birthPlace}
                onChange={(event) => setField('birthPlace', event.target.value)}
                className={inputClass}
              />
            </Field>

            <Field label="Death place">
              <input
                value={draft.deathPlace}
                onChange={(event) => setField('deathPlace', event.target.value)}
                className={inputClass}
              />
            </Field>

            <Field label="Biography">
              <textarea
                value={draft.bio}
                onChange={(event) => setField('bio', event.target.value)}
                rows={4}
                placeholder="A short life story, occupation, or note…"
                className={cn(inputClass, 'resize-none')}
              />
            </Field>

            <TurnstileWidget siteKey={turnstileSiteKey} onToken={handleToken} />

            {!canEdit && user && (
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

        <footer className="flex items-center gap-2 border-t border-ink/10 px-5 py-4 dark:border-zinc-800">
          {proposal ? (
            <>
              <button
                type="button"
                onClick={() => actOnProposal('reject')}
                disabled={Boolean(proposalBusy)}
                className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 transition hover:bg-red-100 disabled:opacity-60 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
              >
                {proposalBusy === 'reject' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <X className="h-3.5 w-3.5" />
                )}
                Reject
              </button>
              <div className="ml-auto flex items-center gap-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={Boolean(proposalBusy)}
                  className="rounded-full border border-ink/15 bg-white px-4 py-2 text-xs font-medium text-ink transition hover:bg-white/70 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => actOnProposal('approve')}
                  disabled={Boolean(proposalBusy)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-4 py-2 text-xs font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60"
                >
                  {proposalBusy === 'approve' ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                  Approve
                </button>
              </div>
            </>
          ) : (
            <>
          {isDraft && onDiscardDraft && (
            <button
              type="button"
              onClick={() => {
                onDiscardDraft();
                onClose();
              }}
              disabled={submitting}
              className="rounded-full px-3 py-2 text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-60 dark:text-red-400 dark:hover:bg-red-950/40"
            >
              Discard
            </button>
          )}
          {!isDraft && canEdit && person && onDeletePerson && (
            <button
              type="button"
              onClick={handleDelete}
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-xs font-medium text-red-600 transition hover:bg-red-50 disabled:opacity-60 dark:text-red-400 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" /> Delete
            </button>
          )}
          <div className="ml-auto flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-full border border-ink/15 bg-white px-4 py-2 text-xs font-medium text-ink transition hover:bg-white/70 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={submit}
              disabled={
                submitting ||
                uploading ||
                (Boolean(turnstileSiteKey) && !turnstileToken)
              }
              className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-semibold text-parchment transition hover:bg-ink/90 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              {(submitting || uploading) && (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              )}
              {primaryLabel}
            </button>
          </div>
            </>
          )}
        </footer>
      </aside>

      <PhotoCropModal
        open={cropOpen}
        imageSrc={cropSrc}
        onClose={() => setCropOpen(false)}
        onSave={handleCropSave}
      />
    </>
  );
}

const FIELD_LABELS: Record<string, string> = {
  name: 'Name',
  maidenName: 'Maiden name',
  gender: 'Gender',
  birthDate: 'Birth date',
  deathDate: 'Death date',
  birthPlace: 'Birth place',
  deathPlace: 'Death place',
  bio: 'Biography',
  photoKey: 'Portrait',
};

function valueText(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string') return value;
  return String(value);
}

function normalizeValue(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }
  return String(value);
}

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
      <div className="aspect-[3/4] w-full overflow-hidden rounded-lg border border-ink/10 bg-gradient-to-br from-[#e7ddca] to-[#c4b395] dark:border-zinc-700 dark:from-zinc-800 dark:to-zinc-700">
        {src ? (
          <img src={src} alt={name} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center font-display text-lg text-ink/35 dark:text-zinc-500">
            {initials(name)}
          </div>
        )}
      </div>
    </div>
  );
}

function PersonChangeDiff({
  change,
  person,
}: {
  change: ProposalChange;
  person: Person;
}) {
  const payload = change.payload ?? {};
  const isCreate = change.action === 'create';
  const currentPhoto = getPhotoUrl(person.photoKey);
  const proposedPhotoKey =
    typeof payload.photoKey === 'string' && payload.photoKey.trim().length > 0
      ? payload.photoKey.trim()
      : null;
  const proposedPhoto = getPhotoUrl(proposedPhotoKey);
  const photoChanged = Boolean(
    proposedPhotoKey && currentPhoto !== proposedPhoto,
  );

  const keys = Object.keys(payload).filter(
    (key) =>
      key !== 'relation' &&
      key !== 'positionX' &&
      key !== 'positionY' &&
      key !== 'photoKey',
  );
  const changedKeys = keys.filter((key) => {
    if (isCreate) return true;
    const before = normalizeValue(
      (person as unknown as Record<string, unknown>)[key],
    );
    const after = normalizeValue(payload[key]);
    return before !== after;
  });

  return (
    <div className="space-y-2 rounded-xl border border-ink/10 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-800/60">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-ink dark:text-zinc-100">
          {isCreate ? 'New person' : person.name}
        </p>
        <span className="rounded-full bg-ink/5 px-2 py-0.5 text-[9px] font-medium uppercase tracking-wide text-ink/50 dark:bg-zinc-700 dark:text-zinc-400">
          {change.action}
        </span>
      </div>

      {(isCreate ? Boolean(proposedPhoto) : photoChanged) && (
        <div className={isCreate ? '' : 'grid grid-cols-2 gap-2'}>
          {!isCreate && (
            <PhotoThumb
              src={currentPhoto}
              label="Current photo"
              name={person.name}
            />
          )}
          <PhotoThumb
            src={proposedPhoto}
            label="Proposed photo"
            name={
              typeof payload.name === 'string' ? payload.name : person.name
            }
          />
        </div>
      )}

      <dl className="space-y-1.5">
        {changedKeys.map((key) => {
          const before = (person as unknown as Record<string, unknown>)[key];
          const after = payload[key];
          return (
            <div
              key={key}
              className="grid grid-cols-[72px_1fr] gap-2 border-t border-ink/5 pt-1.5 text-[11px] dark:border-zinc-700/60"
            >
              <dt className="text-ink/40 dark:text-zinc-500">
                {FIELD_LABELS[key] ?? key}
              </dt>
              <dd className="space-y-0.5">
                {!isCreate && (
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
        {changedKeys.length === 0 && !photoChanged && (
          <p className="text-[11px] italic text-ink/45 dark:text-zinc-500">
            No field values changed.
          </p>
        )}
      </dl>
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

function ProposalReviewSection({
  proposal,
  person,
  error,
}: {
  proposal: Proposal;
  person: Person;
  error: string | null;
}) {
  const changes = (proposal.changes ?? []).filter(
    (change) =>
      change.entity === 'person' &&
      (change.action === 'create' || change.entityId === person.id),
  );
  const author =
    proposal.submitterName ??
    proposal.submitterEmail ??
    'Anonymous contributor';
  const submitted = new Date(proposal.createdAt).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-ink/10 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-800/60">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-ink dark:text-zinc-100">
              {author}
            </p>
            <p className="text-[10px] text-ink/45 dark:text-zinc-500">
              {submitted}
            </p>
            {proposal.submitterName && proposal.submitterEmail && (
              <p className="truncate text-[10px] text-ink/45 dark:text-zinc-500">
                {proposal.submitterEmail}
              </p>
            )}
          </div>
          <StatusBadge status={proposal.status} />
        </div>
        {proposal.note && (
          <p className="mt-2 rounded-lg bg-parchment/70 px-2.5 py-2 text-[11px] italic text-ink/60 dark:bg-zinc-900/50 dark:text-zinc-300">
            “{proposal.note}”
          </p>
        )}
      </div>

      {changes.map((change, index) => (
        <PersonChangeDiff
          key={change.id ?? `${proposal.id}-${index}`}
          change={change}
          person={person}
        />
      ))}

      {changes.length === 0 && (
        <p className="rounded-lg bg-white/60 px-3 py-2 text-[11px] text-ink/45 dark:bg-zinc-800/60 dark:text-zinc-500">
          No person changes attached to this proposal.
        </p>
      )}

      {error && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </p>
      )}
    </div>
  );
}

function HistoryTimeline({
  entries,
  loading,
  error,
}: {
  entries: PersonHistoryEntry[] | null;
  loading: boolean;
  error: string | null;
}) {
  const rows = entries ?? [];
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
          const fields = entry.payload
            ? Object.entries(entry.payload).filter(
                ([key]) =>
                  key !== 'relation' &&
                  key !== 'positionX' &&
                  key !== 'positionY',
              )
            : [];

          return (
            <article
              key={entry.changeId}
              className="rounded-lg border border-ink/10 bg-parchment/50 p-2.5 dark:border-zinc-700 dark:bg-zinc-900/40"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-semibold text-ink dark:text-zinc-100">
                    {author}
                  </p>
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
                  {entry.submitterName && entry.submitterEmail && (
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

              {fields.length > 0 && (
                <dl className="mt-1 space-y-1">
                  {fields.map(([key, value]) => (
                    <div
                      key={key}
                      className="grid grid-cols-[72px_1fr] gap-1.5 text-[10px]"
                    >
                      <dt className="text-ink/40 dark:text-zinc-500">
                        {FIELD_LABELS[key] ?? key}
                      </dt>
                      <dd className="font-medium text-emerald-700 dark:text-emerald-400">
                        {valueText(value)}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}

              {entry.rejectReason && (
                <p className="mt-1 text-[10px] text-red-600 dark:text-red-400">
                  Reason: {entry.rejectReason}
                </p>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}

const inputClass =
  'w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm text-ink outline-none transition placeholder:text-ink/30 focus:border-sepia focus:ring-2 focus:ring-sepia/20 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-sepia';

function Field({
  label,
  children,
  required,
}: {
  label: string;
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
        {label}
        {required && <span className="ml-0.5 text-red-500">*</span>}
      </span>
      {children}
    </label>
  );
}
