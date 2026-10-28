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

  const graph = new dagre.graphlib.Graph({ multigraph: true });
  graph.setGraph({ rankdir, nodesep: nodeSep, ranksep: rankSep, marginx: marginX, marginy: marginY });
  graph.setDefaultEdgeLabel(() => ({}));

  for (const person of persons) {
    graph.setNode(person.id, { width, height });
  }

  for (const relationship of relationships) {
    if (
      !graph.hasNode(relationship.fromPersonId) ||
      !graph.hasNode(relationship.toPersonId)
    ) {
      continue;
    }

    if (relationship.type === 'parent') {
      graph.setEdge(
        relationship.fromPersonId,
        relationship.toPersonId,
        { minlen: 1, weight: 3 },
        `parent-${relationship.id}`,
      );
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

  dagre.layout(graph);

  const positions: Record<string, { x: number; y: number }> = {};
  for (const person of persons) {
    const node = graph.node(person.id) as
      | { x?: number; y?: number }
      | undefined;
    if (!node || typeof node.x !== 'number' || typeof node.y !== 'number') {
      continue;
    }
    positions[person.id] = {
      x: Math.round(node.x - width / 2),
      y: Math.round(node.y - height / 2),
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
