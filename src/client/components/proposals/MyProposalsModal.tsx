import { useMemo, useState } from 'react';
import { CheckCircle2, Clock, Eye, Loader2, Trash2, X, XCircle } from 'lucide-react';
import type { Person, Proposal } from '../../lib/types';
import { cn, getPhotoUrl, initials } from '../../lib/utils';

type Filter = 'all' | Proposal['status'];

interface MyProposalsModalProps {
  open: boolean;
  onClose: () => void;
  proposals: Proposal[];
  persons: Person[];
  busyId?: string | null;
  onViewOnCanvas: (proposal: Proposal) => void;
  onDismiss: (proposalId: string) => void | Promise<void>;
}

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
];

function statusClasses(status: Proposal['status']): string {
  if (status === 'approved') {
    return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300';
  }
  if (status === 'rejected') {
    return 'bg-rose-50 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300';
  }
  if (status === 'pending') {
    return 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300';
  }
  return 'bg-ink/5 text-ink/50 dark:bg-zinc-700 dark:text-zinc-400';
}

function describeProposal(proposal: Proposal, persons: Person[]) {
  const changes = proposal.changes ?? [];
  const relChange = changes.find((change) => change.entity === 'relationship');
  const personChange = changes.find(
    (change) => change.entity === 'person' && change.action !== 'delete',
  );

  if (relChange && !personChange) {
    let payload: Record<string, unknown> = {};
    const rawPayload: unknown = relChange.payload;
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
    const fromId =
      typeof payload.fromPersonId === 'string' ? payload.fromPersonId : null;
    const toId =
      typeof payload.toPersonId === 'string' ? payload.toPersonId : null;
    const fromPerson = fromId ? persons.find((p) => p.id === fromId) : null;
    const toPerson = toId ? persons.find((p) => p.id === toId) : null;
    const relType =
      typeof payload.type === 'string' ? payload.type : 'parent';
    const typeLabel =
      relType === 'spouse'
        ? 'Spouse'
        : relType === 'sibling'
          ? 'Sibling'
          : relType === 'guardian'
            ? 'Guardian'
            : 'Parent';

    let name = 'Relationship';
    if (fromPerson && toPerson) {
      name = `${fromPerson.name} & ${toPerson.name}`;
    } else if (fromPerson || toPerson) {
      name = (fromPerson || toPerson)!.name;
    }

    const action =
      relChange.action === 'delete'
        ? `Proposed removal (${typeLabel.toLowerCase()})`
        : `Proposed ${typeLabel.toLowerCase()} connection`;

    const photoKey = fromPerson?.photoKey ?? toPerson?.photoKey ?? null;

    return { name, photoKey, action };
  }

  const change = personChange ?? changes[0];
  const payload = (change?.payload ?? {}) as Record<string, unknown>;
  const linked = change?.entityId
    ? persons.find((person) => person.id === change.entityId) ?? null
    : null;

  const name =
    (typeof payload.name === 'string' && payload.name.trim().length > 0
      ? payload.name
      : null) ??
    linked?.name ??
    'Untitled relative';

  const photoKey =
    (typeof payload.photoKey === 'string' ? payload.photoKey : null) ??
    linked?.photoKey ??
    null;

  const action =
    change?.action === 'create'
      ? 'New relative'
      : change?.action === 'delete'
        ? 'Deletion'
        : change?.entity === 'relationship'
          ? 'Relationship'
          : 'Relative edit';

  return { name, photoKey, action };
}

export function MyProposalsModal({
  open,
  onClose,
  proposals,
  persons,
  busyId = null,
  onViewOnCanvas,
  onDismiss,
}: MyProposalsModalProps) {
  const [filter, setFilter] = useState<Filter>('all');

  const counts = useMemo(() => {
    return {
      all: proposals.length,
      pending: proposals.filter((p) => p.status === 'pending').length,
      approved: proposals.filter((p) => p.status === 'approved').length,
      rejected: proposals.filter((p) => p.status === 'rejected').length,
      withdrawn: proposals.filter((p) => p.status === 'withdrawn').length,
    };
  }, [proposals]);

  const visible = useMemo(
    () =>
      filter === 'all'
        ? proposals
        : proposals.filter((proposal) => proposal.status === filter),
    [filter, proposals],
  );

  if (!open) return null;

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
        aria-label="My proposals"
        className="relative flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-ink/10 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
      >
        <header className="flex items-center justify-between gap-3 border-b border-ink/10 px-5 py-4 dark:border-zinc-800">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink/5 text-ink/70 dark:bg-zinc-800 dark:text-zinc-300">
              <Clock className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold text-ink dark:text-zinc-100">
                My proposals
              </h2>
              <p className="text-[11px] text-ink/50 dark:text-zinc-400">
                {proposals.length === 0
                  ? 'Nothing submitted yet'
                  : `${proposals.length} submitted ${proposals.length === 1 ? 'proposal' : 'proposals'}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-ink/50 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            aria-label="Close my proposals"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="flex gap-1 border-b border-ink/10 px-4 py-2 dark:border-zinc-800">
          {FILTERS.map((option) => {
            const count =
              option.value === 'all'
                ? counts.all
                : counts[option.value as keyof typeof counts];
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setFilter(option.value)}
                   className={cn(
                     'inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium transition min-h-[38px] touch-manipulation',
                  filter === option.value
                    ? 'bg-ink text-parchment dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-ink/60 hover:bg-ink/5 hover:text-ink dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100',
                )}
              >
                {option.label}
                {count > 0 && (
                  <span className="text-[10px] opacity-70">{count}</span>
                )}
              </button>
            );
          })}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {visible.length === 0 ? (
            <p className="py-8 text-center text-xs text-ink/50 dark:text-zinc-400">
              No proposals in this filter.
            </p>
          ) : (
            <ul className="space-y-3">
              {visible.map((proposal) => {
                const { name, photoKey, action } = describeProposal(
                  proposal,
                  persons,
                );
                const image = getPhotoUrl(photoKey);
                const note = proposal.reviewNote ?? proposal.rejectReason;
                return (
                  <li
                    key={proposal.id}
                    className="rounded-2xl border border-ink/10 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950/40"
                  >
                    <div className="flex items-start gap-3">
                      <div className="h-14 w-11 shrink-0 overflow-hidden rounded-lg border border-ink/10 bg-gradient-to-br from-[#e7ddca] to-[#c4b395] dark:border-zinc-700 dark:from-zinc-800 dark:to-zinc-700">
                        {image ? (
                          <img
                            src={image}
                            alt={name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center font-display text-sm text-ink/40 dark:text-zinc-500">
                            {initials(name)}
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-ink dark:text-zinc-100">
                              {name}
                            </p>
                            <p className="text-[11px] text-ink/50 dark:text-zinc-400">
                              {action} ·{' '}
                              {new Date(proposal.createdAt).toLocaleString(
                                undefined,
                                {
                                  month: 'short',
                                  day: 'numeric',
                                  year: 'numeric',
                                  hour: 'numeric',
                                  minute: '2-digit',
                                },
                              )}
                            </p>
                          </div>
                          <span
                            className={cn(
                              'shrink-0 rounded-full px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wide',
                              statusClasses(proposal.status),
                            )}
                          >
                            {proposal.status}
                          </span>
                        </div>

                        {proposal.status === 'rejected' && note && (
                          <div className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] text-rose-700 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                            <span className="font-semibold">Reviewer note: </span>
                            {note}
                            {proposal.reviewerName && (
                              <span className="block text-[10px] text-rose-600/70 dark:text-rose-300/70">
                                — {proposal.reviewerName}
                              </span>
                            )}
                          </div>
                        )}

                        {proposal.status === 'approved' && note && (
                          <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
                            <span className="font-semibold">Reviewer note: </span>
                            {note}
                            {proposal.reviewerName && (
                              <span className="block text-[10px] text-emerald-600/70 dark:text-emerald-300/70">
                                — {proposal.reviewerName}
                              </span>
                            )}
                          </div>
                        )}

                        <div className="mt-2 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onViewOnCanvas(proposal)}
                            className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white px-3 py-1.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 min-h-[36px] touch-manipulation"
                          >
                            <Eye className="h-3 w-3" />
                            View on canvas
                          </button>
                          {proposal.status === 'rejected' && (
                            <button
                              type="button"
                              onClick={() => onDismiss(proposal.id)}
                              disabled={busyId === proposal.id}
                              className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 transition hover:bg-rose-100 disabled:opacity-60 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-950/70 min-h-[36px] touch-manipulation"
                            >
                              {busyId === proposal.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Trash2 className="h-3 w-3" />
                              )}
                              Dismiss
                            </button>
                          )}
                          {proposal.status === 'approved' && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                              <CheckCircle2 className="h-3 w-3" /> Applied
                            </span>
                          )}
                          {proposal.status === 'rejected' && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-rose-600 dark:text-rose-400">
                              <XCircle className="h-3 w-3" /> Rejected
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
