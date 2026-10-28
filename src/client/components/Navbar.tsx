import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Home,
  LogOut,
  Menu,
  Moon,
  Pencil,
  Plus,
  Share2,
  ShieldCheck,
  Sun,
  Trash2,
  Trees,
  Wand2,
  Waypoints,
} from 'lucide-react';
import { useTheme } from '../hooks/useTheme';
import type { Lineage, User } from '../lib/types';
import { cn, initials } from '../lib/utils';

interface NavbarProps {
  user: User | null;
  lineages: Lineage[];
  current: Lineage | null;
  showAdmins: boolean;
  environment: string;
  canEdit: boolean;
  canDelete: boolean;
  binCount: number;
  unseenBinCount?: number;
  onGoHome: () => void;
  onGoLanding?: () => void;
  onSelectLineage: (lineageId: string) => void;
  onCreateLineage: () => void;
  onEditLineage?: () => void;
  onAddPerson: () => void;
  onOpenBin: () => void;
  onAutoAlign: () => void;
  showRelationships: boolean;
  onToggleRelationships: () => void;
  onShare: () => void;
  onOpenAdmins: () => void;
  onSignIn: () => void;
  onDevSignIn: () => void;
  onLogout: () => void;
}

export function Navbar({
  user,
  lineages,
  current,
  showAdmins,
  environment,
  canEdit,
  canDelete,
  binCount,
  unseenBinCount = 0,
  onGoHome,
  onGoLanding,
  onSelectLineage,
  onCreateLineage,
  onEditLineage,
  onAddPerson,
  onOpenBin,
  onAutoAlign,
  showRelationships,
  onToggleRelationships,
  onShare,
  onOpenAdmins,
  onSignIn,
  onDevSignIn,
  onLogout,
}: NavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement>(null);
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    if (!menuOpen) return;
    const handler = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [menuOpen]);

  useEffect(() => {
    if (!actionsMenuOpen) return;
    const clickHandler = (event: MouseEvent) => {
      if (!actionsMenuRef.current?.contains(event.target as Node)) {
        setActionsMenuOpen(false);
      }
    };
    const keyHandler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActionsMenuOpen(false);
    };
    window.addEventListener('mousedown', clickHandler);
    window.addEventListener('keydown', keyHandler);
    return () => {
      window.removeEventListener('mousedown', clickHandler);
      window.removeEventListener('keydown', keyHandler);
    };
  }, [actionsMenuOpen]);

  const visibility = current?.visibility ?? 'private';

  return (
    <header className="relative z-30 flex flex-wrap items-center gap-x-2 gap-y-2 border-b border-ink/10 bg-parchment/95 px-3 py-2.5 backdrop-blur dark:border-zinc-800 dark:bg-[#090909]/95 sm:flex-nowrap sm:px-4">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={onGoLanding ?? onGoHome}
          aria-label="Lineage home"
          className="flex cursor-pointer items-center gap-2 rounded-xl transition hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sepia/60"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-ink text-parchment dark:bg-zinc-100 dark:text-zinc-900">
            <Trees className="h-4 w-4" />
          </span>
          <span className="font-display text-lg font-semibold tracking-tight text-ink dark:text-zinc-100">
            Lineage
          </span>
        </button>

        <button
          type="button"
          onClick={onGoHome}
          title="Home Dashboard (/home)"
          className="inline-flex h-8 items-center gap-1.5 rounded-full border border-ink/15 bg-white/80 px-2.5 text-xs font-medium text-ink transition hover:border-sepia/60 hover:bg-white dark:border-zinc-700 dark:bg-zinc-900/80 dark:text-zinc-100 dark:hover:border-zinc-600 dark:hover:bg-zinc-800"
        >
          <Home className="h-3.5 w-3.5 text-ink/70 dark:text-zinc-400" />
          <span className="hidden sm:inline">Home</span>
        </button>
      </div>

      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        {user ? (
          <>
            <div className="relative min-w-0">
              <select
                value={current?.id ?? ''}
                onChange={(event) => onSelectLineage(event.target.value)}
                className="h-9 w-full min-w-0 max-w-[200px] appearance-none truncate rounded-full border border-ink/15 bg-white pl-3 pr-7 text-xs font-medium text-ink outline-none transition hover:border-sepia/50 focus:border-sepia dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-sepia/60"
                aria-label="Switch lineage"
              >
                {!current && <option value="">Select a lineage…</option>}
                {lineages.map((lineage) => (
                  <option key={lineage.id} value={lineage.id}>
                    {lineage.name}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink/40 dark:text-zinc-500" />
            </div>

            <button
              type="button"
              onClick={onCreateLineage}
              title="Create lineage"
              className="inline-flex h-9 items-center gap-1 rounded-full border border-ink/15 bg-white px-2.5 text-xs font-medium text-ink transition hover:bg-white/70 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden md:inline">New</span>
            </button>
          </>
        ) : current ? (
          <span className="truncate text-xs font-semibold text-ink dark:text-zinc-100">
            {current.name}
          </span>
        ) : null}

        {current && onEditLineage && (
          <button
            type="button"
            onClick={onEditLineage}
            title="Rename / Edit lineage"
            className="inline-flex h-9 items-center gap-1.5 rounded-full border border-ink/15 bg-white px-2.5 text-xs font-medium text-ink transition hover:bg-white/70 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
          >
            <Pencil className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Edit name</span>
          </button>
        )}

        {current && (
          <span
            className={cn(
              'hidden rounded-full px-2 py-1 text-[10px] font-medium capitalize sm:inline-flex',
              visibility === 'public'
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                : visibility === 'unlisted'
                  ? 'bg-sky-50 text-sky-700 dark:bg-sky-950/50 dark:text-sky-300'
                  : 'bg-ink/5 text-ink/50 dark:bg-zinc-800 dark:text-zinc-400',
            )}
          >
            {visibility}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1">
        {current && (canEdit || canDelete) && (
          <div className="relative inline-block" ref={actionsMenuRef}>
            <button
              type="button"
              onClick={() => setActionsMenuOpen((value) => !value)}
              title={
                unseenBinCount > 0
                  ? `Actions (${unseenBinCount} new in bin)`
                  : 'Actions (Add person, Recycle bin)'
              }
              className={cn(
                'relative inline-flex h-9 w-9 items-center justify-center rounded-xl border border-ink/10 bg-white text-ink/70 transition hover:border-sepia/40 hover:text-ink dark:border-zinc-800 dark:bg-zinc-900/90 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200',
                actionsMenuOpen &&
                  'border-sepia/40 bg-sepia/10 text-ink dark:border-zinc-700 dark:bg-zinc-800',
              )}
            >
              <Menu className="h-4 w-4" />
              {canDelete && unseenBinCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold leading-none text-white">
                  {unseenBinCount > 99 ? '99+' : unseenBinCount}
                </span>
              )}
            </button>

            {actionsMenuOpen && (
              <div className="absolute left-0 top-full z-50 mt-1.5 min-w-[180px] overflow-hidden rounded-2xl border border-ink/10 bg-white/95 p-1.5 shadow-xl backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setActionsMenuOpen(false);
                      onAddPerson();
                    }}
                    title="Add a person"
                    className="flex w-full items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-ink/70 transition hover:bg-ink/5 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <Plus className="h-4 w-4" />
                    Add person
                  </button>
                )}
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => {
                      setActionsMenuOpen(false);
                      onOpenBin();
                    }}
                    title={
                      unseenBinCount > 0
                        ? `Open recycle bin (${unseenBinCount} new)`
                        : 'Open recycle bin'
                    }
                    className="flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-ink/70 transition hover:bg-ink/5 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    <span className="flex items-center gap-1.5">
                      <Trash2 className="h-4 w-4" />
                      <span>Recycle bin</span>
                    </span>
                    {unseenBinCount > 0 ? (
                      <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold leading-none text-white">
                        {unseenBinCount > 99 ? '99+' : unseenBinCount}
                      </span>
                    ) : binCount > 0 ? (
                      <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-ink/10 px-1 text-[9px] font-medium leading-none text-ink/60 dark:bg-zinc-800 dark:text-zinc-400">
                        {binCount > 99 ? '99+' : binCount}
                      </span>
                    ) : null}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {current && (
          <>
            <button
              type="button"
              onClick={onAutoAlign}
              title="Auto-align tree"
              className="inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <Wand2 className="h-4 w-4" />
              <span className="hidden lg:inline">Auto-align</span>
            </button>

            <button
              type="button"
              onClick={onToggleRelationships}
              title="Show relationship labels"
              aria-pressed={showRelationships}
              className={cn(
                'inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium transition',
                showRelationships
                  ? 'border border-sepia/30 bg-sepia/15 font-medium text-sepia dark:border-sepia/40 dark:bg-sepia/25 dark:text-sepia-200'
                  : 'text-ink/70 hover:bg-ink/5 dark:text-zinc-300 dark:hover:bg-zinc-800',
              )}
            >
              <Waypoints className="h-4 w-4" />
              <span className="hidden lg:inline">Relationships</span>
            </button>

            <button
              type="button"
              onClick={onShare}
              title="Share lineage"
              className="inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <Share2 className="h-4 w-4" />
              <span className="hidden lg:inline">Share</span>
            </button>

            {showAdmins && (
              <button
                type="button"
                onClick={onOpenAdmins}
                title="Manage members & roles"
                className="hidden h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 dark:text-zinc-300 dark:hover:bg-zinc-800 sm:inline-flex"
              >
                <ShieldCheck className="h-4 w-4" />
              </button>
            )}
          </>
        )}

        <button
          type="button"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={
            theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
          }
          className="ml-0.5 inline-flex h-9 w-9 items-center justify-center rounded-full border border-ink/10 bg-white text-ink/70 transition hover:border-sepia/40 hover:text-ink dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-sepia/50 dark:hover:text-zinc-100"
        >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>

        <div className="relative ml-1" ref={menuRef}>
          {user ? (
            <button
              type="button"
              onClick={() => setMenuOpen((value) => !value)}
              className="flex h-9 items-center gap-2 rounded-full border border-ink/10 bg-white pl-1 pr-2.5 transition hover:border-sepia/40 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:border-sepia/50"
            >
              <span className="flex h-7 w-7 items-center justify-center overflow-hidden rounded-full bg-sepia/15 text-[10px] font-semibold text-sepia">
                {user.avatarUrl ? (
                  <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  initials(user.name)
                )}
              </span>
              <span className="hidden max-w-[100px] truncate text-xs font-medium text-ink dark:text-zinc-100 lg:inline">
                {user.name}
              </span>
              <ChevronDown className="h-3 w-3 text-ink/40 dark:text-zinc-500" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex h-9 items-center rounded-full bg-ink px-3.5 text-xs font-medium text-parchment transition hover:bg-ink/90 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
            >
              Sign in
            </button>
          )}

          {menuOpen && user && (
            <div className="absolute right-0 top-full z-50 mt-2 w-56 overflow-hidden rounded-2xl border border-ink/10 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900">
              <div className="border-b border-ink/5 px-4 py-3 dark:border-zinc-800">
                <p className="truncate text-sm font-semibold text-ink dark:text-zinc-100">
                  {user.name}
                </p>
                <p className="truncate text-[11px] text-ink/50 dark:text-zinc-400">
                  {user.email}
                </p>
              </div>
              <div className="p-1">

                {showAdmins && current && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenAdmins();
                    }}
                    className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs text-ink/70 transition hover:bg-parchment dark:text-zinc-300 dark:hover:bg-zinc-800 sm:hidden"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" /> Manage members & roles
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onLogout();
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <LogOut className="h-3.5 w-3.5" /> Sign out
                </button>
              </div>
            </div>
          )}

          {!user && environment !== 'production' && (
            <button
              type="button"
              onClick={onDevSignIn}
              className="ml-1 hidden h-9 items-center rounded-full border border-dashed border-ink/20 px-2.5 text-[10px] font-medium text-ink/50 transition hover:border-ink/40 hover:text-ink dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-zinc-500 dark:hover:text-zinc-200 sm:inline-flex"
              title="Sign in with a local developer account"
            >
              Dev login
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
