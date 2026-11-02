import { useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Link2,
  Loader2,
  RotateCcw,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  Person,
  Proposal,
  Relationship,
  RelationshipType,
} from '../../lib/types';
import { cn, getPhotoUrl, initials, lifeSpan } from '../../lib/utils';
import { useLocale } from '../../hooks/useLocale';

interface RelationshipProposalModalProps {
  open: boolean;
  onClose: () => void;
  proposal: Proposal | null;
  persons: Person[];
  relationships?: Relationship[];
  canApprove?: boolean;
  onApprove?: (proposalId: string, note?: string) => Promise<void>;
  onReject?: (proposalId: string, reason?: string) => Promise<void>;
  onDismiss?: (proposalId: string) => Promise<void>;
  onResubmit?: (
    proposal: Proposal,
    newType: RelationshipType,
    note?: string,
  ) => Promise<void>;
  busyId?: string | null;
  onSelectPerson?: (person: Person) => void;
}

export function RelationshipProposalModal({
  open,
  onClose,
  proposal,
  persons,
  relationships = [],
  canApprove = false,
  onApprove,
  onReject,
  onDismiss,
  onResubmit,
  busyId = null,
  onSelectPerson,
}: RelationshipProposalModalProps) {
  const { t } = useLocale();
  const [reviewNote, setReviewNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [editingType, setEditingType] = useState<RelationshipType | null>(null);

  if (!open || !proposal) return null;

  const change =
    proposal.changes?.find((c) => c.entity === 'relationship') ??
    proposal.changes?.[0];
  let payload: Record<string, unknown> = {};
  const rawPayload: unknown = change?.payload;
  if (typeof rawPayload === 'string') {
    try {
      const parsed = JSON.parse(rawPayload);
      if (parsed && typeof parsed === 'object') {
        payload = parsed as Record<string, unknown>;
      }
    } catch {
      payload = {};
    }
  } else if (rawPayload && typeof rawPayload === 'object') {
    payload = rawPayload as Record<string, unknown>;
  }
  const action = change?.action ?? 'create';

  const entityRelationship = change?.entityId
    ? relationships.find((relationship) => relationship.id === change.entityId) ?? null
    : null;

  const fromPersonId =
    typeof payload.fromPersonId === 'string'
      ? payload.fromPersonId
      : entityRelationship?.fromPersonId ?? null;
  const toPersonId =
    typeof payload.toPersonId === 'string'
      ? payload.toPersonId
      : entityRelationship?.toPersonId ?? null;

  const fromPerson = fromPersonId
    ? persons.find((p) => p.id === fromPersonId) ?? null
    : null;
  const toPerson = toPersonId
    ? persons.find((p) => p.id === toPersonId) ?? null
    : null;

  const currentType = (typeof payload.type === 'string'
    ? payload.type
    : 'parent') as RelationshipType;
  const selectedType = editingType ?? currentType;

  const isRejected = proposal.status === 'rejected';
  const isApproved = proposal.status === 'approved';
  const isPending = proposal.status === 'pending';
  const isDeletion = action === 'delete';

  const typeLabel =
    selectedType === 'spouse'
      ? t('relations.spouse')
      : selectedType === 'sibling'
        ? t('relations.sibling')
        : selectedType === 'guardian'
          ? t('relations.guardian')
          : t('relations.parent');

  const handleApprove = async () => {
    if (!onApprove) return;
    setSubmitting(true);
    try {
      await onApprove(proposal.id, reviewNote.trim() || undefined);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleReject = async () => {
    if (!onReject) return;
    setSubmitting(true);
    try {
      await onReject(proposal.id, reviewNote.trim() || undefined);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDismiss = async () => {
    if (!onDismiss) return;
    setSubmitting(true);
    try {
      await onDismiss(proposal.id);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const handleResubmit = async () => {
    if (!onResubmit) return;
    setSubmitting(true);
    try {
      await onResubmit(
        proposal,
        selectedType,
        reviewNote.trim() || undefined,
      );
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  const renderPersonCard = (person: Person | null, fallbackId: string | null) => {
    if (!person) {
      return (
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-ink/15 bg-parchment/40 p-4 text-center dark:border-zinc-800 dark:bg-zinc-950/30">
          <p className="text-xs text-ink/50 dark:text-zinc-400">
            {fallbackId ? 'Relative not loaded' : 'Unknown relative'}
          </p>
        </div>
      );
    }

    const image = getPhotoUrl(person.photoKey);

    return (
      <div
        onClick={() => onSelectPerson?.(person)}
        className="flex flex-1 cursor-pointer flex-col items-center rounded-2xl border border-ink/10 bg-white p-3 text-center shadow-sm transition hover:border-sepia/60 hover:shadow-md dark:border-zinc-800 dark:bg-zinc-950/60"
      >
        <div className="relative mb-2 aspect-[3/4] w-20 overflow-hidden rounded-xl border border-ink/10 bg-gradient-to-br from-[#e7ddca] via-[#d9cbb4] to-[#c4b395] dark:border-zinc-700 dark:from-zinc-800 dark:to-zinc-700">
          {image ? (
            <img
              src={image}
              alt={person.name}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center font-display text-xl text-ink/40 dark:text-zinc-500">
              {initials(person.name)}
            </div>
          )}
        </div>
        <p className="truncate text-sm font-semibold text-ink dark:text-zinc-100">
          {person.name}
        </p>
        <p className="mt-0.5 text-[11px] text-ink/50 dark:text-zinc-400">
          {lifeSpan(person)}
        </p>
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-ink/30 backdrop-blur-[2px] dark:bg-black/60"
        onClick={onClose}
        aria-hidden
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Relationship proposal"
        className="relative flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-ink/10 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
      >
        <header className="flex items-center justify-between gap-3 border-b border-ink/10 px-5 py-4 dark:border-zinc-800">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={cn(
                'flex h-9 w-9 shrink-0 items-center justify-center rounded-xl',
                isRejected
                  ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/50 dark:text-rose-400'
                  : isDeletion
                    ? 'bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400'
                    : 'bg-sky-50 text-sky-600 dark:bg-sky-950/50 dark:text-sky-400',
              )}
            >
              <Link2 className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base font-semibold text-ink dark:text-zinc-100">
                {isDeletion
                  ? 'Proposed Relationship Removal'
                  : 'Relationship Proposal'}
              </h2>
              <p className="text-[11px] text-ink/50 dark:text-zinc-400">
                {proposal.submitterName
                  ? `Submitted by ${proposal.submitterName}`
                  : 'Submitted by anonymous contributor'}{' '}
                ·{' '}
                {new Date(proposal.createdAt).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-ink/50 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {/* Status banner */}
          <div className="flex items-center justify-between rounded-xl border border-ink/10 bg-parchment/40 px-3.5 py-2 text-xs dark:border-zinc-800 dark:bg-zinc-950/30">
            <span className="text-[11px] font-medium text-ink/60 dark:text-zinc-400">
              Proposal Status
            </span>
            <span
              className={cn(
                'rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider',
                isApproved &&
                  'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
                isRejected &&
                  'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
                isPending &&
                  'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
              )}
            >
              {proposal.status}
            </span>
          </div>

          {/* Relatives comparison visual */}
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-ink/10 bg-parchment/30 p-3 dark:border-zinc-800/80 dark:bg-zinc-950/40">
            {renderPersonCard(fromPerson, fromPersonId)}

            <div className="flex flex-col items-center justify-center px-2">
              <span
                className={cn(
                  'rounded-full px-2.5 py-1 text-xs font-semibold shadow-sm',
                  isDeletion
                    ? 'border border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/80 dark:text-amber-200'
                    : isRejected
                      ? 'border border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-700/60 dark:bg-rose-950/80 dark:text-rose-200'
                      : 'border border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-700/60 dark:bg-sky-950/80 dark:text-sky-200',
                )}
              >
                {isDeletion ? 'Unlink' : typeLabel}
              </span>
              <ArrowRight className="mt-1 h-3.5 w-3.5 text-ink/40 dark:text-zinc-500" />
            </div>

            {renderPersonCard(toPerson, toPersonId)}
          </div>

          {/* Submitter note if provided */}
          {proposal.note && (
            <div className="rounded-xl border border-ink/10 bg-white p-3 text-xs dark:border-zinc-800 dark:bg-zinc-950/30">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-ink/40 dark:text-zinc-500">
                Note from Submitter
              </p>
              <p className="mt-1 text-ink/80 dark:text-zinc-300">
                {proposal.note}
              </p>
            </div>
          )}

          {/* Reviewer feedback if rejected or approved */}
          {isRejected && (proposal.reviewNote ?? proposal.rejectReason) && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
              <p className="font-semibold">Reviewer note</p>
              <p className="mt-0.5">{proposal.reviewNote ?? proposal.rejectReason}</p>
              {proposal.reviewedBy && (
                <p className="mt-1 text-[10px] text-rose-600/70 dark:text-rose-400/70">
                  Reviewed on{' '}
                  {proposal.reviewedAt
                    ? new Date(proposal.reviewedAt).toLocaleDateString()
                    : 'recently'}
                </p>
              )}
            </div>
          )}

          {isApproved && proposal.reviewNote && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
              <p className="font-semibold">Reviewer note</p>
              <p className="mt-0.5">{proposal.reviewNote}</p>
            </div>
          )}

          {/* Admin review note input */}
          {isPending && canApprove && (
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-ink/60 dark:text-zinc-400">
                Message to Submitter (Optional)
              </label>
              <textarea
                value={reviewNote}
                onChange={(e) => setReviewNote(e.target.value)}
                placeholder="Add context or explanation for your decision…"
                rows={2}
                className="w-full rounded-xl border border-ink/15 bg-white p-2.5 text-xs text-ink placeholder:text-ink/40 focus:border-sepia focus:outline-none focus:ring-1 focus:ring-sepia dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
              />
            </div>
          )}

          {/* Edit & Resubmit options for rejected proposals */}
          {isRejected && onResubmit && (
            <div className="space-y-2 rounded-xl border border-ink/10 bg-parchment/40 p-3 dark:border-zinc-800 dark:bg-zinc-950/40">
              <p className="text-xs font-semibold text-ink dark:text-zinc-100">
                Edit & Resubmit Relationship
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(['parent', 'spouse', 'sibling', 'guardian'] as const).map(
                  (typeOption) => (
                    <button
                      key={typeOption}
                      type="button"
                      onClick={() => setEditingType(typeOption)}
                      className={cn(
                        'rounded-full px-3 py-1 text-xs font-medium transition',
                        selectedType === typeOption
                          ? 'bg-sepia text-white dark:bg-sepia dark:text-zinc-950'
                          : 'border border-ink/15 bg-white text-ink/70 hover:bg-ink/5 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
                      )}
                    >
                      {typeOption}
                    </button>
                  ),
                )}
              </div>
            </div>
          )}
        </div>

        <footer className="flex items-center justify-between gap-2 border-t border-ink/10 bg-parchment/30 px-5 py-3.5 dark:border-zinc-800 dark:bg-zinc-950/60">
          {isPending && canApprove ? (
            <div className="flex w-full items-center justify-end gap-2">
              <button
                type="button"
                onClick={handleReject}
                disabled={submitting || busyId === proposal.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-4 py-2 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/60 dark:bg-rose-950/50 dark:text-rose-300"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <XCircle className="h-3.5 w-3.5" />
                )}
                Reject
              </button>
              <button
                type="button"
                onClick={handleApprove}
                disabled={submitting || busyId === proposal.id}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:opacity-50"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                Approve
              </button>
            </div>
          ) : isRejected ? (
            <div className="flex w-full items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleDismiss}
                disabled={submitting || busyId === proposal.id}
                className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3.5 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-50 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300"
              >
                {submitting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                Dismiss
              </button>
              {onResubmit && (
                <button
                  type="button"
                  onClick={handleResubmit}
                  disabled={submitting || busyId === proposal.id}
                  className="inline-flex items-center gap-1.5 rounded-full bg-sepia px-4 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-sepia/90 disabled:opacity-50 dark:text-zinc-950"
                >
                  {submitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RotateCcw className="h-3.5 w-3.5" />
                  )}
                  Resubmit
                </button>
              )}
            </div>
          ) : (
            <div className="flex w-full items-center justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded-full border border-ink/15 px-4 py-1.5 text-xs font-medium text-ink/70 hover:bg-ink/5 dark:border-zinc-700 dark:text-zinc-300"
              >
                Close
              </button>
            </div>
          )}
        </footer>
      </div>
    </div>
  );
}
