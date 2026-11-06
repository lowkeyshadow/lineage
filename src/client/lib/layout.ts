import type { Person, Relationship, RelationKind, RelationshipType } from './types';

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

export function computeGenerations(
  persons: Person[],
  relationships: Relationship[],
): Map<string, number> {
  const generation = new Map<string, number>();
  for (const person of persons) {
    generation.set(person.id, 0);
  }

  const validEdges = relationships.filter(
    (relationship) =>
      generation.has(relationship.fromPersonId) &&
      generation.has(relationship.toPersonId),
  );

  const maxIterations = persons.length * 4 + 4;
  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    let changed = false;

    for (const relationship of validEdges) {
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

export function isFemale(person: Person | undefined): boolean {
  if (!person) return false;
  if (person.gender === 'female') return true;
  if (person.maidenName && person.maidenName.trim().length > 0) return true;
  return false;
}

export function isMale(person: Person | undefined): boolean {
  if (!person) return false;
  return person.gender === 'male';
}

export function orderCoupleNodes(
  nodes: string[],
  personById: Map<string, Person>,
): string[] {
  return [...nodes].sort((a, b) => {
    const pA = personById.get(a);
    const pB = personById.get(b);
    const aMale = isMale(pA);
    const bMale = isMale(pB);
    const aFemale = isFemale(pA);
    const bFemale = isFemale(pB);

    // Husband / male comes first (left), Wife / female comes second (right)
    if (aMale && !bMale) return -1;
    if (bMale && !aMale) return 1;
    if (!aFemale && bFemale) return -1;
    if (!bFemale && aFemale) return 1;
    return 0;
  });
}

function layoutConnectedComponent(
  persons: Person[],
  relationships: Relationship[],
  options: LayoutOptions = {},
): Record<string, { x: number; y: number }> {
  const width = options.nodeWidth ?? NODE_WIDTH;
  const height = options.nodeHeight ?? NODE_HEIGHT;
  const nodeSep = options.nodeSep ?? 56;
  const rankSep = options.rankSep ?? 112;
  const marginX = options.marginX ?? 48;
  const marginY = options.marginY ?? 80;

  if (persons.length === 0) return {};
  if (persons.length === 1) {
    return { [persons[0].id]: { x: marginX, y: marginY } };
  }

  const personIds = new Set(persons.map((p) => p.id));
  const personById = new Map(persons.map((p) => [p.id, p]));
  const validEdges = relationships.filter(
    (r) => personIds.has(r.fromPersonId) && personIds.has(r.toPersonId),
  );

  // Partition connected members from independent/solo individuals with 0 relationships.
  // Hierarchical generation trees are calculated strictly on connected members so that
  // adding or placing independent nodes never perturbs or distorts the family tree edges.
  const connectedIds = new Set<string>();
  for (const r of validEdges) {
    connectedIds.add(r.fromPersonId);
    connectedIds.add(r.toPersonId);
  }

  const connectedPersons = persons.filter((p) => connectedIds.has(p.id));
  const independentPersons = persons.filter((p) => !connectedIds.has(p.id));

  // If there are no relationships yet, arrange independent relatives in a shelf
  if (connectedPersons.length === 0) {
    const step = width + nodeSep;
    const positions: Record<string, { x: number; y: number }> = {};
    persons.forEach((person, index) => {
      positions[person.id] = {
        x: marginX + index * step,
        y: marginY,
      };
    });
    return positions;
  }

  const generation = computeGenerations(connectedPersons, validEdges);
  const maxGen = connectedPersons.length
    ? Math.max(...connectedPersons.map((p) => generation.get(p.id) ?? 0))
    : 0;

  const parentsByChild = new Map<string, Set<string>>();
  const childrenByParent = new Map<string, Set<string>>();
  const spousesOf = new Map<string, Set<string>>();
  const siblingsOf = new Map<string, Set<string>>();

  for (const p of connectedPersons) {
    parentsByChild.set(p.id, new Set());
    childrenByParent.set(p.id, new Set());
    spousesOf.set(p.id, new Set());
    siblingsOf.set(p.id, new Set());
  }

  for (const r of validEdges) {
    if (r.type === 'parent') {
      parentsByChild.get(r.toPersonId)?.add(r.fromPersonId);
      childrenByParent.get(r.fromPersonId)?.add(r.toPersonId);
    } else if (r.type === 'spouse') {
      spousesOf.get(r.fromPersonId)?.add(r.toPersonId);
      spousesOf.get(r.toPersonId)?.add(r.fromPersonId);
    } else if (r.type === 'sibling') {
      siblingsOf.get(r.fromPersonId)?.add(r.toPersonId);
      siblingsOf.get(r.toPersonId)?.add(r.fromPersonId);
    }
  }

  // Deduce siblings who share at least one parent
  for (const p of connectedPersons) {
    const parents = parentsByChild.get(p.id) ?? new Set();
    for (const parentId of parents) {
      for (const siblingId of childrenByParent.get(parentId) ?? []) {
        if (siblingId !== p.id) {
          siblingsOf.get(p.id)?.add(siblingId);
          siblingsOf.get(siblingId)?.add(p.id);
        }
      }
    }
  }

  // Propagate parents to siblings if one sibling has parents
  for (const [id, sibs] of siblingsOf) {
    const parents = parentsByChild.get(id);
    if (parents && parents.size > 0) {
      for (const sib of sibs) {
        const sibParents = parentsByChild.get(sib);
        if (sibParents) {
          for (const parentId of parents) {
            if (!sibParents.has(parentId)) {
              sibParents.add(parentId);
              childrenByParent.get(parentId)?.add(sib);
            }
          }
        }
      }
    }
  }

  // Group nodes by generation
  const byGen = new Map<number, string[]>();
  for (let l = 0; l <= maxGen; l += 1) byGen.set(l, []);
  for (const p of connectedPersons) {
    const l = generation.get(p.id) ?? 0;
    byGen.get(l)?.push(p.id);
  }

  // Logical ordering per generation
  const orderedByGen = new Map<number, string[]>();
  for (let l = 0; l <= maxGen; l += 1) {
    const nodesInLevel = byGen.get(l) ?? [];
    const ordered: string[] = [];
    const visited = new Set<string>();

    const appendClusterWithSpouses = (cluster: string[]) => {
      for (const m of cluster) {
        const unplacedSpouses = [...(spousesOf.get(m) ?? [])].filter(
          (sp) => generation.get(sp) === l && !visited.has(sp),
        );
        const group = orderCoupleNodes([m, ...unplacedSpouses], personById);
        for (const id of group) {
          if (!ordered.includes(id)) {
            ordered.push(id);
          }
          visited.add(id);
        }
      }
    };

    if (l > 0) {
      const prevLevelNodes = orderedByGen.get(l - 1) ?? [];
      for (const parentId of prevLevelNodes) {
        const children = [...(childrenByParent.get(parentId) ?? [])].filter(
          (c) => generation.get(c) === l,
        );

        for (const childId of children) {
          if (!visited.has(childId)) {
            const cluster = [childId];
            visited.add(childId);
            for (const sib of siblingsOf.get(childId) ?? []) {
              if (generation.get(sib) === l && !visited.has(sib)) {
                cluster.push(sib);
                visited.add(sib);
              }
            }

            // Order siblings from left to right (younger/smaller leftmost, older rightmost)
            cluster.sort((a, b) => {
              const personA = personById.get(a);
              const personB = personById.get(b);
              if (!personA || !personB) return 0;
              return compareSiblingHorizontalOrder(personA, personB);
            });

            appendClusterWithSpouses(cluster);
          }
        }
      }
    }

    for (const personId of nodesInLevel) {
      if (!visited.has(personId)) {
        const cluster = [personId];
        visited.add(personId);
        for (const sib of siblingsOf.get(personId) ?? []) {
          if (generation.get(sib) === l && !visited.has(sib)) {
            cluster.push(sib);
            visited.add(sib);
          }
        }

        cluster.sort((a, b) => {
          const personA = personById.get(a);
          const personB = personById.get(b);
          if (!personA || !personB) return 0;
          return compareSiblingHorizontalOrder(personA, personB);
        });

        appendClusterWithSpouses(cluster);
      }
    }
    orderedByGen.set(l, ordered);
  }

  const posX = new Map<string, number>();

  interface FamilyUnit {
    ids: string[];
  }

  const buildLevelUnits = (level: number, ids: string[]): FamilyUnit[] => {
    const idSet = new Set(ids);
    const visited = new Set<string>();
    const units: FamilyUnit[] = [];

    for (const id of ids) {
      if (visited.has(id) || !personById.has(id)) continue;

      let spouseId: string | null = null;
      for (const spouse of spousesOf.get(id) ?? []) {
        if (
          spouseId === null &&
          idSet.has(spouse) &&
          !visited.has(spouse) &&
          (generation.get(spouse) ?? 0) === level
        ) {
          spouseId = spouse;
        }
      }

      if (spouseId) {
        const ordered = orderCoupleNodes([id, spouseId], personById);
        visited.add(id);
        visited.add(spouseId);
        units.push({ ids: ordered });
      } else {
        visited.add(id);
        units.push({ ids: [id] });
      }
    }

    return units;
  };

  const initializeUnit = (unit: FamilyUnit) => {
    const coupleStep = width + nodeSep;
    if (unit.ids.length === 2) {
      const [husbandId, wifeId] = unit.ids;
      const husbandX = posX.get(husbandId);
      const wifeX = posX.get(wifeId);

      if (husbandX === undefined && wifeX === undefined) {
        posX.set(husbandId, 0);
        posX.set(wifeId, coupleStep);
      } else if (husbandX === undefined) {
        posX.set(husbandId, (wifeX ?? coupleStep) - coupleStep);
      } else if (wifeX === undefined) {
        posX.set(wifeId, husbandX + coupleStep);
      }

      const finalHusbandX = posX.get(husbandId) ?? 0;
      posX.set(
        wifeId,
        Math.max(posX.get(wifeId) ?? 0, finalHusbandX + coupleStep),
      );
    } else {
      const id = unit.ids[0];
      if (posX.get(id) === undefined) posX.set(id, 0);
    }
  };

  const collectSubtree = (
    rootIds: string[],
    rootLevel: number,
  ): Set<string> => {
    const subtree = new Set<string>();
    const stack: Array<{ id: string; level: number }> = [];

    for (const id of rootIds) {
      if (!subtree.has(id)) {
        subtree.add(id);
        stack.push({ id, level: rootLevel });
      }
    }

    while (stack.length > 0) {
      const { id, level } = stack.pop()!;
      for (const childId of childrenByParent.get(id) ?? []) {
        const childLevel = generation.get(childId) ?? level + 1;
        if (childLevel <= level) continue;

        if (!subtree.has(childId)) {
          subtree.add(childId);
          stack.push({ id: childId, level: childLevel });
        }
        for (const spouseId of spousesOf.get(childId) ?? []) {
          if (
            (generation.get(spouseId) ?? 0) === childLevel &&
            !subtree.has(spouseId)
          ) {
            subtree.add(spouseId);
            stack.push({ id: spouseId, level: childLevel });
          }
        }
      }
    }

    return subtree;
  };

  const computeContour = (
    subtree: Set<string>,
  ): Map<number, { left: number; right: number }> => {
    const contour = new Map<number, { left: number; right: number }>();
    let minLevel = Infinity;
    let maxSubtreeLevel = -1;

    for (const id of subtree) {
      const x = posX.get(id);
      if (x === undefined) continue;
      const level = generation.get(id) ?? 0;
      minLevel = Math.min(minLevel, level);
      maxSubtreeLevel = Math.max(maxSubtreeLevel, level);
      const left = x;
      const right = x + width;
      const current = contour.get(level);
      if (!current) {
        contour.set(level, { left, right });
      } else {
        current.left = Math.min(current.left, left);
        current.right = Math.max(current.right, right);
      }
    }

    // Downward column reservation: If someone has no children at level > maxSubtreeLevel,
    // reserve their vertical corridor down to maxGen so no sibling branch's descendants
    // intrude directly beneath them into their empty space!
    if (minLevel <= maxSubtreeLevel) {
      let runningLeft = Infinity;
      let runningRight = -Infinity;
      for (let l = minLevel; l <= maxGen; l += 1) {
        const cur = contour.get(l);
        if (cur) {
          runningLeft = Math.min(runningLeft, cur.left);
          runningRight = Math.max(runningRight, cur.right);
        } else if (runningLeft < Infinity) {
          contour.set(l, { left: runningLeft, right: runningRight });
        }
      }
    }

    return contour;
  };

  const mergeContourInto = (
    target: Map<number, { left: number; right: number }>,
    source: Map<number, { left: number; right: number }>,
  ) => {
    for (const [level, value] of source) {
      const current = target.get(level);
      if (!current) {
        target.set(level, { ...value });
      } else {
        current.left = Math.min(current.left, value.left);
        current.right = Math.max(current.right, value.right);
      }
    }
  };

  const branchSep = Math.max(132, Math.round(nodeSep * 2.3));

  const areUnitsDirectSiblings = (unitA: FamilyUnit, unitB: FamilyUnit): boolean => {
    for (const idA of unitA.ids) {
      const parentsA = parentsByChild.get(idA);
      if (!parentsA || parentsA.size === 0) continue;
      for (const idB of unitB.ids) {
        const parentsB = parentsByChild.get(idB);
        if (!parentsB || parentsB.size === 0) continue;
        for (const p of parentsA) {
          if (parentsB.has(p)) return true;
        }
      }
    }
    return false;
  };

  const maxContourOverlap = (
    previous: Map<number, { left: number; right: number }>,
    current: Map<number, { left: number; right: number }>,
    getSeparation?: (level: number) => number,
  ): number => {
    let maxOverlap = 0;
    for (const [level, value] of current) {
      const prev = previous.get(level);
      if (!prev) continue;
      const sep = getSeparation ? getSeparation(level) : nodeSep;
      const overlap = prev.right + sep - value.left;
      if (overlap > maxOverlap) maxOverlap = overlap;
    }
    return maxOverlap;
  };

  const shiftSubtreeNodes = (subtree: Set<string>, amount: number) => {
    if (amount === 0) return;
    for (const id of subtree) {
      const x = posX.get(id);
      if (x !== undefined) posX.set(id, x + amount);
    }
  };

  // Bottom-up subtree contour layout: place each generation from the leaves up,
  // grouping couples as atomic units and packing sibling subtrees without overlap.
  for (let l = maxGen; l >= 0; l -= 1) {
    const levelIds = orderedByGen.get(l) ?? [];
    const units = buildLevelUnits(l, levelIds);

    for (const unit of units) {
      const childIds = new Set<string>();
      for (const parentId of unit.ids) {
        for (const childId of childrenByParent.get(parentId) ?? []) {
          if ((generation.get(childId) ?? -1) === l + 1) {
            childIds.add(childId);
          }
        }
      }

      if (childIds.size > 0) {
        const orderedChildren = (orderedByGen.get(l + 1) ?? []).filter((id) =>
          childIds.has(id),
        );
        const childUnits = buildLevelUnits(l + 1, orderedChildren);

        let previousChildContour = new Map<
          number,
          { left: number; right: number }
        >();

        childUnits.forEach((childUnit, index) => {
          initializeUnit(childUnit);
          const subtree = collectSubtree(childUnit.ids, l + 1);
          if (index > 0) {
            const shift = maxContourOverlap(
              previousChildContour,
              computeContour(subtree),
              (level) => (level === l + 1 ? nodeSep : branchSep),
            );
            shiftSubtreeNodes(subtree, shift);
          }
          mergeContourInto(previousChildContour, computeContour(subtree));
        });

        const childXs = orderedChildren
          .map((id) => posX.get(id))
          .filter((x): x is number => x !== undefined);

        if (childXs.length > 0) {
          const minChildX = Math.min(...childXs);
          const maxChildX = Math.max(...childXs.map((x) => x + width));
          const childrenCenter = (minChildX + maxChildX) / 2;

          if (unit.ids.length === 2) {
            const coupleWidth = width * 2 + nodeSep;
            const leftX = childrenCenter - coupleWidth / 2;
            posX.set(unit.ids[0], leftX);
            posX.set(unit.ids[1], leftX + width + nodeSep);

            if (coupleWidth > maxChildX - minChildX) {
              const coupleCenter = leftX + coupleWidth / 2;
              const childShift = coupleCenter - childrenCenter;
              if (Math.abs(childShift) > 0.001) {
                const childSubtree = collectSubtree(orderedChildren, l + 1);
                shiftSubtreeNodes(childSubtree, childShift);
              }
            }
          } else {
            posX.set(unit.ids[0], childrenCenter - width / 2);
          }
        }
      } else {
        initializeUnit(unit);
      }
    }

    // Merge adjacent family units at this level from left to right.
    // If adjacent units share a parent (direct siblings), use nodeSep at level l.
    // Descendants (cousins) and separate branches maintain branchSep.
    let previousUnitContour = new Map<
      number,
      { left: number; right: number }
    >();
    units.forEach((unit, index) => {
      initializeUnit(unit);
      const subtree = collectSubtree(unit.ids, l);
      if (index > 0) {
        const prevUnit = units[index - 1];
        const areSiblings = areUnitsDirectSiblings(prevUnit, unit);
        const shift = maxContourOverlap(
          previousUnitContour,
          computeContour(subtree),
          (level) => (level === l && areSiblings ? nodeSep : branchSep),
        );
        shiftSubtreeNodes(subtree, shift);
      }
      mergeContourInto(previousUnitContour, computeContour(subtree));
    });
  }

  let globalMinX = Infinity;
  for (const x of posX.values()) {
    if (x < globalMinX) globalMinX = x;
  }
  const xOffset = Number.isFinite(globalMinX) ? marginX - globalMinX : 0;

  const positions: Record<string, { x: number; y: number }> = {};
  for (const person of connectedPersons) {
    const l = generation.get(person.id) ?? 0;
    positions[person.id] = {
      x: Math.round((posX.get(person.id) ?? marginX) + xOffset),
      y: Math.round(marginY + l * (height + rankSep)),
    };
  }

  // Position independent persons cleanly to the right of the connected family tree (firstborn leftmost)
  if (independentPersons.length > 0) {
    const treeMaxX = Math.max(
      ...connectedPersons.map((p) => positions[p.id].x + width),
    );
    const soloStartX = treeMaxX + nodeSep * 1.5;
    const maxRows = Math.max(3, maxGen + 1);
    const sortedIndependent = [...independentPersons].sort(compareBirthOrder);
    sortedIndependent.forEach((person, index) => {
      const col = Math.floor(index / maxRows);
      const row = index % maxRows;
      positions[person.id] = {
        x: Math.round(soloStartX + col * (width + nodeSep)),
        y: Math.round(marginY + row * (height + rankSep)),
      };
    });
  }

  return positions;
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
  const marginY = options.marginY ?? 80;
  const horizontalGap = 112;

  if (persons.length === 0) return {};

  const personIds = new Set(persons.map((p) => p.id));
  const personById = new Map(persons.map((p) => [p.id, p]));
  const validEdges = relationships.filter(
    (r) => personIds.has(r.fromPersonId) && personIds.has(r.toPersonId),
  );

  const connectedIds = new Set<string>();
  const adjacency = new Map<string, Set<string>>();
  for (const r of validEdges) {
    connectedIds.add(r.fromPersonId);
    connectedIds.add(r.toPersonId);
    if (!adjacency.has(r.fromPersonId)) adjacency.set(r.fromPersonId, new Set());
    if (!adjacency.has(r.toPersonId)) adjacency.set(r.toPersonId, new Set());
    adjacency.get(r.fromPersonId)!.add(r.toPersonId);
    adjacency.get(r.toPersonId)!.add(r.fromPersonId);
  }

  // Find disjoint connected components (branches) among connected relatives.
  const components: string[][] = [];
  const seen = new Set<string>();
  for (const id of connectedIds) {
    if (seen.has(id)) continue;
    const component: string[] = [];
    const queue = [id];
    seen.add(id);
    while (queue.length > 0) {
      const current = queue.shift()!;
      component.push(current);
      for (const neighbor of adjacency.get(current) ?? []) {
        if (!seen.has(neighbor)) {
          seen.add(neighbor);
          queue.push(neighbor);
        }
      }
    }
    components.push(component);
  }

  const positions: Record<string, { x: number; y: number }> = {};

  if (components.length === 0) {
    const step = width + nodeSep;
    const sorted = [...persons].sort(compareBirthOrder);
    sorted.forEach((person, index) => {
      positions[person.id] = {
        x: marginX + index * step,
        y: marginY,
      };
    });
    return positions;
  }

  if (components.length === 1) {
    const componentSet = new Set(components[0]);
    const componentPersons = persons.filter((p) => componentSet.has(p.id));
    const componentEdges = validEdges.filter(
      (r) => componentSet.has(r.fromPersonId) && componentSet.has(r.toPersonId),
    );
    Object.assign(
      positions,
      layoutConnectedComponent(componentPersons, componentEdges, options),
    );
  } else {
    // Layout each disjoint branch independently, then lay them side-by-side.
    let cursorX = marginX;
    for (const component of components) {
      const componentSet = new Set(component);
      const componentPersons = component
        .map((id) => personById.get(id))
        .filter((person): person is Person => Boolean(person));
      const componentEdges = validEdges.filter(
        (r) => componentSet.has(r.fromPersonId) && componentSet.has(r.toPersonId),
      );

      const localPositions = layoutConnectedComponent(
        componentPersons,
        componentEdges,
        { ...options, marginX: 0, marginY: 0 },
      );

      let componentMaxX = 0;
      for (const person of componentPersons) {
        const local = localPositions[person.id];
        if (!local) continue;
        componentMaxX = Math.max(componentMaxX, local.x + width);
        positions[person.id] = {
          x: Math.round(cursorX + local.x),
          y: Math.round(marginY + local.y),
        };
      }
      cursorX += componentMaxX + horizontalGap;
    }
  }

  const independentPersons = persons.filter((p) => !connectedIds.has(p.id));
  if (independentPersons.length > 0) {
    let treeMaxX = marginX;
    for (const person of persons) {
      const position = positions[person.id];
      if (position) treeMaxX = Math.max(treeMaxX, position.x + width);
    }
    const soloStartX = treeMaxX + nodeSep * 1.5;
    const maxGen = Math.max(
      0,
      ...persons.map((person) => {
        const position = positions[person.id];
        return position
          ? Math.round((position.y - marginY) / (height + rankSep))
          : 0;
      }),
    );
    const maxRows = Math.max(3, maxGen + 1);
    independentPersons.forEach((person, index) => {
      const col = Math.floor(index / maxRows);
      const row = index % maxRows;
      positions[person.id] = {
        x: Math.round(soloStartX + col * (width + nodeSep)),
        y: Math.round(marginY + row * (height + rankSep)),
      };
    });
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

export interface PersonBirthOrderInfo {
  hasParent: boolean;
  birthOrderIndex: number;
  siblingCount: number;
  label: string;
  fullLabel: string;
  siblingIds: string[];
}

export function getOrdinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function parseBirthDateToComparable(value: string | null | undefined): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const timestamp = Date.parse(trimmed);
  if (!Number.isNaN(timestamp)) {
    return timestamp;
  }
  const match = trimmed.match(/\d{4}/);
  if (match) {
    return parseInt(match[0], 10) * 10000;
  }
  return null;
}

export function compareBirthOrder(personA: Person, personB: Person): number {
  if (personA.birthOrder != null && personB.birthOrder != null) {
    if (personA.birthOrder !== personB.birthOrder) {
      return personA.birthOrder - personB.birthOrder;
    }
  }
  if (personA.birthOrder != null) return -1;
  if (personB.birthOrder != null) return 1;

  const dateA = parseBirthDateToComparable(personA.birthDate);
  const dateB = parseBirthDateToComparable(personB.birthDate);
  if (dateA != null && dateB != null && dateA !== dateB) {
    return dateA - dateB;
  }
  if (dateA != null) return -1;
  if (dateB != null) return 1;

  return String(personA.createdAt || '').localeCompare(
    String(personB.createdAt || ''),
  );
}

export function compareSiblingHorizontalOrder(
  personA: Person,
  personB: Person,
): number {
  // Sibling canvas alignment: left to right, oldest to youngest
  return compareBirthOrder(personA, personB);
}

export interface FamilyPathInfo {
  path: string;
  labelX: number;
  labelY: number;
  sourceHandle: string;
  targetHandle: string;
  isSuppressed?: boolean;
}

export interface CoupleFamily {
  leftParentId: string;
  rightParentId: string;
  children: Person[];
  childRels: Map<string, { leftRel?: Relationship; rightRel?: Relationship }>;
}

export interface SingleParentFamily {
  parentId: string;
  children: Array<{ childId: string; rel: Relationship }>;
}

function isProposalRel(rel: Relationship | undefined): boolean {
  if (!rel) return false;
  return Boolean(
    rel.isProposed || rel.isProposedRejected || rel.isProposedDeletion,
  );
}

function joinPathSegments(segments: Array<string | null | undefined>): string {
  return segments.filter((segment): segment is string => Boolean(segment)).join(' ');
}

function suppressedPathInfo(): FamilyPathInfo {
  return {
    path: '',
    labelX: 0,
    labelY: 0,
    sourceHandle: 'bottom-source',
    targetHandle: 'top-target',
    isSuppressed: true,
  };
}

export function buildCoupleFamilyPaths(
  positions: Record<string, { x: number; y: number }>,
  nodeWidth: number,
  nodeHeight: number,
  family: CoupleFamily,
  busOffset = 0,
): Map<string, FamilyPathInfo> {
  const result = new Map<string, FamilyPathInfo>();
  const leftPos = positions[family.leftParentId];
  const rightPos = positions[family.rightParentId];
  if (!leftPos || !rightPos) return result;

  let x1 = leftPos.x + nodeWidth / 2;
  let y1 = leftPos.y + nodeHeight;
  let x2 = rightPos.x + nodeWidth / 2;
  let y2 = rightPos.y + nodeHeight;
  if (x1 > x2) {
    [x1, x2] = [x2, x1];
    [y1, y2] = [y2, y1];
  }

  const parentBottomY = Math.max(y1, y2);
  const midParentX = (x1 + x2) / 2;

  family.children.sort((a, b) => {
    const birthCmp = compareBirthOrder(a, b);
    if (birthCmp !== 0) return birthCmp;
    return (positions[a.id]?.x ?? 0) - (positions[b.id]?.x ?? 0);
  });

  const childYs = family.children
    .map((child) => positions[child.id]?.y)
    .filter((y): y is number => y != null);
  const minChildY =
    childYs.length > 0 ? Math.min(...childYs) : parentBottomY + 112;
  const gapY = Math.max(70, minChildY - parentBottomY);
  const yJunction =
    parentBottomY + Math.max(28, Math.min(38, Math.round(gapY * 0.28)));
  let yBus =
    minChildY - Math.max(28, Math.min(44, Math.round(gapY * 0.34)));
  if (yBus <= yJunction + 28) yBus = yJunction + 32;
  yBus += busOffset;

  const childEntries = family.children
    .map((child) => {
      const childPos = positions[child.id];
      return {
        child,
        cX: (childPos?.x ?? 0) + nodeWidth / 2,
        cY: childPos?.y ?? minChildY,
        rels: family.childRels.get(child.id),
      };
    })
    .filter((entry) => entry.rels);

  const parentFrame = `M ${x1} ${y1} L ${x1} ${yJunction} L ${x2} ${yJunction} L ${x2} ${y2}`;
  const trunk = `M ${midParentX} ${yJunction} L ${midParentX} ${yBus}`;

  const confirmedEntries = childEntries.filter(
    (entry) =>
      !isProposalRel(entry.rels?.leftRel) &&
      !isProposalRel(entry.rels?.rightRel),
  );
  const proposedEntries = childEntries.filter(
    (entry) =>
      isProposalRel(entry.rels?.leftRel) ||
      isProposalRel(entry.rels?.rightRel),
  );

  const relsOf = (entry: (typeof childEntries)[number]): Relationship[] =>
    [entry.rels?.leftRel, entry.rels?.rightRel].filter(
      (rel): rel is Relationship => Boolean(rel),
    );

  if (confirmedEntries.length === 1 && proposedEntries.length === 0) {
    const entry = confirmedEntries[0];
    const primaryRel = relsOf(entry).find((rel) => !isProposalRel(rel));

    if (primaryRel) {
      const stem =
        Math.abs(entry.cX - midParentX) <= 6
          ? `M ${midParentX} ${yJunction} L ${midParentX} ${entry.cY}`
          : `M ${midParentX} ${yJunction} L ${midParentX} ${yBus} L ${entry.cX} ${yBus} L ${entry.cX} ${entry.cY}`;

      result.set(primaryRel.id, {
        path: joinPathSegments([parentFrame, stem]),
        labelX: midParentX,
        labelY: (yJunction + yBus) / 2,
        sourceHandle: 'bottom-source',
        targetHandle: 'top-target',
      });
    }
  } else if (confirmedEntries.length > 0) {
    const confirmedBusMinX = Math.min(
      midParentX,
      ...confirmedEntries.map((entry) => entry.cX),
    );
    const confirmedBusMaxX = Math.max(
      midParentX,
      ...confirmedEntries.map((entry) => entry.cX),
    );
    const confirmedBus = `M ${confirmedBusMinX} ${yBus} L ${confirmedBusMaxX} ${yBus}`;
    const confirmedDrops = confirmedEntries.map(
      (entry) => `M ${entry.cX} ${yBus} L ${entry.cX} ${entry.cY}`,
    );

    const primaryRel = confirmedEntries
      .flatMap(relsOf)
      .find((rel) => !isProposalRel(rel));

    if (primaryRel) {
      result.set(primaryRel.id, {
        path: joinPathSegments([
          parentFrame,
          trunk,
          confirmedBus,
          ...confirmedDrops,
        ]),
        labelX: midParentX,
        labelY: (yJunction + yBus) / 2,
        sourceHandle: 'bottom-source',
        targetHandle: 'top-target',
      });
    }

    for (const entry of proposedEntries) {
      const proposedRel = relsOf(entry).find(isProposalRel);
      if (!proposedRel) continue;

      let path: string;
      if (entry.cX < confirmedBusMinX) {
        path = `M ${confirmedBusMinX} ${yBus} L ${entry.cX} ${yBus} L ${entry.cX} ${entry.cY}`;
      } else if (entry.cX > confirmedBusMaxX) {
        path = `M ${confirmedBusMaxX} ${yBus} L ${entry.cX} ${yBus} L ${entry.cX} ${entry.cY}`;
      } else {
        path = `M ${entry.cX} ${yBus} L ${entry.cX} ${entry.cY}`;
      }

      result.set(proposedRel.id, {
        path,
        labelX: entry.cX,
        labelY: (yBus + entry.cY) / 2,
        sourceHandle: 'bottom-source',
        targetHandle: 'top-target',
      });
    }
  } else if (proposedEntries.length === 1) {
    const entry = proposedEntries[0];
    const stem =
      Math.abs(entry.cX - midParentX) <= 2
        ? `M ${midParentX} ${yJunction} L ${midParentX} ${entry.cY}`
        : `M ${midParentX} ${yJunction} L ${midParentX} ${yBus} L ${entry.cX} ${yBus} L ${entry.cX} ${entry.cY}`;

    const primaryRel = relsOf(entry).find(isProposalRel) ?? relsOf(entry)[0];
    if (primaryRel) {
      result.set(primaryRel.id, {
        path: joinPathSegments([parentFrame, stem]),
        labelX: midParentX,
        labelY: (yJunction + yBus) / 2,
        sourceHandle: 'bottom-source',
        targetHandle: 'top-target',
      });
    }
  } else if (proposedEntries.length >= 2) {
    const busMinX = Math.min(
      midParentX,
      ...proposedEntries.map((entry) => entry.cX),
    );
    const busMaxX = Math.max(
      midParentX,
      ...proposedEntries.map((entry) => entry.cX),
    );
    const bus = `M ${busMinX} ${yBus} L ${busMaxX} ${yBus}`;

    proposedEntries.forEach((entry, index) => {
      const primaryRel = relsOf(entry).find(isProposalRel) ?? relsOf(entry)[0];
      if (!primaryRel) return;

      if (index === 0) {
        result.set(primaryRel.id, {
          path: joinPathSegments([
            parentFrame,
            trunk,
            bus,
            `M ${entry.cX} ${yBus} L ${entry.cX} ${entry.cY}`,
          ]),
          labelX: midParentX,
          labelY: (yJunction + yBus) / 2,
          sourceHandle: 'bottom-source',
          targetHandle: 'top-target',
        });
      } else {
        result.set(primaryRel.id, {
          path: `M ${entry.cX} ${yBus} L ${entry.cX} ${entry.cY}`,
          labelX: entry.cX,
          labelY: (yBus + entry.cY) / 2,
          sourceHandle: 'bottom-source',
          targetHandle: 'top-target',
        });
      }
    });
  }

  for (const entry of childEntries) {
    for (const rel of relsOf(entry)) {
      if (!result.has(rel.id)) {
        result.set(rel.id, suppressedPathInfo());
      }
    }
  }

  return result;
}

export function buildSingleParentPaths(
  positions: Record<string, { x: number; y: number }>,
  nodeWidth: number,
  nodeHeight: number,
  family: SingleParentFamily,
  busOffset = 0,
): Map<string, FamilyPathInfo> {
  const result = new Map<string, FamilyPathInfo>();
  const parentPos = positions[family.parentId];
  if (!parentPos) return result;

  const pX = parentPos.x + nodeWidth / 2;
  const pY = parentPos.y + nodeHeight;

  const entries = family.children.map(({ childId, rel }) => {
    const childPos = positions[childId];
    return {
      childId,
      rel,
      cX: (childPos?.x ?? 0) + nodeWidth / 2,
      cY: childPos?.y ?? pY + 112,
    };
  });

  const childYs = entries.map((entry) => entry.cY);
  const minChildY = childYs.length > 0 ? Math.min(...childYs) : pY + 112;
  const gapY = Math.max(70, minChildY - pY);
  const yJunction = pY + Math.max(28, Math.min(38, Math.round(gapY * 0.28)));
  let yBus = minChildY - Math.max(28, Math.min(44, Math.round(gapY * 0.34)));
  if (yBus <= yJunction + 28) yBus = yJunction + 32;
  yBus += busOffset;

  const numChildren = entries.length;
  if (numChildren === 0) return result;

  const confirmedEntries = entries.filter(
    (entry) => !isProposalRel(entry.rel),
  );
  const proposedEntries = entries.filter((entry) => isProposalRel(entry.rel));

  if (confirmedEntries.length === 1 && proposedEntries.length === 0) {
    const entry = confirmedEntries[0];
    const path =
      Math.abs(entry.cX - pX) <= 6
        ? `M ${pX} ${pY} L ${pX} ${entry.cY}`
        : `M ${pX} ${pY} L ${pX} ${yBus} L ${entry.cX} ${yBus} L ${entry.cX} ${entry.cY}`;

    result.set(entry.rel.id, {
      path,
      labelX: pX,
      labelY: (pY + yBus) / 2,
      sourceHandle: 'bottom-source',
      targetHandle: 'top-target',
    });
  } else if (confirmedEntries.length > 0) {
    const parentStem = `M ${pX} ${pY} L ${pX} ${yBus}`;
    const busMinX = Math.min(pX, ...confirmedEntries.map((entry) => entry.cX));
    const busMaxX = Math.max(pX, ...confirmedEntries.map((entry) => entry.cX));
    const bus = `M ${busMinX} ${yBus} L ${busMaxX} ${yBus}`;
    const confirmedDrops = confirmedEntries.map(
      (entry) => `M ${entry.cX} ${yBus} L ${entry.cX} ${entry.cY}`,
    );

    const primary = confirmedEntries[0];
    result.set(primary.rel.id, {
      path: joinPathSegments([parentStem, bus, ...confirmedDrops]),
      labelX: pX,
      labelY: (pY + yBus) / 2,
      sourceHandle: 'bottom-source',
      targetHandle: 'top-target',
    });

    for (const entry of proposedEntries) {
      let path: string;
      if (entry.cX < busMinX) {
        path = `M ${busMinX} ${yBus} L ${entry.cX} ${yBus} L ${entry.cX} ${entry.cY}`;
      } else if (entry.cX > busMaxX) {
        path = `M ${busMaxX} ${yBus} L ${entry.cX} ${yBus} L ${entry.cX} ${entry.cY}`;
      } else {
        path = `M ${entry.cX} ${yBus} L ${entry.cX} ${entry.cY}`;
      }

      result.set(entry.rel.id, {
        path,
        labelX: entry.cX,
        labelY: (yBus + entry.cY) / 2,
        sourceHandle: 'bottom-source',
        targetHandle: 'top-target',
      });
    }
  } else if (proposedEntries.length === 1) {
    const entry = proposedEntries[0];
    const path =
      Math.abs(entry.cX - pX) <= 2
        ? `M ${pX} ${pY} L ${pX} ${entry.cY}`
        : `M ${pX} ${pY} L ${pX} ${yBus} L ${entry.cX} ${yBus} L ${entry.cX} ${entry.cY}`;
    result.set(entry.rel.id, {
      path,
      labelX: entry.cX,
      labelY: (pY + entry.cY) / 2,
      sourceHandle: 'bottom-source',
      targetHandle: 'top-target',
    });
  } else if (proposedEntries.length >= 2) {
    const parentStem = `M ${pX} ${pY} L ${pX} ${yBus}`;
    const busMinX = Math.min(pX, ...proposedEntries.map((entry) => entry.cX));
    const busMaxX = Math.max(pX, ...proposedEntries.map((entry) => entry.cX));
    const bus = `M ${busMinX} ${yBus} L ${busMaxX} ${yBus}`;

    proposedEntries.forEach((entry, index) => {
      if (index === 0) {
        result.set(entry.rel.id, {
          path: joinPathSegments([
            parentStem,
            bus,
            `M ${entry.cX} ${yBus} L ${entry.cX} ${entry.cY}`,
          ]),
          labelX: pX,
          labelY: (pY + yBus) / 2,
          sourceHandle: 'bottom-source',
          targetHandle: 'top-target',
        });
      } else {
        result.set(entry.rel.id, {
          path: `M ${entry.cX} ${yBus} L ${entry.cX} ${entry.cY}`,
          labelX: entry.cX,
          labelY: (yBus + entry.cY) / 2,
          sourceHandle: 'bottom-source',
          targetHandle: 'top-target',
        });
      }
    });
  }

  for (const entry of entries) {
    if (!result.has(entry.rel.id)) {
      result.set(entry.rel.id, suppressedPathInfo());
    }
  }

  return result;
}

export function buildAllFamilyEdgePaths(
  positions: Record<string, { x: number; y: number }>,
  persons: Person[],
  relationships: Relationship[],
  nodeWidth = NODE_WIDTH,
  nodeHeight = NODE_HEIGHT,
): Map<string, FamilyPathInfo> {
  const result = new Map<string, FamilyPathInfo>();
  const personIds = new Set(persons.map((person) => person.id));
  const validEdges = relationships.filter(
    (relationship) =>
      personIds.has(relationship.fromPersonId) &&
      personIds.has(relationship.toPersonId),
  );

  const parentRelsByChild = new Map<string, Relationship[]>();
  for (const relationship of validEdges) {
    if (relationship.type === 'parent') {
      const list = parentRelsByChild.get(relationship.toPersonId) ?? [];
      list.push(relationship);
      parentRelsByChild.set(relationship.toPersonId, list);
    }
  }

  const isSpousePair = (idA: string, idB: string) =>
    validEdges.some(
      (relationship) =>
        relationship.type === 'spouse' &&
        ((relationship.fromPersonId === idA &&
          relationship.toPersonId === idB) ||
          (relationship.fromPersonId === idB &&
            relationship.toPersonId === idA)),
    );

  const coupleFamilies = new Map<string, CoupleFamily>();
  const parentToCoupleKeys = new Map<string, string[]>();

  const registerCouple = (idA: string, idB: string) => {
    const posA = positions[idA];
    const posB = positions[idB];
    if (!posA || !posB || Math.abs(posA.y - posB.y) > 120) return;

    const leftParentId = posA.x <= posB.x ? idA : idB;
    const rightParentId = posA.x <= posB.x ? idB : idA;
    const coupleKey = `${leftParentId}:${rightParentId}`;

    if (!coupleFamilies.has(coupleKey)) {
      coupleFamilies.set(coupleKey, {
        leftParentId,
        rightParentId,
        children: [],
        childRels: new Map(),
      });
    }

    for (const parentId of [leftParentId, rightParentId]) {
      const keys = parentToCoupleKeys.get(parentId) ?? [];
      if (!keys.includes(coupleKey)) {
        keys.push(coupleKey);
        parentToCoupleKeys.set(parentId, keys);
      }
    }
  };

  for (const relationship of validEdges) {
    if (relationship.type === 'spouse') {
      registerCouple(relationship.fromPersonId, relationship.toPersonId);
    }
  }

  const addChildToFamily = (
    family: CoupleFamily,
    childId: string,
    rels: Relationship[],
  ) => {
    const childPerson = persons.find((person) => person.id === childId);
    if (childPerson && !family.children.some((child) => child.id === childId)) {
      family.children.push(childPerson);
    }

    const leftRel = rels.find(
      (rel) => rel.fromPersonId === family.leftParentId,
    );
    const rightRel = rels.find(
      (rel) => rel.fromPersonId === family.rightParentId,
    );
    family.childRels.set(childId, { leftRel, rightRel });
  };

  for (const [childId, rels] of parentRelsByChild) {
    if (rels.length >= 2) {
      const parentIds = rels.map((rel) => rel.fromPersonId);
      let spousePair: [string, string] | null = null;

      for (let i = 0; i < parentIds.length; i += 1) {
        for (let j = i + 1; j < parentIds.length; j += 1) {
          if (isSpousePair(parentIds[i], parentIds[j])) {
            spousePair = [parentIds[i], parentIds[j]];
            break;
          }
        }
        if (spousePair) break;
      }

      if (spousePair) {
        const [parentA, parentB] = spousePair;
        const posA = positions[parentA];
        const posB = positions[parentB];
        if (posA && posB && Math.abs(posA.y - posB.y) <= 120) {
          const leftParentId = posA.x <= posB.x ? parentA : parentB;
          const rightParentId = posA.x <= posB.x ? parentB : parentA;
          const family = coupleFamilies.get(
            `${leftParentId}:${rightParentId}`,
          );
          if (family) addChildToFamily(family, childId, rels);
        }
      }
    } else if (rels.length === 1) {
      const parentId = rels[0].fromPersonId;
      const coupleKeys = parentToCoupleKeys.get(parentId);
      if (coupleKeys && coupleKeys.length > 0) {
        const family = coupleFamilies.get(coupleKeys[0]);
        if (family) addChildToFamily(family, childId, rels);
      }
    }
  }

  const coveredRelIds = new Set<string>();
  for (const family of coupleFamilies.values()) {
    for (const rels of family.childRels.values()) {
      if (rels.leftRel) coveredRelIds.add(rels.leftRel.id);
      if (rels.rightRel) coveredRelIds.add(rels.rightRel.id);
    }
  }

  interface PendingFamily {
    minX: number;
    maxX: number;
    parentY: number;
    couple?: CoupleFamily;
    single?: SingleParentFamily;
  }

  const pending: PendingFamily[] = [];

  for (const family of coupleFamilies.values()) {
    const leftPos = positions[family.leftParentId];
    const rightPos = positions[family.rightParentId];
    if (!leftPos || !rightPos) continue;

    const xs = [
      leftPos.x + nodeWidth / 2,
      rightPos.x + nodeWidth / 2,
      ...family.children.map(
        (child) => (positions[child.id]?.x ?? 0) + nodeWidth / 2,
      ),
    ];

    pending.push({
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      parentY: Math.max(leftPos.y, rightPos.y),
      couple: family,
    });
  }

  const parentToChildren = new Map<
    string,
    Array<{ childId: string; rel: Relationship }>
  >();
  for (const relationship of validEdges) {
    if (
      relationship.type === 'parent' &&
      !coveredRelIds.has(relationship.id)
    ) {
      const list = parentToChildren.get(relationship.fromPersonId) ?? [];
      list.push({ childId: relationship.toPersonId, rel: relationship });
      parentToChildren.set(relationship.fromPersonId, list);
    }
  }

  for (const [parentId, children] of parentToChildren) {
    const parentPos = positions[parentId];
    if (!parentPos) continue;

    const xs = [
      parentPos.x + nodeWidth / 2,
      ...children.map(
        (child) => (positions[child.childId]?.x ?? 0) + nodeWidth / 2,
      ),
    ];

    pending.push({
      minX: Math.min(...xs),
      maxX: Math.max(...xs),
      parentY: parentPos.y,
      single: { parentId, children },
    });
  }

  const busOffsets = [0, -14, 14, -28, 28];
  const offsetForTier = (tier: number): number => {
    if (tier < busOffsets.length) return busOffsets[tier];
    const extra = tier - busOffsets.length + 1;
    return (tier % 2 === 0 ? 1 : -1) * (28 + extra * 14);
  };

  const familiesByRank = new Map<number, PendingFamily[]>();
  for (const family of pending) {
    const rank = Math.round(family.parentY / 40);
    const list = familiesByRank.get(rank) ?? [];
    list.push(family);
    familiesByRank.set(rank, list);
  }

  for (const families of familiesByRank.values()) {
    families.sort((familyA, familyB) => familyA.minX - familyB.minX);

    const tiers: Array<{ lastMaxX: number }> = [];
    for (const family of families) {
      let tier = tiers.findIndex((entry) => family.minX > entry.lastMaxX);
      if (tier === -1) {
        tier = tiers.length;
        tiers.push({ lastMaxX: family.maxX });
      } else {
        tiers[tier].lastMaxX = family.maxX;
      }

      const busOffset = offsetForTier(tier);
      const paths = family.couple
        ? buildCoupleFamilyPaths(
            positions,
            nodeWidth,
            nodeHeight,
            family.couple,
            busOffset,
          )
        : family.single
          ? buildSingleParentPaths(
              positions,
              nodeWidth,
              nodeHeight,
              family.single,
              busOffset,
            )
          : new Map<string, FamilyPathInfo>();

      for (const [relationshipId, info] of paths) {
        result.set(relationshipId, info);
      }
    }
  }

  return result;
}

export function createSmoothOrthogonalPath(
  points: [number, number][],
  radius = 14,
): string {
  if (points.length < 2) return '';
  const clean: [number, number][] = [points[0]];
  for (let i = 1; i < points.length; i += 1) {
    const prev = clean[clean.length - 1];
    const curr = points[i];
    if (Math.abs(prev[0] - curr[0]) > 0.5 || Math.abs(prev[1] - curr[1]) > 0.5) {
      clean.push(curr);
    }
  }
  if (clean.length < 2) return '';
  if (clean.length === 2) {
    return `M ${clean[0][0]} ${clean[0][1]} L ${clean[1][0]} ${clean[1][1]}`;
  }

  let d = `M ${clean[0][0]} ${clean[0][1]}`;
  for (let i = 1; i < clean.length - 1; i += 1) {
    const pPrev = clean[i - 1];
    const pCurr = clean[i];
    const pNext = clean[i + 1];

    const v1 = [pCurr[0] - pPrev[0], pCurr[1] - pPrev[1]];
    const v2 = [pNext[0] - pCurr[0], pNext[1] - pCurr[1]];
    const len1 = Math.hypot(v1[0], v1[1]);
    const len2 = Math.hypot(v2[0], v2[1]);
    const cross = v1[0] * v2[1] - v1[1] * v2[0];

    // Collinear segments continue straight
    if (Math.abs(cross) < 1e-4) {
      continue;
    }

    const r = Math.min(radius, len1 / 2, len2 / 2);
    if (r < 1) {
      d += ` L ${pCurr[0]} ${pCurr[1]}`;
      continue;
    }

    const startX = pCurr[0] - (v1[0] / len1) * r;
    const startY = pCurr[1] - (v1[1] / len1) * r;
    const endX = pCurr[0] + (v2[0] / len2) * r;
    const endY = pCurr[1] + (v2[1] / len2) * r;

    d += ` L ${startX.toFixed(1)} ${startY.toFixed(1)} Q ${pCurr[0]} ${pCurr[1]} ${endX.toFixed(1)} ${endY.toFixed(1)}`;
  }

  d += ` L ${clean[clean.length - 1][0]} ${clean[clean.length - 1][1]}`;
  return d;
}

export function computeBirthOrderMap(
  persons: Person[],
  relationships: Relationship[],
): Map<string, PersonBirthOrderInfo> {
  const result = new Map<string, PersonBirthOrderInfo>();
  const personById = new Map(persons.map((p) => [p.id, p]));

  const parentsByChild = new Map<string, Set<string>>();
  const childrenByParent = new Map<string, Set<string>>();
  const directSiblings = new Map<string, Set<string>>();
  const spouses = new Map<string, Set<string>>();

  for (const p of persons) {
    parentsByChild.set(p.id, new Set());
    childrenByParent.set(p.id, new Set());
    directSiblings.set(p.id, new Set());
    spouses.set(p.id, new Set());
  }

  for (const r of relationships) {
    if (r.type === 'parent') {
      parentsByChild.get(r.toPersonId)?.add(r.fromPersonId);
      childrenByParent.get(r.fromPersonId)?.add(r.toPersonId);
    } else if (r.type === 'sibling') {
      directSiblings.get(r.fromPersonId)?.add(r.toPersonId);
      directSiblings.get(r.toPersonId)?.add(r.fromPersonId);
    } else if (r.type === 'spouse') {
      spouses.get(r.fromPersonId)?.add(r.toPersonId);
      spouses.get(r.toPersonId)?.add(r.fromPersonId);
    }
  }

  for (const [, children] of childrenByParent) {
    for (const c1 of children) {
      for (const c2 of children) {
        if (c1 !== c2) {
          // A spouse of someone is NEVER considered a sibling
          if (spouses.get(c1)?.has(c2) || spouses.get(c2)?.has(c1)) {
            continue;
          }
          directSiblings.get(c1)?.add(c2);
          directSiblings.get(c2)?.add(c1);
        }
      }
    }
  }

  // Strictly ensure no spouses are in each other's sibling set
  for (const [pId, sps] of spouses) {
    for (const spId of sps) {
      directSiblings.get(pId)?.delete(spId);
      directSiblings.get(spId)?.delete(pId);
    }
  }

  const processed = new Set<string>();

  for (const person of persons) {
    if (processed.has(person.id)) continue;
    const parents = parentsByChild.get(person.id) ?? new Set();
    const sibs = directSiblings.get(person.id) ?? new Set();

    if (parents.size === 0 && sibs.size === 0) {
      continue;
    }

    const siblingGroup = new Set<string>([person.id]);
    const queue = [person.id];
    let hasAnyParent = parents.size > 0;

    while (queue.length > 0) {
      const current = queue.shift()!;
      if ((parentsByChild.get(current)?.size ?? 0) > 0) {
        hasAnyParent = true;
      }
      for (const neighbor of directSiblings.get(current) ?? []) {
        if (!siblingGroup.has(neighbor)) {
          siblingGroup.add(neighbor);
          queue.push(neighbor);
        }
      }
    }

    for (const id of siblingGroup) processed.add(id);

    // Birth order is strictly between siblings (sibling count > 1).
    // If someone is a spouse of someone or has no siblings in the tree,
    // they are NOT considered in 1st born or any born.
    if (siblingGroup.size <= 1) {
      continue;
    }

    const sortedSiblings = [...siblingGroup]
      .map((id) => personById.get(id))
      .filter((p): p is Person => p != null)
      .sort(compareBirthOrder);

    const count = sortedSiblings.length;
    sortedSiblings.forEach((p, index) => {
      const orderNum = p.birthOrder != null ? p.birthOrder : index + 1;
      const ordinal = getOrdinal(orderNum);
      const label = `${ordinal} born`;
      const fullLabel = count > 1 ? `${label} of ${count}` : label;

      result.set(p.id, {
        hasParent: hasAnyParent,
        birthOrderIndex: orderNum,
        siblingCount: count,
        label,
        fullLabel,
        siblingIds: sortedSiblings.map((s) => s.id),
      });
    });
  }

  return result;
}

export function calculateRelationPosition(
  anchor: Person,
  relType: RelationKind | RelationshipType | string,
  gender: Person['gender'] | undefined,
  placedNodes: Person[],
  relationships: Relationship[],
): { x: number; y: number } | null {
  if (anchor.positionX == null || anchor.positionY == null) {
    return null;
  }

  const anchorX = anchor.positionX;
  const anchorY = anchor.positionY;
  const stepX = NODE_WIDTH + 56;
  const stepY = NODE_HEIGHT + 112;

  const validPlaced = placedNodes.filter(
    (p) => p.positionX != null && p.positionY != null,
  );

  if (relType === 'parent' || relType === 'guardian') {
    // 1. Check if anchor already has other parents/guardians with known positions
    const parentIds = relationships
      .filter(
        (r) =>
          (r.type === 'parent' || r.type === 'guardian') &&
          r.toPersonId === anchor.id,
      )
      .map((r) => r.fromPersonId);
    const existingParents = validPlaced.filter(
      (p) => parentIds.includes(p.id) && p.id !== anchor.id,
    );

    if (existingParents.length > 0) {
      const targetY = existingParents[0].positionY!;
      const parentRowNodes = validPlaced.filter(
        (p) => Math.abs(p.positionY! - targetY) < 80,
      );

      // Find closest existing parent to anchorX
      const refParent = existingParents.reduce((closest, p) =>
        Math.abs(p.positionX! - anchorX) < Math.abs(closest.positionX! - anchorX)
          ? p
          : closest,
      );
      const pAnchorX = refParent.positionX!;
      const leftCandidate = pAnchorX - stepX;
      const rightCandidate = pAnchorX + stepX;

      const isLeftOccupied = parentRowNodes.some(
        (p) => Math.abs(p.positionX! - leftCandidate) < 200,
      );
      const isRightOccupied = parentRowNodes.some(
        (p) => Math.abs(p.positionX! - rightCandidate) < 200,
      );

      let preferredCandidate: number;
      let alternateCandidate: number;

      if (gender === 'female' || isMale(refParent)) {
        // Mother / Wife on right of Father
        preferredCandidate = rightCandidate;
        alternateCandidate = leftCandidate;
      } else if (gender === 'male' || isFemale(refParent)) {
        // Father / Husband on left of Mother
        preferredCandidate = leftCandidate;
        alternateCandidate = rightCandidate;
      } else {
        preferredCandidate =
          Math.abs(leftCandidate - anchorX) < Math.abs(rightCandidate - anchorX)
            ? leftCandidate
            : rightCandidate;
        alternateCandidate =
          preferredCandidate === leftCandidate ? rightCandidate : leftCandidate;
      }

      const isPreferredOccupied = parentRowNodes.some(
        (p) => Math.abs(p.positionX! - preferredCandidate) < 200,
      );
      const isAlternateOccupied = parentRowNodes.some(
        (p) => Math.abs(p.positionX! - alternateCandidate) < 200,
      );

      let targetX: number;
      if (!isPreferredOccupied) {
        targetX = preferredCandidate;
      } else if (!isAlternateOccupied) {
        targetX = alternateCandidate;
      } else {
        const maxX = Math.max(...parentRowNodes.map((p) => p.positionX!));
        targetX = maxX + stepX;
      }

      return { x: targetX, y: targetY };
    }

    // 2. Check if anchor has siblings who have parents with known positions
    const siblingIds = relationships
      .filter(
        (r) =>
          r.type === 'sibling' &&
          (r.fromPersonId === anchor.id || r.toPersonId === anchor.id),
      )
      .map((r) =>
        r.fromPersonId === anchor.id ? r.toPersonId : r.fromPersonId,
      );
    const sibParentIds = relationships
      .filter(
        (r) =>
          (r.type === 'parent' || r.type === 'guardian') &&
          siblingIds.includes(r.toPersonId) &&
          r.fromPersonId !== anchor.id,
      )
      .map((r) => r.fromPersonId);
    const sibParents = validPlaced.filter((p) => sibParentIds.includes(p.id));

    if (sibParents.length > 0) {
      const targetY = sibParents[0].positionY!;
      const parentRowNodes = validPlaced.filter(
        (p) => Math.abs(p.positionY! - targetY) < 80,
      );
      const maxX = Math.max(...parentRowNodes.map((p) => p.positionX!));
      return { x: maxX + stepX, y: targetY };
    }

    return { x: anchorX, y: anchorY - stepY };
  }

  if (relType === 'child') {
    const childIds = relationships
      .filter(
        (r) =>
          (r.type === 'parent' || r.type === 'guardian') &&
          r.fromPersonId === anchor.id,
      )
      .map((r) => r.toPersonId);
    const existingChildren = validPlaced.filter(
      (p) => childIds.includes(p.id) && p.id !== anchor.id,
    );

    if (existingChildren.length > 0) {
      const targetY = existingChildren[0].positionY!;
      const childRowNodes = validPlaced.filter(
        (p) => Math.abs(p.positionY! - targetY) < 80,
      );
      const maxChildX = Math.max(...existingChildren.map((p) => p.positionX!));
      const rightCandidate = maxChildX + stepX;
      const targetX = Math.max(
        rightCandidate,
        ...childRowNodes
          .filter((p) => p.positionX! >= maxChildX)
          .map((p) => p.positionX! + stepX),
      );
      return { x: targetX, y: targetY };
    }

    return { x: anchorX, y: anchorY + stepY };
  }

  if (relType === 'sibling') {
    const rowNodes = validPlaced.filter(
      (p) => Math.abs(p.positionY! - anchorY) < 80,
    );
    const maxX = rowNodes.reduce(
      (max, p) => Math.max(max, p.positionX!),
      anchorX,
    );
    return { x: maxX + stepX, y: anchorY };
  }

  if (relType === 'spouse') {
    const rowNodes = validPlaced.filter(
      (p) => Math.abs(p.positionY! - anchorY) < 80,
    );
    const leftCandidate = anchorX - stepX;
    const rightCandidate = anchorX + stepX;
    const isLeftOccupied = rowNodes.some(
      (p) => Math.abs(p.positionX! - leftCandidate) < 200,
    );
    const isRightOccupied = rowNodes.some(
      (p) => Math.abs(p.positionX! - rightCandidate) < 200,
    );

    // Wife is always on the right of the husband
    const preferRight =
      gender === 'female' ||
      isMale(anchor) ||
      (!isFemale(anchor) && gender !== 'male');

    if (preferRight) {
      if (!isRightOccupied) return { x: rightCandidate, y: anchorY };
      if (!isLeftOccupied) return { x: leftCandidate, y: anchorY };
    } else {
      if (!isLeftOccupied) return { x: leftCandidate, y: anchorY };
      if (!isRightOccupied) return { x: rightCandidate, y: anchorY };
    }

    const maxX = Math.max(...rowNodes.map((p) => p.positionX!), anchorX);
    return { x: maxX + stepX, y: anchorY };
  }

  return { x: anchorX, y: anchorY };
}

export function resolveOverlappingPositions(
  positions: Record<string, { x: number; y: number }>,
  persons: Person[],
  relationships: Relationship[] = [],
  nodeWidth = NODE_WIDTH,
  nodeHeight = NODE_HEIGHT,
  minGapX = 56,
): Record<string, { x: number; y: number }> {
  const result: Record<string, { x: number; y: number }> = {};
  for (const person of persons) {
    if (positions[person.id]) {
      result[person.id] = { ...positions[person.id] };
    }
  }

  const personById = new Map(persons.map((p) => [p.id, p]));
  const siblingSet = new Map<string, Set<string>>();
  for (const p of persons) siblingSet.set(p.id, new Set());

  const parentsByChild = new Map<string, Set<string>>();
  for (const p of persons) parentsByChild.set(p.id, new Set());

  const spouseMap = new Map<string, Set<string>>();
  for (const p of persons) spouseMap.set(p.id, new Set());

  for (const r of relationships) {
    if (r.type === 'parent') {
      parentsByChild.get(r.toPersonId)?.add(r.fromPersonId);
    } else if (r.type === 'sibling') {
      siblingSet.get(r.fromPersonId)?.add(r.toPersonId);
      siblingSet.get(r.toPersonId)?.add(r.fromPersonId);
    } else if (r.type === 'spouse') {
      spouseMap.get(r.fromPersonId)?.add(r.toPersonId);
      spouseMap.get(r.toPersonId)?.add(r.fromPersonId);
    }
  }

  // Siblings sharing at least one parent (or connected directly)
  for (const p1 of persons) {
    const parents1 = parentsByChild.get(p1.id);
    if (!parents1 || parents1.size === 0) continue;
    for (const p2 of persons) {
      if (p1.id === p2.id) continue;
      if (spouseMap.get(p1.id)?.has(p2.id)) continue;
      const parents2 = parentsByChild.get(p2.id);
      if (parents2 && [...parents1].some((parent) => parents2.has(parent))) {
        siblingSet.get(p1.id)?.add(p2.id);
        siblingSet.get(p2.id)?.add(p1.id);
      }
    }
  }

  // Never consider spouses as siblings
  for (const [pId, sps] of spouseMap) {
    for (const spId of sps) {
      siblingSet.get(pId)?.delete(spId);
      siblingSet.get(spId)?.delete(pId);
    }
  }

  // Group nodes into horizontal rows by generation/Y coordinate (within nodeHeight * 0.7)
  const rows: Array<Array<{ id: string; x: number; y: number; isProposed?: boolean }>> = [];

  const sortedPersons = [...persons].sort((a, b) => {
    const posA = result[a.id];
    const posB = result[b.id];
    if (!posA || !posB) return 0;
    if (Math.abs(posA.y - posB.y) > nodeHeight * 0.6) {
      return posA.y - posB.y;
    }
    return posA.x - posB.x;
  });

  for (const person of sortedPersons) {
    const pos = result[person.id];
    if (!pos) continue;

    let matchedRow = rows.find(
      (row) => row.length > 0 && Math.abs(row[0].y - pos.y) <= nodeHeight * 0.6,
    );
    if (!matchedRow) {
      matchedRow = [];
      rows.push(matchedRow);
    }
    matchedRow.push({
      id: person.id,
      x: pos.x,
      y: pos.y,
      isProposed: Boolean(person.isProposedNew || person.isDraft),
    });
  }

  interface FamilyUnit {
    id: string;
    allPersons: Person[];
    currentMinX: number;
  }

  // Process each row as atomic family units. A couple [husband, wife] always stays
  // together (husband left, wife right), and singles are their own unit.
  for (const row of rows) {
    const rowPersonIds = new Set(row.map((item) => item.id));
    const visitedInRow = new Set<string>();
    const units: FamilyUnit[] = [];

    for (const item of row) {
      if (visitedInRow.has(item.id)) continue;
      const p = personById.get(item.id);
      if (!p) continue;

      const spousesInRow = [...(spouseMap.get(p.id) ?? [])].filter((spId) =>
        rowPersonIds.has(spId),
      );

      if (spousesInRow.length > 0) {
        const spouseId = spousesInRow[0];
        visitedInRow.add(p.id);
        visitedInRow.add(spouseId);

        const [husbandId, wifeId] = orderCoupleNodes(
          [p.id, spouseId],
          personById,
        );
        const husband = personById.get(husbandId)!;
        const wife = personById.get(wifeId)!;

        const posX1 = result[husbandId]?.x ?? item.x;
        const posX2 = result[wifeId]?.x ?? item.x;

        units.push({
          id: `couple:${husbandId}:${wifeId}`,
          allPersons: [husband, wife],
          currentMinX: Math.min(posX1, posX2),
        });
      } else {
        visitedInRow.add(p.id);
        units.push({
          id: `single:${p.id}`,
          allPersons: [p],
          currentMinX: result[p.id]?.x ?? item.x,
        });
      }
    }

    // Sibling units are ordered younger/smaller left, older right. Otherwise use X.
    units.sort((uA, uB) => {
      let siblingA: Person | undefined;
      let siblingB: Person | undefined;

      for (const pA of uA.allPersons) {
        for (const pB of uB.allPersons) {
          if (siblingSet.get(pA.id)?.has(pB.id)) {
            siblingA = pA;
            siblingB = pB;
            break;
          }
        }
        if (siblingA) break;
      }

      if (siblingA && siblingB) {
        const orderDiff = compareSiblingHorizontalOrder(siblingA, siblingB);
        if (orderDiff !== 0) return orderDiff;
      }

      return uA.currentMinX - uB.currentMinX;
    });

    const branchSep = Math.max(132, Math.round(minGapX * 2.3));
    let cursorX = units.length > 0 ? units[0].currentMinX : 0;
    for (let uIdx = 0; uIdx < units.length; uIdx += 1) {
      const unit = units[uIdx];
      const nextUnit = uIdx + 1 < units.length ? units[uIdx + 1] : null;

      let nextGap = minGapX;
      if (nextUnit) {
        let areSiblings = false;
        for (const pA of unit.allPersons) {
          for (const pB of nextUnit.allPersons) {
            if (siblingSet.get(pA.id)?.has(pB.id)) {
              areSiblings = true;
              break;
            }
          }
          if (areSiblings) break;
        }
        nextGap = areSiblings ? minGapX : branchSep;
      }

      if (unit.allPersons.length === 2) {
        const [husband, wife] = unit.allPersons;
        const targetHX = Math.max(cursorX, unit.currentMinX);
        const targetWX = targetHX + nodeWidth + minGapX;

        if (result[husband.id]) result[husband.id].x = targetHX;
        if (result[wife.id]) result[wife.id].x = targetWX;

        cursorX = targetWX + nodeWidth + nextGap;
      } else {
        const person = unit.allPersons[0];
        const targetX = Math.max(cursorX, unit.currentMinX);
        if (result[person.id]) result[person.id].x = targetX;
        cursorX = targetX + nodeWidth + nextGap;
      }
    }
  }

  // 2D collision safety net: Ensure no two nodes ever physically collide or stack in 2D
  const allIds = Object.keys(result);
  let iterations = 0;
  let hasCollision = true;
  while (hasCollision && iterations < 10) {
    hasCollision = false;
    iterations += 1;
    for (let i = 0; i < allIds.length; i += 1) {
      const idA = allIds[i];
      const posA = result[idA];
      if (!posA) continue;

      for (let j = i + 1; j < allIds.length; j += 1) {
        const idB = allIds[j];
        const posB = result[idB];
        if (!posB) continue;

        const dx = Math.abs(posA.x - posB.x);
        const dy = Math.abs(posA.y - posB.y);
        const overlapX = (nodeWidth + minGapX) - dx;
        const overlapY = (nodeHeight + 24) - dy;

        if (overlapX > 0 && overlapY > 0) {
          hasCollision = true;
          const personA = personById.get(idA);
          const personB = personById.get(idB);
          const aIsProposed = personA?.isProposedNew || personA?.isDraft;
          const bIsProposed = personB?.isProposedNew || personB?.isDraft;

          let nodeToShift: string;
          if (aIsProposed && !bIsProposed) {
            nodeToShift = idA;
          } else if (bIsProposed && !aIsProposed) {
            nodeToShift = idB;
          } else if (posB.x >= posA.x) {
            nodeToShift = idB;
          } else {
            nodeToShift = idA;
          }

          const shiftPos = result[nodeToShift];
          const spouseInSameRow = [...(spouseMap.get(nodeToShift) ?? [])].filter(
            (spId) => {
              const spPos = result[spId];
              return spPos && Math.abs(spPos.y - shiftPos.y) < nodeHeight * 0.6;
            },
          );

          shiftPos.x += overlapX;
          for (const spId of spouseInSameRow) {
            result[spId].x += overlapX;
          }
        }
      }
    }
  }

  return result;
}
