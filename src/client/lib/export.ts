import JSZip from 'jszip';
import { layoutFamilyTree, createSmoothOrthogonalPath } from './layout';
import type { Lineage, Person, Relationship } from './types';
import { getPhotoUrl } from './utils';

const MONTHS = [
  'JAN',
  'FEB',
  'MAR',
  'APR',
  'MAY',
  'JUN',
  'JUL',
  'AUG',
  'SEP',
  'OCT',
  'NOV',
  'DEC',
];

function splitName(person: Person): { given: string; surname: string } {
  const raw = (person.name ?? '').trim();
  if (!raw) return { given: 'Unknown', surname: '' };
  const parts = raw.split(/\s+/).filter(Boolean);
  const surname = (person.maidenName ?? '').trim() || parts[parts.length - 1];
  const givenParts =
    !person.maidenName && parts.length > 1 ? parts.slice(0, -1) : parts;
  return {
    given: givenParts.join(' ') || raw,
    surname,
  };
}

function gedcomDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  const iso = trimmed.match(/^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?/);
  if (iso) {
    const [, year, month, day] = iso;
    if (month && day) {
      const index = Number(month) - 1;
      if (index >= 0 && index < 12) {
        return `${Number(day)} ${MONTHS[index]} ${year}`;
      }
    }
    if (month) {
      const index = Number(month) - 1;
      if (index >= 0 && index < 12) return `${MONTHS[index]} ${year}`;
    }
    return year;
  }

  const year = trimmed.match(/\b(\d{4})\b/);
  if (year) return year[1];
  return trimmed.replace(/\s+/g, ' ');
}

function gedcomSex(gender: Person['gender']): 'M' | 'F' | 'U' {
  if (gender === 'male') return 'M';
  if (gender === 'female') return 'F';
  return 'U';
}

function pushNote(lines: string[], tag: string, text: string): void {
  const chunks = text.split(/\r?\n/);
  lines.push(`${tag} ${chunks[0] ?? ''}`.trimEnd());
  for (const chunk of chunks.slice(1)) {
    lines.push(`2 CONT ${chunk}`.trimEnd());
  }
}

interface FamilyRecord {
  key: string;
  husband: string | null;
  wife: string | null;
  children: string[];
}

export function generateGedcom(
  lineage: Lineage,
  persons: Person[],
  relationships: Relationship[],
): string {
  const lines: string[] = [];
  const individualId = new Map<string, string>();
  persons.forEach((person, index) => {
    individualId.set(person.id, `@I${index + 1}@`);
  });

  const personById = new Map(persons.map((person) => [person.id, person]));
  const families: FamilyRecord[] = [];

  const findFamilyForSpouse = (personId: string): FamilyRecord | undefined =>
    families.find(
      (family) => family.husband === personId || family.wife === personId,
    );

  const addSpouse = (
    a: string,
    b: string,
  ): FamilyRecord => {
    const existing = families.find(
      (family) =>
        (family.husband === a && family.wife === b) ||
        (family.husband === b && family.wife === a),
    );
    if (existing) return existing;

    const personA = personById.get(a);
    const personB = personById.get(b);
    const aIsFemale = personA?.gender === 'female';
    const bIsFemale = personB?.gender === 'female';
    let husband: string | null = a;
    let wife: string | null = b;
    if (aIsFemale && !bIsFemale) {
      husband = b;
      wife = a;
    } else if (!aIsFemale && bIsFemale) {
      husband = a;
      wife = b;
    }

    const family: FamilyRecord = {
      key: `@F${families.length + 1}@`,
      husband,
      wife,
      children: [],
    };
    families.push(family);
    return family;
  };

  const childFamilies = new Map<string, Set<string>>();

  for (const relationship of relationships) {
    if (relationship.type === 'spouse') {
      if (
        individualId.has(relationship.fromPersonId) &&
        individualId.has(relationship.toPersonId)
      ) {
        addSpouse(relationship.fromPersonId, relationship.toPersonId);
      }
    }
  }

  for (const relationship of relationships) {
    if (relationship.type !== 'parent') continue;
    const parentId = relationship.fromPersonId;
    const childId = relationship.toPersonId;
    if (!individualId.has(parentId) || !individualId.has(childId)) continue;

    let family = findFamilyForSpouse(parentId);
    if (!family) {
      const parent = personById.get(parentId);
      family = {
        key: `@F${families.length + 1}@`,
        husband: parent?.gender === 'female' ? null : parentId,
        wife: parent?.gender === 'female' ? parentId : null,
        children: [],
      };
      families.push(family);
    }
    if (!family.children.includes(childId)) family.children.push(childId);

    const set = childFamilies.get(childId) ?? new Set<string>();
    set.add(family.key);
    childFamilies.set(childId, set);
  }

  const spouseFamilies = new Map<string, Set<string>>();
  for (const family of families) {
    for (const spouse of [family.husband, family.wife]) {
      if (!spouse) continue;
      const set = spouseFamilies.get(spouse) ?? new Set<string>();
      set.add(family.key);
      spouseFamilies.set(spouse, set);
    }
  }

  const stamp = new Date();
  const gedcomTimestamp = `${String(stamp.getUTCDate()).padStart(2, '0')} ${MONTHS[stamp.getUTCMonth()]} ${stamp.getUTCFullYear()}`;

  lines.push('0 HEAD');
  lines.push('1 SOUR LINEAGE');
  lines.push(`1 NAME ${lineage.name}`);
  lines.push('1 GEDC');
  lines.push('2 VERS 5.5.1');
  lines.push('2 FORM LINEAGE-LINKED');
  lines.push('1 CHAR UTF-8');
  lines.push(`1 DATE ${gedcomTimestamp}`);
  if (lineage.description) {
    pushNote(lines, '1 NOTE', lineage.description);
  }

  for (const person of persons) {
    const id = individualId.get(person.id);
    if (!id) continue;
    const { given, surname } = splitName(person);

    lines.push(`0 ${id} INDI`);
    lines.push(
      surname ? `1 NAME ${given} /${surname}/` : `1 NAME ${given}`,
    );
    lines.push(`1 SEX ${gedcomSex(person.gender)}`);

    const birthDate = gedcomDate(person.birthDate);
    if (birthDate || person.birthPlace) {
      lines.push('1 BIRT');
      if (birthDate) lines.push(`2 DATE ${birthDate}`);
      if (person.birthPlace) lines.push(`2 PLAC ${person.birthPlace}`);
    }

    const deathDate = gedcomDate(person.deathDate);
    if (deathDate || person.deathPlace) {
      lines.push('1 DEAT');
      if (deathDate) lines.push(`2 DATE ${deathDate}`);
      if (person.deathPlace) lines.push(`2 PLAC ${person.deathPlace}`);
    }

    if (person.bio) {
      pushNote(lines, '1 NOTE', person.bio);
    }

    const fams = spouseFamilies.get(person.id);
    if (fams) {
      for (const key of fams) lines.push(`1 FAMS ${key}`);
    }
    const famc = childFamilies.get(person.id);
    if (famc) {
      for (const key of famc) lines.push(`1 FAMC ${key}`);
    }
  }

  for (const family of families) {
    lines.push(`0 ${family.key} FAM`);
    if (family.husband) {
      lines.push(`1 HUSB ${individualId.get(family.husband)}`);
    }
    if (family.wife) {
      lines.push(`1 WIFE ${individualId.get(family.wife)}`);
    }
    for (const child of family.children) {
      lines.push(`1 CHIL ${individualId.get(child)}`);
    }
  }

  lines.push('0 TRLR');
  return `${lines.join('\r\n')}\r\n`;
}

export function generateJson(
  lineage: Lineage,
  persons: Person[],
  relationships: Relationship[],
): string {
  return JSON.stringify(
    {
      format: 'lineage-json',
      version: 1,
      exportedAt: new Date().toISOString(),
      lineage: {
        id: lineage.id,
        name: lineage.name,
        description: lineage.description,
        primaryLanguage: lineage.primaryLanguage,
        secondaryLanguage: lineage.secondaryLanguage,
        visibility: lineage.visibility,
        createdAt: lineage.createdAt,
        updatedAt: lineage.updatedAt,
        createdBy: lineage.createdBy,
      },
      persons,
      relationships,
    },
    null,
    2,
  );
}

function csvField(value: string | null | undefined): string {
  const text = value ?? '';
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function generateCsv(persons: Person[]): string {
  const headers = [
    'ID',
    'Name',
    'Maiden Name',
    'Alternative Name',
    'Gender',
    'Birth Date',
    'Birth Place',
    'Death Date',
    'Death Place',
    'Bio',
  ];

  const rows = persons.map((person) =>
    [
      person.id,
      person.name,
      person.maidenName,
      person.nameAlt,
      person.gender,
      person.birthDate,
      person.birthPlace,
      person.deathDate,
      person.deathPlace,
      person.bio,
    ]
      .map(csvField)
      .join(','),
  );

  return [headers.join(','), ...rows].join('\r\n');
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function svgInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

function svgDates(person: Person): string {
  const birth = person.birthDate?.match(/\d{4}/)?.[0] ?? null;
  const death = person.deathDate?.match(/\d{4}/)?.[0] ?? null;
  if (birth && death) return `${birth} – ${death}`;
  if (birth) return `b. ${birth}`;
  if (death) return `d. ${death}`;
  return 'Dates unknown';
}

const SVG_NODE_WIDTH = 200;
const SVG_NODE_HEIGHT = 320;
const SVG_PORTRAIT_HEIGHT = 220;

export function generateSvg(
  lineage: Lineage,
  persons: Person[],
  relationships: Relationship[],
): string {
  const positions = layoutFamilyTree(persons, relationships, {
    nodeWidth: SVG_NODE_WIDTH,
    nodeHeight: SVG_NODE_HEIGHT,
    nodeSep: 48,
    rankSep: 88,
    marginX: 64,
    marginY: 88,
  });

  const personIds = new Set(persons.map((person) => person.id));
  const validEdges = relationships.filter(
    (relationship) =>
      personIds.has(relationship.fromPersonId) &&
      personIds.has(relationship.toPersonId),
  );

  let maxX = SVG_NODE_WIDTH * 2;
  let maxY = SVG_NODE_HEIGHT * 2;
  for (const person of persons) {
    const position = positions[person.id];
    if (!position) continue;
    maxX = Math.max(maxX, position.x + SVG_NODE_WIDTH);
    maxY = Math.max(maxY, position.y + SVG_NODE_HEIGHT);
  }

  const width = Math.round(maxX + 64);
  const height = Math.round(maxY + 64);
  const personById = new Map(persons.map((person) => [person.id, person]));

  // Pre-detect married couples sharing children to route unified family lines
  const parentRelsByChild = new Map<string, Relationship[]>();
  for (const r of validEdges) {
    if (r.type === 'parent') {
      const list = parentRelsByChild.get(r.toPersonId) ?? [];
      list.push(r);
      parentRelsByChild.set(r.toPersonId, list);
    }
  }

  const isSpousePair = (idA: string, idB: string) =>
    validEdges.some(
      (r) =>
        r.type === 'spouse' &&
        ((r.fromPersonId === idA && r.toPersonId === idB) ||
          (r.fromPersonId === idB && r.toPersonId === idA)),
    );

  const coupleFamilies = new Map<
    string,
    {
      leftParentId: string;
      rightParentId: string;
      children: Person[];
      childRels: Map<string, { leftRel?: Relationship; rightRel?: Relationship }>;
    }
  >();

  for (const [childId, rels] of parentRelsByChild) {
    if (rels.length >= 2) {
      const pIds = rels.map((r) => r.fromPersonId);
      let foundPair: [string, string] | null = null;
      for (let i = 0; i < pIds.length; i += 1) {
        for (let j = i + 1; j < pIds.length; j += 1) {
          if (isSpousePair(pIds[i], pIds[j])) {
            foundPair = [pIds[i], pIds[j]];
            break;
          }
        }
        if (foundPair) break;
      }
      if (foundPair) {
        const [pA, pB] = foundPair;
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

  const coupleCustomPaths = new Map<string, { path: string; isSuppressed?: boolean }>();
  for (const [, family] of coupleFamilies) {
    const leftPos = positions[family.leftParentId];
    const rightPos = positions[family.rightParentId];
    if (!leftPos || !rightPos) continue;

    const x1 = leftPos.x + SVG_NODE_WIDTH / 2;
    const y1 = leftPos.y + SVG_NODE_HEIGHT;
    const x2 = rightPos.x + SVG_NODE_WIDTH / 2;
    const y2 = rightPos.y + SVG_NODE_HEIGHT;
    const parentBottomY = Math.max(y1, y2);
    const midParentX = (x1 + x2) / 2;

    family.children.sort((a, b) => (positions[a.id]?.x ?? 0) - (positions[b.id]?.x ?? 0));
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
      const cX = (childPos?.x ?? 0) + SVG_NODE_WIDTH / 2;
      const cY = childPos?.y ?? minChildY;
      const rels = family.childRels.get(child.id);
      if (!rels) return;

      if (numChildren === 1) {
        if (rels.leftRel) {
          coupleCustomPaths.set(rels.leftRel.id, {
            path: createSmoothOrthogonalPath([
              [x1, y1],
              [x1, yJunction],
              [midParentX, yJunction],
              [midParentX, yBus],
              [cX, yBus],
              [cX, cY],
            ]),
          });
        }
        if (rels.rightRel) {
          coupleCustomPaths.set(rels.rightRel.id, {
            path: createSmoothOrthogonalPath([
              [x2, y2],
              [x2, yJunction],
              [midParentX, yJunction],
            ]),
          });
        }
      } else {
        if (index === 0) {
          if (rels.leftRel) {
            coupleCustomPaths.set(rels.leftRel.id, {
              path: createSmoothOrthogonalPath([
                [x1, y1],
                [x1, yJunction],
                [midParentX, yJunction],
                [midParentX, yBus],
                [cX, yBus],
                [cX, cY],
              ]),
            });
          }
          if (rels.rightRel) {
            coupleCustomPaths.set(rels.rightRel.id, { path: '', isSuppressed: true });
          }
        } else if (index === numChildren - 1) {
          if (rels.rightRel) {
            coupleCustomPaths.set(rels.rightRel.id, {
              path: createSmoothOrthogonalPath([
                [x2, y2],
                [x2, yJunction],
                [midParentX, yJunction],
                [midParentX, yBus],
                [cX, yBus],
                [cX, cY],
              ]),
            });
          }
          if (rels.leftRel) {
            coupleCustomPaths.set(rels.leftRel.id, { path: '', isSuppressed: true });
          }
        } else {
          const primaryRel = rels.leftRel ?? rels.rightRel;
          const secondaryRel = rels.leftRel ? rels.rightRel : undefined;
          if (primaryRel) {
            const startPoint: [number, number] = primaryRel === rels.leftRel ? [x1, y1] : [x2, y2];
            coupleCustomPaths.set(primaryRel.id, {
              path: createSmoothOrthogonalPath([
                startPoint,
                [startPoint[0], yJunction],
                [midParentX, yJunction],
                [midParentX, yBus],
                [cX, yBus],
                [cX, cY],
              ]),
            });
          }
          if (secondaryRel) {
            coupleCustomPaths.set(secondaryRel.id, { path: '', isSuppressed: true });
          }
        }
      }
    });
  }

  const singleParentEdgePaths = new Map<string, { path: string }>();
  const parentToChildren = new Map<string, Array<{ childId: string; rel: Relationship }>>();
  for (const r of validEdges) {
    if (r.type === 'parent' && !coupleCustomPaths.has(r.id)) {
      const list = parentToChildren.get(r.fromPersonId) ?? [];
      list.push({ childId: r.toPersonId, rel: r });
      parentToChildren.set(r.fromPersonId, list);
    }
  }

  for (const [parentId, childRels] of parentToChildren) {
    if (childRels.length > 1) {
      const pPos = positions[parentId];
      if (!pPos) continue;

      const pX = pPos.x + SVG_NODE_WIDTH / 2;
      const pY = pPos.y + SVG_NODE_HEIGHT;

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
        const cX = (cPos?.x ?? 0) + SVG_NODE_WIDTH / 2;
        const cY = cPos?.y ?? minChildY;

        singleParentEdgePaths.set(rel.id, {
          path: createSmoothOrthogonalPath([
            [pX, pY],
            [pX, yBus],
            [cX, yBus],
            [cX, cY],
          ]),
        });
      });
    }
  }

  const edges: string[] = [];
  for (const relationship of validEdges) {
    const coupleInfo = coupleCustomPaths.get(relationship.id);
    if (coupleInfo?.isSuppressed) continue;

    // Suppress redundant direct sibling lines if the two individuals share a parent in the lineage.
    if (relationship.type === 'sibling') {
      const fromParents = validEdges
        .filter((r) => r.type === 'parent' && r.toPersonId === relationship.fromPersonId)
        .map((r) => r.fromPersonId);
      const toParents = validEdges
        .filter((r) => r.type === 'parent' && r.toPersonId === relationship.toPersonId)
        .map((r) => r.fromPersonId);
      const sharesParent = fromParents.some((p) => toParents.includes(p));
      if (sharesParent) {
        continue;
      }
    }

    const singleParentInfo = singleParentEdgePaths.get(relationship.id);
    const customInfo = coupleInfo ?? singleParentInfo;

    const from = positions[relationship.fromPersonId];
    const to = positions[relationship.toPersonId];
    if (!from || !to) continue;
    const stroke = '#a08c6b';

    if (customInfo?.path) {
      edges.push(
        `<path d="${customInfo.path}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" />`,
      );
    } else if (relationship.type === 'spouse') {
      const y = Math.max(from.y, to.y) + SVG_PORTRAIT_HEIGHT / 2;
      const x1 = from.x < to.x ? from.x + SVG_NODE_WIDTH : from.x;
      const x2 = from.x < to.x ? to.x : to.x + SVG_NODE_WIDTH;
      edges.push(
        `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${stroke}" stroke-width="2" />`,
      );
    } else if (relationship.type === 'parent') {
      const startX = from.x + SVG_NODE_WIDTH / 2;
      const startY = from.y + SVG_NODE_HEIGHT;
      const endX = to.x + SVG_NODE_WIDTH / 2;
      const endY = to.y;
      const midY = (startY + endY) / 2;
      edges.push(
        `<path d="M ${startX} ${startY} L ${startX} ${midY} L ${endX} ${midY} L ${endX} ${endY}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" />`,
      );
    } else if (relationship.type === 'sibling' || relationship.type === 'guardian') {
      const isSeparated = Math.abs(from.x - to.x) > SVG_NODE_WIDTH + 60;
      if (Math.abs(from.y - to.y) < 40 && isSeparated) {
        const startX = from.x + SVG_NODE_WIDTH / 2;
        const endX = to.x + SVG_NODE_WIDTH / 2;
        const topY = from.y;
        const archY = topY - 32;
        edges.push(
          `<path d="M ${startX} ${topY} L ${startX} ${archY} L ${endX} ${archY} L ${endX} ${topY}" fill="none" stroke="${stroke}" stroke-width="2" stroke-dasharray="6 5" stroke-linecap="round" />`,
        );
      } else {
        const startX = from.x + (from.x < to.x ? SVG_NODE_WIDTH : 0);
        const endX = to.x + (from.x < to.x ? 0 : SVG_NODE_WIDTH);
        const midY = from.y + SVG_PORTRAIT_HEIGHT / 2;
        edges.push(
          `<line x1="${startX}" y1="${midY}" x2="${endX}" y2="${midY}" stroke="${stroke}" stroke-width="2" stroke-dasharray="6 5" />`,
        );
      }
    } else {
      const startX = from.x + SVG_NODE_WIDTH / 2;
      const startY = from.y + SVG_PORTRAIT_HEIGHT / 2;
      const endX = to.x + SVG_NODE_WIDTH / 2;
      const endY = to.y + SVG_PORTRAIT_HEIGHT / 2;
      edges.push(
        `<line x1="${startX}" y1="${startY}" x2="${endX}" y2="${endY}" stroke="${stroke}" stroke-width="2" stroke-dasharray="6 5" />`,
      );
    }
  }

  const nodes = persons.map((person) => {
    const position = positions[person.id];
    if (!position) return '';
    const name = person.name || 'Unknown';
    const altName = person.nameAlt ? person.nameAlt : null;
    const dates = svgDates(person);
    const initials = escapeXml(svgInitials(name) || '?');
    const title = escapeXml(name);
    const subtitle = altName ? escapeXml(altName) : null;
    const dateY =
      position.y + SVG_PORTRAIT_HEIGHT + (subtitle ? 80 : 62);
    const photo = person.photoKey && person.photoKey.startsWith('data:')
      ? person.photoKey
      : null;

    const portrait = photo
      ? `<image href="${escapeXml(photo)}" x="${position.x}" y="${position.y}" width="${SVG_NODE_WIDTH}" height="${SVG_PORTRAIT_HEIGHT}" preserveAspectRatio="xMidYMid slice" clip-path="url(#clip-${escapeXml(person.id)})" />`
      : `<circle cx="${position.x + SVG_NODE_WIDTH / 2}" cy="${position.y + SVG_PORTRAIT_HEIGHT / 2}" r="44" fill="#e8dfcd" />
      <text x="${position.x + SVG_NODE_WIDTH / 2}" y="${position.y + SVG_PORTRAIT_HEIGHT / 2 + 12}" text-anchor="middle" font-family="Georgia, serif" font-size="32" fill="#8a7554">${initials}</text>`;

    return `<g>
    <clipPath id="clip-${escapeXml(person.id)}"><rect x="${position.x}" y="${position.y}" width="${SVG_NODE_WIDTH}" height="${SVG_PORTRAIT_HEIGHT}" rx="14" /></clipPath>
    <rect x="${position.x}" y="${position.y}" width="${SVG_NODE_WIDTH}" height="${SVG_NODE_HEIGHT}" rx="14" fill="#fffdf8" stroke="#d8cbb3" stroke-width="1.5" />
    <rect x="${position.x}" y="${position.y}" width="${SVG_NODE_WIDTH}" height="${SVG_PORTRAIT_HEIGHT}" rx="14" fill="#f2ebdd" />
    ${portrait}
    <text x="${position.x + SVG_NODE_WIDTH / 2}" y="${position.y + SVG_PORTRAIT_HEIGHT + 34}" text-anchor="middle" font-family="Georgia, serif" font-size="17" font-weight="600" fill="#3f3628">${title}</text>
    ${subtitle ? `<text x="${position.x + SVG_NODE_WIDTH / 2}" y="${position.y + SVG_PORTRAIT_HEIGHT + 55}" text-anchor="middle" font-family="Georgia, serif" font-size="13" fill="#8a7554">${subtitle}</text>` : ''}
    <text x="${position.x + SVG_NODE_WIDTH / 2}" y="${dateY}" text-anchor="middle" font-family="Georgia, serif" font-size="12" fill="#8a7554">${escapeXml(dates)}</text>
  </g>`;
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${escapeXml(lineage.name)} family tree">
  <rect width="${width}" height="${height}" fill="#f7f1e4" />
  <text x="32" y="48" font-family="Georgia, serif" font-size="26" font-weight="600" fill="#3f3628">${escapeXml(lineage.name)}</text>
  ${lineage.description ? `<text x="32" y="70" font-family="Georgia, serif" font-size="13" fill="#8a7554">${escapeXml(lineage.description)}</text>` : ''}
  <g id="relationships">
    ${edges.join('\n    ')}
  </g>
  <g id="persons">
    ${nodes.join('\n    ')}
  </g>
</svg>`;
}

export function downloadFile(
  content: string,
  filename: string,
  mimeType: string,
): void {
  if (typeof document === 'undefined') return;
  const blob = new Blob([content], { type: mimeType });
  downloadBlob(blob, filename);
}

export function downloadBlob(blob: Blob, filename: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function generateMediaArchiveZip(
  lineage: Lineage,
  persons: Person[],
  relationships: Relationship[],
  onProgress?: (status: string) => void,
): Promise<Blob> {
  const zip = new JSZip();

  // 1. Add core data exports
  onProgress?.('Generating genealogical records…');
  zip.file(`${lineage.name.replace(/[^a-z0-9_-]+/gi, '_')}.ged`, generateGedcom(lineage, persons, relationships));
  zip.file('lineage.json', generateJson(lineage, persons, relationships));
  zip.file('relatives.csv', generateCsv(persons));
  zip.file('tree.svg', generateSvg(lineage, persons, relationships));

  // 2. Collect photos
  const photosFolder = zip.folder('photos');
  const personsWithPhotos = persons.filter((p) => Boolean(p.photoKey));
  const photoManifest: Array<{ personId: string; name: string; filename: string }> = [];

  let count = 0;
  for (const person of personsWithPhotos) {
    count++;
    onProgress?.(`Archiving portraits (${count}/${personsWithPhotos.length})…`);
    const photoUrl = getPhotoUrl(person.photoKey);
    if (!photoUrl) continue;

    const safeName = person.name.replace(/[^a-z0-9_-]+/gi, '_') || 'person';
    const filename = `${safeName}_${person.id.slice(0, 8)}.webp`;

    try {
      if (photoUrl.startsWith('data:')) {
        // Base64 data URL
        const commaIndex = photoUrl.indexOf(',');
        if (commaIndex > -1) {
          const base64Data = photoUrl.slice(commaIndex + 1);
          photosFolder?.file(filename, base64Data, { base64: true });
          photoManifest.push({ personId: person.id, name: person.name, filename });
        }
      } else {
        // Remote URL (R2)
        const response = await fetch(photoUrl);
        if (response.ok) {
          const arrayBuffer = await response.arrayBuffer();
          photosFolder?.file(filename, arrayBuffer);
          photoManifest.push({ personId: person.id, name: person.name, filename });
        }
      }
    } catch (err) {
      console.warn(`Failed to package photo for ${person.name}`, err);
    }
  }

  // 3. Add manifest
  zip.file('manifest.json', JSON.stringify({
    lineageId: lineage.id,
    lineageName: lineage.name,
    exportedAt: new Date().toISOString(),
    photoCount: photoManifest.length,
    photos: photoManifest,
  }, null, 2));

  onProgress?.('Compressing media archive…');
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  return blob;
}
