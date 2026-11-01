import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ClipboardList,
  Download,
  Home,
  Languages,
  LayoutGrid,
  LogOut,
  Moon,
  Pencil,
  Plus,
  Share2,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Trees,
  Wand2,
  Waypoints,
} from 'lucide-react';
import { useTheme } from '../hooks/useTheme';
import { useLocale } from '../hooks/useLocale';
import type { Lineage, User } from '../lib/types';
import { cn, initials } from '../lib/utils';

interface NavbarProps {
  user: User | null;
  lineages: Lineage[];
  current: Lineage | null;
  route?: 'landing' | 'home' | 'tree' | 'pricing';
  guestHistoryCount?: number;
  onBrandClick?: () => void;
  showAdmins: boolean;
  environment: string;
  canEdit: boolean;
  canDelete: boolean;
  binCount: number;
  unseenBinCount?: number;
  myProposalPendingCount?: number;
  myProposalRejectedCount?: number;
  onOpenMyProposals?: () => void;
  onExport?: () => void;
  onGoHome: () => void;
  onGoLanding?: () => void;
  onGoPricing?: () => void;
  onSelectLineage: (lineageId: string) => void;
  onCreateLineage: () => void;
  onEditLineage?: () => void;
  onOpenBin: () => void;
  onAutoAlign: () => void;
  showRelationships: boolean;
  onToggleRelationships: () => void;
  nameDisplayMode: 'primary' | 'both' | 'secondary';
  onNameDisplayChange: (mode: 'primary' | 'both' | 'secondary') => void;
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
  route,
  guestHistoryCount,
  onBrandClick,
  showAdmins,
  environment,
  canEdit,
  canDelete,
  binCount,
  unseenBinCount = 0,
  myProposalPendingCount = 0,
  myProposalRejectedCount = 0,
  onOpenMyProposals,
  onExport,
  onGoHome,
  onGoLanding,
  onGoPricing,
  onSelectLineage,
  onCreateLineage,
  onEditLineage,
  onOpenBin,
  onAutoAlign,
  showRelationships,
  onToggleRelationships,
  nameDisplayMode,
  onNameDisplayChange,
  onShare,
  onOpenAdmins,
  onSignIn,
  onDevSignIn,
  onLogout,
}: NavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const switcherRef = useRef<HTMLDivElement>(null);
  const [langOpen, setLangOpen] = useState(false);
  const langRef = useRef<HTMLDivElement>(null);
  const { theme, toggleTheme } = useTheme();
  const { locale, setLocale, t, isHindi } = useLocale();

  // User menu click-outside and escape handler
  useEffect(() => {
    if (!menuOpen) return;
    const clickHandler = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const keyHandler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('mousedown', clickHandler);
    window.addEventListener('keydown', keyHandler);
    return () => {
      window.removeEventListener('mousedown', clickHandler);
      window.removeEventListener('keydown', keyHandler);
    };
  }, [menuOpen]);

  // Switcher menu click-outside and escape handler
  useEffect(() => {
    if (!switcherOpen) return;
    const clickHandler = (event: MouseEvent) => {
      if (!switcherRef.current?.contains(event.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    const keyHandler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSwitcherOpen(false);
    };
    window.addEventListener('mousedown', clickHandler);
    window.addEventListener('keydown', keyHandler);
    return () => {
      window.removeEventListener('mousedown', clickHandler);
      window.removeEventListener('keydown', keyHandler);
    };
  }, [switcherOpen]);

  // Language switcher click-outside and escape handler
  useEffect(() => {
    if (!langOpen) return;
    const clickHandler = (event: MouseEvent) => {
      if (!langRef.current?.contains(event.target as Node)) {
        setLangOpen(false);
      }
    };
    const keyHandler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLangOpen(false);
    };
    window.addEventListener('mousedown', clickHandler);
    window.addEventListener('keydown', keyHandler);
    return () => {
      window.removeEventListener('mousedown', clickHandler);
      window.removeEventListener('keydown', keyHandler);
    };
  }, [langOpen]);

  const visibility = current?.visibility ?? 'private';

  return (
    <header className="relative z-30 flex items-center justify-between border-b border-ink/10 bg-parchment/90 px-3 py-2 backdrop-blur-md dark:border-zinc-800 dark:bg-[#0c0c0e]/90 sm:px-4">
      {/* Brand & Contextual Navigation */}
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onBrandClick ?? (route === 'home' ? (onGoLanding ?? onGoHome) : user || (guestHistoryCount ?? 0) > 0 ? onGoHome : (onGoLanding ?? onGoHome))}
          aria-label="Lineage home"
           className="flex cursor-pointer items-center gap-2 rounded-lg transition hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sepia/60 shrink-0 touch-manipulation"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink/5 bg-ink/5 text-ink transition-colors hover:bg-ink/10 dark:border-zinc-700/60 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700">
            <Trees className="h-4 w-4" />
          </span>
          <span className="font-display text-lg font-semibold tracking-tight text-ink dark:text-zinc-100">
            Lineage
          </span>
        </button>

        {route === 'pricing' ? (
          <div className="flex items-center gap-2">
            <span className="select-none font-light text-ink/20 dark:text-zinc-700">/</span>
            <span className="select-none text-xs font-semibold text-ink dark:text-zinc-100">
              Plans &amp; pricing
            </span>
          </div>
        ) : !current ? (
          route === 'home' ? (
            <div className="flex items-center gap-2">
              <span className="select-none font-light text-ink/20 dark:text-zinc-700">/</span>
              <span className="select-none text-xs font-semibold text-ink dark:text-zinc-100">
                Dashboard
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="select-none font-light text-ink/20 dark:text-zinc-700">/</span>
              <button
                type="button"
                onClick={onGoHome}
                aria-label="Go to Dashboard"
                 className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sepia/60 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 touch-manipulation"
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span>Dashboard</span>
                {guestHistoryCount !== undefined && guestHistoryCount > 0 && (
                  <span className="rounded-full bg-sepia/15 px-1.5 py-0.2 text-[10px] font-semibold text-sepia dark:bg-sepia/25 dark:text-sepia-200">
                    {guestHistoryCount}
                  </span>
                )}
              </button>
            </div>
          )
        ) : (
          <div className="flex min-w-0 items-center gap-2">
            <span className="select-none font-light text-ink/20 dark:text-zinc-700">/</span>

            {/* Custom Lineage Switcher Popover */}
            <div className="relative" ref={switcherRef}>
              <button
                type="button"
                 onClick={() => setSwitcherOpen((value) => !value)}
                 className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-ink/10 bg-white/70 px-2.5 text-xs font-semibold text-ink transition hover:border-ink/20 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-100 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 touch-manipulation"
              >
                <span className="max-w-[120px] truncate sm:max-w-[200px]">{current.name}</span>
                <ChevronDown className="h-3.5 w-3.5 text-ink/40 dark:text-zinc-500" />
              </button>

              {switcherOpen && (
                <div className="absolute left-0 top-full z-50 mt-1.5 min-w-[220px] rounded-xl border border-ink/10 bg-white/95 p-1.5 shadow-xl backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
                  {lineages.length > 0 && (
                    <div className="max-h-60 overflow-y-auto">
                      {lineages.map((lineage) => {
                        const isActive = lineage.id === current.id;
                        return (
                          <button
                            key={lineage.id}
                            type="button"
                            onClick={() => {
                              setSwitcherOpen(false);
                              onSelectLineage(lineage.id);
                            }}
                            className={cn(
                              'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition',
                              isActive
                                ? 'bg-ink/5 font-semibold text-ink dark:bg-zinc-800 dark:text-zinc-100'
                                : 'font-normal text-ink/70 hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100',
                            )}
                          >
                            <span className="truncate">{lineage.name}</span>
                            {isActive && (
                              <Check className="h-3.5 w-3.5 shrink-0 text-sepia dark:text-sepia-300" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {lineages.length > 0 && (
                    <div className="my-1 border-t border-ink/5 dark:border-zinc-800" />
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setSwitcherOpen(false);
                      onCreateLineage();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink/70 hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>{t('navbar.createLineage')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setSwitcherOpen(false);
                      onGoHome();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink/70 hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    <Home className="h-3.5 w-3.5" />
                    <span>{t('navbar.dashboard')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Visibility Badge */}
            <span
              className={cn(
                'hidden rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize sm:inline-flex',
                visibility === 'public'
                  ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                  : visibility === 'unlisted'
                    ? 'border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-400'
                    : 'border-ink/10 bg-ink/5 text-ink/60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400',
              )}
            >
              {visibility}
            </span>

            {/* Inline Edit Button */}
            {canEdit && onEditLineage && (
              <button
                type="button"
                onClick={onEditLineage}
                title="Edit lineage name & settings"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-ink/50 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Toolbar & System Controls */}
      <div className="flex shrink-0 items-center gap-1.5">
        {route === 'tree' && current && (
          <>
            <button
              type="button"
                 onClick={onAutoAlign}
               title="Auto-align tree"
               className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 touch-manipulation"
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
                'inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition touch-manipulation',
                showRelationships
                  ? 'border border-sepia/30 bg-sepia/15 text-sepia dark:border-sepia/40 dark:bg-sepia/25 dark:text-sepia-200'
                  : 'text-ink/70 hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100',
              )}
            >
              <Waypoints className="h-4 w-4" />
              <span className="hidden lg:inline">Relationships</span>
            </button>

            <button
              type="button"
              onClick={onShare}
              title="Share lineage"
               className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 touch-manipulation"
            >
              <Share2 className="h-4 w-4" />
              <span className="hidden lg:inline">Share</span>
            </button>

            {!user && onExport && (
              <button
                type="button"
                onClick={onExport}
                title="Export lineage"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-ink/10 bg-white/70 px-2.5 text-xs font-medium text-ink/75 shadow-sm transition hover:border-ink/20 hover:bg-white hover:text-ink dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 touch-manipulation"
              >
                <Download className="h-4 w-4" />
                <span className="hidden lg:inline">Export</span>
              </button>
            )}

            {showAdmins && (
              <button
                type="button"
                onClick={onOpenAdmins}
                title="Manage members & roles"
                 className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink/70 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 touch-manipulation"
              >
                <ShieldCheck className="h-4 w-4" />
              </button>
            )}
          </>
        )}

        {route === 'tree' && current && (
          <div className="mx-1 hidden h-4 w-px bg-ink/10 dark:bg-zinc-800 sm:block" />
        )}

        {route === 'tree' && current && (
          /* Custom Language Switcher Popover */
          <div className="relative" ref={langRef}>
            <button
              type="button"
              onClick={() => setLangOpen((value) => !value)}
              title={`Canvas language: ${
                nameDisplayMode === 'primary'
                  ? (current.primaryLanguage || 'Primary')
                  : nameDisplayMode === 'secondary'
                    ? (current.secondaryLanguage || 'Secondary')
                    : 'Both'
              }`}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-ink/10 bg-white/70 px-2.5 text-xs font-semibold text-ink transition hover:border-ink/20 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-100 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 touch-manipulation"
            >
              <Languages className="h-3.5 w-3.5 text-ink/60 dark:text-zinc-400" />
              <span className="max-w-[75px] truncate sm:max-w-[120px]">
                {nameDisplayMode === 'primary'
                  ? (current.primaryLanguage || 'Primary')
                  : nameDisplayMode === 'secondary'
                    ? (current.secondaryLanguage || 'Secondary')
                    : 'Both'}
              </span>
              <ChevronDown className="h-3 w-3 text-ink/40 dark:text-zinc-500" />
            </button>

            {langOpen && (
              <div className="absolute right-0 top-full z-50 mt-1.5 min-w-[200px] rounded-xl border border-ink/10 bg-white/95 p-1.5 shadow-xl backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
                {(
                  [
                    {
                      value: 'primary' as const,
                      label: current.primaryLanguage || 'Primary',
                      sub: 'Primary name only',
                    },
                    {
                      value: 'both' as const,
                      label: 'Both',
                      sub: `${current.primaryLanguage || 'Primary'} + ${current.secondaryLanguage || 'Native'} subtitle`,
                    },
                    {
                      value: 'secondary' as const,
                      label: current.secondaryLanguage || 'Secondary',
                      sub: 'Secondary native name only',
                    },
                  ] as const
                ).map((option) => {
                  const isActive = nameDisplayMode === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => {
                        setLangOpen(false);
                        onNameDisplayChange(option.value);
                      }}
                      className={cn(
                        'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition',
                        isActive
                          ? 'bg-ink/5 font-semibold text-ink dark:bg-zinc-800 dark:text-zinc-100'
                          : 'font-normal text-ink/70 hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100',
                      )}
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium">{option.label}</p>
                        <p className="truncate text-[10px] text-ink/50 dark:text-zinc-400">
                          {option.sub}
                        </p>
                      </div>
                      {isActive && (
                        <Check className="h-3.5 w-3.5 shrink-0 text-sepia dark:text-sepia-300" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {route === 'tree' && !user && canDelete && current && (
          <button
            type="button"
            onClick={onOpenBin}
            title={unseenBinCount > 0 ? `Recycle bin (${unseenBinCount} new)` : 'Recycle bin'}
             className="relative inline-flex h-8 w-8 items-center justify-center rounded-lg border border-ink/10 bg-white/70 text-ink/70 transition hover:bg-white hover:text-ink dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 touch-manipulation"
          >
            <Trash2 className="h-4 w-4" />
            {unseenBinCount > 0 && (
              <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold leading-none text-white">
                {unseenBinCount > 99 ? '99+' : unseenBinCount}
              </span>
            )}
          </button>
        )}

        <button
          type="button"
          onClick={toggleTheme}
          title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          aria-label={
            theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'
          }
           className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-ink/10 bg-white/70 text-ink/70 transition hover:bg-white hover:text-ink dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 touch-manipulation"
         >
          {theme === 'dark' ? (
            <Sun className="h-4 w-4" />
          ) : (
            <Moon className="h-4 w-4" />
          )}
        </button>

        <div className="relative ml-0.5" ref={menuRef}>
          {user ? (
            <button
              type="button"
              onClick={() => setMenuOpen((value) => !value)}
               className="relative inline-flex h-8 items-center gap-2 rounded-full border border-ink/10 bg-white/70 pl-1 pr-2.5 transition hover:border-sepia/40 dark:border-zinc-800 dark:bg-zinc-900/70 dark:hover:border-zinc-700 touch-manipulation"
            >
              <span className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full bg-sepia/15 text-[10px] font-semibold text-sepia">
                {user.avatarUrl ? (
                  <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  initials(user.name)
                )}
              </span>
              <span className="hidden max-w-[100px] truncate text-xs font-medium text-ink dark:text-zinc-100 lg:inline">
                {user.name}
              </span>
              {user.plan && user.plan !== 'free' && (
                <span className="rounded-full bg-sepia/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-sepia dark:text-sepia-300">
                  {user.plan}
                </span>
              )}
              <ChevronDown className="h-3 w-3 text-ink/40 dark:text-zinc-500" />
              {canDelete && unseenBinCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold leading-none text-white">
                  {unseenBinCount > 99 ? '99+' : unseenBinCount}
                </span>
              )}
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              {onGoPricing && (
                <button
                  type="button"
                  onClick={onGoPricing}
                  title="View plans & pricing"
                  data-ml-goal="pricing_view_click"
                  className={cn(
                    'inline-flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition touch-manipulation',
                    route === 'pricing'
                      ? 'border-sepia/40 bg-sepia/10 font-semibold text-sepia dark:border-sepia/50 dark:bg-sepia/20'
                      : 'border-ink/10 bg-white/70 text-ink/75 hover:border-ink/20 hover:bg-white hover:text-ink dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100',
                  )}
                >
                  <Sparkles className="h-3.5 w-3.5 text-sepia" />
                  <span className="hidden sm:inline">Pricing</span>
                </button>
              )}
              <button
                type="button"
                onClick={onSignIn}
                data-ml-goal="signup_click"
                className="inline-flex h-8 items-center rounded-full bg-ink px-3.5 text-xs font-medium text-parchment transition hover:opacity-90 dark:bg-zinc-100 dark:text-zinc-900 touch-manipulation"
              >
                Sign in
              </button>
            </div>
          )}

          {menuOpen && user && (
            <div className="absolute right-0 top-full z-50 mt-1.5 w-64 overflow-hidden rounded-xl border border-ink/10 bg-white/95 p-1.5 shadow-xl backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
              <div className="border-b border-ink/5 px-3 py-2 dark:border-zinc-800">
                <p className="truncate text-xs font-semibold text-ink dark:text-zinc-100">
                  {user.name}
                </p>
                <p className="truncate text-[10px] text-ink/50 dark:text-zinc-400">
                  {user.email}
                </p>
              </div>
              <div className="pt-1">
                {current && onOpenMyProposals && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenMyProposals();
                    }}
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    <span className="flex items-center gap-2">
                      <ClipboardList className="h-3.5 w-3.5 text-ink/60 dark:text-zinc-400" />
                      <span className="whitespace-nowrap">My proposals</span>
                    </span>
                    {(myProposalRejectedCount > 0 ||
                      myProposalPendingCount > 0) && (
                      <span
                        className={cn(
                          'flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold leading-none text-white',
                          myProposalRejectedCount > 0
                            ? 'bg-rose-600'
                            : 'bg-amber-500',
                        )}
                      >
                        {myProposalRejectedCount > 0
                          ? myProposalRejectedCount
                          : myProposalPendingCount}
                      </span>
                    )}
                  </button>
                )}
                {canDelete && current && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenBin();
                    }}
                    title={
                      unseenBinCount > 0
                        ? `Open recycle bin (${unseenBinCount} new)`
                        : 'Open recycle bin'
                    }
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    <span className="flex items-center gap-2">
                      <Trash2 className="h-3.5 w-3.5 text-ink/60 dark:text-zinc-400" />
                      <span className="whitespace-nowrap">Recycle bin</span>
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
                {current && onExport && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onExport();
                    }}
                    className="group flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink/70 transition-colors hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      <Download className="h-3.5 w-3.5 text-ink/60 dark:text-zinc-400" />
                      <span>Export lineage</span>
                    </span>
                    <span className="shrink-0 whitespace-nowrap rounded-md border border-ink/10 bg-ink/[0.04] px-1.5 py-0.5 text-[10px] font-medium tracking-tight text-ink/60 transition-colors group-hover:border-ink/15 dark:border-zinc-700/60 dark:bg-zinc-800/80 dark:text-zinc-300 dark:group-hover:border-zinc-600">
                      GEDCOM · SVG
                    </span>
                  </button>
                )}
                {showAdmins && current && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onOpenAdmins();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 sm:hidden"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" /> {t('navbar.manageMembers')}
                  </button>
                )}
                {onGoPricing && (
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      onGoPricing();
                    }}
                    data-ml-goal="pricing_view_click"
                    className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    <span className="flex items-center gap-2">
                      <Sparkles className="h-3.5 w-3.5 text-sepia" />
                      <span className="whitespace-nowrap">
                        {t('navbar.plansAndPricing')}
                      </span>
                    </span>
                    <span className="shrink-0 whitespace-nowrap rounded-full bg-sepia/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-sepia dark:text-sepia-300">
                      {user.plan ?? 'free'}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    onLogout();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <LogOut className="h-3.5 w-3.5" /> {t('common.signOut')}
                </button>
              </div>
            </div>
          )}
        </div>

        {!user && environment !== 'production' && (
          <button
            type="button"
            onClick={onDevSignIn}
             className="hidden h-8 items-center rounded-lg border border-dashed border-ink/20 px-2 text-[10px] font-medium text-ink/50 transition hover:border-ink/40 hover:text-ink dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-zinc-500 dark:hover:text-zinc-200 sm:inline-flex touch-manipulation"
            title="Sign in with a local developer account"
          >
            Dev login
          </button>
        )}
      </div>
    </header>
  );
}
