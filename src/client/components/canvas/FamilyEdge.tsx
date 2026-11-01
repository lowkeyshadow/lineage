import type { CSSProperties } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import { Check, X } from 'lucide-react';
import { useTheme } from '../../hooks/useTheme';
import { useLocale } from '../../hooks/useLocale';

export interface FamilyEdgeData extends Record<string, unknown> {
  kind: 'parent' | 'spouse' | 'sibling' | 'guardian';
  label?: string | null;
  isProposed?: boolean;
  proposalId?: string;
  canApprove?: boolean;
  onApproveProposal?: (proposalId: string) => Promise<void>;
  onRejectProposal?: (proposalId: string) => Promise<void>;
}

export type FamilyEdgeType = Edge<FamilyEdgeData, 'family'>;

const STYLES: Record<FamilyEdgeData['kind'], CSSProperties> = {
  parent: { stroke: '#8b6f47', strokeWidth: 2 },
  spouse: { stroke: '#b06a6a', strokeWidth: 2, strokeDasharray: '6 4' },
  sibling: { stroke: '#6b7f8b', strokeWidth: 2, strokeDasharray: '2 5' },
  guardian: { stroke: '#6b7f8b', strokeWidth: 2, strokeDasharray: '1 4' },
};

const DARK_STYLES: Record<FamilyEdgeData['kind'], CSSProperties> = {
  parent: { stroke: '#c4a373', strokeWidth: 2 },
  spouse: { stroke: '#d99a9a', strokeWidth: 2, strokeDasharray: '6 4' },
  sibling: { stroke: '#9fb4c0', strokeWidth: 2, strokeDasharray: '2 5' },
  guardian: { stroke: '#9fb4c0', strokeWidth: 2, strokeDasharray: '1 4' },
};

export function FamilyEdge({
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
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    borderRadius: 20,
  });

  const { theme } = useTheme();
  const { t } = useLocale();
  const kind = data?.kind ?? 'parent';
  const style = data?.isProposed
    ? {
        stroke: theme === 'dark' ? '#38bdf8' : '#0ea5e9',
        strokeWidth: 2,
        strokeDasharray: '5 4',
      }
    : theme === 'dark'
      ? DARK_STYLES[kind]
      : STYLES[kind];

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{
          ...style,
          strokeWidth: selected ? 3 : style.strokeWidth,
          opacity: 0.85,
        }}
      />
      {data?.label && (
        <EdgeLabelRenderer>
          <div
            className={
              data?.isProposed
                ? 'pointer-events-auto absolute flex items-center gap-1.5 rounded-full border border-sky-400/40 bg-sky-50/95 px-2.5 py-0.5 text-[10px] font-medium text-sky-800 shadow-md backdrop-blur-sm dark:border-sky-600/50 dark:bg-sky-950/95 dark:text-sky-200'
                : 'pointer-events-none absolute rounded-full border border-ink/10 bg-parchment/80 px-2 py-0.5 text-[9px] font-medium uppercase tracking-wide text-ink/60 shadow-sm backdrop-blur-sm dark:border-zinc-700/80 dark:bg-zinc-900/80 dark:text-zinc-400'
            }
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
          >
            <span>{data.label}</span>
            {data.isProposed && (
              <span className="text-[9px] text-sky-600 dark:text-sky-400 font-normal">
                ({t('canvas.proposed')})
              </span>
            )}
            {data.isProposed &&
              data.proposalId &&
              data.canApprove &&
              data.onApproveProposal && (
                <span className="ml-1 flex items-center gap-1">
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
}
