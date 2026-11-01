import { useState } from 'react';
import {
  LayoutGrid,
  Loader2,
  LogIn,
  Plus,
  Share2,
  Trash2,
  Users,
} from 'lucide-react';
import type { Lineage, User, Visibility } from '../../lib/types';
import type { GuestHistoryEntry } from '../../lib/guestHistory';
import { useLocale } from '../../hooks/useLocale';
import { getPhotoUrl } from '../../lib/utils';

interface HomeDashboardProps {
  user: User | null;
  authChecking?: boolean;
  lineages: Lineage[];
  guestHistory: GuestHistoryEntry[];
  onStartLineage: () => void;
  onOpenLineage: (lineage: Lineage) => void;
  onRemoveFromHistory: (lineageId: string) => void;
  onSignIn: () => void;
}

const ROLE_LABELS: Record<NonNullable<Lineage['role']>, string> = {
  owner: 'Owner',
  admin: 'Admin',
  member: 'Member',
  shared: 'Shared',
};

function roleVariant(role: NonNullable<Lineage['role']>) {
  switch (role) {
    case 'owner':
      return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300';
    case 'admin':
      return 'border-indigo-200 bg-indigo-50 text-indigo-800 dark:border-indigo-900/60 dark:bg-indigo-950/40 dark:text-indigo-300';
    case 'member':
      return 'border-blue-200 bg-blue-50 text-blue-800 dark:border-blue-900/60 dark:bg-blue-950/40 dark:text-blue-300';
    case 'shared':
      return 'border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300';
  }
}

function visibilityLabel(visibility: Visibility) {
  switch (visibility) {
    case 'public':
      return 'Public';
    case 'unlisted':
      return 'Unlisted';
    case 'private':
      return 'Private';
  }
}

function visibilityVariant(visibility: Visibility) {
  switch (visibility) {
    case 'public':
      return 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300';
    case 'unlisted':
      return 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-300';
    case 'private':
      return 'border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300';
  }
}

function LineageCard({
  lineage,
  onOpen,
  onRemove,
  showRemove,
}: {
  lineage: Lineage;
  onOpen: () => void;
  onRemove: () => void;
  showRemove: boolean;
}) {
  const role = lineage.role ?? 'shared';
  const [coverFailed, setCoverFailed] = useState(false);
  const coverUrl = !coverFailed
    ? getPhotoUrl(lineage.coverImageKey) || `/api/lineages/${lineage.id}/cover.jpg`
    : null;

  return (
    <div className="group flex flex-col gap-3 rounded-2xl border border-ink/10 bg-white p-4 shadow-sm transition hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900/80 overflow-hidden">
      {coverUrl && (
        <div className="relative -mx-4 -mt-4 mb-1 h-32 overflow-hidden border-b border-ink/10 dark:border-zinc-800 bg-stone-100 dark:bg-zinc-800">
          <img
            src={coverUrl}
            alt={lineage.name}
            onError={() => setCoverFailed(true)}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent" />
        </div>
      )}
      <div className="flex-1">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-display text-lg font-semibold text-ink dark:text-zinc-100">
            {lineage.name}
          </h3>
          {lineage.coverImageKey && !coverUrl && (
            <Share2 className="h-4 w-4 shrink-0 text-ink/30 dark:text-zinc-500" />
          )}
        </div>
        {lineage.description ? (
          <p className="mt-1 line-clamp-2 text-sm text-ink/55 dark:text-zinc-400">
            {lineage.description}
          </p>
        ) : (
          <p className="mt-1 text-sm text-ink/30 italic dark:text-zinc-600">
            No description
          </p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-semibold ${roleVariant(role)}`}
        >
          {ROLE_LABELS[role]}
        </span>
        <span
          className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-medium ${visibilityVariant(lineage.visibility)}`}
        >
          {visibilityLabel(lineage.visibility)}
        </span>
      </div>
      <div className="flex items-center gap-2 pt-1">
         <button
           type="button"
           onClick={onOpen}
           className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-ink/15 bg-white px-3 py-2 text-xs font-medium text-ink transition hover:bg-ink/5 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 min-h-[40px] touch-manipulation"
         >
           <LayoutGrid className="h-3.5 w-3.5" />
           Open
         </button>
         {showRemove && (
           <button
             type="button"
             onClick={onRemove}
             title="Remove from list"
             className="inline-flex min-w-[40px] min-h-[40px] items-center justify-center rounded-full border border-ink/15 bg-white p-2 text-xs font-medium text-ink/60 transition hover:border-red-300 hover:text-red-600 dark:border-zinc-700 dark:bg-zinc-800 dark:hover:border-red-900/60 dark:hover:text-red-400 touch-manipulation"
           >
             <Trash2 className="h-3.5 w-3.5" />
           </button>
         )}
      </div>
    </div>
  );
}

function GuestHistoryCard({
  entry,
  onOpen,
  onRemove,
}: {
  entry: GuestHistoryEntry;
  onOpen: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="group flex flex-col gap-3 rounded-2xl border border-ink/10 bg-white p-4 shadow-sm transition hover:shadow-md dark:border-zinc-800 dark:bg-zinc-900/80">
      <div className="flex-1">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-display text-lg font-semibold text-ink dark:text-zinc-100">
            {entry.name}
          </h3>
          <span className="inline-flex items-center rounded-full border border-sepia/20 bg-sepia/10 px-2 py-0.5 text-[10px] font-medium text-sepia dark:border-sepia/30 dark:bg-sepia/20 dark:text-sepia-200">
            Saved on device
          </span>
        </div>
        {entry.description ? (
          <p className="mt-1 line-clamp-2 text-sm text-ink/55 dark:text-zinc-400">
            {entry.description}
          </p>
        ) : (
          <p className="mt-1 text-sm text-ink/30 italic dark:text-zinc-600">
            No description
          </p>
        )}
      </div>
      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          onClick={onOpen}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-ink/15 bg-white px-3 py-2 text-xs font-medium text-ink transition hover:bg-ink/5 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 min-h-[40px] touch-manipulation"
        >
          <LayoutGrid className="h-3.5 w-3.5" />
          Open
        </button>
        <button
          type="button"
          onClick={onRemove}
          title="Remove from history"
          className="inline-flex min-w-[40px] min-h-[40px] items-center justify-center rounded-full border border-ink/15 bg-white p-2 text-xs font-medium text-ink/60 transition hover:border-red-300 hover:text-red-600 dark:border-zinc-700 dark:bg-zinc-800 dark:hover:border-red-900/60 dark:hover:text-red-400 touch-manipulation"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}

export function HomeDashboard({
  user,
  authChecking = false,
  lineages,
  guestHistory,
  onStartLineage,
  onOpenLineage,
  onRemoveFromHistory,
  onSignIn,
}: HomeDashboardProps) {
  const { t } = useLocale();

  if (user) {
    const myLineages = lineages.filter(
      (lineage) =>
        lineage.role === 'owner' || lineage.role === 'admin',
    );
    const sharedLineages = lineages.filter(
      (lineage) => lineage.role === 'member' || lineage.role === 'shared',
    );

    return (
      <div className="flex h-full flex-col overflow-hidden bg-parchment text-ink dark:bg-[#090909] dark:text-zinc-100">
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-5xl px-4 py-10">
            <div className="mb-8 flex items-center justify-between">
              <h1 className="font-display text-2xl font-semibold text-ink dark:text-zinc-100">
                {t('dashboard.myLineages')}
              </h1>
              <button
                type="button"
                onClick={onStartLineage}
                data-ml-goal="start_lineage_click"
                className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-sm font-medium text-parchment shadow-lg shadow-ink/10 transition hover:bg-ink/90 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
              >
                <Plus className="h-4 w-4" />
                {t('dashboard.startLineage')}
              </button>
            </div>

            <section className="mb-10">
              <h2 className="mb-4 font-display text-lg font-semibold text-ink dark:text-zinc-100">
                {t('dashboard.myLineages')}
              </h2>
              {myLineages.length === 0 ? (
                <p className="text-sm text-ink/50 dark:text-zinc-400">
                  {t('dashboard.noLineages')}
                </p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {myLineages.map((lineage) => (
                    <LineageCard
                      key={lineage.id}
                      lineage={lineage}
                      onOpen={() => onOpenLineage(lineage)}
                      onRemove={() => {}}
                      showRemove={false}
                    />
                  ))}
                </div>
              )}
            </section>

            <section>
              <h2 className="mb-4 font-display text-lg font-semibold text-ink dark:text-zinc-100">
                {t('dashboard.sharedWithMe')}
              </h2>
              {sharedLineages.length === 0 ? (
                <p className="text-sm text-ink/50 dark:text-zinc-400">
                  {t('dashboard.noShared')}
                </p>
              ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {sharedLineages.map((lineage) => (
                    <LineageCard
                      key={lineage.id}
                      lineage={lineage}
                      onOpen={() => onOpenLineage(lineage)}
                      onRemove={() => onRemoveFromHistory(lineage.id)}
                      showRemove={true}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        </main>
      </div>
    );
  }

  if (authChecking) {
    return (
      <div className="flex h-full flex-col overflow-hidden bg-parchment text-ink dark:bg-[#090909] dark:text-zinc-100">
        <main className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-5xl px-4 py-10">
            <div className="flex h-64 items-center justify-center">
              <div className="flex flex-col items-center gap-3 text-ink/50 dark:text-zinc-400">
                <Loader2 className="h-6 w-6 animate-spin text-sepia" />
                <p className="text-xs uppercase tracking-[0.24em]">{t('common.loading')}</p>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-hidden bg-parchment text-ink dark:bg-[#090909] dark:text-zinc-100">
      <main className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl px-4 py-10">
          <div className="mb-8 flex items-center justify-between">
            <h1 className="font-display text-2xl font-semibold text-ink dark:text-zinc-100">
              {t('navbar.dashboard')}
            </h1>
            <button
              type="button"
              onClick={onStartLineage}
              data-ml-goal="start_lineage_click"
              className="inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-sm font-medium text-parchment shadow-lg shadow-ink/10 transition hover:bg-ink/90 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              <Plus className="h-4 w-4" />
              {t('dashboard.startLineage')}
            </button>
          </div>

          <div className="mb-8 rounded-2xl border border-ink/10 bg-white/60 p-6 dark:border-zinc-800 dark:bg-zinc-900/60">
            <div className="flex items-start gap-3">
              <LogIn className="mt-0.5 h-5 w-5 shrink-0 text-sepia" />
              <div>
                <h2 className="font-display text-lg font-semibold text-ink dark:text-zinc-100">
                  {t('dashboard.syncAcrossDevices')}
                </h2>
                <p className="mt-1 text-sm text-ink/60 dark:text-zinc-400">
                  {t('dashboard.syncDescription')}
                </p>
                <button
                  type="button"
                  onClick={onSignIn}
                  data-ml-goal="signup_click"
                  className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-sm font-medium text-parchment transition hover:bg-ink/90 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
                >
                  <LogIn className="h-4 w-4" />
                  {t('common.signInWithGoogle')}
                </button>
              </div>
            </div>
          </div>

          <section>
            <h2 className="mb-4 font-display text-lg font-semibold text-ink dark:text-zinc-100">
              {t('dashboard.recentlyViewed')}
            </h2>
            {guestHistory.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border border-ink/10 bg-white/60 py-10 text-center dark:border-zinc-800 dark:bg-zinc-900/60">
                <Users className="h-8 w-8 text-ink/20 dark:text-zinc-600" />
                <p className="text-sm text-ink/50 dark:text-zinc-400">
                  No recently viewed lineages on this device.
                </p>
                <p className="text-xs text-ink/35 dark:text-zinc-500">
                  Open a shared lineage link to see it here.
                </p>
              </div>
            ) : (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {guestHistory.map((entry) => (
                  <GuestHistoryCard
                    key={entry.id}
                    entry={entry}
                    onOpen={() =>
                       onOpenLineage({
                         id: entry.id,
                         name: entry.name,
                         description: entry.description,
                         primaryLanguage: 'Primary',
                         secondaryLanguage: null,
                         coverImageKey: null,
                         visibility: 'unlisted',
                         createdBy: '',
                         createdAt: '',
                         updatedAt: entry.updatedAt,
                         storageUsedBytes: 0,
                         storageLimitBytes: 104857600,
                         role: 'shared',
                       })
                    }
                    onRemove={() => onRemoveFromHistory(entry.id)}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
