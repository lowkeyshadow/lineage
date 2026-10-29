import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  useEdgesState,
  useNodesState,
  ConnectionMode,
  ConnectionLineType,
  type Connection,
  type EdgeTypes,
  type NodeTypes,
  type ReactFlowInstance,
} from '@xyflow/react';
import { X } from 'lucide-react';
import type {
  Person,
  Proposal,
  RelationKind,
  Relationship,
  RelationshipType,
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
  onAddRelation: (
    anchorPersonId: string,
    relation: RelationKind,
    gender?: 'male' | 'female',
  ) => void;
  onConnectRelationship?: (
    fromPersonId: string,
    toPersonId: string,
    type: RelationshipType,
  ) => Promise<void>;
  onApproveProposal?: (proposalId: string) => Promise<void>;
  onRejectProposal?: (proposalId: string) => Promise<void>;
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
  onAddRelation,
  onConnectRelationship,
  onApproveProposal,
  onRejectProposal,
  onOpenPerson,
  onPositionChange,
  onPositionsChange,
}: FamilyTreeCanvasProps) {
  const [nodes, setNodes, onNodesChange] = useNodesState<PersonNode>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<FamilyEdgeType>([]);
  const [connectingState, setConnectingState] = useState<{
    sourcePersonId: string;
    relation: RelationKind;
  } | null>(null);

  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const nodesRef = useRef<PersonNode[]>([]);
  const flowRef = useRef<ReactFlowInstance<PersonNode, FamilyEdgeType> | null>(
    null,
  );
  const lastLayoutSignal = useRef(0);
  const connectInProgressRef = useRef<{
    nodeId: string | null;
    handleId: string | null;
  } | null>(null);
  const connectionFiredRef = useRef(false);

  nodesRef.current = nodes;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setConnectingState(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleStartConnecting = useCallback(
    (anchorPersonId: string, relation: RelationKind) => {
      setConnectingState({
        sourcePersonId: anchorPersonId,
        relation,
      });
    },
    [],
  );

  const handleSelectConnectTarget = useCallback(
    async (targetPersonId: string) => {
      if (!connectingState || !onConnectRelationship) return;
      const { sourcePersonId, relation } = connectingState;
      if (sourcePersonId === targetPersonId) return;

      let fromPersonId = sourcePersonId;
      let toPersonId = targetPersonId;
      let type: RelationshipType = relation === 'child' ? 'parent' : relation;
      if (relation === 'parent') {
        fromPersonId = targetPersonId;
        toPersonId = sourcePersonId;
      }

      setConnectingState(null);
      await onConnectRelationship(fromPersonId, toPersonId, type);
    },
    [connectingState, onConnectRelationship],
  );

  const handleConnectStart = useCallback(
    (
      _event: MouseEvent | TouchEvent,
      params: { nodeId: string | null; handleId: string | null },
    ) => {
      connectionFiredRef.current = false;
      connectInProgressRef.current = {
        nodeId: params.nodeId,
        handleId: params.handleId,
      };
    },
    [],
  );

  const handleConnect = useCallback(
    async (connection: Connection) => {
      connectionFiredRef.current = true;
      connectInProgressRef.current = null;
      if (!connection.source || !connection.target || !onConnectRelationship) return;
      if (connection.source === connection.target) return;

      const sourceHandle = connection.sourceHandle ?? '';
      const targetHandle = connection.targetHandle ?? '';

      let fromPersonId = connection.source;
      let toPersonId = connection.target;
      let type: RelationshipType = 'parent';

      if (sourceHandle.startsWith('top') || targetHandle.startsWith('bottom')) {
        fromPersonId = connection.target;
        toPersonId = connection.source;
        type = 'parent';
      } else if (sourceHandle.startsWith('bottom') || targetHandle.startsWith('top')) {
        fromPersonId = connection.source;
        toPersonId = connection.target;
        type = 'parent';
      } else if (sourceHandle.startsWith('left') || targetHandle.startsWith('left')) {
        type = 'spouse';
      } else if (sourceHandle.startsWith('right') || targetHandle.startsWith('right')) {
        type = 'sibling';
      }

      await onConnectRelationship(fromPersonId, toPersonId, type);
    },
    [onConnectRelationship],
  );

  const handleConnectEnd = useCallback(
    async (event: MouseEvent | TouchEvent) => {
      const inProgress = connectInProgressRef.current;
      connectInProgressRef.current = null;

      if (connectionFiredRef.current) {
        connectionFiredRef.current = false;
        return;
      }

      if (!inProgress?.nodeId || !onConnectRelationship) return;

      const clientX =
        'clientX' in event
          ? event.clientX
          : event.changedTouches?.[0]?.clientX;
      const clientY =
        'clientY' in event
          ? event.clientY
          : event.changedTouches?.[0]?.clientY;
      if (clientX == null || clientY == null) return;

      const targetEl = document.elementFromPoint(clientX, clientY);
      const nodeEl = targetEl?.closest('.react-flow__node');
      const targetNodeId = nodeEl?.getAttribute('data-id');

      if (targetNodeId && targetNodeId !== inProgress.nodeId) {
        const handleId = inProgress.handleId ?? '';
        let fromPersonId = inProgress.nodeId;
        let toPersonId = targetNodeId;
        let type: RelationshipType = 'parent';

        if (handleId.startsWith('top')) {
          fromPersonId = targetNodeId;
          toPersonId = inProgress.nodeId;
          type = 'parent';
        } else if (handleId.startsWith('bottom')) {
          fromPersonId = inProgress.nodeId;
          toPersonId = targetNodeId;
          type = 'parent';
        } else if (handleId.startsWith('left')) {
          type = 'spouse';
        } else if (handleId.startsWith('right')) {
          type = 'sibling';
        }

        await onConnectRelationship(fromPersonId, toPersonId, type);
      }
    },
    [onConnectRelationship],
  );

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
          isDraft: Boolean(person.isDraft),
          draftLabel: person.draftLabel,
          hasPendingUpdate: person.hasPendingUpdate,
          isProposedNew: person.isProposedNew,
          pendingProposal: person.pendingProposal,
          showRelationships,
          isConnectingSource: connectingState?.sourcePersonId === person.id,
          connectingRelation:
            connectingState && connectingState.sourcePersonId !== person.id
              ? connectingState.relation
              : null,
          onAddRelation,
          onStartConnecting: handleStartConnecting,
          onSelectConnectTarget: handleSelectConnectTarget,
          onOpenPerson,
        },
        draggable: true,
      })),
    [
      persons,
      proposals,
      canEdit,
      showRelationships,
      connectingState,
      onAddRelation,
      handleStartConnecting,
      handleSelectConnectTarget,
      onOpenPerson,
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

  const connectingSourcePerson = connectingState
    ? persons.find((p) => p.id === connectingState.sourcePersonId)
    : null;

  return (
    <div className="relative h-full w-full">
      {connectingState && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-30 flex items-center gap-2.5 rounded-full border border-emerald-500/40 bg-zinc-950/90 px-4 py-2 text-xs font-medium text-emerald-200 shadow-2xl backdrop-blur">
          <span className="flex h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
          <span>
            Click any relative to connect as{' '}
            <strong className="text-white capitalize">
              {connectingState.relation}
            </strong>{' '}
            of{' '}
            <strong className="text-emerald-300">
              {connectingSourcePerson?.name ?? 'relative'}
            </strong>
          </span>
          <button
            type="button"
            onClick={() => setConnectingState(null)}
            className="ml-2 inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] text-zinc-300 transition hover:bg-white/20"
          >
            <X className="h-3 w-3" />
            Cancel (Esc)
          </button>
        </div>
      )}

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
          if (
            target?.closest('.react-flow__handle') ||
            target?.closest('[data-no-open]') ||
            target?.closest('[data-action-btn]')
          ) {
            return;
          }
          if (connectingState) {
            if (connectingState.sourcePersonId !== node.id) {
              void handleSelectConnectTarget(node.id);
            }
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
        nodesConnectable={canEdit}
        connectionMode={ConnectionMode.Loose}
        connectionRadius={60}
        connectionLineType={ConnectionLineType.SmoothStep}
        connectionLineStyle={{
          stroke: isDark ? '#38bdf8' : '#0ea5e9',
          strokeWidth: 2.5,
          strokeDasharray: '6 4',
        }}
        autoPanOnConnect
        onConnectStart={handleConnectStart}
        onConnect={handleConnect}
        onConnectEnd={handleConnectEnd}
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
          className="!rounded-xl !border !border-ink/10 !bg-white/90 dark:!border-zinc-700 dark:!bg-zinc-900/90"
        />
      </ReactFlow>
    </div>
  );
}
