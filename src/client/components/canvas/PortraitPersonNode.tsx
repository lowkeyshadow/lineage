import { useRef, useState, type CSSProperties } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Plus, UserRound, X } from 'lucide-react';
import type { Person, Proposal, RelationKind } from '../../lib/types';
import type { PersonBirthOrderInfo } from '../../lib/layout';
import { cn, getPhotoUrl, initials, personImage } from '../../lib/utils';
import { useLocale } from '../../hooks/useLocale';

export interface PersonNodeData extends Record<string, unknown> {
  person: Person;
  pendingCount: number;
  canEdit: boolean;
  canApprove?: boolean;
  nameDisplayMode?: 'primary' | 'both' | 'secondary';
  isDraft?: boolean;
  draftLabel?: string;
  hasPendingUpdate?: boolean;
  isProposedNew?: boolean;
  isProposedRejected?: boolean;
  hasRejectedUpdate?: boolean;
  isDesktop?: boolean;
  isCanvasDragging?: () => boolean;
  connectPickMode?: boolean;
  onPickPerson?: (personId: string) => void;
  pendingProposal?: Proposal;
  birthOrder?: PersonBirthOrderInfo;
  showBirthOrder?: boolean;
  onUpdateBirthOrder?: (personId: string, newOrder: number) => Promise<void> | void;
  onAddRelation: (
    anchorPersonId: string,
    relation: RelationKind,
    gender?: 'male' | 'female',
  ) => void;
  onOpenPerson: (person: Person) => void;
  onDismissProposal?: (proposalId: string) => void | Promise<void>;
}

export type PersonNode = Node<PersonNodeData, 'person'>;

type Side = 'top' | 'bottom' | 'left' | 'right';

interface RelationOption {
  label: string;
  relation: RelationKind;
  gender?: 'male' | 'female';
}

const OPTIONS: Record<Side, RelationOption[]> = {
  top: [
    { label: 'Father', relation: 'parent', gender: 'male' },
    { label: 'Mother', relation: 'parent', gender: 'female' },
  ],
  bottom: [
    { label: 'Son', relation: 'child', gender: 'male' },
    { label: 'Daughter', relation: 'child', gender: 'female' },
  ],
  left: [{ label: 'Spouse / partner', relation: 'spouse' }],
  right: [{ label: 'Sibling', relation: 'sibling' }],
};

const SIDE_BUTTON: Record<Side, string> = {
  top: '-top-3 left-1/2 -translate-x-1/2',
  bottom: '-bottom-3 left-1/2 -translate-x-1/2',
  left: '-left-3 top-1/2 -translate-y-1/2',
  right: '-right-3 top-1/2 -translate-y-1/2',
};

const SIDE_MENU: Record<Side, string> = {
  top: 'bottom-full left-1/2 mb-3 -translate-x-1/2',
  bottom: 'top-full left-1/2 mt-3 -translate-x-1/2',
  left: 'right-full top-1/2 mr-3 -translate-y-1/2',
  right: 'left-full top-1/2 ml-3 -translate-y-1/2',
};

function handleStyle(): CSSProperties {
  return {
    width: 14,
    height: 14,
    opacity: 0,
    background: 'transparent',
    border: 'none',
    pointerEvents: 'all',
  };
}

export function PortraitPersonNode({ data, selected }: NodeProps<PersonNode>) {
  const [openMenu, setOpenMenu] = useState<Side | null>(null);
  const { isHindi, t } = useLocale();
  const {
    person,
    pendingCount,
    canEdit,
    canApprove,
    nameDisplayMode = 'primary',
    isDraft,
    draftLabel,
    hasPendingUpdate,
    isProposedNew,
    isProposedRejected: dataIsProposedRejected,
    hasRejectedUpdate: dataHasRejectedUpdate,
    isDesktop = true,
    isCanvasDragging,
    connectPickMode = false,
    onPickPerson,
    pendingProposal,
    birthOrder,
    showBirthOrder,
    onUpdateBirthOrder,
    onAddRelation,
    onOpenPerson,
    onDismissProposal,
  } = data;
  const resolvePhoto = (): string | null => {
    if (person.photoKey) {
      const url = getPhotoUrl(person.photoKey);
      if (url) return url;
    }
    const prop = pendingProposal ?? (person.pendingProposal as Proposal | undefined);
    if (prop?.changes) {
      const change = prop.changes.find(
        (c) =>
          c.entity === 'person' &&
          (c.action === 'create' || c.action === 'update' || c.entityId === person.id),
      );
      if (change?.payload) {
        const payload =
          typeof change.payload === 'string'
            ? (() => {
                try {
                  const p = JSON.parse(change.payload);
                  return typeof p === 'object' && p !== null ? p : {};
                } catch {
                  return {};
                }
              })()
            : (change.payload as Record<string, unknown>);
        if (typeof payload.photoKey === 'string' && payload.photoKey.trim().length > 0) {
          const url = getPhotoUrl(payload.photoKey.trim());
          if (url) return url;
        }
      }
    }
    return personImage(person);
  };
  const image = resolvePhoto();
  const isDeceased = Boolean(person.deathDate);
  let displayName = person.name;
  let subtitleName: string | null = null;

  if (nameDisplayMode === 'secondary') {
    displayName = person.nameAlt?.trim() || person.name;
    subtitleName = null;
  } else if (nameDisplayMode === 'both') {
    if (isHindi) {
      displayName = person.nameAlt?.trim() || person.name;
      subtitleName =
        person.nameAlt?.trim() && person.name !== person.nameAlt.trim()
          ? person.name
          : null;
    } else {
      displayName = person.name;
      subtitleName = person.nameAlt?.trim() || null;
    }
  } else {
    // 'primary'
    if (isHindi && person.nameAlt?.trim()) {
      displayName = person.nameAlt.trim();
    } else {
      displayName = person.name;
    }
    subtitleName = null;
  }
  const isProposedRejected =
    Boolean(dataIsProposedRejected) || Boolean(person.isProposedRejected);
  const hasRejectedUpdate =
    Boolean(dataHasRejectedUpdate) || Boolean(person.hasRejectedUpdate);

  const getRelationOptions = (side: Side): RelationOption[] => {
    switch (side) {
      case 'top':
        return [
          { label: t('relations.father'), relation: 'parent', gender: 'male' },
          { label: t('relations.mother'), relation: 'parent', gender: 'female' },
        ];
      case 'bottom':
        return [
          { label: t('relations.son'), relation: 'child', gender: 'male' },
          { label: t('relations.daughter'), relation: 'child', gender: 'female' },
        ];
      case 'left':
        return [{ label: t('relations.spousePartner'), relation: 'spouse' }];
      case 'right':
        return [{ label: t('relations.sibling'), relation: 'sibling' }];
    }
  };

  const choose = (side: Side, option: RelationOption) => {
    setOpenMenu(null);
    onAddRelation(person.id, option.relation, option.gender);
  };

  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const didDragRef = useRef(false);

  const openDetails = () => {
    if (connectPickMode) {
      onPickPerson?.(person.id);
      return;
    }
    onOpenPerson(person);
  };

  const handleCardPointerDown = (event: React.PointerEvent) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    didDragRef.current = false;
    pointerStartRef.current = { x: event.clientX, y: event.clientY };
  };

  const handleCardPointerMove = (event: React.PointerEvent) => {
    const start = pointerStartRef.current;
    if (!start) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 7) {
      didDragRef.current = true;
    }
  };

  const handleCardPointerUp = (event: React.PointerEvent) => {
    const start = pointerStartRef.current;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 7) {
      didDragRef.current = true;
    }
    pointerStartRef.current = null;
  };

  const handleCardPointerCancel = () => {
    pointerStartRef.current = null;
    didDragRef.current = true;
  };

  const handleCardClick = (event: React.MouseEvent) => {
    if (didDragRef.current || (isCanvasDragging && isCanvasDragging())) {
      event.preventDefault();
      event.stopPropagation();
      didDragRef.current = false;
      return;
    }
    event.stopPropagation();
    openDetails();
  };

  const handleCardKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openDetails();
    }
  };

  return (
    <div
      className={cn('group relative w-[236px]')}
      onMouseLeave={() => setOpenMenu(null)}
    >
      {(['top', 'bottom', 'left', 'right'] as Side[]).map((side) => {
        const pos =
          side === 'top'
            ? Position.Top
            : side === 'bottom'
              ? Position.Bottom
              : side === 'left'
                ? Position.Left
                : Position.Right;

        return (
          <div key={`handles-${side}`}>
            <Handle
              id={`${side}-target`}
              type="target"
              position={pos}
              style={handleStyle()}
              isConnectable={Boolean(isDesktop)}
            />
            <Handle
              id={`${side}-source`}
              type="source"
              position={pos}
              style={handleStyle()}
              isConnectable={Boolean(isDesktop)}
            />
          </div>
        );
      })}

      {!isProposedNew && (
        <>
          {(['top', 'bottom', 'left', 'right'] as Side[]).map((side) => (
            <button
              key={side}
              type="button"
              data-action-btn="true"
              data-no-open="true"
              title={
                side === 'top'
                  ? 'Add parent'
                  : side === 'bottom'
                    ? 'Add child'
                    : side === 'left'
                      ? 'Add spouse or partner'
                      : 'Add sibling'
              }
              aria-label={
                side === 'top'
                  ? 'Add parent'
                  : side === 'bottom'
                    ? 'Add child'
                    : side === 'left'
                      ? 'Add spouse or partner'
                      : 'Add sibling'
              }
              onPointerDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                setOpenMenu((current) => (current === side ? null : side));
              }}
              className={cn(
                'nodrag nopan absolute z-30 flex h-6 w-6 items-center justify-center rounded-full border border-ink/15 bg-parchment text-ink shadow-md transition dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100 touch-manipulation',
                'after:absolute after:-inset-2.5 after:content-[\'\']',
                isDesktop
                  ? 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto focus:opacity-100 focus:pointer-events-auto transition-opacity duration-150'
                  : 'opacity-90 hover:opacity-100',
                '[@media(hover:none)]:opacity-90 [@media(hover:none)]:pointer-events-auto',
                (selected || openMenu === side) && '!opacity-100 !pointer-events-auto scale-105',
                SIDE_BUTTON[side],
              )}
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
            </button>
          ))}

          {openMenu && (
            <div
              data-no-open="true"
              className={cn(
                'nodrag nopan absolute z-50 flex min-w-[150px] flex-col gap-1 rounded-xl border border-ink/10 bg-white/95 p-1.5 shadow-xl backdrop-blur dark:border-zinc-700 dark:bg-zinc-800/95',
                SIDE_MENU[openMenu],
              )}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={(event) => event.stopPropagation()}
            >
              {getRelationOptions(openMenu).map((option) => (
                <button
                  key={option.label}
                  type="button"
                  data-action-btn="true"
                  data-no-open="true"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    choose(openMenu, option);
                  }}
                   className="nodrag nopan inline-flex shrink-0 min-h-[38px] items-center gap-1.5 rounded-lg px-3 sm:px-2.5 py-2 sm:py-1.5 text-xs font-medium text-ink transition hover:bg-parchment dark:text-zinc-100 dark:hover:bg-zinc-700 touch-manipulation"
                >
                  {option.label}
                </button>
              ))}
            </div>
          )}
        </>
      )}

      {Boolean(canApprove) && pendingCount > 1 && (
        <div
          className={cn(
            'absolute -right-2 -top-2 z-20 flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold text-white shadow-md ring-2 ring-parchment dark:ring-zinc-900',
            hasPendingUpdate ? 'bg-emerald-500' : 'bg-amber-500',
          )}
          title={`${pendingCount} pending proposal changes`}
        >
          {pendingCount}
        </div>
      )}

      {(isProposedRejected || hasRejectedUpdate) &&
        pendingProposal &&
        onDismissProposal && (
          <button
            type="button"
            data-no-open="true"
            title={t('common.dismiss')}
            aria-label={t('common.dismiss')}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              void onDismissProposal(pendingProposal.id);
            }}
            className="nodrag nopan absolute -right-2 -top-2 z-30 flex h-6 w-6 items-center justify-center rounded-full bg-rose-600 text-white shadow-md ring-2 ring-parchment transition hover:scale-110 hover:bg-rose-700 active:scale-95 dark:ring-zinc-900 after:absolute after:-inset-2.5 after:content-[''] touch-manipulation"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2.5} />
          </button>
        )}

      <div
        role="button"
        tabIndex={0}
        onPointerDown={handleCardPointerDown}
        onPointerMove={handleCardPointerMove}
        onPointerUp={handleCardPointerUp}
        onPointerCancel={handleCardPointerCancel}
        onClick={handleCardClick}
        onKeyDown={handleCardKeyDown}
        className={cn(
          'relative flex w-full flex-col overflow-hidden rounded-2xl border bg-white text-left transition-colors dark:bg-zinc-900 cursor-pointer select-none touch-none',
          'shadow-sm sm:shadow-[0_10px_30px_-18px_rgba(27,26,23,0.55)] hover:shadow-md sm:hover:shadow-[0_18px_40px_-20px_rgba(27,26,23,0.6)] dark:shadow-black/40',
          (isProposedRejected || hasRejectedUpdate) &&
            'border-rose-500 ring-2 ring-rose-400/50 shadow-rose-500/30 bg-rose-50/40 dark:bg-rose-950/30',
          !isProposedRejected &&
            !hasRejectedUpdate &&
            hasPendingUpdate &&
            'border-emerald-500 ring-2 ring-emerald-400/50 shadow-emerald-500/30 animate-pulse hover:animate-none',
          !isProposedRejected &&
            !hasRejectedUpdate &&
            isProposedNew &&
            'border-sky-500 ring-2 ring-sky-400/50 shadow-sky-500/30 bg-sky-50/40 dark:bg-sky-950/30 animate-pulse hover:animate-none',
          !isProposedRejected &&
            !hasRejectedUpdate &&
            !hasPendingUpdate &&
            !isProposedNew &&
            (selected
              ? 'border-sepia ring-2 ring-sepia/30'
              : 'border-ink/10 hover:border-sepia/50 dark:border-zinc-700 dark:hover:border-sepia/60'),
          isDraft &&
            'border-2 border-dashed border-sepia/60 bg-white/70 ring-2 ring-sepia/30 animate-pulse hover:animate-none hover:border-sepia hover:ring-sepia/50 dark:bg-zinc-900/70',
        )}
      >
        {isDraft ? (
          <>
            <div className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-sepia/30 bg-gradient-to-br from-[#f3ecdf] to-[#e2d5bf] dark:from-zinc-800 dark:to-zinc-800/60">
              <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-sepia/10 text-sepia dark:bg-sepia/20">
                <UserRound className="h-8 w-8" strokeWidth={1.5} />
                <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-sepia text-parchment shadow">
                  <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
                </span>
              </span>
            </div>
            <div className="px-3.5 pb-3.5 pt-3 text-center">
              <span className="inline-flex rounded-full bg-sepia/10 px-2.5 py-1 text-[11px] font-semibold text-sepia dark:bg-sepia/20 dark:text-sepia/90">
                {draftLabel ?? '+ Add Details'}
              </span>
              <p className="mt-1.5 text-[11px] text-ink/50 dark:text-zinc-400">
                Click to fill details
              </p>
            </div>
          </>
        ) : (
          <>
        <div className="relative m-2.5 mb-0 aspect-[3/4] overflow-hidden rounded-xl bg-gradient-to-br from-zinc-800 via-zinc-800 to-zinc-700">
          {image ? (
            <img
              src={image}
              alt={displayName}
              className="h-full w-full object-cover"
              loading="lazy"
              draggable={false}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <span className="font-display text-4xl tracking-wide text-zinc-400 dark:text-zinc-500">
                {initials(displayName)}
              </span>
            </div>
          )}
          {isDeceased && (
            <span className="absolute left-2 top-2 rounded-full bg-ink/70 px-2 py-0.5 text-[9px] font-medium uppercase tracking-[0.16em] text-parchment">
              {t('canvas.inMemory')}
            </span>
          )}
        </div>

        <div className="px-3.5 pb-3.5 pt-2.5">
          <h3 className="truncate font-display text-[17px] sm:text-[18px] font-bold leading-snug tracking-tight text-ink dark:text-zinc-100">
            {displayName}
          </h3>
          {subtitleName && (
            <p className="mt-0.5 truncate text-[12px] font-medium text-ink/60 dark:text-zinc-400">
              ({subtitleName})
            </p>
          )}
          {isProposedRejected && (
            <p className="mt-1.5 inline-flex rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
              {t('canvas.proposalRejected')}
            </p>
          )}
          {!isProposedRejected && hasRejectedUpdate && (
            <p className="mt-1.5 inline-flex rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300">
              {t('canvas.editRejected')}
            </p>
          )}
          {!isProposedRejected && !hasRejectedUpdate && hasPendingUpdate && (
            <p className="mt-1.5 inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              {t('canvas.proposedEdit')}
            </p>
          )}
          {!isProposedRejected && !hasRejectedUpdate && isProposedNew && (
            <p className="mt-1.5 inline-flex rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
              {t('canvas.proposedRelative')}
            </p>
          )}
        </div>
          </>
        )}
      </div>
    </div>
  );
}