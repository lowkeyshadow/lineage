import { useState } from 'react';
import {
  Check,
  GitPullRequestArrow,
  Image as ImageIcon,
  Loader2,
  UserPlus,
  X,
} from 'lucide-react';
import type { Person, Proposal, ProposalChange } from '../../lib/types';
import {
  cn,
  describeChange,
  getPhotoUrl,
  initials,
  lifeSpan,
} from '../../lib/utils';

interface ProposalDrawerProps {
  open: boolean;
  onClose: () => void;
  proposals: Proposal[];
  persons: Person[];
  onApprove: (proposalId: string) => Promise<void>;
  onReject: (proposalId: string) => Promise<void>;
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

function Photo({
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

function PersonDiff({
  change,
  personsById,
}: {
  change: ProposalChange;
  personsById: Map<string, Person>;
}) {
  const payload = change.payload ?? {};
  const existing = change.entityId ? personsById.get(change.entityId) : undefined;

  if (change.action === 'create') {
    const proposed = payload as Partial<Person>;
    const name = typeof proposed.name === 'string' ? proposed.name : 'New person';
    const photo = getPhotoUrl(
      typeof proposed.photoKey === 'string' ? proposed.photoKey : null,
    );
    return (
      <div className="rounded-xl border border-ink/10 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-800/60">
        <div className="flex items-start gap-3">
          <div className="w-16 shrink-0">
            <Photo src={photo} label="Proposed" name={name} />
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              <UserPlus className="h-3.5 w-3.5" /> New person
            </p>
            <p className="truncate font-display text-sm font-semibold text-ink dark:text-zinc-100">
              {name}
            </p>
            {proposed.maidenName && (
              <p className="text-[11px] italic text-ink/50 dark:text-zinc-400">née {proposed.maidenName}</p>
            )}
            <p className="text-[11px] text-ink/55 dark:text-zinc-400">
              {[proposed.birthDate, proposed.deathDate].filter(Boolean).join(' – ') ||
                'No dates supplied'}
            </p>
            {proposed.birthPlace && (
              <p className="text-[11px] text-ink/50 dark:text-zinc-500">{proposed.birthPlace}</p>
            )}
            {proposed.bio && (
              <p className="line-clamp-2 text-[11px] text-ink/55 dark:text-zinc-400">{proposed.bio}</p>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (change.action === 'delete') {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-3 dark:border-red-900/60 dark:bg-red-950/40">
        <p className="text-xs font-semibold text-red-700 dark:text-red-300">Remove person</p>
        <p className="mt-0.5 text-sm text-ink dark:text-zinc-100">{existing?.name ?? 'Unknown person'}</p>
        <p className="text-[11px] text-ink/50 dark:text-zinc-400">
          {existing ? lifeSpan(existing) : 'This person will be deleted.'}
        </p>
      </div>
    );
  }

  const normalizeVal = (val: unknown) => {
    if (val === undefined || val === null) return null;
    if (typeof val === 'string') {
      const trimmed = val.trim();
      return trimmed.length > 0 ? trimmed : null;
    }
    return String(val);
  };

  const proposedPhotoKey =
    typeof payload.photoKey === 'string' && payload.photoKey.trim().length > 0
      ? payload.photoKey.trim()
      : null;
  const oldPhoto = getPhotoUrl(existing?.photoKey ?? null);
  const newPhoto = getPhotoUrl(proposedPhotoKey);
  const photoChanged = Boolean(proposedPhotoKey && oldPhoto !== newPhoto);

  const changedKeys = Object.keys(payload).filter((key) => {
    if (key === 'relation' || key === 'positionX' || key === 'positionY') return false;
    if (key === 'photoKey') return photoChanged;
    const before = existing ? normalizeVal((existing as unknown as Record<string, unknown>)[key]) : null;
    const after = normalizeVal(payload[key]);
    return before !== after;
  });

  return (
    <div className="space-y-2 rounded-xl border border-ink/10 bg-white p-3 dark:border-zinc-700 dark:bg-zinc-800/60">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold text-ink dark:text-zinc-100">
          {existing?.name ?? 'Person edit'}
        </p>
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[9px] font-medium text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
          {changedKeys.length} proposed change{changedKeys.length === 1 ? '' : 's'}
        </span>
      </div>

      {photoChanged ? (
        <div className="grid grid-cols-2 gap-2">
          <Photo src={oldPhoto} label="Current photo" name={existing?.name ?? 'Person'} />
          <Photo src={newPhoto} label="Proposed photo" name={existing?.name ?? 'Person'} />
        </div>
      ) : (
        existing && (
          <div className="flex items-center gap-2">
            <div className="aspect-[3/4] w-12 overflow-hidden rounded-md bg-gradient-to-br from-[#e7ddca] to-[#c4b395] dark:from-zinc-700 dark:to-zinc-600">
              {oldPhoto ? (
                <img src={oldPhoto} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-ink/35 dark:text-zinc-500">
                  {initials(existing.name)}
                </div>
              )}
            </div>
            <p className="text-[11px] text-ink/55 dark:text-zinc-400">
              {lifeSpan(existing)}
              {existing.birthPlace ? ` · ${existing.birthPlace}` : ''}
            </p>
          </div>
        )
      )}

      <dl className="space-y-1.5">
        {changedKeys.map((key) => {
          if (key === 'photoKey') {
            return (
              <div
                key={key}
                className="grid grid-cols-[72px_1fr] gap-2 border-t border-ink/5 pt-1.5 text-[11px] dark:border-zinc-700/60"
              >
                <dt className="text-ink/40 dark:text-zinc-500">Portrait</dt>
                <dd className="space-y-0.5">
                  <span className="block text-ink/45 line-through decoration-red-300/70 dark:text-zinc-500 dark:decoration-red-400/50">
                    {oldPhoto ? 'Existing portrait' : 'No previous portrait'}
                  </span>
                  <span className="block font-medium text-emerald-700 dark:text-emerald-400">
                    New portrait photo proposed
                  </span>
                </dd>
              </div>
            );
          }
          const before = existing
            ? (existing as unknown as Record<string, unknown>)[key]
            : undefined;
          const after = payload[key];
          return (
            <div
              key={key}
              className="grid grid-cols-[72px_1fr] gap-2 border-t border-ink/5 pt-1.5 text-[11px] dark:border-zinc-700/60"
            >
              <dt className="text-ink/40 dark:text-zinc-500">{FIELD_LABELS[key] ?? key}</dt>
              <dd className="space-y-0.5">
                <span className="block text-ink/45 line-through decoration-red-300/70 dark:text-zinc-500 dark:decoration-red-400/50">
                  {valueText(before)}
                </span>
                <span className="block font-medium text-emerald-700 dark:text-emerald-400">
                  {valueText(after)}
                </span>
              </dd>
            </div>
          );
        })}
        {changedKeys.length === 0 && (
          <p className="text-[11px] italic text-ink/45 dark:text-zinc-500">
            No field values changed.
          </p>
        )}
      </dl>
    </div>
  );
}

function ChangeCard({
  change,
  personsById,
}: {
  change: ProposalChange;
  personsById: Map<string, Person>;
}) {
  if (change.entity === 'person') {
    return <PersonDiff change={change} personsById={personsById} />;
  }

  const summary = describeChange(change, personsById);
  const isDelete = change.action === 'delete';
  return (
    <div
      className={cn(
        'rounded-xl border p-3',
        isDelete
          ? 'border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/40'
          : 'border-ink/10 bg-white dark:border-zinc-700 dark:bg-zinc-800/60',
      )}
    >
      <p className="text-xs font-semibold text-ink dark:text-zinc-100">{summary.headline}</p>
      <p className="mt-0.5 text-[11px] text-ink/55 dark:text-zinc-400">{summary.detail}</p>
      <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-ink/5 px-2 py-0.5 text-[9px] uppercase tracking-wide text-ink/50 dark:bg-zinc-700 dark:text-zinc-400">
        <GitPullRequestArrow className="h-2.5 w-2.5" />
        relationship
      </span>
    </div>
  );
}

export function ProposalDrawer({
  open,
  onClose,
  proposals,
  persons,
  onApprove,
  onReject,
}: ProposalDrawerProps) {
  const [busy, setBusy] = useState<Record<string, 'approve' | 'reject'>>({});
  const [error, setError] = useState<string | null>(null);

  const personsById = new Map(persons.map((person) => [person.id, person]));
  const pending = proposals.filter((proposal) => proposal.status === 'pending');

  const act = async (proposalId: string, action: 'approve' | 'reject') => {
    setBusy((current) => ({ ...current, [proposalId]: action }));
    setError(null);
    try {
      if (action === 'approve') await onApprove(proposalId);
      else await onReject(proposalId);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : `Unable to ${action} proposal`,
      );
    } finally {
      setBusy((current) => {
        const next = { ...current };
        delete next[proposalId];
        return next;
      });
    }
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div
        className="absolute inset-0 bg-ink/30 backdrop-blur-[2px] dark:bg-black/50"
        onClick={onClose}
        aria-hidden
      />
      <aside className="relative z-10 flex h-full w-full max-w-lg flex-col border-l border-ink/10 bg-parchment shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
        <header className="flex items-start justify-between gap-3 border-b border-ink/10 px-5 py-4 dark:border-zinc-800">
          <div>
            <div className="flex items-center gap-2">
              <GitPullRequestArrow className="h-5 w-5 text-sepia" />
              <h2 className="font-display text-lg font-semibold text-ink dark:text-zinc-100">
                Pending proposals
              </h2>
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                {pending.length}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-ink/55 dark:text-zinc-400">
              Review proposed corrections before they change the shared tree.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-1.5 text-ink/50 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            aria-label="Close proposals"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4">
          {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </p>
          )}

          {pending.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink/15 bg-white/50 px-6 py-16 text-center dark:border-zinc-700 dark:bg-zinc-800/40">
              <Check className="h-8 w-8 text-emerald-600 dark:text-emerald-400" />
              <p className="mt-2 font-display text-base font-semibold text-ink dark:text-zinc-100">
                All caught up
              </p>
              <p className="mt-1 text-xs text-ink/50 dark:text-zinc-400">
                New proposed changes will appear here for review.
              </p>
            </div>
          ) : (
            pending.map((proposal) => {
              const action = busy[proposal.id];
              return (
                <article
                  key={proposal.id}
                  className="overflow-hidden rounded-2xl border border-ink/10 bg-parchment shadow-sm dark:border-zinc-700 dark:bg-zinc-950/40"
                >
                  <div className="flex items-center gap-2.5 border-b border-ink/5 px-4 py-3 dark:border-zinc-800">
                    <div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-sepia/15 text-[11px] font-semibold text-sepia dark:bg-sepia/25 dark:text-sepia/90">
                      {initials(proposal.submitterName ?? 'Anonymous')}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink dark:text-zinc-100">
                        {proposal.submitterName ??
                          proposal.submitterEmail ??
                          'Anonymous contributor'}
                      </p>
                      <p className="text-[10px] text-ink/45 dark:text-zinc-500">
                        {new Date(proposal.createdAt).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </p>
                    </div>
                    <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[9px] font-medium uppercase tracking-wide text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                      pending
                    </span>
                  </div>

                  <div className="space-y-2 px-3 py-3">
                    {proposal.note && (
                      <p className="rounded-lg bg-white/70 px-2.5 py-2 text-[11px] italic text-ink/60 dark:bg-zinc-800/60 dark:text-zinc-300">
                        “{proposal.note}”
                      </p>
                    )}
                    {(proposal.changes ?? []).map((change, index) => (
                      <ChangeCard
                        key={change.id ?? `${proposal.id}-${index}`}
                        change={change}
                        personsById={personsById}
                      />
                    ))}
                    {(proposal.changes ?? []).length === 0 && (
                      <p className="flex items-center gap-1.5 rounded-lg bg-white/60 px-2.5 py-2 text-[11px] text-ink/45 dark:bg-zinc-800/60 dark:text-zinc-500">
                        <ImageIcon className="h-3 w-3" />
                        No change details attached.
                      </p>
                    )}
                  </div>

                  <div className="flex items-center justify-end gap-2 border-t border-ink/5 bg-white/40 px-3 py-2.5 dark:border-zinc-800 dark:bg-zinc-950/40">
                    <button
                      type="button"
                      onClick={() => act(proposal.id, 'reject')}
                      disabled={Boolean(action)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 px-3 py-1.5 text-xs font-medium text-ink/70 transition hover:bg-white disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                    >
                      {action === 'reject' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <X className="h-3.5 w-3.5" />
                      )}
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => act(proposal.id, 'approve')}
                      disabled={Boolean(action)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white transition hover:bg-emerald-800 disabled:opacity-50"
                    >
                      {action === 'approve' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                      Approve
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
}
