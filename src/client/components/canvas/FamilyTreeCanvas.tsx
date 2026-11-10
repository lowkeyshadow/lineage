import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  MiniMap,
  Panel,
  PanOnScrollMode,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Connection,
  type EdgeTypes,
  type NodeTypes,
  type ReactFlowInstance,
} from '@xyflow/react';
import { ChevronDown, ChevronUp, Compass, Maximize2, Plus, Wand2 } from 'lucide-react';
import type {
  Person,
  Proposal,
  RelationKind,
  Relationship,
  RelationshipType,
} from '../../lib/types';
import { useTheme } from '../../hooks/useTheme';
import { useLocale } from '../../hooks/useLocale';
import {
  layoutFamilyTree,
  resolveOverlappingPositions,
  computeBirthOrderMap,
  buildAllFamilyEdgePaths,
  NODE_WIDTH,
  NODE_HEIGHT,
} from '../../lib/layout';
import { pendingChangesForPerson } from '../../lib/utils';
import { PortraitPersonNode, type PersonNode } from './PortraitPersonNode';
import { FamilyEdge, type FamilyEdgeType } from './FamilyEdge';
import { MiniMapPersonNode } from './MiniMapPersonNode';

const nodeTypes = { person: PortraitPersonNode } as NodeTypes;
const edgeTypes = { family: FamilyEdge } as EdgeTypes;

export interface FamilyTreeCanvasProps {
  persons: Person[];
  relationships: Relationship[];
  proposals: Proposal[];
  canEdit: boolean;
  canApprove?: boolean;
  isAdminOrOwner?: boolean;
  autoAlignSignal: number;
  showRelationships: boolean;
  showBirthOrder?: boolean;
  nameDisplayMode?: 'primary' | 'both' | 'secondary';
  onAddRelation: (
    anchorPersonId: string,
    relation: RelationKind,
    gender?: 'male' | 'female',
  ) => void;
  onApproveProposal?: (proposalId: string) => Promise<void>;
  onRejectProposal?: (proposalId: string) => Promise<void>;
  onDismissProposal?: (proposalId: string) => void | Promise<void>;
  onOpenPerson: (person: Person) => void;
  onPositionChange?: (personId: string, x: number, y: number) => void;
  onPositionsChange?: (positions: Record<string, { x: number; y: number }>) => void;
  onConnectRelative?: (
    fromPersonId: string,
    toPersonId: string,
    type: RelationshipType,
  ) => void | Promise<void>;
  onAddIndependent?: () => void;
  connectPickMode?: boolean;
  onPickPerson?: (personId: string) => void;
  onOpenRelationshipProposal?: (proposal: Proposal) => void;
  onUpdateBirthOrder?: (personId: string, newOrder: number) => Promise<void> | void;
}

export function FamilyTreeCanvas({
  persons,
  relationships,
  proposals,
  canEdit,
  canApprove = false,
  isAdminOrOwner = false,
  autoAlignSignal,
  showRelationships,
  showBirthOrder = true,
  nameDisplayMode = 'primary',
  onAddRelation,
  onApproveProposal,
  onRejectProposal,
  onDismissProposal,
  onOpenPerson,
  onPositionChange,
  onPositionsChange,
  onConnectRelative,
  onAddIndependent,
  connectPickMode = false,
  onPickPerson,
  onOpenRelationshipProposal,
  onUpdateBirthOrder,
}: FamilyTreeCanvasProps) {
  const [nodes, setNodes, onNodesChange] = useNodesState<PersonNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<FamilyEdgeType>([]);
  const { theme } = useTheme();
  const { t } = useLocale();
  const isDark = theme === 'dark';
  const [minimapOpen, setMinimapOpen] = useState(true);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined'
      ? window.innerWidth >= 1024 &&
        !window.matchMedia('(pointer: coarse)').matches &&
        !('ontouchstart' in window || navigator.maxTouchPoints > 0)
      : true,
  );
  const isTouchDevice =
    typeof window !== 'undefined' &&
    ('ontouchstart' in window || navigator.maxTouchPoints > 0);
  const [pendingConnection, setPendingConnection] = useState<{
    source: string;
    target: string;
  } | null>(null);
  const nodesRef = useRef<PersonNode[]>([]);
  const flowRef = useRef<ReactFlowInstance<PersonNode, FamilyEdgeType> | null>(
    null,
  );
  const livePositionsRef = useRef<Record<string, { x: number; y: number }>>({});
  const containerRef = useRef<HTMLDivElement | null>(null);
  const isDraggingNodeRef = useRef(false);
  const isDraggingCanvasRef = useRef(false);
  const momentumRafRef = useRef<number | null>(null);
  const rafEdgeUpdateRef = useRef<number | null>(null);
  const lastLayoutSignal = useRef(0);
  const currentLineageId = persons[0]?.lineageId ?? null;
  const lastLineageIdRef = useRef<string | null>(null);

  nodesRef.current = nodes;

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const pointerQuery = window.matchMedia('(pointer: coarse)');
    const computeIsDesktop = () =>
      window.innerWidth >= 1024 &&
      !pointerQuery.matches &&
      !('ontouchstart' in window || navigator.maxTouchPoints > 0);

    const update = () => setIsDesktop(computeIsDesktop());

    update();
    window.addEventListener('resize', update);
    pointerQuery.addEventListener?.('change', update);

    return () => {
      window.removeEventListener('resize', update);
      pointerQuery.removeEventListener?.('change', update);
    };
  }, []);

  const buildNodes = useCallback(
    (positions: Record<string, { x: number; y: number }>): PersonNode[] => {
      const birthOrderMap = computeBirthOrderMap(persons, relationships);
      return persons.map((person) => ({
        id: person.id,
        type: 'person' as const,
        position: positions[person.id] ?? {
          x: person.positionX ?? 0,
          y: person.positionY ?? 0,
        },
        data: {
          person,
          pendingCount: canApprove
            ? pendingChangesForPerson(proposals, person.id)
            : 0,
          canEdit,
          canApprove,
          nameDisplayMode,
          isDraft: Boolean(person.isDraft),
          draftLabel: person.draftLabel,
          hasPendingUpdate: person.hasPendingUpdate,
          isProposedNew: person.isProposedNew,
          isProposedRejected: person.isProposedRejected,
          hasRejectedUpdate: person.hasRejectedUpdate,
          isDesktop,
          isCanvasDragging: () => isDraggingCanvasRef.current,
          connectPickMode,
          onPickPerson,
          pendingProposal: person.pendingProposal,
          birthOrder: birthOrderMap.get(person.id),
          showBirthOrder,
          onUpdateBirthOrder,
          onAddRelation,
          onOpenPerson,
          onDismissProposal,
        },
        draggable: isDesktop,
      }));
    },
    [
      persons,
      relationships,
      proposals,
      canEdit,
      canApprove,
      isDesktop,
      connectPickMode,
      onPickPerson,
      nameDisplayMode,
      showBirthOrder,
      onUpdateBirthOrder,
      onAddRelation,
      onOpenPerson,
      onDismissProposal,
    ],
  );

  const buildEdges = useCallback(
    (
      positions: Record<string, { x: number; y: number }>,
    ): FamilyEdgeType[] => {
      const personIds = new Set(persons.map((p) => p.id));
      const validRels = relationships.filter(
        (r) => personIds.has(r.fromPersonId) && personIds.has(r.toPersonId),
      );

      const familyEdgePaths = buildAllFamilyEdgePaths(
        positions,
        persons,
        validRels,
        NODE_WIDTH,
        NODE_HEIGHT,
      );

      const edges: FamilyEdgeType[] = [];

      for (const relationship of validRels) {
        const familyInfo = familyEdgePaths.get(relationship.id);
        if (familyInfo?.isSuppressed) {
          continue;
        }

        // Suppress redundant direct sibling lines if the two individuals share a parent in the lineage.
        // The parent branch fork already visually connects them as siblings!
        if (
          relationship.type === 'sibling' &&
          !relationship.isProposed &&
          !relationship.isProposedRejected &&
          !relationship.isProposedDeletion
        ) {
          const fromParents = validRels
            .filter((r) => r.type === 'parent' && r.toPersonId === relationship.fromPersonId)
            .map((r) => r.fromPersonId);
          const toParents = validRels
            .filter((r) => r.type === 'parent' && r.toPersonId === relationship.toPersonId)
            .map((r) => r.fromPersonId);
          const sharesParent = fromParents.some((p) => toParents.includes(p));
          if (sharesParent) {
            continue;
          }
        }

        const horizontal =
          relationship.type === 'spouse' ||
          relationship.type === 'sibling' ||
          relationship.type === 'guardian';
        const from = positions[relationship.fromPersonId] ?? { x: 0, y: 0 };
        const to = positions[relationship.toPersonId] ?? { x: 0, y: 0 };
        const dx = to.x - from.x;
        const dy = to.y - from.y;

        const minX = Math.min(from.x, to.x);
        const maxX = Math.max(from.x, to.x);
        let interveningCount = 0;
        if (Math.abs(dy) <= 180) {
          for (const p of persons) {
            if (p.id === relationship.fromPersonId || p.id === relationship.toPersonId) continue;
            const pos = positions[p.id];
            if (pos && Math.abs(pos.y - from.y) < 80) {
              if (pos.x > minX + 50 && pos.x < maxX - 50) {
                interveningCount += 1;
              }
            }
          }
        }
        const isSeparated = interveningCount > 0;

        let sourceHandle: string;
        let targetHandle: string;

        if (familyInfo) {
          sourceHandle = familyInfo.sourceHandle;
          targetHandle = familyInfo.targetHandle;
        } else if (horizontal) {
          if (Math.abs(dy) > 180) {
            sourceHandle = 'bottom-source';
            targetHandle = 'top-target';
          } else if (isSeparated) {
            sourceHandle = 'top-source';
            targetHandle = 'top-target';
          } else if (dx >= 0) {
            sourceHandle = 'right-source';
            targetHandle = 'left-target';
          } else {
            sourceHandle = 'left-source';
            targetHandle = 'right-target';
          }
        } else if (dy >= 0) {
          sourceHandle = 'bottom-source';
          targetHandle = 'top-target';
        } else {
          sourceHandle = 'top-source';
          targetHandle = 'bottom-target';
        }

        let showLabel =
          showRelationships ||
          relationship.isProposed ||
          relationship.isProposedRejected ||
          relationship.isProposedDeletion;

        if (
          showLabel &&
          relationship.type === 'parent' &&
          !relationship.isProposed &&
          !relationship.isProposedRejected &&
          !relationship.isProposedDeletion
        ) {
          // If a parent has multiple children, don't spam [PARENT] on every child branch.
          const siblingsFromSameParent = validRels.filter(
            (r) => r.type === 'parent' && r.fromPersonId === relationship.fromPersonId,
          );
          if (siblingsFromSameParent.length > 1) {
            const firstRel = siblingsFromSameParent[0];
            if (firstRel.id !== relationship.id) {
              showLabel = false;
            }
          }

          const childParentEdges = validRels.filter(
            (r) => r.type === 'parent' && r.toPersonId === relationship.toPersonId,
          );
          if (childParentEdges.length > 1) {
            const hasDirectVertical = childParentEdges.some((r) => {
              const f = positions[r.fromPersonId] ?? { x: 0, y: 0 };
              const t = positions[r.toPersonId] ?? { x: 0, y: 0 };
              return Math.abs(t.x - f.x) < 60;
            });
            if (hasDirectVertical && Math.abs(dx) >= 60) {
              showLabel = false;
            } else if (!hasDirectVertical) {
              const firstParentRel = childParentEdges[0];
              if (firstParentRel && firstParentRel.id !== relationship.id) {
                showLabel = false;
              }
            }
          }
        }

        const customPath = familyInfo?.path;
        let labelX = familyInfo?.labelX;
        let labelY = familyInfo?.labelY;

        if (labelX == null || labelY == null) {
          const fromPos = positions[relationship.fromPersonId] ?? { x: 0, y: 0 };
          const toPos = positions[relationship.toPersonId] ?? { x: 0, y: 0 };
          const fromCenterX = fromPos.x + NODE_WIDTH / 2;
          const fromCenterY = fromPos.y + NODE_HEIGHT / 2;
          const toCenterX = toPos.x + NODE_WIDTH / 2;
          const toCenterY = toPos.y + NODE_HEIGHT / 2;

          if (relationship.type === 'parent') {
            labelX = (fromCenterX + toCenterX) / 2;
            labelY =
              fromPos.y +
              NODE_HEIGHT +
              Math.max(28, (toPos.y - (fromPos.y + NODE_HEIGHT)) / 2);
          } else {
            labelX = (fromCenterX + toCenterX) / 2;
            labelY = (fromCenterY + toCenterY) / 2;
          }
        }

        edges.push({
          id: relationship.id,
          type: 'family' as const,
          source: relationship.fromPersonId,
          target: relationship.toPersonId,
          sourceHandle,
          targetHandle,
          data: {
            kind: relationship.type,
            label: showLabel
              ? (relationship.label ??
                (relationship.type === 'spouse'
                  ? t('relations.spouse')
                  : relationship.type === 'sibling'
                    ? t('relations.sibling')
                    : relationship.type === 'guardian'
                      ? t('relations.guardian')
                      : t('relations.parent')))
              : null,
            isProposed: relationship.isProposed,
            isProposedRejected: relationship.isProposedRejected,
            isProposedDeletion: relationship.isProposedDeletion,
            proposalId: relationship.proposalId,
            proposal: relationship.proposal,
            canApprove,
            onApproveProposal,
            onRejectProposal,
            onDismissProposal,
            onOpenProposal: onOpenRelationshipProposal,
            overheadOffset: isSeparated ? 36 + Math.min(3, interveningCount - 1) * 20 : undefined,
            customPath,
            labelX,
            labelY,
          },
          selectable: false,
          focusable: false,
        });
      }

      // Cleanly resolve overlapping relationship proposal and edge label pills
      const labeledEdges = edges.filter((e) => Boolean(e.data?.label));
      const clusters: FamilyEdgeType[][] = [];

      for (const edge of labeledEdges) {
        const eX = edge.data?.labelX ?? 0;
        const eY = edge.data?.labelY ?? 0;

        let matchedCluster = clusters.find((cluster) =>
          cluster.some((item) => {
            const iX = item.data?.labelX ?? 0;
            const iY = item.data?.labelY ?? 0;
            return Math.abs(eX - iX) < 160 && Math.abs(eY - iY) < 38;
          }),
        );

        if (!matchedCluster) {
          matchedCluster = [];
          clusters.push(matchedCluster);
        }
        matchedCluster.push(edge);
      }

      for (const cluster of clusters) {
        if (cluster.length <= 1) continue;

        const kindPriority: Record<string, number> = {
          parent: 1,
          spouse: 2,
          sibling: 3,
          guardian: 4,
        };
        cluster.sort(
          (a, b) =>
            (kindPriority[a.data?.kind ?? ''] ?? 99) -
            (kindPriority[b.data?.kind ?? ''] ?? 99),
        );

        const avgX =
          cluster.reduce((sum, item) => sum + (item.data?.labelX ?? 0), 0) /
          cluster.length;
        const avgY =
          cluster.reduce((sum, item) => sum + (item.data?.labelY ?? 0), 0) /
          cluster.length;
        const pillGapY = 34;
        const startY = avgY - ((cluster.length - 1) * pillGapY) / 2;

        cluster.forEach((item, index) => {
          if (!item.data) return;
          item.data.labelX = avgX;
          item.data.labelY = startY + index * pillGapY;
        });
      }

      return edges;
    },
    [
      persons,
      relationships,
      showRelationships,
      canApprove,
      onApproveProposal,
      onRejectProposal,
      onDismissProposal,
      onOpenRelationshipProposal,
      t,
    ],
  );

  useEffect(() => {
    if (currentLineageId !== lastLineageIdRef.current) {
      lastLineageIdRef.current = currentLineageId;
      livePositionsRef.current = {};
    }

    // Always compute clean auto-aligned layout by default on load, refresh, and for shared links
    const layoutPositions = layoutFamilyTree(persons, relationships);
    const autoAligned = resolveOverlappingPositions(
      layoutPositions,
      persons,
      relationships,
    );

    const hasNewNodes = persons.some((p) => !livePositionsRef.current[p.id]);
    const activePositions: Record<string, { x: number; y: number }> = {};
    if (!isDesktop) {
      for (const person of persons) {
        activePositions[person.id] = autoAligned[person.id] ?? { x: 0, y: 0 };
      }
    } else if (hasNewNodes) {
      for (const person of persons) {
        activePositions[person.id] = autoAligned[person.id] ?? { x: 0, y: 0 };
      }
    } else {
      for (const person of persons) {
        if (livePositionsRef.current[person.id]) {
          activePositions[person.id] = livePositionsRef.current[person.id];
        } else {
          activePositions[person.id] = autoAligned[person.id] ?? { x: 0, y: 0 };
        }
      }
    }

    livePositionsRef.current = activePositions;
    setNodes(buildNodes(activePositions));
    setEdges(buildEdges(activePositions));
  }, [buildNodes, buildEdges, persons, relationships, currentLineageId, setNodes, setEdges, isDesktop]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const SAMPLE_WINDOW_MS = 140;
    const MIN_SPEED = 0.12;
    const MAX_SPEED = 7.5;
    const STOP_SPEED = 0.035;
    const MIN_ZOOM = 0.02;
    const MAX_ZOOM = 2.5;

    let isPinching = false;
    let isPanning = false;
    let lastPinchDist: number | null = null;
    let lastPinchCenter: { x: number; y: number } | null = null;
    let lastTouch: { x: number; y: number } | null = null;
    let touchStart: { x: number; y: number } | null = null;
    let samples: { t: number; x: number; y: number }[] = [];

    const cancelMomentum = () => {
      if (momentumRafRef.current) {
        cancelAnimationFrame(momentumRafRef.current);
        momentumRafRef.current = null;
      }
    };

    const pruneSamples = (now: number) => {
      const cutoff = now - SAMPLE_WINDOW_MS;
      samples = samples.filter((sample) => sample.t >= cutoff);
    };

    const handleTouchStart = (event: TouchEvent) => {
      cancelMomentum();
      if (event.touches.length >= 2) {
        cancelMomentum();
        isPinching = true;
        isPanning = false;
        lastTouch = null;
        touchStart = null;
        samples = [];
        const t0 = event.touches[0];
        const t1 = event.touches[1];
        lastPinchDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        lastPinchCenter = { x: (t0.clientX + t1.clientX) / 2, y: (t0.clientY + t1.clientY) / 2 };
        return;
      }
      isPinching = false;
      lastPinchDist = null;
      lastPinchCenter = null;
      const touch = event.touches[0];
      if (!touch) return;
      const now = performance.now();
      touchStart = { x: touch.clientX, y: touch.clientY };
      lastTouch = { x: touch.clientX, y: touch.clientY };
      isPanning = false;
      samples = [
        { t: now, x: touch.clientX, y: touch.clientY },
      ];
    };

    const handleTouchMove = (event: TouchEvent) => {
      if (event.touches.length >= 2) {
        if (event.cancelable) event.preventDefault();
        isDraggingCanvasRef.current = true;
        isPanning = false;
        isPinching = true;
        const t0 = event.touches[0];
        const t1 = event.touches[1];
        const currentDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        const currentCenter = { x: (t0.clientX + t1.clientX) / 2, y: (t0.clientY + t1.clientY) / 2 };
        if (lastPinchDist && lastPinchDist > 5 && currentDist > 5 && lastPinchCenter) {
          const instance = flowRef.current;
          if (instance) {
            const rawScale = currentDist / lastPinchDist;
            const scaleMultiplier = Math.max(0.4, Math.min(2.5, rawScale));
            const viewport = instance.getViewport();
            const currentZoom = viewport.zoom;
            const targetZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, currentZoom * scaleMultiplier));
            const rect = container.getBoundingClientRect();
            const prevCenterX = lastPinchCenter.x - rect.left;
            const prevCenterY = lastPinchCenter.y - rect.top;
            const currCenterX = currentCenter.x - rect.left;
            const currCenterY = currentCenter.y - rect.top;
            const canvasPointX = (prevCenterX - viewport.x) / currentZoom;
            const canvasPointY = (prevCenterY - viewport.y) / currentZoom;
            const nextX = currCenterX - canvasPointX * targetZoom;
            const nextY = currCenterY - canvasPointY * targetZoom;
            instance.setViewport({ x: nextX, y: nextY, zoom: targetZoom });
          }
        }
        lastPinchDist = currentDist;
        lastPinchCenter = currentCenter;
        return;
      }

      if (isPinching || event.touches.length !== 1 || !lastTouch) return;
      const touch = event.touches[0];
      if (!touch) return;

      const dx = touch.clientX - lastTouch.x;
      const dy = touch.clientY - lastTouch.y;
      lastTouch = { x: touch.clientX, y: touch.clientY };

      if (touchStart) {
        const totalDist = Math.hypot(
          touch.clientX - touchStart.x,
          touch.clientY - touchStart.y,
        );
        if (totalDist > 4) {
          isPanning = true;
          isDraggingCanvasRef.current = true;
        }
      }

      if (isPanning) {
        if (event.cancelable) {
          event.preventDefault();
        }
        const instance = flowRef.current;
        if (instance) {
          const viewport = instance.getViewport();
          instance.setViewport({
            x: viewport.x + dx,
            y: viewport.y + dy,
            zoom: viewport.zoom,
          });
        }
      }

      const now = performance.now();
      samples.push({ t: now, x: touch.clientX, y: touch.clientY });
      pruneSamples(now);
    };

    const handleTouchEnd = (event: TouchEvent) => {
      if (event.touches.length >= 2) {
        const t0 = event.touches[0];
        const t1 = event.touches[1];
        lastPinchDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);
        lastPinchCenter = { x: (t0.clientX + t1.clientX) / 2, y: (t0.clientY + t1.clientY) / 2 };
        return;
      }
      if (event.touches.length === 1) {
        isPinching = false;
        lastPinchDist = null;
        lastPinchCenter = null;
        const remaining = event.touches[0];
        if (remaining) {
          lastTouch = { x: remaining.clientX, y: remaining.clientY };
          touchStart = { x: remaining.clientX, y: remaining.clientY };
          samples = [{ t: performance.now(), x: remaining.clientX, y: remaining.clientY }];
        }
        return;
      }
      if (isPinching) {
        isDraggingCanvasRef.current = true;
        window.setTimeout(() => {
          isDraggingCanvasRef.current = false;
        }, 140);
        isPinching = false;
        lastPinchDist = null;
        lastPinchCenter = null;
        return;
      }

      const wasPanning = isPanning;
      lastTouch = null;
      touchStart = null;
      isPanning = false;

      if (wasPanning) {
        isDraggingCanvasRef.current = true;
        window.setTimeout(() => {
          isDraggingCanvasRef.current = false;
        }, 140);
      } else {
        isDraggingCanvasRef.current = false;
      }

      if (isDraggingNodeRef.current || samples.length < 2 || !wasPanning) {
        samples = [];
        return;
      }

      const now = performance.now();
      pruneSamples(now);
      if (samples.length < 2) {
        samples = [];
        return;
      }

      const last = samples[samples.length - 1];
      // If the finger paused before releasing, do not fling.
      if (now - last.t > 80) {
        samples = [];
        return;
      }

      // Use a reference sample from 90-130ms ago for a stable release velocity.
      const first =
        samples.find(
          (sample) => sample.t >= last.t - 130 && sample.t <= last.t - 90,
        ) ?? samples[0];
      const dt = last.t - first.t;
      if (dt <= 0) {
        samples = [];
        return;
      }

      let vx = ((last.x - first.x) / dt) * 1.75;
      let vy = ((last.y - first.y) / dt) * 1.75;
      const speed = Math.hypot(vx, vy);
      samples = [];

      if (speed <= MIN_SPEED) return;

      if (speed > MAX_SPEED) {
        const scale = MAX_SPEED / speed;
        vx *= scale;
        vy *= scale;
      }

      let lastFrame = performance.now();
      const step = (frameNow: number) => {
        const frameDt = Math.min(frameNow - lastFrame, 32);
        lastFrame = frameNow;
        const instance = flowRef.current;
        if (instance) {
          const viewport = instance.getViewport();
          instance.setViewport({
            x: viewport.x + vx * frameDt,
            y: viewport.y + vy * frameDt,
            zoom: viewport.zoom,
          });
        }
        const friction = Math.pow(0.984, frameDt / 16);
        vx *= friction;
        vy *= friction;
        if (Math.hypot(vx, vy) < STOP_SPEED) {
          momentumRafRef.current = null;
          return;
        }
        momentumRafRef.current = requestAnimationFrame(step);
      };
      momentumRafRef.current = requestAnimationFrame(step);
    };

    const handleTouchCancel = () => {
      cancelMomentum();
      samples = [];
      lastPinchDist = null;
      lastPinchCenter = null;
      isPinching = false;
      isPanning = false;
      lastTouch = null;
      touchStart = null;
      window.setTimeout(() => {
        isDraggingCanvasRef.current = false;
      }, 100);
    };

    container.addEventListener('touchstart', handleTouchStart, {
      capture: true,
      passive: false,
    });
    container.addEventListener('touchmove', handleTouchMove, {
      capture: true,
      passive: false,
    });
    container.addEventListener('touchend', handleTouchEnd, {
      capture: true,
      passive: false,
    });
    container.addEventListener('touchcancel', handleTouchCancel, {
      capture: true,
      passive: false,
    });

    const handleGesturePrevent = (e: Event) => {
      if (e.cancelable) e.preventDefault();
    };
    const gestureTarget = container as EventTarget;
    gestureTarget.addEventListener('gesturestart', handleGesturePrevent, { passive: false });
    gestureTarget.addEventListener('gesturechange', handleGesturePrevent, { passive: false });
    gestureTarget.addEventListener('gestureend', handleGesturePrevent, { passive: false });

    return () => {
      cancelMomentum();
      if (rafEdgeUpdateRef.current) {
        cancelAnimationFrame(rafEdgeUpdateRef.current);
        rafEdgeUpdateRef.current = null;
      }
      container.removeEventListener('touchstart', handleTouchStart, { capture: true } as EventListenerOptions);
      container.removeEventListener('touchmove', handleTouchMove, { capture: true } as EventListenerOptions);
      container.removeEventListener('touchend', handleTouchEnd, { capture: true } as EventListenerOptions);
      container.removeEventListener('touchcancel', handleTouchCancel, { capture: true } as EventListenerOptions);
      gestureTarget.removeEventListener('gesturestart', handleGesturePrevent, false);
      gestureTarget.removeEventListener('gesturechange', handleGesturePrevent, false);
      gestureTarget.removeEventListener('gestureend', handleGesturePrevent, false);
    };
  }, []);

  const handleAutoAlign = useCallback(() => {
    const currentPersons = nodesRef.current.map((node) => node.data.person);
    if (currentPersons.length === 0) {
      flowRef.current?.fitView({
        padding: isDesktop ? 0.2 : 0.15,
        maxZoom: 1.15,
        duration: 450,
      });
      return;
    }
    const layoutPositions = layoutFamilyTree(currentPersons, relationships);
    const actualPositions = resolveOverlappingPositions(
      layoutPositions,
      currentPersons,
      relationships,
    );
    livePositionsRef.current = actualPositions;
    setNodes((current) =>
      current.map((node) => ({
        ...node,
        position: actualPositions[node.id] ?? node.position,
      })),
    );
    setEdges(buildEdges(actualPositions));
    onPositionsChange?.(actualPositions);
    window.setTimeout(() => {
      flowRef.current?.fitView({
        padding: isDesktop ? 0.2 : 0.15,
        maxZoom: 1.15,
        duration: 450,
      });
    }, 60);
  }, [relationships, setNodes, setEdges, buildEdges, onPositionsChange, isDesktop]);

  useEffect(() => {
    if (autoAlignSignal === lastLayoutSignal.current) return;
    lastLayoutSignal.current = autoAlignSignal;
    if (autoAlignSignal === 0) return;

    handleAutoAlign();
  }, [autoAlignSignal, handleAutoAlign]);

  const connectionPeople = pendingConnection
    ? {
        source:
          persons.find((person) => person.id === pendingConnection.source) ?? null,
        target:
          persons.find((person) => person.id === pendingConnection.target) ?? null,
      }
    : null;

  const connectionOptions: Array<{
    label: string;
    description: string;
    from: 'source' | 'target';
    to: 'source' | 'target';
    type: RelationshipType;
  }> = [
    {
      label: t('relations.parent'),
      description: `${connectionPeople?.source?.name ?? '?'} is parent of ${connectionPeople?.target?.name ?? '?'}`,
      from: 'source',
      to: 'target',
      type: 'parent',
    },
    {
      label: t('relations.child'),
      description: `${connectionPeople?.source?.name ?? '?'} is child of ${connectionPeople?.target?.name ?? '?'}`,
      from: 'target',
      to: 'source',
      type: 'parent',
    },
    {
      label: t('relations.spouse'),
      description: `${connectionPeople?.source?.name ?? '?'} is spouse of ${connectionPeople?.target?.name ?? '?'}`,
      from: 'source',
      to: 'target',
      type: 'spouse',
    },
    {
      label: t('relations.sibling'),
      description: `${connectionPeople?.source?.name ?? '?'} is sibling of ${connectionPeople?.target?.name ?? '?'}`,
      from: 'source',
      to: 'target',
      type: 'sibling',
    },
    {
      label: t('relations.guardian'),
      description: `${connectionPeople?.source?.name ?? '?'} is guardian of ${connectionPeople?.target?.name ?? '?'}`,
      from: 'source',
      to: 'target',
      type: 'guardian',
    },
  ];

  const commitConnection = (option: {
    from: 'source' | 'target';
    to: 'source' | 'target';
    type: RelationshipType;
  }) => {
    if (!pendingConnection) return;
    const fromPersonId =
      option.from === 'source'
        ? pendingConnection.source
        : pendingConnection.target;
    const toPersonId =
      option.to === 'source'
        ? pendingConnection.source
        : pendingConnection.target;
    if (fromPersonId === toPersonId) return;
    setPendingConnection(null);
    void onConnectRelative?.(fromPersonId, toPersonId, option.type);
  };

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full select-none touch-none overscroll-none"
    >
      <ReactFlow<PersonNode, FamilyEdgeType>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onInit={(instance) => {
          flowRef.current = instance;
          window.setTimeout(
            () => instance.fitView({ padding: 0.22, minZoom: 0.02 }),
            80,
          );
        }}
        onNodeDragStart={() => {
          isDraggingNodeRef.current = true;
          if (momentumRafRef.current) {
            cancelAnimationFrame(momentumRafRef.current);
            momentumRafRef.current = null;
          }
        }}
        onNodeDrag={(_event, node) => {
          livePositionsRef.current[node.id] = {
            x: node.position.x,
            y: node.position.y,
          };
          if (!rafEdgeUpdateRef.current) {
            rafEdgeUpdateRef.current = requestAnimationFrame(() => {
              rafEdgeUpdateRef.current = null;
              setEdges(buildEdges(livePositionsRef.current));
            });
          }
        }}
        onNodeDragStop={(_event, node) => {
          isDraggingNodeRef.current = false;
          if (rafEdgeUpdateRef.current) {
            cancelAnimationFrame(rafEdgeUpdateRef.current);
            rafEdgeUpdateRef.current = null;
          }
          livePositionsRef.current[node.id] = {
            x: node.position.x,
            y: node.position.y,
          };
          setEdges(buildEdges(livePositionsRef.current));
          onPositionChange?.(node.id, node.position.x, node.position.y);
        }}
        onNodeClick={(event, node) => {
          if (isDraggingCanvasRef.current) {
            return;
          }
          const target = event.target as HTMLElement | null;
          if (target?.closest?.('[data-no-open="true"]')) {
            return;
          }
          if (connectPickMode) {
            onPickPerson?.(node.id);
            return;
          }
          onOpenPerson(node.data.person);
        }}
        onConnect={(connection: Connection) => {
          if (
            connection.source &&
            connection.target &&
            connection.source !== connection.target
          ) {
            setPendingConnection({
              source: connection.source,
              target: connection.target,
            });
          }
        }}
        fitView
        fitViewOptions={{ padding: 0.22, minZoom: 0.02, maxZoom: 1.2 }}
        minZoom={0.02}
        maxZoom={2.5}
        panOnDrag={isDesktop}
        panOnScroll={isDesktop}
        panOnScrollMode={PanOnScrollMode.Free}
        panOnScrollSpeed={1.25}
        zoomOnPinch={true}
        zoomOnScroll={isDesktop}
        zoomOnDoubleClick={false}
        preventScrolling={true}
        nodeDragThreshold={isTouchDevice ? 14 : 4}
        selectNodesOnDrag={false}
        autoPanOnNodeDrag={isDesktop}
        autoPanOnConnect={isDesktop}
        nodesDraggable={isDesktop}
        nodesConnectable={isDesktop}
        elementsSelectable={isDesktop}
        connectionLineStyle={{
          stroke: isDark ? '#ffffff' : '#000000',
          strokeWidth: 2.75,
        }}
        proOptions={{ hideAttribution: true }}
        style={{ width: '100%', height: '100%', touchAction: 'none' }}
        className="bg-white dark:bg-[#090909]"
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={26}
          size={1.2}
          color={isDark ? 'rgba(255, 255, 255, 0.22)' : '#e5e7eb'}
        />
        <Panel position="bottom-left" className="!m-3">
          <button
            type="button"
            onClick={handleAutoAlign}
            title={t('canvas.autoAlign')}
            aria-label={t('canvas.autoAlign')}
            className="nodrag nopan inline-flex items-center gap-1.5 rounded-xl border border-ink/10 bg-white/95 px-3 py-2 text-xs font-semibold text-ink shadow-lg backdrop-blur-xl transition hover:bg-white hover:shadow-xl active:scale-95 touch-manipulation dark:border-zinc-700/80 dark:bg-zinc-900/95 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:shadow-2xl"
          >
            <Wand2 className="h-4 w-4 text-sepia dark:text-sepia-300" strokeWidth={2} />
            <span>{t('canvas.autoAlign')}</span>
          </button>
        </Panel>
        {onAddIndependent && (
          <Panel position="top-left" className="!m-3">
            <button
              type="button"
              onClick={onAddIndependent}
              className="nodrag nopan inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white/90 px-3 py-2 text-[11px] font-semibold text-ink shadow-lg backdrop-blur-xl transition hover:bg-white dark:border-zinc-700/80 dark:bg-zinc-900/90 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={2.5} />
              {t('canvas.newBranch')}
            </button>
          </Panel>
        )}
        <Panel
          position="bottom-right"
          className="!m-3 hidden sm:block"
        >
          {minimapOpen ? (
            <div className="w-[232px] overflow-hidden rounded-2xl border border-ink/10 bg-white/90 shadow-xl backdrop-blur-xl dark:border-zinc-700/80 dark:bg-zinc-900/90 dark:shadow-2xl">
              <div className="flex items-center justify-between gap-2 border-b border-ink/10 px-3 py-2 dark:border-zinc-700/70">
                <div className="flex items-center gap-1.5 text-ink/70 dark:text-zinc-300">
                  <Compass className="h-3.5 w-3.5" strokeWidth={2} />
                  <span className="text-[11px] font-semibold uppercase tracking-wider">
                    Navigator
                  </span>
                </div>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    title="Fit view"
                    aria-label="Fit view"
                    onClick={() =>
                      flowRef.current?.fitView({ padding: 0.2, duration: 400 })
                    }
                    className="relative flex h-8 w-8 min-h-[32px] min-w-[32px] items-center justify-center rounded-md text-ink/60 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 touch-manipulation after:absolute after:-inset-1.5 after:content-['']"
                  >
                    <Maximize2 className="h-4 w-4" strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    title="Collapse navigator"
                    aria-label="Collapse navigator"
                    onClick={() => setMinimapOpen(false)}
                    className="relative flex h-8 w-8 min-h-[32px] min-w-[32px] items-center justify-center rounded-md text-ink/60 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 touch-manipulation after:absolute after:-inset-1.5 after:content-['']"
                  >
                    <ChevronDown className="h-4 w-4" strokeWidth={2} />
                  </button>
                </div>
              </div>
              <div className="p-2">
                <div className="overflow-hidden rounded-xl border border-ink/5 bg-ink/[0.02] dark:border-zinc-800/80 dark:bg-zinc-950/40">
                  <MiniMap
                    pannable
                    zoomable
                    nodeComponent={MiniMapPersonNode}
                    maskColor={
                      isDark
                        ? 'rgba(9, 9, 11, 0.65)'
                        : 'rgba(255, 255, 255, 0.7)'
                    }
                    maskStrokeColor={
                      isDark
                        ? 'rgba(255, 255, 255, 0.28)'
                        : 'rgba(0, 0, 0, 0.25)'
                    }
                    maskStrokeWidth={1}
                    onNodeClick={(_event, node) =>
                      flowRef.current?.setCenter(
                        node.position.x + 118,
                        node.position.y + 160,
                        { zoom: 1, duration: 400 },
                      )
                    }
                    style={{ width: 216, height: 132 }}
                    className="!static !m-0 !border-0 !bg-transparent !shadow-none"
                  />
                </div>
              </div>
            </div>
          ) : (
            <button
              type="button"
              title="Open navigator"
              aria-label="Open navigator"
              onClick={() => setMinimapOpen(true)}
              className="flex items-center gap-1.5 rounded-xl border border-ink/10 bg-white/90 px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-ink/70 shadow-xl backdrop-blur-xl transition hover:bg-white hover:text-ink dark:border-zinc-700/80 dark:bg-zinc-900/90 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <Compass className="h-3.5 w-3.5" strokeWidth={2} />
              Map
              <ChevronUp className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          )}
        </Panel>
      </ReactFlow>

      {pendingConnection && connectionPeople && (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-ink/30 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-ink/10 bg-white p-5 shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
            <p className="text-sm font-semibold text-ink dark:text-zinc-100">
              {t('canvas.connectTitle', {
                source: connectionPeople.source?.name ?? '?',
                target: connectionPeople.target?.name ?? '?',
              })}
            </p>
            <p className="mt-1 text-[11px] text-ink/50 dark:text-zinc-400">
              {t('canvas.chooseRelationship')}
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {connectionOptions.map((option) => (
                <button
                  key={option.label}
                  type="button"
                  onClick={() => commitConnection(option)}
                  className="rounded-xl border border-ink/15 bg-parchment/60 px-3 py-2.5 text-left text-xs font-medium text-ink transition hover:border-sepia/60 hover:bg-parchment dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  <span className="block">{option.label}</span>
                  <span className="mt-0.5 block text-[10px] font-normal text-ink/50 dark:text-zinc-400">
                    {option.description}
                  </span>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setPendingConnection(null)}
              className="mt-4 w-full rounded-xl border border-ink/15 px-3 py-2 text-xs font-medium text-ink/60 transition hover:bg-ink/5 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              {t('common.cancel')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
