import type { Lineage, Person, Proposal, Relationship } from './types';
import { layoutPersons } from './layout';

const portrait = (gender: 'men' | 'women', index: number) =>
  `https://randomuser.me/api/portraits/${gender}/${index}.jpg`;

function person(
  id: string,
  values: Partial<Person> & Pick<Person, 'name' | 'gender'>,
): Person {
  return {
    id,
    lineageId: 'demo-lineage',
    maidenName: null,
    birthDate: null,
    deathDate: null,
    birthPlace: null,
    deathPlace: null,
    bio: null,
    photoKey: null,
    positionX: null,
    positionY: null,
    createdBy: 'demo-user',
    createdAt: new Date('2024-01-01T10:00:00Z').toISOString(),
    updatedAt: new Date('2024-01-01T10:00:00Z').toISOString(),
    ...values,
  };
}

function relationship(
  id: string,
  fromPersonId: string,
  toPersonId: string,
  type: Relationship['type'],
  label: string | null = null,
): Relationship {
  return {
    id,
    lineageId: 'demo-lineage',
    fromPersonId,
    toPersonId,
    type,
    label,
    createdAt: new Date('2024-01-01T10:00:00Z').toISOString(),
    updatedAt: new Date('2024-01-01T10:00:00Z').toISOString(),
  };
}

export interface DemoData {
  lineage: Lineage;
  persons: Person[];
  relationships: Relationship[];
  proposals: Proposal[];
}

export function createDemoData(): DemoData {
  const now = new Date().toISOString();

  const lineage: Lineage = {
    id: 'demo-lineage',
    name: 'The Bennett Family',
    description:
      'A three-generation demo tree. Drag people around, use the + handles to add relatives, run Auto-align, and approve a proposal.',
    primaryLanguage: 'English',
    secondaryLanguage: 'Hindi',
    coverImageKey: portrait('women', 65),
    visibility: 'public',
    createdBy: 'demo-user',
    createdAt: now,
    updatedAt: now,
    role: 'owner',
    storageUsedBytes: 15485760,
    storageLimitBytes: 104857600,
    permissions: { canApprove: true, canEdit: true, canDelete: true, canAddAdmin: true },
  };

  const persons: Person[] = [
    person('demo-p1', {
      name: 'Arthur Bennett',
      gender: 'male',
      birthDate: '1932',
      deathDate: '2014',
      birthPlace: 'York, England',
      deathPlace: 'York, England',
      bio: 'Railway engineer and amateur archivist. Kept the family ledger that inspired this tree.',
      photoKey: portrait('men', 32),
    }),
    person('demo-p2', {
      name: 'Margaret Bennett',
      maidenName: 'Clarke',
      gender: 'female',
      birthDate: '1935',
      deathDate: '2019',
      birthPlace: 'Harrogate, England',
      bio: 'Schoolteacher, gardener, and keeper of every family photograph.',
      photoKey: portrait('women', 65),
    }),
    person('demo-p3', {
      name: 'James Bennett',
      gender: 'male',
      birthDate: '1958',
      birthPlace: 'Leeds, England',
      bio: 'Architect. Moved to Manchester in the 1980s.',
      photoKey: portrait('men', 45),
    }),
    person('demo-p4', {
      name: 'Priya Bennett',
      maidenName: 'Nair',
      gender: 'female',
      birthDate: '1960',
      birthPlace: 'Mumbai, India',
      bio: 'Textile designer and cookbook collector.',
      photoKey: portrait('women', 44),
    }),
    person('demo-p5', {
      name: 'Sarah Bennett',
      gender: 'female',
      birthDate: '1961',
      birthPlace: 'Leeds, England',
      bio: 'Civil servant and family historian.',
      photoKey: portrait('women', 68),
    }),
    person('demo-p6', {
      name: 'Daniel Okafor',
      gender: 'male',
      birthDate: '1959',
      birthPlace: 'Lagos, Nigeria',
      bio: 'Jazz trumpeter and teacher.',
      photoKey: portrait('men', 22),
    }),
    person('demo-p7', {
      name: 'Emily Bennett',
      gender: 'female',
      birthDate: '1988',
      birthPlace: 'Leeds, England',
      bio: 'Illustrator working on a picture book about the Bennett family.',
      photoKey: portrait('women', 26),
    }),
    person('demo-p8', {
      name: 'Noah Bennett',
      gender: 'male',
      birthDate: '1991',
      birthPlace: 'Manchester, England',
      bio: 'Software engineer and weekend climber.',
      photoKey: portrait('men', 54),
    }),
    person('demo-p9', {
      name: 'Grace Okafor',
      gender: 'female',
      birthDate: '1990',
      birthPlace: 'Bristol, England',
      bio: 'Documentary photographer.',
      photoKey: portrait('women', 90),
    }),
  ];

  const relationships: Relationship[] = [
    relationship('demo-r1', 'demo-p1', 'demo-p3', 'parent'),
    relationship('demo-r2', 'demo-p1', 'demo-p5', 'parent'),
    relationship('demo-r3', 'demo-p2', 'demo-p3', 'parent'),
    relationship('demo-r4', 'demo-p2', 'demo-p5', 'parent'),
    relationship('demo-r5', 'demo-p3', 'demo-p7', 'parent'),
    relationship('demo-r6', 'demo-p3', 'demo-p8', 'parent'),
    relationship('demo-r7', 'demo-p4', 'demo-p7', 'parent'),
    relationship('demo-r8', 'demo-p4', 'demo-p8', 'parent'),
    relationship('demo-r9', 'demo-p5', 'demo-p9', 'parent'),
    relationship('demo-r10', 'demo-p6', 'demo-p9', 'parent'),
    relationship('demo-r11', 'demo-p3', 'demo-p4', 'spouse', 'married 1986'),
    relationship('demo-r12', 'demo-p5', 'demo-p6', 'spouse', 'married 1989'),
  ];

  const proposals: Proposal[] = [
    {
      id: 'demo-proposal-1',
      lineageId: 'demo-lineage',
      userId: null,
      submitterName: 'Aunt Ruth',
      submitterEmail: 'ruth@example.com',
      note: 'Emily was born in Manchester, not Leeds — I was at the christening!',
      status: 'pending',
      turnstileVerified: true,
      reviewedBy: null,
      reviewedAt: null,
      rejectReason: null,
      createdAt: new Date(Date.now() - 1000 * 60 * 48).toISOString(),
      updatedAt: new Date(Date.now() - 1000 * 60 * 48).toISOString(),
      changes: [
        {
          id: 'demo-change-1',
          proposalId: 'demo-proposal-1',
          entity: 'person',
          action: 'update',
          entityId: 'demo-p7',
          payload: {
            name: 'Emily Bennett',
            birthPlace: 'Manchester, England',
            bio: 'Illustrator working on a picture book about the Bennett family. Based in Manchester.',
          },
        },
      ],
    },
    {
      id: 'demo-proposal-2',
      lineageId: 'demo-lineage',
      userId: null,
      submitterName: 'Cousin Maya',
      submitterEmail: 'maya@example.com',
      note: 'Adding the youngest of James and Priya’s children.',
      status: 'pending',
      turnstileVerified: true,
      reviewedBy: null,
      reviewedAt: null,
      rejectReason: null,
      createdAt: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
      updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
      changes: [
        {
          id: 'demo-change-2',
          proposalId: 'demo-proposal-2',
          entity: 'person',
          action: 'create',
          entityId: null,
          payload: {
            name: 'Thomas Bennett',
            gender: 'male',
            birthDate: '1994',
            birthPlace: 'Leeds, England',
            bio: 'Youngest sibling. Lives in Edinburgh.',
            photoKey: portrait('men', 75),
            relation: { type: 'child', anchorPersonId: 'demo-p3' },
          },
        },
      ],
    },
  ];

  return {
    lineage,
    persons: layoutPersons(persons, relationships),
    relationships,
    proposals,
  };
}
