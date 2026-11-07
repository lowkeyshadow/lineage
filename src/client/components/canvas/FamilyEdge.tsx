import { memo, type CSSProperties } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  Position,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import { Check, Eye, X } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import { useLocale } from '../../hooks/useLocale';
import type { Proposal } from '../../lib/types';

export interface FamilyEdgeData extends Record<string, unknown> {
  kind: 'parent' | 'spouse' | 'sibling' | 'guardian';
  label?: string | null;
  isProposed?: boolean;
  isProposedRejected?: boolean;
  isProposedDeletion?: boolean;
  proposalId?: string;
  proposal?: Proposal;
  canApprove?: boolean;
  onApproveProposal?: (proposalId: string) => Promise<void>;
  onRejectProposal?: (proposalId: string) => Promise<void>;
  onDismissProposal?: (proposalId: string) => void | Promise<void>;
  onOpenProposal?: (proposal: Proposal) => void;
  overheadOffset?: number;
  customPath?: string;
  labelX?: number;
  labelY?: number;
}

export type FamilyEdgeType = Edge<FamilyEdgeData, 'family'>;

const STYLES: Record<FamilyEdgeData['kind'], CSSProperties> = {
  parent: { stroke: '#8b6f47', strokeWidth: 2.75 },
  spouse: { stroke: '#b06a6a', strokeWidth: 2.5, strokeDasharray: '6 4' },
  sibling: { stroke: '#6b7f8b', strokeWidth: 2.5, strokeDasharray: '2 5' },
  guardian: { stroke: '#6b7f8b', strokeWidth: 2.5, strokeDasharray: '1 4' },
};

const DARK_STYLES: Record<FamilyEdgeData['kind'], CSSProperties> = {
  parent: { stroke: '#ffffff', strokeWidth: 2.75 },
  spouse: { stroke: '#d99a9a', strokeWidth: 2.5, strokeDasharray: '6 4' },
  sibling: { stroke: '#9fb4c0', strokeWidth: 2.5, strokeDasharray: '2 5' },
  guardian: { stroke: '#9fb4c0', strokeWidth: 2.5, strokeDasharray: '1 4' },
};

export const FamilyEdge = memo(function FamilyEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}: EdgeProps<FamilyEdgeType>) {
  let path: string;
  let labelX: number;
  let labelY: number;

  if (data?.customPath) {
    path = data.customPath;
    labelX = typeof data.labelX === 'number' ? data.labelX : (sourceX + targetX) / 2;
    labelY = typeof data.labelY === 'number' ? data.labelY : (sourceY + targetY) / 2;
  } else {
    const isOverhead =
      (sourcePosition === Position.Top && targetPosition === Position.Top) ||
      (sourcePosition === Position.Bottom && targetPosition === Position.Bottom);

    const offset =
      typeof data?.overheadOffset === 'number'
        ? data.overheadOffset
        : isOverhead
          ? 36
          : 20;

    const [stepPath, lx, ly] = getSmoothStepPath({
      sourceX,
      sourceY,
      targetX,
      targetY,
      sourcePosition,
      targetPosition,
      borderRadius: 16,
      offset,
    });
    path = stepPath;
    labelX = typeof data?.labelX === 'number' ? data.labelX : lx;
    labelY = typeof data?.labelY === 'number' ? data.labelY : ly;
  }

  const { theme } = useTheme();
  const { t } = useLocale();
  const kind = data?.kind ?? 'parent';
  const isRejected = Boolean(data?.isProposedRejected);
  const isDeletion = Boolean(data?.isProposedDeletion);
  const isProposed = Boolean(data?.isProposed);
  const isProposal = isProposed || isRejected || isDeletion;

  const style: CSSProperties = isRejected
    ? {
        stroke: theme === 'dark' ? '#fb7185' : '#e11d48',
        strokeWidth: 2.5,
        strokeDasharray: '4 4',
      }
    : isDeletion
      ? {
          stroke: theme === 'dark' ? '#fbbf24' : '#d97706',
          strokeWidth: 2.5,
          strokeDasharray: '4 4',
        }
      : isProposed
        ? {
            stroke: theme === 'dark' ? '#38bdf8' : '#0ea5e9',
            strokeWidth: 2,
            strokeDasharray: '6 4',
          }
        : theme === 'dark'
          ? DARK_STYLES[kind]
          : STYLES[kind];

  const handlePillClick = (event: React.MouseEvent) => {
    if (isProposal && data?.proposal && data.onOpenProposal) {
      event.stopPropagation();
      data.onOpenProposal(data.proposal);
    }
  };

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{
          ...style,
          strokeWidth: selected ? 4 : style.strokeWidth,
          opacity: 0.96,
          cursor: isProposal ? 'pointer' : undefined,
        }}
        interactionWidth={isProposal ? 20 : 10}
      />
      {data?.label && (
        <EdgeLabelRenderer>
          <div
            onClick={handlePillClick}
            className={
              isRejected
                ? 'pointer-events-auto absolute flex items-center gap-1.5 rounded-full border border-rose-400/60 bg-rose-50/95 px-2.5 py-0.5 text-[10px] font-medium text-rose-800 shadow-md backdrop-blur-sm cursor-pointer hover:bg-rose-100 transition dark:border-rose-700/60 dark:bg-rose-950/95 dark:text-rose-200 dark:hover:bg-rose-900/80'
                : isDeletion
                  ? 'pointer-events-auto absolute flex items-center gap-1.5 rounded-full border border-amber-400/50 bg-amber-50/95 px-2.5 py-0.5 text-[10px] font-medium text-amber-800 shadow-md backdrop-blur-sm cursor-pointer hover:bg-amber-100 transition dark:border-amber-600/50 dark:bg-amber-950/95 dark:text-amber-200 dark:hover:bg-amber-900/80'
                  : isProposed
                    ? 'pointer-events-auto absolute flex items-center gap-1.5 rounded-full border border-sky-400/40 bg-sky-50/95 px-2.5 py-0.5 text-[10px] font-medium text-sky-800 shadow-md backdrop-blur-sm cursor-pointer hover:bg-sky-100 transition dark:border-sky-600/50 dark:bg-sky-950/95 dark:text-sky-200 dark:hover:bg-sky-900/80'
                    : 'pointer-events-none absolute rounded-full border border-ink/10 bg-parchment/80 px-2 py-0.5 text-[9px] font-medium uppercase tracking-wide text-ink/60 shadow-sm backdrop-blur-sm dark:border-zinc-700/80 dark:bg-zinc-900/80 dark:text-zinc-400'
            }
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
          >
            <span>{data.label}</span>
            {isRejected && (
              <span className="text-[9px] font-normal text-rose-600 dark:text-rose-400">
                ({t('canvas.proposalRejected')})
              </span>
            )}
            {isDeletion && !isRejected && (
              <span className="text-[9px] font-normal text-amber-600 dark:text-amber-400">
                (proposed removal)
              </span>
            )}
            {isProposed && !isDeletion && !isRejected && (
              <span className="text-[9px] font-normal text-sky-600 dark:text-sky-400">
                ({t('canvas.proposed')})
              </span>
            )}

            {isRejected && data.proposalId && data.onDismissProposal && (
              <button
                type="button"
                title="Dismiss rejected proposal"
                onClick={(event) => {
                  event.stopPropagation();
                  data.onDismissProposal?.(data.proposalId!);
                }}
                className="ml-1 flex h-4 w-4 items-center justify-center rounded-full bg-rose-600 text-white shadow hover:bg-rose-700 transition"
              >
                <X className="h-2.5 w-2.5" />
              </button>
            )}

            {(isProposed || isDeletion) &&
              data.proposalId &&
              data.canApprove &&
              data.onApproveProposal && (
                <span className="ml-1 flex items-center gap-1">
                  {data.proposal && data.onOpenProposal && (
                    <button
                      type="button"
                      title="Review relationship proposal"
                      onClick={(event) => {
                        event.stopPropagation();
                        data.onOpenProposal?.(data.proposal!);
                      }}
                      className="flex h-4 w-4 items-center justify-center rounded-full bg-sky-600 text-white shadow hover:bg-sky-700 transition"
                    >
                      <Eye className="h-2.5 w-2.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    title="Approve relationship proposal"
                    onClick={(event) => {
                      event.stopPropagation();
                      data.onApproveProposal?.(data.proposalId!);
                    }}
                    className="flex h-4 w-4 items-center justify-center rounded-full bg-emerald-500 text-white shadow hover:bg-emerald-600 transition"
                  >
                    <Check className="h-2.5 w-2.5" />
                  </button>
                  {data.onRejectProposal && (
                    <button
                      type="button"
                      title="Reject relationship proposal"
                      onClick={(event) => {
                        event.stopPropagation();
                        data.onRejectProposal?.(data.proposalId!);
                      }}
                      className="flex h-4 w-4 items-center justify-center rounded-full bg-red-500 text-white shadow hover:bg-red-600 transition"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  )}
                </span>
              )}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
});
