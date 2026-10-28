import type { CSSProperties } from 'react';
import {
  BaseEdge,
  EdgeLabelRenderer,
  getSmoothStepPath,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';

export interface FamilyEdgeData extends Record<string, unknown> {
  kind: 'parent' | 'spouse' | 'sibling' | 'guardian';
  label?: string | null;
}

export type FamilyEdgeType = Edge<FamilyEdgeData, 'family'>;

const STYLES: Record<FamilyEdgeData['kind'], CSSProperties> = {
  parent: { stroke: '#8b6f47', strokeWidth: 2 },
  spouse: { stroke: '#b06a6a', strokeWidth: 2, strokeDasharray: '6 4' },
  sibling: { stroke: '#6b7f8b', strokeWidth: 2, strokeDasharray: '2 5' },
  guardian: { stroke: '#6b7f8b', strokeWidth: 2, strokeDasharray: '1 4' },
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

  const kind = data?.kind ?? 'parent';
  const style = STYLES[kind];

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
            className="pointer-events-none absolute rounded-full border border-ink/10 bg-parchment/95 px-2 py-0.5 text-[10px] text-ink/60"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
            }}
          >
            {data.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}
