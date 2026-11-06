import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  ClipboardList,
  Download,
  Home,
  Languages,
  LayoutGrid,
  LogOut,
  Menu,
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
  X,
} from 'lucide-react';
import { useTheme } from '../hooks/useTheme';
import { useLocale } from '../hooks/useLocale';
import type { Lineage, User } from '../lib/types';
import { cn, initials } from '../lib/utils';

interface NavbarProps {
  user: User | null;
  authChecking?: boolean;
  lineages: Lineage[];
  current: Lineage | null;
  route?: 'landing' | 'home' | 'tree' | 'pricing';
  guestHistoryCount?: number;
  onBrandClick?: () => void;
  showAdmins: boolean;
  environment: string;
  canEdit: boolean;
  canDelete: boolean;
  isNonAdmin?: boolean;
  editMode?: boolean;
  onToggleEditMode?: () => void;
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
  showBirthOrder?: boolean;
  onToggleBirthOrder?: () => void;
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
  authChecking = false,
  lineages,
  current,
  route,
  guestHistoryCount,
  onBrandClick,
  showAdmins,
  environment,
  canEdit,
  canDelete,
  isNonAdmin = false,
  editMode = false,
  onToggleEditMode,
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
  showBirthOrder = true,
  onToggleBirthOrder,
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
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileLangOpen, setMobileLangOpen] = useState(false);
  const mobileLangRef = useRef<HTMLDivElement>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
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

  // Mobile language switcher click-outside and escape handler
  useEffect(() => {
    if (!mobileLangOpen) return;
    const clickHandler = (event: MouseEvent) => {
      if (!mobileLangRef.current?.contains(event.target as Node)) {
        setMobileLangOpen(false);
      }
    };
    const keyHandler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileLangOpen(false);
    };
    window.addEventListener('mousedown', clickHandler);
    window.addEventListener('keydown', keyHandler);
    return () => {
      window.removeEventListener('mousedown', clickHandler);
      window.removeEventListener('keydown', keyHandler);
    };
  }, [mobileLangOpen]);

  // Mobile user menu click-outside and escape handler
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const clickHandler = (event: MouseEvent) => {
      if (!mobileMenuRef.current?.contains(event.target as Node)) {
        setMobileMenuOpen(false);
      }
    };
    const keyHandler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('mousedown', clickHandler);
    window.addEventListener('keydown', keyHandler);
    return () => {
      window.removeEventListener('mousedown', clickHandler);
      window.removeEventListener('keydown', keyHandler);
    };
  }, [mobileMenuOpen]);

  // Mobile sidebar escape handler and scroll lock
  useEffect(() => {
    if (!mobileOpen) return;
    const keyHandler = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileOpen(false);
    };
    window.addEventListener('keydown', keyHandler);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', keyHandler);
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileOpen]);

  const visibility = current?.visibility ?? 'private';

  const modeLabel =
    nameDisplayMode === 'primary'
      ? current?.primaryLanguage || 'Primary'
      : nameDisplayMode === 'secondary'
        ? current?.secondaryLanguage || 'Secondary'
        : 'Both';

  const closeAllMenus = () => {
    setMenuOpen(false);
    setMobileMenuOpen(false);
  };

  const runAndCloseSidebar = (action: () => void) => {
    setMobileOpen(false);
    action();
  };

  const renderUserMenuItems = () => (
    <>
      {current && onOpenMyProposals && (
        <button
          type="button"
          onClick={() => {
            closeAllMenus();
            onOpenMyProposals();
          }}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          <span className="flex items-center gap-2">
            <ClipboardList className="h-3.5 w-3.5 text-ink/60 dark:text-zinc-400" />
            <span>My proposals</span>
          </span>
          {(myProposalRejectedCount > 0 || myProposalPendingCount > 0) && (
            <span
              className={cn(
                'flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold leading-none text-white',
                myProposalRejectedCount > 0 ? 'bg-rose-600' : 'bg-amber-500',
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
            closeAllMenus();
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
      {current && onExport && (
        <button
          type="button"
          onClick={() => {
            closeAllMenus();
            onExport();
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          <Download className="h-3.5 w-3.5 text-ink/60 dark:text-zinc-400" />
          <span>{t('navbar.exportLineage')}</span>
        </button>
      )}
      {showAdmins && current && (
        <button
          type="button"
          onClick={() => {
            closeAllMenus();
            onOpenAdmins();
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 lg:hidden"
        >
          <ShieldCheck className="h-3.5 w-3.5" /> {t('navbar.manageMembers')}
        </button>
      )}
      {onGoPricing && (
        <button
          type="button"
          onClick={() => {
            closeAllMenus();
            onGoPricing();
          }}
          data-ml-goal="pricing_view_click"
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
        >
          <span className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-sepia" />
            <span>{t('navbar.plansAndPricing')}</span>
          </span>
          <span className="rounded-full bg-sepia/15 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-sepia dark:text-sepia-300">
            {user?.plan ?? 'free'}
          </span>
        </button>
      )}
      <button
        type="button"
        onClick={() => {
          closeAllMenus();
          onLogout();
        }}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs font-medium text-red-600 transition hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/40"
      >
        <LogOut className="h-3.5 w-3.5" /> {t('common.signOut')}
      </button>
    </>
  );

  return (
    <header className="relative z-30 flex items-center justify-between gap-2 border-b border-ink/10 bg-parchment/90 px-3 py-2 backdrop-blur-md dark:border-zinc-800 dark:bg-[#0c0c0e]/90 sm:px-4">
      {/* Brand & Contextual Navigation */}
      <div className="flex shrink-0 items-center gap-2 lg:min-w-0 lg:shrink">
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          aria-label="Open menu"
          className="inline-flex h-8 w-8 shrink-0 touch-manipulation items-center justify-center rounded-lg text-ink/70 transition hover:bg-ink/5 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sepia/60 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 lg:hidden"
        >
          <Menu className="h-5 w-5" />
        </button>

        <button
          type="button"
          onClick={
            onBrandClick ??
            (route === 'home'
              ? (onGoLanding ?? onGoHome)
              : user || (guestHistoryCount ?? 0) > 0
                ? onGoHome
                : (onGoLanding ?? onGoHome))
          }
          aria-label="Lineage home"
          className="flex shrink-0 cursor-pointer touch-manipulation items-center gap-2 rounded-lg transition hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sepia/60"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink/5 bg-ink/5 text-ink transition-colors hover:bg-ink/10 dark:border-zinc-700/60 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700">
            <Trees className="h-4 w-4" />
          </span>
          <span className="hidden min-[360px]:inline font-display text-lg font-semibold tracking-tight text-ink dark:text-zinc-100">
            Lineage
          </span>
        </button>

        <div className="hidden min-w-0 items-center gap-2 lg:flex">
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
                  className="inline-flex cursor-pointer touch-manipulation items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sepia/60 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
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
                  className="inline-flex h-8 touch-manipulation items-center gap-1.5 rounded-lg border border-ink/10 bg-white/70 px-2.5 text-xs font-semibold text-ink transition hover:border-ink/20 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-100 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
                >
                  <span className="max-w-[120px] truncate xl:max-w-[200px]">{current.name}</span>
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
                  'hidden rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize lg:inline-flex',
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
      </div>

      {/* Toolbar & System Controls */}
      <div className="flex shrink-0 items-center gap-1.5">
        {/* Desktop controls */}
        <div className="hidden items-center gap-1.5 lg:flex">
          {route === 'tree' && current && (
            <>
              <button
                type="button"
                onClick={onAutoAlign}
                title="Auto-align tree"
                className="inline-flex h-8 touch-manipulation items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <Wand2 className="h-4 w-4" />
                <span className="hidden xl:inline">Auto-align</span>
              </button>

              <button
                type="button"
                onClick={onToggleRelationships}
                title="Show relationship labels"
                aria-pressed={showRelationships}
                className={cn(
                  'inline-flex h-8 touch-manipulation items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium transition',
                  showRelationships
                    ? 'border border-sepia/30 bg-sepia/15 text-sepia dark:border-sepia/40 dark:bg-sepia/25 dark:text-sepia-200'
                    : 'text-ink/70 hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100',
                )}
              >
                <Waypoints className="h-4 w-4" />
                <span className="hidden xl:inline">Relationships</span>
              </button>

              <button
                type="button"
                onClick={onShare}
                title="Share lineage"
                className="inline-flex h-8 touch-manipulation items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <Share2 className="h-4 w-4" />
                <span className="hidden xl:inline">Share</span>
              </button>

              {!user && onExport && (
                <button
                  type="button"
                  onClick={onExport}
                  title="Export lineage"
                  className="inline-flex h-8 touch-manipulation items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-ink/70 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                >
                  <Download className="h-4 w-4" />
                  <span className="hidden xl:inline">Export</span>
                </button>
              )}

              {showAdmins && (
                <button
                  type="button"
                  onClick={onOpenAdmins}
                  title="Manage members & roles"
                  className="inline-flex h-8 w-8 touch-manipulation items-center justify-center rounded-lg text-ink/70 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                >
                  <ShieldCheck className="h-4 w-4" />
                </button>
              )}
            </>
          )}

          {route === 'tree' && current && (
            <div className="mx-1 hidden h-4 w-px bg-ink/10 dark:bg-zinc-800 lg:block" />
          )}

          {route === 'tree' && current && onToggleEditMode && (
            <button
              type="button"
              onClick={onToggleEditMode}
              title={editMode ? t('canvas.doneEditing') : t('canvas.edit')}
              aria-pressed={editMode}
              className={cn(
                'inline-flex h-8 touch-manipulation items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition',
                editMode
                  ? 'border-sepia/40 bg-sepia text-parchment shadow-sm dark:border-sepia/60 dark:bg-sepia dark:text-parchment'
                  : 'border-ink/10 bg-white/70 text-ink hover:border-ink/20 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-100 dark:hover:border-zinc-700 dark:hover:bg-zinc-800',
              )}
            >
              {editMode ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <Pencil className="h-3.5 w-3.5 text-sepia dark:text-sepia-400" />
              )}
              <span>{editMode ? t('canvas.doneEditing') : t('canvas.edit')}</span>
            </button>
          )}

          {route === 'tree' && current && (
            /* Custom Language Switcher Popover */
            <div className="relative" ref={langRef}>
              <button
                type="button"
                onClick={() => setLangOpen((value) => !value)}
                title={`Canvas language: ${modeLabel}`}
                className="inline-flex h-8 touch-manipulation items-center gap-1.5 rounded-lg border border-ink/10 bg-white/70 px-2.5 text-xs font-semibold text-ink transition hover:border-ink/20 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-100 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
              >
                <Languages className="h-3.5 w-3.5 text-ink/60 dark:text-zinc-400" />
                <span className="max-w-[75px] truncate xl:max-w-[120px]">
                  {modeLabel}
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
              className="relative hidden lg:inline-flex h-8 w-8 touch-manipulation items-center justify-center rounded-lg border border-ink/10 bg-white/70 text-ink/70 transition hover:bg-white hover:text-ink dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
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
            onClick={() => setLocale(locale === 'hi' ? 'en' : 'hi')}
            title={t('navbar.language')}
            aria-label={t('navbar.language')}
            className="inline-flex h-8 touch-manipulation items-center gap-1.5 rounded-lg border border-ink/10 bg-white/70 px-2.5 text-xs font-semibold text-ink transition hover:border-ink/20 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-100 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
          >
            <Languages className="h-3.5 w-3.5 text-ink/60 dark:text-zinc-400" />
            <span>{isHindi ? 'हिन्दी' : 'English'}</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-8 w-8 touch-manipulation items-center justify-center rounded-lg border border-ink/10 bg-white/70 text-ink/70 transition hover:bg-white hover:text-ink dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <div className="relative ml-0.5" ref={menuRef}>
            {user ? (
              <button
                type="button"
                onClick={() => setMenuOpen((value) => !value)}
                className="relative inline-flex h-8 touch-manipulation items-center gap-2 rounded-full border border-ink/10 bg-white/70 pl-1 pr-2.5 transition hover:border-sepia/40 dark:border-zinc-800 dark:bg-zinc-900/70 dark:hover:border-zinc-700"
              >
                <span className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full bg-sepia/15 text-[10px] font-semibold text-sepia">
                  {user.avatarUrl ? (
                    <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    initials(user.name)
                  )}
                </span>
                <span className="hidden max-w-[100px] truncate text-xs font-medium text-ink dark:text-zinc-100 xl:inline">
                  {user.name}
                </span>
                {user.plan && user.plan !== 'free' && (
                  <span className="rounded-full bg-sepia/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-sepia dark:text-sepia-300">
                    {user.plan === 'patron' ? 'Decade Vault' : 'Pro'}
                  </span>
                )}
                <ChevronDown className="h-3 w-3 text-ink/40 dark:text-zinc-500" />
                {canDelete && unseenBinCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold leading-none text-white">
                    {unseenBinCount > 99 ? '99+' : unseenBinCount}
                  </span>
                )}
              </button>
            ) : authChecking ? (
              <div className="h-8 w-20 rounded-full bg-ink/5 dark:bg-zinc-800/60 animate-pulse" />
            ) : (
              <div className="flex items-center gap-1.5">
                {onGoPricing && (
                  <button
                    type="button"
                    onClick={onGoPricing}
                    title="View plans & pricing"
                    data-ml-goal="pricing_view_click"
                    className={cn(
                      'inline-flex h-8 touch-manipulation items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium transition',
                      route === 'pricing'
                        ? 'border-sepia/40 bg-sepia/10 font-semibold text-sepia dark:border-sepia/50 dark:bg-sepia/20'
                        : 'border-ink/10 bg-white/70 text-ink/75 hover:border-ink/20 hover:bg-white hover:text-ink dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100',
                    )}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-sepia" />
                    <span className="hidden xl:inline">Pricing</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onSignIn}
                  data-ml-goal="signup_click"
                  className="inline-flex h-8 touch-manipulation items-center rounded-full bg-ink px-3.5 text-xs font-medium text-parchment transition hover:opacity-90 dark:bg-zinc-100 dark:text-zinc-900"
                >
                  Sign in
                </button>
              </div>
            )}

            {menuOpen && user && (
              <div className="absolute right-0 top-full z-50 mt-1.5 w-56 overflow-hidden rounded-xl border border-ink/10 bg-white/95 p-1.5 shadow-xl backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
                <div className="border-b border-ink/5 px-3 py-2 dark:border-zinc-800">
                  <p className="truncate text-xs font-semibold text-ink dark:text-zinc-100">
                    {user.name}
                  </p>
                  <p className="truncate text-[10px] text-ink/50 dark:text-zinc-400">
                    {user.email}
                  </p>
                </div>
                <div className="pt-1">{renderUserMenuItems()}</div>
              </div>
            )}
          </div>

          {!user && environment !== 'production' && (
            <button
              type="button"
              onClick={onDevSignIn}
              className="hidden h-8 touch-manipulation items-center rounded-lg border border-dashed border-ink/20 px-2 text-[10px] font-medium text-ink/50 transition hover:border-ink/40 hover:text-ink dark:border-zinc-700 dark:text-zinc-400 dark:hover:border-zinc-500 dark:hover:text-zinc-200 lg:inline-flex"
              title="Sign in with a local developer account"
            >
              Dev login
            </button>
          )}
        </div>

        {/* Mobile controls */}
        <div className="flex items-center gap-1.5 lg:hidden">
          {route === 'tree' && current && onToggleEditMode && (
            <button
              type="button"
              onClick={onToggleEditMode}
              title={editMode ? t('canvas.doneEditing') : t('canvas.edit')}
              aria-label={editMode ? t('canvas.doneEditing') : t('canvas.edit')}
              aria-pressed={editMode}
              className={cn(
                'inline-flex h-8 touch-manipulation items-center justify-center gap-1 rounded-lg border text-xs font-semibold transition',
                'w-8 sm:w-auto px-0 sm:px-2.5',
                editMode
                  ? 'border-sepia/40 bg-sepia text-parchment shadow-sm dark:border-sepia/60 dark:bg-sepia dark:text-parchment'
                  : 'border-ink/10 bg-white/70 text-ink hover:border-ink/20 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-100 dark:hover:border-zinc-700 dark:hover:bg-zinc-800',
              )}
            >
              {editMode ? (
                <Check className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <Pencil className="h-3.5 w-3.5 shrink-0 text-sepia dark:text-sepia-400" />
              )}
              <span className="hidden sm:inline text-[11px] font-semibold">
                {editMode ? t('canvas.doneEditing') : t('canvas.edit')}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setLocale(locale === 'hi' ? 'en' : 'hi')}
            title={t('navbar.language')}
            aria-label={t('navbar.language')}
            className="inline-flex h-8 w-8 sm:w-auto touch-manipulation items-center justify-center gap-1 rounded-lg border border-ink/10 bg-white/70 px-0 sm:px-2 text-xs font-semibold text-ink transition hover:border-ink/20 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-100 dark:hover:border-zinc-700 dark:hover:bg-zinc-800"
          >
            <Languages className="h-3.5 w-3.5 shrink-0 text-ink/60 dark:text-zinc-400" />
            <span className="hidden sm:inline text-[11px] font-semibold">
              {isHindi ? 'हिन्दी' : 'EN'}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-8 w-8 touch-manipulation items-center justify-center rounded-lg border border-ink/10 bg-white/70 text-ink/70 transition hover:bg-white hover:text-ink dark:border-zinc-800 dark:bg-zinc-900/70 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {user ? (
            <div className="relative" ref={mobileMenuRef}>
              <button
                type="button"
                onClick={() => setMobileMenuOpen((value) => !value)}
                aria-label="Open user menu"
                className="relative inline-flex h-8 w-8 touch-manipulation items-center justify-center rounded-full border border-ink/10 bg-white/70 transition hover:border-sepia/40 dark:border-zinc-800 dark:bg-zinc-900/70 dark:hover:border-zinc-700"
              >
                <span className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-full bg-sepia/15 text-[10px] font-semibold text-sepia">
                  {user.avatarUrl ? (
                    <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    initials(user.name)
                  )}
                </span>
                {canDelete && unseenBinCount > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold leading-none text-white">
                    {unseenBinCount > 99 ? '99+' : unseenBinCount}
                  </span>
                )}
              </button>

              {mobileMenuOpen && (
                <div className="absolute right-0 top-full z-50 mt-1.5 w-56 overflow-hidden rounded-xl border border-ink/10 bg-white/95 p-1.5 shadow-xl backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
                  <div className="border-b border-ink/5 px-3 py-2 dark:border-zinc-800">
                    <p className="truncate text-xs font-semibold text-ink dark:text-zinc-100">
                      {user.name}
                    </p>
                    <p className="truncate text-[10px] text-ink/50 dark:text-zinc-400">
                      {user.email}
                    </p>
                  </div>
                  <div className="pt-1">{renderUserMenuItems()}</div>
                </div>
              )}
            </div>
          ) : authChecking ? (
            <div className="h-8 w-16 rounded-full bg-ink/5 dark:bg-zinc-800/60 animate-pulse" />
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              data-ml-goal="signup_click"
              className="inline-flex h-8 touch-manipulation items-center rounded-full bg-ink px-3 text-xs font-medium text-parchment transition hover:opacity-90 dark:bg-zinc-100 dark:text-zinc-900"
            >
              Sign in
            </button>
          )}
        </div>
      </div>

      {/* Mobile slide-over sidebar */}
      {mobileOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] lg:hidden">
            {/* Backdrop */}
            <div
              className="fixed inset-0 bg-black/60 backdrop-blur-sm transition-opacity"
              onClick={() => setMobileOpen(false)}
              aria-hidden
            />
            {/* Slide-over Aside */}
            <aside className="fixed inset-y-0 left-0 z-[101] flex h-[100dvh] w-[85%] max-w-xs sm:max-w-sm flex-col border-r border-ink/10 bg-[#f6f1e7] shadow-2xl dark:border-zinc-800 dark:bg-[#0c0c0e]">
              <div className="flex items-center justify-between border-b border-ink/10 px-4 py-3 dark:border-zinc-800">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-ink/5 bg-ink/5 text-ink dark:border-zinc-700/60 dark:bg-zinc-800 dark:text-zinc-100">
                    <Trees className="h-4 w-4" />
                  </span>
                  <span className="font-display text-base font-semibold tracking-tight text-ink dark:text-zinc-100">
                    Lineage
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  aria-label="Close menu"
                  className="inline-flex h-8 w-8 touch-manipulation items-center justify-center rounded-lg text-ink/60 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 min-h-0 space-y-4 overflow-y-auto px-3.5 py-4 overscroll-contain custom-scrollbar">
                {/* Current Lineage Card */}
                {current && (
                  <section className="space-y-1.5">
                    <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-ink/40 dark:text-zinc-500">
                      Current lineage
                    </p>
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-ink/10 bg-white px-3 py-2.5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-ink dark:text-zinc-100">
                          {current.name}
                        </p>
                        {current.description && (
                          <p className="truncate text-[11px] text-ink/50 dark:text-zinc-400">
                            {current.description}
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span
                          className={cn(
                            'rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize',
                            visibility === 'public'
                              ? 'border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                              : visibility === 'unlisted'
                                ? 'border-sky-500/20 bg-sky-500/10 text-sky-700 dark:text-sky-400'
                                : 'border-ink/10 bg-ink/5 text-ink/60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400',
                          )}
                        >
                          {visibility}
                        </span>
                        {canEdit && onEditLineage && (
                          <button
                            type="button"
                            onClick={() => runAndCloseSidebar(onEditLineage)}
                            title="Edit lineage name & settings"
                            className="relative flex h-8 w-8 min-h-[32px] min-w-[32px] items-center justify-center rounded-lg text-ink/60 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200 touch-manipulation after:absolute after:-inset-1.5 after:content-['']"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  </section>
                )}

                {/* Tree Actions (Priority section when viewing a tree) */}
                {(current || route === 'tree') && (
                  <section className="space-y-1.5">
                    <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-ink/40 dark:text-zinc-500">
                      Tree actions
                    </p>
                    <div className="space-y-1">
                      {/* Auto-align */}
                      <button
                        type="button"
                        onClick={() => runAndCloseSidebar(onAutoAlign)}
                        className="flex min-h-[42px] w-full touch-manipulation items-center gap-2.5 rounded-xl border border-ink/10 bg-white px-3 py-2 text-left text-sm font-medium text-ink shadow-sm transition hover:border-ink/20 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                      >
                        <Wand2 className="h-4 w-4 text-sepia dark:text-sepia-300" />
                        <span>{t('navbar.autoAlign')}</span>
                      </button>

                      {/* Relationships Toggle */}
                      <button
                        type="button"
                        onClick={onToggleRelationships}
                        aria-pressed={showRelationships}
                        className={cn(
                          'flex min-h-[42px] w-full touch-manipulation items-center justify-between rounded-xl border px-3 py-2 text-left text-sm font-medium shadow-sm transition',
                          showRelationships
                            ? 'border-sepia/30 bg-sepia/15 text-sepia dark:border-sepia/40 dark:bg-sepia/25 dark:text-sepia-200'
                            : 'border-ink/10 bg-white text-ink hover:border-ink/20 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800',
                        )}
                      >
                        <span className="flex items-center gap-2.5">
                          <Waypoints className="h-4 w-4" />
                          <span>{t('navbar.relationships')}</span>
                        </span>
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider',
                            showRelationships
                              ? 'bg-sepia/20 text-sepia dark:bg-sepia/30 dark:text-sepia-200'
                              : 'bg-ink/10 text-ink/60 dark:bg-zinc-800 dark:text-zinc-400',
                          )}
                        >
                          {showRelationships ? 'On' : 'Off'}
                        </span>
                      </button>

                      {/* Share */}
                      <button
                        type="button"
                        onClick={() => runAndCloseSidebar(onShare)}
                        className="flex min-h-[42px] w-full touch-manipulation items-center gap-2.5 rounded-xl border border-ink/10 bg-white px-3 py-2 text-left text-sm font-medium text-ink shadow-sm transition hover:border-ink/20 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                      >
                        <Share2 className="h-4 w-4 text-sepia dark:text-sepia-300" />
                        <span>{t('navbar.share')}</span>
                      </button>

                      {/* Manage Members */}
                      {showAdmins && (
                        <button
                          type="button"
                          onClick={() => runAndCloseSidebar(onOpenAdmins)}
                          className="flex min-h-[42px] w-full touch-manipulation items-center gap-2.5 rounded-xl border border-ink/10 bg-white px-3 py-2 text-left text-sm font-medium text-ink shadow-sm transition hover:border-ink/20 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                        >
                          <ShieldCheck className="h-4 w-4 text-sepia dark:text-sepia-300" />
                          <span>{t('navbar.members')}</span>
                        </button>
                      )}

                      {/* Export */}
                      {onExport && (
                        <button
                          type="button"
                          onClick={() => runAndCloseSidebar(onExport)}
                          className="flex min-h-[42px] w-full touch-manipulation items-center gap-2.5 rounded-xl border border-ink/10 bg-white px-3 py-2 text-left text-sm font-medium text-ink shadow-sm transition hover:border-ink/20 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                        >
                          <Download className="h-4 w-4 text-sepia dark:text-sepia-300" />
                          <span>{t('navbar.exportLineage')}</span>
                        </button>
                      )}

                      {/* Recycle Bin */}
                      {canDelete && (
                        <button
                          type="button"
                          onClick={() => runAndCloseSidebar(onOpenBin)}
                          className="flex min-h-[42px] w-full touch-manipulation items-center justify-between rounded-xl border border-ink/10 bg-white px-3 py-2 text-left text-sm font-medium text-ink shadow-sm transition hover:border-ink/20 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                        >
                          <span className="flex items-center gap-2.5">
                            <Trash2 className="h-4 w-4 text-red-500" />
                            <span>{t('navbar.recycleBin')}</span>
                          </span>
                          {unseenBinCount > 0 && (
                            <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[9px] font-bold leading-none text-white">
                              {unseenBinCount > 99 ? '99+' : unseenBinCount}
                            </span>
                          )}
                        </button>
                      )}

                      {/* My Proposals */}
                      {onOpenMyProposals && (
                        <button
                          type="button"
                          onClick={() => runAndCloseSidebar(onOpenMyProposals)}
                          className="flex min-h-[42px] w-full touch-manipulation items-center justify-between rounded-xl border border-ink/10 bg-white px-3 py-2 text-left text-sm font-medium text-ink shadow-sm transition hover:border-ink/20 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                        >
                          <span className="flex items-center gap-2.5">
                            <ClipboardList className="h-4 w-4 text-sepia dark:text-sepia-300" />
                            <span>{t('navbar.myProposals')}</span>
                          </span>
                          {(myProposalRejectedCount > 0 || myProposalPendingCount > 0) && (
                            <span
                              className={cn(
                                'flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[9px] font-bold leading-none text-white',
                                myProposalRejectedCount > 0 ? 'bg-rose-600' : 'bg-amber-500',
                              )}
                            >
                              {myProposalRejectedCount > 0
                                ? myProposalRejectedCount
                                : myProposalPendingCount}
                            </span>
                          )}
                        </button>
                      )}
                    </div>

                    {/* Canvas Names selector */}
                    {current && (
                      <div className="mt-2 rounded-xl border border-ink/10 bg-white/80 p-2 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/80">
                        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink/50 dark:text-zinc-400">
                          Canvas names
                        </p>
                        <div className="grid grid-cols-3 gap-1">
                          {(
                            [
                              {
                                value: 'primary' as const,
                                label: current.primaryLanguage || 'Primary',
                              },
                              { value: 'both' as const, label: 'Both' },
                              {
                                value: 'secondary' as const,
                                label: current.secondaryLanguage || 'Native',
                              },
                            ] as const
                          ).map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                onNameDisplayChange(opt.value);
                                setMobileOpen(false);
                              }}
                              className={cn(
                                'rounded-lg py-1.5 text-center text-xs font-medium transition',
                                nameDisplayMode === opt.value
                                  ? 'bg-sepia text-parchment shadow-sm dark:bg-sepia-600'
                                  : 'bg-white text-ink/70 hover:bg-ink/5 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700',
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </section>
                )}

                {/* Navigation & Lineage Switcher */}
                <section className="space-y-1.5">
                  <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-ink/40 dark:text-zinc-500">
                    Navigation
                  </p>
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => runAndCloseSidebar(onGoHome)}
                      className="flex min-h-[40px] w-full touch-manipulation items-center gap-2.5 rounded-xl border border-ink/10 bg-white px-3 py-2 text-left text-xs font-medium text-ink shadow-sm transition hover:border-ink/20 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <LayoutGrid className="h-4 w-4 text-ink/60 dark:text-zinc-400" />
                      <span>{t('navbar.dashboard')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runAndCloseSidebar(onCreateLineage)}
                      className="flex min-h-[40px] w-full touch-manipulation items-center gap-2.5 rounded-xl border border-ink/10 bg-white px-3 py-2 text-left text-xs font-medium text-ink shadow-sm transition hover:border-ink/20 hover:bg-white dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <Plus className="h-4 w-4 text-ink/60 dark:text-zinc-400" />
                      <span>{t('navbar.createLineage')}</span>
                    </button>
                  </div>

                  {lineages.length > 1 && (
                    <div className="space-y-1 pt-1.5">
                      <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-ink/40 dark:text-zinc-500">
                        {t('navbar.switchLineage')}
                      </p>
                      <div className="max-h-36 space-y-1 overflow-y-auto custom-scrollbar">
                        {lineages.map((lineage) => {
                          const isActive = current && lineage.id === current.id;
                          return (
                            <button
                              key={lineage.id}
                              type="button"
                              onClick={() =>
                                runAndCloseSidebar(() => onSelectLineage(lineage.id))
                              }
                              className={cn(
                                'flex w-full touch-manipulation items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition',
                                isActive
                                  ? 'bg-sepia/15 font-semibold text-sepia dark:bg-sepia/25 dark:text-sepia-200'
                                  : 'text-ink/70 hover:bg-ink/5 hover:text-ink dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100',
                              )}
                            >
                              <span className="truncate">{lineage.name}</span>
                              {isActive && <Check className="h-3.5 w-3.5 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </section>

                {/* Preferences & Account */}
                <section className="space-y-2 border-t border-ink/10 pt-3 dark:border-zinc-800">
                  <p className="px-1 text-[10px] font-semibold uppercase tracking-wider text-ink/40 dark:text-zinc-500">
                    Preferences
                  </p>

                  {onGoPricing && (
                    <button
                      type="button"
                      onClick={() => runAndCloseSidebar(onGoPricing)}
                      data-ml-goal="pricing_view_click"
                      className={cn(
                        'flex min-h-[40px] w-full touch-manipulation items-center gap-2.5 rounded-xl border px-3 py-2 text-left text-xs font-medium shadow-sm transition',
                        route === 'pricing'
                          ? 'border-sepia/40 bg-sepia/10 font-semibold text-sepia dark:border-sepia/50 dark:bg-sepia/20'
                          : 'border-ink/10 bg-white text-ink/75 hover:border-ink/20 hover:text-ink dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100',
                      )}
                    >
                      <Sparkles className="h-4 w-4 text-sepia" />
                      <span>{t('navbar.plansAndPricing')}</span>
                    </button>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setLocale(locale === 'hi' ? 'en' : 'hi')}
                      className="flex min-h-[38px] touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-ink/10 bg-white py-2 text-xs font-semibold text-ink shadow-sm transition hover:border-ink/20 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                    >
                      <Languages className="h-3.5 w-3.5 text-ink/60 dark:text-zinc-400" />
                      <span>{isHindi ? 'हिन्दी' : 'English'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleTheme}
                      className="flex min-h-[38px] touch-manipulation items-center justify-center gap-1.5 rounded-xl border border-ink/10 bg-white py-2 text-xs font-semibold text-ink shadow-sm transition hover:border-ink/20 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
                    >
                      {theme === 'dark' ? (
                        <>
                          <Sun className="h-3.5 w-3.5 text-amber-500" />
                          <span>Light</span>
                        </>
                      ) : (
                        <>
                          <Moon className="h-3.5 w-3.5 text-indigo-500" />
                          <span>Dark</span>
                        </>
                      )}
                    </button>
                  </div>

                  {/* Account Section */}
                  {user ? (
                    <div className="rounded-xl border border-ink/10 bg-white p-2.5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                      <div className="flex items-center gap-2.5">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-sepia/15 text-xs font-semibold text-sepia">
                          {user.avatarUrl ? (
                            <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
                          ) : (
                            initials(user.name)
                          )}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-semibold text-ink dark:text-zinc-100">
                            {user.name}
                          </p>
                          <p className="truncate text-[10px] text-ink/50 dark:text-zinc-400">
                            {user.email}
                          </p>
                        </div>
                        {user.plan && user.plan !== 'free' && (
                          <span className="rounded-full bg-sepia/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-sepia dark:text-sepia-300">
                            {user.plan === 'patron' ? 'Decade Vault' : 'Pro'}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setMobileOpen(false);
                          onLogout();
                        }}
                        className="mt-2.5 flex min-h-[36px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-lg border border-red-200 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50 dark:border-red-900/40 dark:text-red-400 dark:hover:bg-red-950/40"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        <span>{t('common.signOut')}</span>
                      </button>
                    </div>
                  ) : authChecking ? (
                    <div className="h-10 w-full rounded-xl bg-ink/5 dark:bg-zinc-800/60 animate-pulse" />
                  ) : (
                    <div className="space-y-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => runAndCloseSidebar(onSignIn)}
                        className="flex min-h-[40px] w-full touch-manipulation items-center justify-center gap-2 rounded-xl bg-ink py-2.5 text-xs font-semibold text-parchment shadow-md transition hover:opacity-90 dark:bg-zinc-100 dark:text-zinc-900"
                      >
                        <span>Sign in</span>
                      </button>
                      {!user && environment !== 'production' && (
                        <button
                          type="button"
                          onClick={() => runAndCloseSidebar(onDevSignIn)}
                          className="flex min-h-[36px] w-full touch-manipulation items-center justify-center gap-1.5 rounded-lg border border-dashed border-ink/20 py-1.5 text-xs font-medium text-ink/60 transition hover:border-ink/40 hover:text-ink dark:border-zinc-700 dark:text-zinc-400"
                        >
                          Dev login
                        </button>
                      )}
                    </div>
                  )}
                </section>
              </div>
            </aside>
          </div>,
          document.body,
        )}
    </header>
  );
}
