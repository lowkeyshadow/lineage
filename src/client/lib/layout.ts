import dagre from 'dagre';
import type { Person, Relationship } from './types';

export const NODE_WIDTH = 236;
export const NODE_HEIGHT = 352;

export interface LayoutOptions {
  nodeWidth?: number;
  nodeHeight?: number;
  nodeSep?: number;
  rankSep?: number;
  marginX?: number;
  marginY?: number;
  rankdir?: 'TB' | 'LR';
}

export interface PositionedNode {
  id: string;
  x: number;
  y: number;
}

function computeGenerations(
  persons: Person[],
  relationships: Relationship[],
): Map<string, number> {
  const generation = new Map<string, number>();
  for (const person of persons) {
    generation.set(person.id, 0);
  }

  const edges = relationships.filter(
    (relationship) =>
      generation.has(relationship.fromPersonId) &&
      generation.has(relationship.toPersonId),
  );

  const maxIterations = persons.length * 4 + 4;
  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    let changed = false;

    for (const relationship of edges) {
      const fromGen = generation.get(relationship.fromPersonId) ?? 0;
      const toGen = generation.get(relationship.toPersonId) ?? 0;

      if (relationship.type === 'parent') {
        const next = fromGen + 1;
        if (toGen < next) {
          generation.set(relationship.toPersonId, next);
          changed = true;
        }
      } else if (
        relationship.type === 'spouse' ||
        relationship.type === 'sibling'
      ) {
        const shared = Math.max(fromGen, toGen);
        if (fromGen !== shared || toGen !== shared) {
          generation.set(relationship.fromPersonId, shared);
          generation.set(relationship.toPersonId, shared);
          changed = true;
        }
      }
    }

    if (!changed) break;
  }

  let minimum = Infinity;
  for (const value of generation.values()) {
    if (value < minimum) minimum = value;
  }
  if (!Number.isFinite(minimum)) minimum = 0;
  if (minimum !== 0) {
    for (const [id, value] of generation) {
      generation.set(id, value - minimum);
    }
  }

  return generation;
}

export function layoutFamilyTree(
  persons: Person[],
  relationships: Relationship[],
  options: LayoutOptions = {},
): Record<string, { x: number; y: number }> {
  const width = options.nodeWidth ?? NODE_WIDTH;
  const height = options.nodeHeight ?? NODE_HEIGHT;
  const nodeSep = options.nodeSep ?? 56;
  const rankSep = options.rankSep ?? 112;
  const marginX = options.marginX ?? 48;
  const marginY = options.marginY ?? 48;
  const rankdir = options.rankdir ?? 'TB';

  const generation = computeGenerations(persons, relationships);
  const maxGeneration = persons.length
    ? Math.max(...persons.map((person) => generation.get(person.id) ?? 0))
    : 0;

  const graph = new dagre.graphlib.Graph({ multigraph: true });
  graph.setGraph({ rankdir, nodesep: nodeSep, ranksep: rankSep, marginx: marginX, marginy: marginY });
  graph.setDefaultEdgeLabel(() => ({}));

  for (const person of persons) {
    graph.setNode(person.id, { width, height });
  }

  const validRelationships = relationships.filter(
    (relationship) =>
      graph.hasNode(relationship.fromPersonId) &&
      graph.hasNode(relationship.toPersonId),
  );

  const spineIds: string[] = [];
  for (let level = 0; level <= maxGeneration; level += 1) {
    const spineId = `__spine_${level}`;
    spineIds.push(spineId);
    graph.setNode(spineId, { width: 1, height: 1 });
  }

  for (let level = 0; level < maxGeneration; level += 1) {
    graph.setEdge(
      spineIds[level],
      spineIds[level + 1],
      { weight: 100, minlen: 1 },
      `spine-${level}`,
    );
  }

  for (const person of persons) {
    const level = generation.get(person.id) ?? 0;
    if (level === 0) {
      graph.setEdge(
        spineIds[0],
        person.id,
        { weight: 10, minlen: 0 },
        `anchor-${person.id}`,
      );
    } else {
      graph.setEdge(
        spineIds[level - 1],
        person.id,
        { weight: 10, minlen: 1 },
        `anchor-${person.id}`,
      );
    }
  }

  let edgeCounter = 0;
  const parentEdgePairs = new Set<string>();
  const addParentEdge = (
    fromId: string,
    toId: string,
    weight: number,
    minlen: number,
  ) => {
    const key = `${fromId}->${toId}`;
    if (parentEdgePairs.has(key)) return;
    parentEdgePairs.add(key);
    edgeCounter += 1;
    graph.setEdge(
      fromId,
      toId,
      { minlen, weight },
      `bridge-${edgeCounter}-${key}`,
    );
  };

  const parentsByChild = new Map<string, Set<string>>();
  for (const relationship of validRelationships) {
    if (relationship.type !== 'parent') continue;
    const existing = parentsByChild.get(relationship.toPersonId) ?? new Set();
    existing.add(relationship.fromPersonId);
    parentsByChild.set(relationship.toPersonId, existing);
  }

  for (const relationship of validRelationships) {
    if (relationship.type === 'parent') {
      addParentEdge(relationship.fromPersonId, relationship.toPersonId, 3, 1);
    } else if (relationship.type === 'spouse') {
      graph.setEdge(
        relationship.fromPersonId,
        relationship.toPersonId,
        { minlen: 0, weight: 8 },
        `spouse-${relationship.id}`,
      );
    } else if (relationship.type === 'sibling') {
      graph.setEdge(
        relationship.fromPersonId,
        relationship.toPersonId,
        { minlen: 0, weight: 2 },
        `sibling-${relationship.id}`,
      );
    }
  }

  const addVirtualParent = (
    personsInGroup: string[],
    key: string,
  ): void => {
    if (personsInGroup.length < 2) return;
    const level = generation.get(personsInGroup[0]) ?? 0;
    const virtualId = `__vparent_${key}`;
    graph.setNode(virtualId, { width: 1, height: 1 });

    const virtualLevel = Math.max(level - 1, 0);
    if (virtualLevel === 0) {
      graph.setEdge(
        spineIds[0],
        virtualId,
        { weight: 10, minlen: 0 },
        `vanchor-${key}`,
      );
    } else {
      graph.setEdge(
        spineIds[virtualLevel - 1],
        virtualId,
        { weight: 10, minlen: 1 },
        `vanchor-${key}`,
      );
    }

    const childMinlen = level > 0 ? 1 : 0;
    for (const personId of personsInGroup) {
      addParentEdge(virtualId, personId, 2, childMinlen);
    }
  };

  const virtualizedPairs = new Set<string>();

  for (const relationship of validRelationships) {
    if (relationship.type !== 'sibling') continue;

    const fromId = relationship.fromPersonId;
    const toId = relationship.toPersonId;
    const pairKey = [fromId, toId].sort().join('::');
    const fromParents = parentsByChild.get(fromId) ?? new Set<string>();
    const toParents = parentsByChild.get(toId) ?? new Set<string>();
    const commonParents = [...fromParents].filter((parentId) =>
      toParents.has(parentId),
    );

    if (commonParents.length > 0) {
      for (const parentId of commonParents) {
        addParentEdge(parentId, fromId, 3, 1);
        addParentEdge(parentId, toId, 3, 1);
      }
      continue;
    }

    if (
      fromParents.size === 0 &&
      toParents.size === 0 &&
      !virtualizedPairs.has(pairKey)
    ) {
      virtualizedPairs.add(pairKey);
      addVirtualParent([fromId, toId], `sib-${pairKey}`);
    }
  }

  for (const relationship of validRelationships) {
    if (relationship.type !== 'spouse') continue;

    const fromId = relationship.fromPersonId;
    const toId = relationship.toPersonId;
    const pairKey = [fromId, toId].sort().join('::');
    const fromParents = parentsByChild.get(fromId) ?? new Set<string>();
    const toParents = parentsByChild.get(toId) ?? new Set<string>();

    if (
      fromParents.size === 0 &&
      toParents.size === 0 &&
      !virtualizedPairs.has(pairKey)
    ) {
      virtualizedPairs.add(pairKey);
      addVirtualParent([fromId, toId], `spo-${pairKey}`);
    }
  }

  dagre.layout(graph);

  const positions: Record<string, { x: number; y: number }> = {};
  for (const person of persons) {
    const node = graph.node(person.id) as
      | { x?: number; y?: number }
      | undefined;
    if (!node || typeof node.x !== 'number') {
      continue;
    }
    const level = generation.get(person.id) ?? 0;
    positions[person.id] = {
      x: Math.round(node.x - width / 2),
      y: Math.round(marginY + level * (height + rankSep)),
    };
  }

  return positions;
}

export function layoutPersons(
  persons: Person[],
  relationships: Relationship[],
  options: LayoutOptions = {},
): Person[] {
  const positions = layoutFamilyTree(persons, relationships, options);
  return persons.map((person) => {
    const position = positions[person.id];
    if (!position) return person;
    return {
      ...person,
      positionX: position.x,
      positionY: position.y,
    };
  });
}
