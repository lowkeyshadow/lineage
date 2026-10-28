import { useState } from 'react';
import { Loader2, RotateCcw, Trash2, Trash, X, Info } from 'lucide-react';
import type { BinnedPerson, Person } from '../../lib/types';
import { getPhotoUrl, initials, lifeSpan, cn } from '../../lib/utils';

interface RecycleBinModalProps {
  open: boolean;
  onClose: () => void;
  items: BinnedPerson[];
  isCreator: boolean;
  busyId: string | null;
  emptying: boolean;
  onLoad: () => void;
  onRestore: (personId: string) => void;
  onPurge: (personId: string) => void;
  onEmpty: () => void;
}

export function RecycleBinModal({
  open,
  onClose,
  items,
  isCreator,
  busyId,
  emptying,
  onLoad,
  onRestore,
  onPurge,
  onEmpty,
}: RecycleBinModalProps) {
  const [confirmingEmpty, setConfirmingEmpty] = useState(false);
  const [purgeTarget, setPurgeTarget] = useState<string | null>(null);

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
        aria-label="Recycle bin"
        className="relative flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-ink/10 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-900"
      >
        <header className="flex items-center justify-between gap-3 border-b border-ink/10 px-5 py-4 dark:border-zinc-800">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-ink/5 text-ink/70 dark:bg-zinc-800 dark:text-zinc-300">
              <Trash2 className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold text-ink dark:text-zinc-100">
                Recycle bin
              </h2>
              <p className="text-[11px] text-ink/50 dark:text-zinc-400">
                {items.length === 0
                  ? 'Nothing here yet'
                  : `${items.length} removed ${items.length === 1 ? 'relative' : 'relatives'}`}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {isCreator && items.length > 0 &&
              (confirmingEmpty ? (
                <>
                  <button
                    type="button"
                    onClick={() => setConfirmingEmpty(false)}
                    className="rounded-full border border-ink/15 px-3 py-1.5 text-[11px] font-medium text-ink/70 transition hover:bg-ink/5 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmingEmpty(false);
                      onEmpty();
                    }}
                    disabled={emptying}
                    className="inline-flex items-center gap-1 rounded-full bg-red-600 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-red-700 disabled:opacity-60"
                  >
                    {emptying ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Trash className="h-3.5 w-3.5" />
                    )}
                    Confirm empty
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingEmpty(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3 py-1.5 text-[11px] font-semibold text-red-700 transition hover:bg-red-100 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300 dark:hover:bg-red-950/70"
                >
                  <Trash className="h-3.5 w-3.5" />
                  Empty bin
                </button>
              ))}
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-1.5 text-ink/50 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              aria-label="Close recycle bin"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </header>

        {!isCreator && items.length > 0 && (
          <div className="mx-5 mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              Only the lineage creator can permanently empty the bin.
            </span>
          </div>
        )}

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 py-4">
          {items.length === 0 && (
            <div className="py-10 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-ink/5 text-ink/35 dark:bg-zinc-800 dark:text-zinc-500">
                <Trash2 className="h-6 w-6" />
              </span>
              <p className="mt-3 text-sm font-medium text-ink dark:text-zinc-100">
                The bin is empty
              </p>
              <p className="mt-1 text-xs text-ink/50 dark:text-zinc-400">
                Removed relatives will appear here before permanent deletion.
              </p>
            </div>
          )}

          {items.map((item) => {
            const busy = busyId === item.id;
            const photo = getPhotoUrl(item.photoKey);
            const deleted = item.deletedAt
              ? new Date(item.deletedAt).toLocaleString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })
              : null;
            const deleter =
              item.deleterName ??
              item.deleterEmail ??
              (item.deletedBy ? 'Unknown user' : null);

            return (
              <article
                key={item.id}
                className="flex items-center gap-3 rounded-2xl border border-ink/10 bg-parchment/60 p-3 dark:border-zinc-800 dark:bg-zinc-950/40"
              >
                <div className="h-14 w-11 shrink-0 overflow-hidden rounded-lg bg-gradient-to-br from-[#e7ddca] to-[#c4b395] dark:from-zinc-800 dark:to-zinc-700">
                  {photo ? (
                    <img
                      src={photo}
                      alt={item.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center font-display text-sm text-ink/35 dark:text-zinc-500">
                      {initials(item.name)}
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-ink dark:text-zinc-100">
                    {item.name}
                  </p>
                  <p className="truncate text-[11px] text-ink/50 dark:text-zinc-400">
                    {lifeSpan(item as unknown as Person)}
                  </p>
                  <p className="mt-0.5 truncate text-[10px] text-red-600/80 dark:text-red-400/80">
                    {deleted && (
                      <>
                        Deleted on {deleted}
                      </>
                    )}
                    {deleted && deleter ? ' by ' : ''}
                    {deleter && (
                      <>
                        {deleter}
                        {item.deleterEmail ? ` (${item.deleterEmail})` : ''}
                      </>
                    )}
                  </p>
                </div>

                {purgeTarget === item.id ? (
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <span className="text-[10px] font-medium text-red-600 dark:text-red-400">
                      Permanently delete?
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPurgeTarget(null)}
                        className="rounded-full border border-ink/15 px-2 py-1 text-[10px] font-medium text-ink/60 transition hover:bg-ink/5 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                      >
                        No
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPurgeTarget(null);
                          onPurge(item.id);
                        }}
                        disabled={busy}
                        className="rounded-full bg-red-600 px-2 py-1 text-[10px] font-semibold text-white transition hover:bg-red-700 disabled:opacity-60"
                      >
                        Yes, delete
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex shrink-0 items-center gap-1.5">
                    {isCreator && (
                      <button
                        type="button"
                        onClick={() => setPurgeTarget(item.id)}
                        disabled={busy}
                        title="Permanently delete"
                        className="rounded-full p-1.5 text-red-600/70 transition hover:bg-red-50 hover:text-red-700 disabled:opacity-40 dark:text-red-400/70 dark:hover:bg-red-950/40"
                      >
                        {busy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRestore(item.id)}
                      disabled={busy}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-3 py-1.5 text-[11px] font-semibold text-white transition hover:bg-emerald-800 disabled:opacity-60',
                        busy && 'cursor-not-allowed',
                      )}
                    >
                      {busy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" />
                      )}
                      Restore
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>

        <footer className="border-t border-ink/10 px-5 py-3.5 dark:border-zinc-800">
          <button
            type="button"
            onClick={onLoad}
            className="w-full rounded-full border border-ink/15 bg-white px-4 py-2 text-xs font-medium text-ink transition hover:bg-white/70 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
          >
            Refresh bin contents
          </button>
        </footer>
      </div>
    </div>
  );
}
