import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  GitPullRequestArrow,
  LogOut,
  Moon,
  Plus,
  Share2,
  ShieldCheck,
  Sparkles,
  Sun,
  Trees,
  Wand2,
  X,
} from 'lucide-react';
import { useTheme } from '../hooks/useTheme';
import type { Lineage, User } from '../lib/types';
import { cn, initials } from '../lib/utils';

interface NavbarProps {
  user: User | null;
  lineages: Lineage[];
  current: Lineage | null;
  demoMode: boolean;
  pendingCount: number;
  showProposals: boolean;
  showAdmins: boolean;
  environment: string;
  onSelectLineage: (lineageId: string) => void;
  onCreateLineage: () => void;
  onLoadDemo: () => void;
  onExitDemo: () => void;
  onAutoAlign: () => void;
  onShare: () => void;
  onOpenProposals: () => void;
  onOpenAdmins: () => void;
  onSignIn: () => void;
  onDevSignIn: () => void;
  onLogout: () => void;
}

export function Navbar({
  user,
  lineages,
  current,
  demoMode,
  pendingCount,
  showProposals,
  showAdmins,
  environment,
  onSelectLineage,
  onCreateLineage,
  onLoadDemo,
  onExitDemo,
  onAutoAlign,
  onShare,
  onOpenProposals,
  onOpenAdmins,
  onSignIn,
  onDevSignIn,
  onLogout,
}: NavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    if (!menuOpen) return;
    const handler = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    window.addEventListener('mousedown', handler);
    return () => window.removeEventListener('mousedown', handler);
  }, [menuOpen]);

  const visibility = current?.visibility ?? 'private';

  return (
    <header className="relative z-30 flex flex-wrap items-center gap-x-2 gap-y-2 border-b border-ink/10 bg-parchment/95 px-3 py-2.5 backdrop-blur dark:border-zinc-800 dark:bg-zinc-950/95 sm:flex-nowrap sm:px-4">
      <div className="flex items-center gap-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-ink text-parchment dark:bg-zinc-100 dark:text-zinc-900">
          <Trees className="h-4 w-4" />
        </span>
        <span className="font-display text-lg font-semibold tracking-tight text-ink dark:text-zinc-100">
          Lineage
        </span>
      </div>

      <div className="flex min-w-0 flex-1 items-center gap-1.5">
        <div className="relative min-w-0">
          <select
            value={demoMode ? 'demo' : (current?.id ?? '')}
            onChange={(event) => onSelectLineage(event.target.value)}
            className="h-9 w-full min-w-0 max-w-[200px] appearance-none truncate rounded-full border border-ink/15 bg-white pl-3 pr-7 text-xs font-medium text-ink outline-none transition hover:border-sepia/50 focus:border-sepia dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:border-sepia/60"
            aria-label="Switch lineage"
          >
            {!current && <option value="">Select a lineage…</option>}
            <option value="demo">Demo family tree</option>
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

        {demoMode && (
          <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 py-1 pl-2 pr-1 text-[10px] font-semibold text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
            <Sparkles className="h-3 w-3" /> Demo
            <button
              type="button"
              onClick={onExitDemo}
              title="Exit demo tree"
              className="rounded-full p-0.5 transition hover:bg-violet-200 dark:hover:bg-violet-900/60"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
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
        <button
          type="button"
          onClick={onAutoAlign}
          disabled={!current}
          title="Auto-align tree"
          className="inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 disabled:opacity-40 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <Wand2 className="h-4 w-4" />
          <span className="hidden lg:inline">Auto-align</span>
        </button>

        <button
          type="button"
          onClick={onShare}
          disabled={!current}
          title="Share lineage"
          className="inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 disabled:opacity-40 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          <Share2 className="h-4 w-4" />
          <span className="hidden lg:inline">Share</span>
        </button>

        {!demoMode && (
          <button
            type="button"
            onClick={onLoadDemo}
            title="Load demo tree"
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-violet-700 transition hover:bg-violet-50 dark:text-violet-300 dark:hover:bg-violet-950/50"
          >
            <Sparkles className="h-4 w-4" />
            <span className="hidden xl:inline">Demo</span>
          </button>
        )}

        {showProposals && current && (
          <button
            type="button"
            onClick={onOpenProposals}
            title="Pending proposals"
            className="relative inline-flex h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <GitPullRequestArrow className="h-4 w-4" />
            <span className="hidden lg:inline">Proposals</span>
            {pendingCount > 0 && (
              <span className="absolute -right-1 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-bold text-white">
                {pendingCount}
              </span>
            )}
          </button>
        )}

        {showAdmins && current && (
          <button
            type="button"
            onClick={onOpenAdmins}
            title="Manage members & roles"
            className="hidden h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 dark:text-zinc-300 dark:hover:bg-zinc-800 sm:inline-flex"
          >
            <ShieldCheck className="h-4 w-4" />
          </button>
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
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onLoadDemo();
                  }}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-xs text-ink/70 transition hover:bg-parchment dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <Sparkles className="h-3.5 w-3.5" /> Load demo tree
                </button>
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
