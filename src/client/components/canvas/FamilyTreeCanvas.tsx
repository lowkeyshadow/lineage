import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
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
import { ChevronDown, ChevronUp, Compass, Maximize2, Plus } from 'lucide-react';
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
  computeBirthOrderMap,
  createSmoothOrthogonalPath,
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
  const [pendingConnection, setPendingConnection] = useState<{
    source: string;
    target: string;
  } | null>(null);
  const nodesRef = useRef<PersonNode[]>([]);
  const flowRef = useRef<ReactFlowInstance<PersonNode, FamilyEdgeType> | null>(
    null,
  );
  const lastLayoutSignal = useRef(0);

  nodesRef.current = nodes;

  const buildNodes = useCallback(
    (positions: Record<string, { x: number; y: number }>): PersonNode[] => {
      const birthOrderMap = computeBirthOrderMap(persons, relationships);
      return persons.map((person) => ({
        id: person.id,
        type: 'person' as const,
        position: {
          x: person.positionX ?? positions[person.id]?.x ?? 0,
          y: person.positionY ?? positions[person.id]?.y ?? 0,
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
          pendingProposal: person.pendingProposal,
          birthOrder: birthOrderMap.get(person.id),
          showBirthOrder,
          onUpdateBirthOrder,
          onAddRelation,
          onOpenPerson,
          onDismissProposal,
        },
        draggable: true,
      }));
    },
    [
      persons,
      relationships,
      proposals,
      canEdit,
      canApprove,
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

      // Detect married couples (spouses) sharing children to route unified family lines
      const parentRelsByChild = new Map<string, Relationship[]>();
      for (const r of validRels) {
        if (r.type === 'parent') {
          const list = parentRelsByChild.get(r.toPersonId) ?? [];
          list.push(r);
          parentRelsByChild.set(r.toPersonId, list);
        }
      }

      interface CoupleFamily {
        leftParentId: string;
        rightParentId: string;
        children: Person[];
        childRels: Map<string, { leftRel?: Relationship; rightRel?: Relationship }>;
      }

      const isSpousePair = (idA: string, idB: string) =>
        validRels.some(
          (r) =>
            r.type === 'spouse' &&
            ((r.fromPersonId === idA && r.toPersonId === idB) ||
              (r.fromPersonId === idB && r.toPersonId === idA)),
        );

      const coupleFamilies = new Map<string, CoupleFamily>();

      for (const [childId, rels] of parentRelsByChild) {
        if (rels.length >= 2) {
          const pIds = rels.map((r) => r.fromPersonId);
          let foundSpousePair: [string, string] | null = null;
          for (let i = 0; i < pIds.length; i += 1) {
            for (let j = i + 1; j < pIds.length; j += 1) {
              if (isSpousePair(pIds[i], pIds[j])) {
                foundSpousePair = [pIds[i], pIds[j]];
                break;
              }
            }
            if (foundSpousePair) break;
          }

          if (foundSpousePair) {
            const [pA, pB] = foundSpousePair;
            const posA = positions[pA];
            const posB = positions[pB];
            if (posA && posB && Math.abs(posA.y - posB.y) <= 120) {
              const leftP = posA.x <= posB.x ? pA : pB;
              const rightP = posA.x <= posB.x ? pB : pA;
              const coupleKey = `${leftP}:${rightP}`;

              let family = coupleFamilies.get(coupleKey);
              if (!family) {
                family = {
                  leftParentId: leftP,
                  rightParentId: rightP,
                  children: [],
                  childRels: new Map(),
                };
                coupleFamilies.set(coupleKey, family);
              }

              const childPerson = persons.find((p) => p.id === childId);
              if (childPerson && !family.children.some((c) => c.id === childId)) {
                family.children.push(childPerson);
              }

              const leftRel = rels.find((r) => r.fromPersonId === leftP);
              const rightRel = rels.find((r) => r.fromPersonId === rightP);
              family.childRels.set(childId, { leftRel, rightRel });
            }
          }
        }
      }

      // Precompute custom paths for couple family edges
      const coupleEdgePaths = new Map<
        string,
        {
          path: string;
          labelX: number;
          labelY: number;
          sourceHandle: string;
          targetHandle: string;
          isSuppressed?: boolean;
        }
      >();

      for (const [, family] of coupleFamilies) {
        const leftPos = positions[family.leftParentId];
        const rightPos = positions[family.rightParentId];
        if (!leftPos || !rightPos) continue;

        const x1 = leftPos.x + NODE_WIDTH / 2;
        const y1 = leftPos.y + NODE_HEIGHT;
        const x2 = rightPos.x + NODE_WIDTH / 2;
        const y2 = rightPos.y + NODE_HEIGHT;
        const parentBottomY = Math.max(y1, y2);
        const midParentX = (x1 + x2) / 2;

        family.children.sort(
          (a, b) =>
            (positions[a.id]?.x ?? 0) - (positions[b.id]?.x ?? 0),
        );

        const childYs = family.children
          .map((c) => positions[c.id]?.y)
          .filter((y): y is number => y != null);
        const minChildY = childYs.length > 0 ? Math.min(...childYs) : parentBottomY + 112;
        const gapY = Math.max(60, minChildY - parentBottomY);
        const yJunction = parentBottomY + Math.min(26, gapY * 0.25);
        const yBus = parentBottomY + Math.min(56, gapY * 0.55);
        const numChildren = family.children.length;

        family.children.forEach((child, index) => {
          const childPos = positions[child.id];
          const cX = (childPos?.x ?? 0) + NODE_WIDTH / 2;
          const cY = childPos?.y ?? minChildY;
          const rels = family.childRels.get(child.id);
          if (!rels) return;

          const labelX = cX;
          const labelY = yBus + (cY - yBus) / 2;

          if (numChildren === 1) {
            if (rels.leftRel) {
              const waypoints: [number, number][] = [
                [x1, y1],
                [x1, yJunction],
                [midParentX, yJunction],
                [midParentX, yBus],
                [cX, yBus],
                [cX, cY],
              ];
              coupleEdgePaths.set(rels.leftRel.id, {
                path: createSmoothOrthogonalPath(waypoints),
                labelX,
                labelY,
                sourceHandle: 'bottom-source',
                targetHandle: 'top-target',
              });
            }
            if (rels.rightRel) {
              const waypoints: [number, number][] = [
                [x2, y2],
                [x2, yJunction],
                [midParentX, yJunction],
              ];
              coupleEdgePaths.set(rels.rightRel.id, {
                path: createSmoothOrthogonalPath(waypoints),
                labelX: (x2 + midParentX) / 2,
                labelY: yJunction,
                sourceHandle: 'bottom-source',
                targetHandle: 'top-target',
              });
            }
          } else {
            if (index === 0) {
              if (rels.leftRel) {
                const waypoints: [number, number][] = [
                  [x1, y1],
                  [x1, yJunction],
                  [midParentX, yJunction],
                  [midParentX, yBus],
                  [cX, yBus],
                  [cX, cY],
                ];
                coupleEdgePaths.set(rels.leftRel.id, {
                  path: createSmoothOrthogonalPath(waypoints),
                  labelX,
                  labelY,
                  sourceHandle: 'bottom-source',
                  targetHandle: 'top-target',
                });
              }
              if (rels.rightRel) {
                const isProposed =
                  rels.rightRel.isProposed ||
                  rels.rightRel.isProposedRejected ||
                  rels.rightRel.isProposedDeletion;
                if (isProposed) {
                  const waypoints: [number, number][] = [
                    [x2, y2],
                    [x2, yJunction],
                    [midParentX, yJunction],
                    [midParentX, yBus],
                    [cX, yBus],
                    [cX, cY],
                  ];
                  coupleEdgePaths.set(rels.rightRel.id, {
                    path: createSmoothOrthogonalPath(waypoints),
                    labelX,
                    labelY,
                    sourceHandle: 'bottom-source',
                    targetHandle: 'top-target',
                  });
                } else {
                  coupleEdgePaths.set(rels.rightRel.id, {
                    path: '',
                    labelX,
                    labelY,
                    sourceHandle: 'bottom-source',
                    targetHandle: 'top-target',
                    isSuppressed: true,
                  });
                }
              }
            } else if (index === numChildren - 1) {
              if (rels.rightRel) {
                const waypoints: [number, number][] = [
                  [x2, y2],
                  [x2, yJunction],
                  [midParentX, yJunction],
                  [midParentX, yBus],
                  [cX, yBus],
                  [cX, cY],
                ];
                coupleEdgePaths.set(rels.rightRel.id, {
                  path: createSmoothOrthogonalPath(waypoints),
                  labelX,
                  labelY,
                  sourceHandle: 'bottom-source',
                  targetHandle: 'top-target',
                });
              }
              if (rels.leftRel) {
                const isProposed =
                  rels.leftRel.isProposed ||
                  rels.leftRel.isProposedRejected ||
                  rels.leftRel.isProposedDeletion;
                if (isProposed) {
                  const waypoints: [number, number][] = [
                    [x1, y1],
                    [x1, yJunction],
                    [midParentX, yJunction],
                    [midParentX, yBus],
                    [cX, yBus],
                    [cX, cY],
                  ];
                  coupleEdgePaths.set(rels.leftRel.id, {
                    path: createSmoothOrthogonalPath(waypoints),
                    labelX,
                    labelY,
                    sourceHandle: 'bottom-source',
                    targetHandle: 'top-target',
                  });
                } else {
                  coupleEdgePaths.set(rels.leftRel.id, {
                    path: '',
                    labelX,
                    labelY,
                    sourceHandle: 'bottom-source',
                    targetHandle: 'top-target',
                    isSuppressed: true,
                  });
                }
              }
            } else {
              const primaryRel = rels.leftRel ?? rels.rightRel;
              const secondaryRel = rels.leftRel ? rels.rightRel : undefined;
              if (primaryRel) {
                const startPoint: [number, number] =
                  primaryRel === rels.leftRel ? [x1, y1] : [x2, y2];
                const waypoints: [number, number][] = [
                  startPoint,
                  [startPoint[0], yJunction],
                  [midParentX, yJunction],
                  [midParentX, yBus],
                  [cX, yBus],
                  [cX, cY],
                ];
                coupleEdgePaths.set(primaryRel.id, {
                  path: createSmoothOrthogonalPath(waypoints),
                  labelX,
                  labelY,
                  sourceHandle: 'bottom-source',
                  targetHandle: 'top-target',
                });
              }
              if (secondaryRel) {
                const isProposed =
                  secondaryRel.isProposed ||
                  secondaryRel.isProposedRejected ||
                  secondaryRel.isProposedDeletion;
                if (isProposed) {
                  const startPoint: [number, number] =
                    secondaryRel === rels.leftRel ? [x1, y1] : [x2, y2];
                  const waypoints: [number, number][] = [
                    startPoint,
                    [startPoint[0], yJunction],
                    [midParentX, yJunction],
                    [midParentX, yBus],
                    [cX, yBus],
                    [cX, cY],
                  ];
                  coupleEdgePaths.set(secondaryRel.id, {
                    path: createSmoothOrthogonalPath(waypoints),
                    labelX,
                    labelY,
                    sourceHandle: 'bottom-source',
                    targetHandle: 'top-target',
                  });
                } else {
                  coupleEdgePaths.set(secondaryRel.id, {
                    path: '',
                    labelX,
                    labelY,
                    sourceHandle: 'bottom-source',
                    targetHandle: 'top-target',
                    isSuppressed: true,
                  });
                }
              }
            }
          }
        });
      }

      // Precompute unified sibling bus paths for single parents with multiple children
      const singleParentEdgePaths = new Map<
        string,
        {
          path: string;
          labelX: number;
          labelY: number;
        }
      >();

      const parentToChildren = new Map<string, Array<{ childId: string; rel: Relationship }>>();
      for (const r of validRels) {
        if (r.type === 'parent' && !coupleEdgePaths.has(r.id)) {
          const list = parentToChildren.get(r.fromPersonId) ?? [];
          list.push({ childId: r.toPersonId, rel: r });
          parentToChildren.set(r.fromPersonId, list);
        }
      }

      for (const [parentId, childRels] of parentToChildren) {
        if (childRels.length > 1) {
          const pPos = positions[parentId];
          if (!pPos) continue;

          const pX = pPos.x + NODE_WIDTH / 2;
          const pY = pPos.y + NODE_HEIGHT;

          const childPersons = childRels
            .map((item) => persons.find((p) => p.id === item.childId))
            .filter((p): p is Person => p != null)
            .sort((a, b) => (positions[a.id]?.x ?? 0) - (positions[b.id]?.x ?? 0));

          const childYs = childPersons
            .map((c) => positions[c.id]?.y)
            .filter((y): y is number => y != null);
          const minChildY = childYs.length > 0 ? Math.min(...childYs) : pY + 112;
          const gapY = Math.max(60, minChildY - pY);
          const yBus = pY + Math.min(50, gapY * 0.5);

          childRels.forEach(({ childId, rel }) => {
            const cPos = positions[childId];
            const cX = (cPos?.x ?? 0) + NODE_WIDTH / 2;
            const cY = cPos?.y ?? minChildY;

            const waypoints: [number, number][] = [
              [pX, pY],
              [pX, yBus],
              [cX, yBus],
              [cX, cY],
            ];

            singleParentEdgePaths.set(rel.id, {
              path: createSmoothOrthogonalPath(waypoints),
              labelX: cX,
              labelY: yBus + (cY - yBus) / 2,
            });
          });
        }
      }

      const edges: FamilyEdgeType[] = [];

      for (const relationship of validRels) {
        const coupleInfo = coupleEdgePaths.get(relationship.id);
        if (coupleInfo?.isSuppressed) {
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

        const singleParentInfo = singleParentEdgePaths.get(relationship.id);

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

        if (coupleInfo) {
          sourceHandle = coupleInfo.sourceHandle;
          targetHandle = coupleInfo.targetHandle;
        } else if (singleParentInfo) {
          sourceHandle = 'bottom-source';
          targetHandle = 'top-target';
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

        const customPath = coupleInfo?.path ?? singleParentInfo?.path;
        const labelX = coupleInfo?.labelX ?? singleParentInfo?.labelX;
        const labelY = coupleInfo?.labelY ?? singleParentInfo?.labelY;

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
    const positions = layoutFamilyTree(persons, relationships);
    const actualPositions: Record<string, { x: number; y: number }> = {};
    for (const person of persons) {
      actualPositions[person.id] = {
        x: person.positionX ?? positions[person.id]?.x ?? 0,
        y: person.positionY ?? positions[person.id]?.y ?? 0,
      };
    }
    setNodes(buildNodes(positions));
    setEdges(buildEdges(actualPositions));
  }, [buildNodes, buildEdges, persons, relationships, setNodes, setEdges]);

  useEffect(() => {
    if (autoAlignSignal === lastLayoutSignal.current) return;
    lastLayoutSignal.current = autoAlignSignal;
    if (autoAlignSignal === 0) return;

    const currentPersons = nodesRef.current.map((node) => node.data.person);
    const positions = layoutFamilyTree(currentPersons, relationships);

    setNodes((current) =>
      current.map((node) => ({
        ...node,
        position: positions[node.id] ?? node.position,
      })),
    );
    setEdges(buildEdges(positions));
    onPositionsChange?.(positions);

    window.setTimeout(() => {
      flowRef.current?.fitView({ padding: 0.2, duration: 450 });
    }, 60);
  }, [autoAlignSignal, relationships, setNodes, setEdges, buildEdges, onPositionsChange]);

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
    from: 'source' | 'target';
    to: 'source' | 'target';
    type: RelationshipType;
  }> = [
    {
      label: t('relations.parent'),
      from: 'target',
      to: 'source',
      type: 'parent',
    },
    {
      label: t('relations.child'),
      from: 'source',
      to: 'target',
      type: 'parent',
    },
    {
      label: t('relations.spouse'),
      from: 'source',
      to: 'target',
      type: 'spouse',
    },
    {
      label: t('relations.sibling'),
      from: 'target',
      to: 'source',
      type: 'sibling',
    },
    {
      label: t('relations.guardian'),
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
    <div className="relative h-full w-full select-none touch-none overscroll-none">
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
        onNodeDragStop={(_event, node) => {
          onPositionChange?.(node.id, node.position.x, node.position.y);
        }}
        onNodeClick={(event, node) => {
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
        panOnDrag={true}
        panOnScroll={true}
        panOnScrollMode={PanOnScrollMode.Free}
        panOnScrollSpeed={0.8}
        zoomOnPinch={true}
        zoomOnScroll={true}
        zoomOnDoubleClick={false}
        preventScrolling={true}
        nodeDragThreshold={4}
        selectNodesOnDrag={false}
        autoPanOnNodeDrag={true}
        autoPanOnConnect={true}
        nodesConnectable={true}
        elementsSelectable
        proOptions={{ hideAttribution: true }}
        style={{ width: '100%', height: '100%', touchAction: 'none' }}
        className="bg-[#f6f1e7] dark:bg-[#090909]"
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={26}
          size={1.2}
          color={isDark ? 'rgba(255, 255, 255, 0.22)' : '#e4e4e7'}
        />
        <Controls
          showInteractive={false}
          className="!rounded-xl !border !border-ink/10 !bg-white/90 !shadow-lg dark:!border-zinc-700 dark:!bg-zinc-900/90"
        />
        {onAddIndependent && (
          <Panel position="top-left" className="!m-3">
            <button
              type="button"
              onClick={onAddIndependent}
              className="inline-flex items-center gap-1.5 rounded-full border border-ink/10 bg-white/90 px-3 py-2 text-[11px] font-semibold text-ink shadow-lg backdrop-blur-xl transition hover:bg-white dark:border-zinc-700/80 dark:bg-zinc-900/90 dark:text-zinc-100 dark:hover:bg-zinc-800"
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
                    className="flex h-6 w-6 items-center justify-center rounded-md text-ink/60 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    <Maximize2 className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>
                  <button
                    type="button"
                    title="Collapse navigator"
                    aria-label="Collapse navigator"
                    onClick={() => setMinimapOpen(false)}
                    className="flex h-6 w-6 items-center justify-center rounded-md text-ink/60 transition hover:bg-ink/5 hover:text-ink dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    <ChevronDown className="h-3.5 w-3.5" strokeWidth={2} />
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
                        : 'rgba(246, 241, 231, 0.6)'
                    }
                    maskStrokeColor={
                      isDark
                        ? 'rgba(255, 255, 255, 0.28)'
                        : 'rgba(27, 26, 23, 0.2)'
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
                  className="rounded-xl border border-ink/15 bg-parchment/60 px-3 py-2.5 text-xs font-medium text-ink transition hover:border-sepia/60 hover:bg-parchment dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  {option.label}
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
