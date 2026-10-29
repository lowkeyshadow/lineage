import { useState, useRef } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Link2, Plus, UserRound } from 'lucide-react';
import type { Person, Proposal, RelationKind } from '../../lib/types';
import { cn, initials, lifeSpan, personImage } from '../../lib/utils';

export interface PersonNodeData extends Record<string, unknown> {
  person: Person;
  pendingCount: number;
  canEdit: boolean;
  isDraft?: boolean;
  draftLabel?: string;
  hasPendingUpdate?: boolean;
  isProposedNew?: boolean;
  pendingProposal?: Proposal;
  showRelationships?: boolean;
  isConnectingSource?: boolean;
  connectingRelation?: RelationKind | null;
  onAddRelation: (
    anchorPersonId: string,
    relation: RelationKind,
    gender?: 'male' | 'female',
  ) => void;
  onStartConnecting?: (
    anchorPersonId: string,
    relation: RelationKind,
  ) => void;
  onSelectConnectTarget?: (targetPersonId: string) => void;
  onOpenPerson: (person: Person) => void;
}

export type PersonNode = Node<PersonNodeData, 'person'>;

type Side = 'top' | 'bottom' | 'left' | 'right';

interface RelationOption {
  label: string;
  relation: RelationKind;
  gender?: 'male' | 'female';
}

interface SideConfig {
  relation: RelationKind;
  adds: RelationOption[];
  connectLabel: string;
  handleColor: string;
  title: string;
}

const SIDE_CONFIG: Record<Side, SideConfig> = {
  top: {
    relation: 'parent',
    adds: [
      { label: 'Father', relation: 'parent', gender: 'male' },
      { label: 'Mother', relation: 'parent', gender: 'female' },
    ],
    connectLabel: 'Connect existing parent…',
    handleColor: '#8b6f47',
    title: 'Parent handle (drag dot to connect)',
  },
  bottom: {
    relation: 'child',
    adds: [
      { label: 'Son', relation: 'child', gender: 'male' },
      { label: 'Daughter', relation: 'child', gender: 'female' },
    ],
    connectLabel: 'Connect existing child…',
    handleColor: '#8b6f47',
    title: 'Child handle (drag dot to connect)',
  },
  left: {
    relation: 'spouse',
    adds: [{ label: 'Spouse / partner', relation: 'spouse' }],
    connectLabel: 'Connect existing spouse…',
    handleColor: '#b06a6a',
    title: 'Spouse handle (drag dot to connect)',
  },
  right: {
    relation: 'sibling',
    adds: [{ label: 'Sibling', relation: 'sibling' }],
    connectLabel: 'Connect existing sibling…',
    handleColor: '#6b7f8b',
    title: 'Sibling handle (drag dot to connect)',
  },
};

const SIDE_BUTTON: Record<Side, string> = {
  top: '-top-3 left-[calc(50%+18px)] -translate-x-1/2',
  bottom: '-bottom-3 left-[calc(50%+18px)] -translate-x-1/2',
  left: '-left-3 top-[calc(50%+18px)] -translate-y-1/2',
  right: '-right-3 top-[calc(50%+18px)] -translate-y-1/2',
};

const SIDE_MENU: Record<Side, string> = {
  top: 'bottom-full left-1/2 mb-3 -translate-x-1/2',
  bottom: 'top-full left-1/2 mt-3 -translate-x-1/2',
  left: 'right-full top-1/2 mr-3 -translate-y-1/2',
  right: 'left-full top-1/2 ml-3 -translate-y-1/2',
};

export function PortraitPersonNode({ data, selected }: NodeProps<PersonNode>) {
  const [openMenu, setOpenMenu] = useState<Side | null>(null);
  const pointerDownPos = useRef<{ x: number; y: number } | null>(null);
  const {
    person,
    pendingCount,
    canEdit,
    isDraft,
    draftLabel,
    hasPendingUpdate,
    isProposedNew,
    showRelationships,
    isConnectingSource,
    connectingRelation,
    onAddRelation,
    onStartConnecting,
    onSelectConnectTarget,
    onOpenPerson,
  } = data;
  const image = personImage(person);
  const isDeceased = Boolean(person.deathDate);

  const chooseNew = (side: Side, option: RelationOption) => {
    setOpenMenu(null);
    onAddRelation(person.id, option.relation, option.gender);
  };

  const startConnect = (side: Side) => {
    setOpenMenu(null);
    onStartConnecting?.(person.id, SIDE_CONFIG[side].relation);
  };

  const handleCardClick = () => {
    if (connectingRelation && onSelectConnectTarget) {
      onSelectConnectTarget(person.id);
      return;
    }
    onOpenPerson(person);
  };

  if (isDraft) {
    return (
      <div className="group relative w-[236px]">
        {(['top', 'bottom', 'left', 'right'] as Side[]).map((side) => (
          <div key={`handles-${side}`}>
            <Handle
              id={`${side}-target`}
              type="target"
              position={
                side === 'top'
                  ? Position.Top
                  : side === 'bottom'
                    ? Position.Bottom
                    : side === 'left'
                      ? Position.Left
                      : Position.Right
              }
              isConnectable={false}
              className="!w-2 !h-2 !opacity-0 !pointer-events-none"
            />
            <Handle
              id={`${side}-source`}
              type="source"
              position={
                side === 'top'
                  ? Position.Top
                  : side === 'bottom'
                    ? Position.Bottom
                    : side === 'left'
                      ? Position.Left
                      : Position.Right
              }
              isConnectable={false}
              className="!w-2 !h-2 !opacity-0 !pointer-events-none"
            />
          </div>
        ))}

        <button
          type="button"
          onClick={() => onOpenPerson(person)}
          className={cn(
            'relative flex w-full flex-col items-center gap-3 overflow-hidden rounded-2xl border-2 border-dashed border-sepia/60 bg-white/70 p-4 text-center transition',
            'ring-2 ring-sepia/30 animate-pulse hover:animate-none hover:border-sepia hover:ring-sepia/50 dark:bg-zinc-900/70',
            'shadow-[0_10px_30px_-18px_rgba(27,26,23,0.55)]',
          )}
        >
          <div className="flex w-full aspect-[3/4] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-sepia/30 bg-gradient-to-br from-[#f3ecdf] to-[#e2d5bf] dark:from-zinc-800 dark:to-zinc-800/60">
            <span className="relative flex h-14 w-14 items-center justify-center rounded-full bg-sepia/10 text-sepia dark:bg-sepia/20">
              <UserRound className="h-8 w-8" strokeWidth={1.5} />
              <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-sepia text-parchment shadow">
                <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
              </span>
            </span>
          </div>
          <div className="pb-1">
            <span className="inline-flex rounded-full bg-sepia/10 px-2.5 py-1 text-[11px] font-semibold text-sepia dark:bg-sepia/20 dark:text-sepia/90">
              {draftLabel ?? '+ Add Details'}
            </span>
            <p className="mt-1.5 text-[11px] text-ink/50 dark:text-zinc-400">
              Click to fill details
            </p>
          </div>
        </button>
      </div>
    );
  }

  return (
    <div
      className={cn(
        'group relative w-[236px]',
        connectingRelation && 'cursor-pointer',
      )}
      onMouseLeave={() => setOpenMenu(null)}
    >
      {(['top', 'bottom', 'left', 'right'] as Side[]).map((side) => {
        const config = SIDE_CONFIG[side];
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
              isConnectable={!isDraft && showRelationships && canEdit}
              isConnectableStart={true}
              isConnectableEnd={true}
              title={config.title}
              data-no-open="true"
              data-action-btn="true"
              onPointerDown={(event) => {
                pointerDownPos.current = { x: event.clientX, y: event.clientY };
              }}
              onPointerUp={(event) => {
                if (!pointerDownPos.current) return;
                const dx = Math.abs(event.clientX - pointerDownPos.current.x);
                const dy = Math.abs(event.clientY - pointerDownPos.current.y);
                pointerDownPos.current = null;
                if (dx < 6 && dy < 6 && showRelationships && canEdit) {
                  event.stopPropagation();
                  onStartConnecting?.(person.id, config.relation);
                }
              }}
              className={cn(
                showRelationships
                  ? '!flex !items-center !justify-center !w-[18px] !h-[18px] !rounded-full !border-[2.5px] !border-white dark:!border-zinc-900 !shadow-[0_2px_8px_rgba(0,0,0,0.25)] hover:!scale-125 cursor-crosshair !opacity-100 transition-transform'
                  : '!w-0 !h-0 !opacity-0 !pointer-events-none',
                isConnectingSource && 'ring-4 ring-emerald-400 animate-ping',
              )}
              style={
                showRelationships
                  ? {
                      backgroundColor: config.handleColor,
                      pointerEvents: 'all',
                      zIndex: 25,
                    }
                  : {
                      opacity: 0,
                      pointerEvents: 'none',
                      background: 'transparent',
                      border: 'none',
                      width: 0,
                      height: 0,
                    }
              }
            >
              {showRelationships && (
                <span className="block h-1.5 w-1.5 rounded-full bg-white/95 shadow-sm pointer-events-none" />
              )}
            </Handle>
            <Handle
              id={`${side}-source`}
              type="source"
              position={pos}
              isConnectable={!isDraft && showRelationships && canEdit}
              isConnectableStart={true}
              isConnectableEnd={true}
              title={config.title}
              data-no-open="true"
              data-action-btn="true"
              onPointerDown={(event) => {
                pointerDownPos.current = { x: event.clientX, y: event.clientY };
              }}
              onPointerUp={(event) => {
                if (!pointerDownPos.current) return;
                const dx = Math.abs(event.clientX - pointerDownPos.current.x);
                const dy = Math.abs(event.clientY - pointerDownPos.current.y);
                pointerDownPos.current = null;
                if (dx < 6 && dy < 6 && showRelationships && canEdit) {
                  event.stopPropagation();
                  onStartConnecting?.(person.id, config.relation);
                }
              }}
              className={cn(
                showRelationships
                  ? '!flex !items-center !justify-center !w-[18px] !h-[18px] !rounded-full !border-[2.5px] !border-white dark:!border-zinc-900 !shadow-[0_2px_8px_rgba(0,0,0,0.25)] hover:!scale-125 cursor-crosshair !opacity-100 transition-transform'
                  : '!w-0 !h-0 !opacity-0 !pointer-events-none',
                isConnectingSource && 'ring-4 ring-emerald-400 animate-ping',
              )}
              style={
                showRelationships
                  ? {
                      backgroundColor: config.handleColor,
                      pointerEvents: 'all',
                      zIndex: 26,
                    }
                  : {
                      opacity: 0,
                      pointerEvents: 'none',
                      background: 'transparent',
                      border: 'none',
                      width: 0,
                      height: 0,
                    }
              }
            >
              {showRelationships && (
                <span className="block h-1.5 w-1.5 rounded-full bg-white/95 shadow-sm pointer-events-none" />
              )}
            </Handle>
          </div>
        );
      })}

      {!isProposedNew && canEdit && !showRelationships && (
        <>
          {(['top', 'bottom', 'left', 'right'] as Side[]).map((side) => (
            <button
              key={side}
              type="button"
              data-action-btn="true"
              data-no-open="true"
              title={
                side === 'top'
                  ? 'Add or connect parent'
                  : side === 'bottom'
                    ? 'Add or connect child'
                    : side === 'left'
                      ? 'Add or connect spouse'
                      : 'Add or connect sibling'
              }
              aria-label={
                side === 'top'
                  ? 'Add or connect parent'
                  : side === 'bottom'
                    ? 'Add or connect child'
                    : side === 'left'
                      ? 'Add or connect spouse'
                      : 'Add or connect sibling'
              }
              onClick={(event) => {
                event.stopPropagation();
                setOpenMenu((current) => (current === side ? null : side));
              }}
              className={cn(
                'absolute z-20 flex h-6 w-6 items-center justify-center rounded-full border border-ink/15 bg-parchment text-ink shadow-md transition dark:border-zinc-600 dark:bg-zinc-800 dark:text-zinc-100',
                'opacity-0 group-hover:opacity-100 focus:opacity-100',
                openMenu === side && 'opacity-100',
                SIDE_BUTTON[side],
              )}
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
            </button>
          ))}
        </>
      )}

      {openMenu && (
        <div
          data-no-open="true"
          className={cn(
            'absolute z-30 flex min-w-[176px] flex-col gap-1 rounded-xl border border-ink/10 bg-white/95 p-1.5 shadow-xl backdrop-blur dark:border-zinc-700 dark:bg-zinc-800/95',
            SIDE_MENU[openMenu],
          )}
          onClick={(event) => event.stopPropagation()}
        >
          <div className="px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-ink/40 dark:text-zinc-500">
            New Person
          </div>
          {SIDE_CONFIG[openMenu].adds.map((option) => (
            <button
              key={option.label}
              type="button"
              data-action-btn="true"
              data-no-open="true"
              onClick={() => chooseNew(openMenu, option)}
              className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-left text-xs font-medium text-ink transition hover:bg-parchment dark:text-zinc-100 dark:hover:bg-zinc-700"
            >
              <Plus className="h-3 w-3 shrink-0 text-sepia" />
              <span>+ New {option.label}</span>
            </button>
          ))}

          <div className="my-0.5 border-t border-ink/10 dark:border-zinc-700" />
          <div className="px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-ink/40 dark:text-zinc-500">
            Connect Relative
          </div>
          <button
            type="button"
            data-action-btn="true"
            data-no-open="true"
            onClick={() => startConnect(openMenu)}
            className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-left text-xs font-medium text-emerald-700 transition hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-emerald-950/40"
          >
            <Link2 className="h-3 w-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{SIDE_CONFIG[openMenu].connectLabel}</span>
          </button>
        </div>
      )}

      {pendingCount > 0 && (
        <div
          className={cn(
            'absolute -right-2 -top-2 z-20 flex h-6 min-w-6 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold text-white shadow-md ring-2 ring-parchment dark:ring-zinc-900',
            hasPendingUpdate ? 'bg-emerald-500' : 'bg-amber-500',
          )}
          title={`${pendingCount} pending proposal change${pendingCount === 1 ? '' : 's'}`}
        >
          {pendingCount}
        </div>
      )}

      <button
        type="button"
        onClick={handleCardClick}
        className={cn(
          'relative flex w-full flex-col overflow-hidden rounded-2xl border bg-white text-left transition dark:bg-zinc-900',
          'shadow-[0_10px_30px_-18px_rgba(27,26,23,0.55)] hover:shadow-[0_18px_40px_-20px_rgba(27,26,23,0.6)] dark:shadow-black/40',
          connectingRelation &&
            'border-emerald-500 ring-2 ring-emerald-400 shadow-emerald-500/30 animate-pulse hover:ring-4',
          hasPendingUpdate &&
            !connectingRelation &&
            'border-emerald-500 ring-2 ring-emerald-400/50 shadow-emerald-500/30 animate-pulse hover:animate-none',
          isProposedNew &&
            !connectingRelation &&
            'border-sky-500 ring-2 ring-sky-400/50 shadow-sky-500/30 bg-sky-50/40 dark:bg-sky-950/30 animate-pulse hover:animate-none',
          !hasPendingUpdate &&
            !isProposedNew &&
            !connectingRelation &&
            (selected
              ? 'border-sepia ring-2 ring-sepia/30'
              : 'border-ink/10 hover:border-sepia/50 dark:border-zinc-700 dark:hover:border-sepia/60'),
        )}
      >
        {connectingRelation && (
          <div className="absolute inset-x-2 top-2 z-20 flex items-center justify-center rounded-lg bg-emerald-600/90 py-1 text-[11px] font-semibold text-white shadow">
            Connect as {connectingRelation}
          </div>
        )}

        <div className="relative m-2.5 mb-0 aspect-[3/4] overflow-hidden rounded-xl bg-gradient-to-br from-[#e7ddca] via-[#d9cbb4] to-[#c4b395] dark:from-zinc-800 dark:via-zinc-800 dark:to-zinc-700">
          {image ? (
            <img
              src={image}
              alt={person.name}
              className="h-full w-full object-cover"
              loading="lazy"
              draggable={false}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <span className="font-display text-4xl tracking-wide text-ink/40 dark:text-zinc-500">
                {initials(person.name)}
              </span>
            </div>
          )}
          {isDeceased && (
            <span className="absolute left-2 top-2 rounded-full bg-ink/70 px-2 py-0.5 text-[9px] font-medium uppercase tracking-[0.16em] text-parchment">
              In memory
            </span>
          )}
        </div>

        <div className="px-3.5 pb-3.5 pt-3">
          <h3 className="truncate font-display text-[15px] font-semibold leading-tight text-ink dark:text-zinc-100">
            {person.name}
          </h3>
          {person.maidenName && (
            <p className="truncate text-[11px] italic text-ink/50 dark:text-zinc-400">
              née {person.maidenName}
            </p>
          )}
          <p className="mt-1 text-[11px] tracking-wide text-ink/60 dark:text-zinc-400">
            {lifeSpan(person)}
          </p>
          {hasPendingUpdate && (
            <p className="mt-1.5 inline-flex rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              Proposed edit
            </p>
          )}
          {isProposedNew && (
            <p className="mt-1.5 inline-flex rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-700 dark:bg-sky-950/50 dark:text-sky-300">
              Proposed relative
            </p>
          )}
        </div>
      </button>
    </div>
  );
}
