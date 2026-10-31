import { useCallback, useEffect, useRef } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type EdgeTypes,
  type NodeTypes,
  type ReactFlowInstance,
} from '@xyflow/react';
import type {
  Person,
  Proposal,
  RelationKind,
  Relationship,
} from '../../lib/types';
import { useTheme } from '../../hooks/useTheme';
import { layoutFamilyTree } from '../../lib/layout';
import { pendingChangesForPerson } from '../../lib/utils';
import { PortraitPersonNode, type PersonNode } from './PortraitPersonNode';
import { FamilyEdge, type FamilyEdgeType } from './FamilyEdge';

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
}

export function FamilyTreeCanvas({
  persons,
  relationships,
  proposals,
  canEdit,
  canApprove = false,
  autoAlignSignal,
  showRelationships,
  nameDisplayMode = 'primary',
  onAddRelation,
  onApproveProposal,
  onRejectProposal,
  onDismissProposal,
  onOpenPerson,
  onPositionChange,
  onPositionsChange,
}: FamilyTreeCanvasProps) {
  const [nodes, setNodes, onNodesChange] = useNodesState<PersonNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<FamilyEdgeType>([]);
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const nodesRef = useRef<PersonNode[]>([]);
  const flowRef = useRef<ReactFlowInstance<PersonNode, FamilyEdgeType> | null>(
    null,
  );
  const lastLayoutSignal = useRef(0);

  nodesRef.current = nodes;

  const buildNodes = useCallback(
    (positions: Record<string, { x: number; y: number }>): PersonNode[] =>
      persons.map((person) => ({
        id: person.id,
        type: 'person' as const,
        position: {
          x: person.positionX ?? positions[person.id]?.x ?? 0,
          y: person.positionY ?? positions[person.id]?.y ?? 0,
        },
        data: {
          person,
          pendingCount: pendingChangesForPerson(proposals, person.id),
          canEdit,
          nameDisplayMode,
          isDraft: Boolean(person.isDraft),
          draftLabel: person.draftLabel,
          hasPendingUpdate: person.hasPendingUpdate,
          isProposedNew: person.isProposedNew,
          isProposedRejected: person.isProposedRejected,
          hasRejectedUpdate: person.hasRejectedUpdate,
          pendingProposal: person.pendingProposal,
          onAddRelation,
          onOpenPerson,
          onDismissProposal,
        },
        draggable: true,
      })),
    [
      persons,
      proposals,
      canEdit,
      nameDisplayMode,
      onAddRelation,
      onOpenPerson,
      onDismissProposal,
    ],
  );

  const buildEdges = useCallback(
    (
      positions: Record<string, { x: number; y: number }>,
    ): FamilyEdgeType[] =>
      relationships.map((relationship) => {
        const horizontal =
          relationship.type === 'spouse' || relationship.type === 'sibling';
        const from = positions[relationship.fromPersonId] ?? { x: 0, y: 0 };
        const to = positions[relationship.toPersonId] ?? { x: 0, y: 0 };
        const dx = to.x - from.x;
        const dy = to.y - from.y;

        let sourceHandle: string;
        let targetHandle: string;

        if (horizontal) {
          if (Math.abs(dy) > 180) {
            sourceHandle = 'bottom-source';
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

        return {
          id: relationship.id,
          type: 'family' as const,
          source: relationship.fromPersonId,
          target: relationship.toPersonId,
          sourceHandle,
          targetHandle,
          data: {
            kind: relationship.type,
            label: showRelationships
              ? (relationship.label ??
                (relationship.type === 'spouse'
                  ? 'Spouse'
                  : relationship.type === 'sibling'
                    ? 'Sibling'
                    : relationship.type === 'guardian'
                      ? 'Guardian'
                      : 'Parent'))
              : null,
            isProposed: relationship.isProposed,
            proposalId: relationship.proposalId,
            canApprove,
            onApproveProposal,
            onRejectProposal,
          },
          selectable: false,
          focusable: false,
        };
      }),
    [relationships, showRelationships, canApprove, onApproveProposal, onRejectProposal],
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

  return (
    <div className="h-full w-full">
      <ReactFlow<PersonNode, FamilyEdgeType>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onInit={(instance) => {
          flowRef.current = instance;
          window.setTimeout(() => instance.fitView({ padding: 0.22 }), 80);
        }}
        onNodeDragStop={(_event, node) => {
          onPositionChange?.(node.id, node.position.x, node.position.y);
        }}
        onNodeClick={(event, node) => {
          const target = event.target as HTMLElement | null;
          if (target?.closest?.('[data-no-open="true"]')) {
            return;
          }
          onOpenPerson(node.data.person);
        }}
        fitView
        fitViewOptions={{ padding: 0.22 }}
        minZoom={0.15}
        maxZoom={2}
        panOnScroll
        zoomOnPinch
        zoomOnDoubleClick={false}
        nodesConnectable={false}
        elementsSelectable
        proOptions={{ hideAttribution: true }}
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
        <MiniMap
          pannable
          zoomable
          nodeColor={(node) => {
            const gender = (node as PersonNode).data.person.gender;
            if (gender === 'female') return isDark ? '#d8a7a7' : '#c48f8f';
            if (gender === 'male') return isDark ? '#a9bccd' : '#8fa3b5';
            return isDark ? '#cdbfa8' : '#b5a68f';
          }}
          maskColor={
            isDark ? 'rgba(9,9,9,0.75)' : 'rgba(246,241,231,0.75)'
          }
          className="hidden !rounded-xl !border !border-ink/10 !bg-white/90 dark:!border-zinc-700 dark:!bg-zinc-900/90 sm:block"
        />
      </ReactFlow>
    </div>
  );
}
