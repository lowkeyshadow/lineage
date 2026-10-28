import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { Person, Proposal, ProposalChange } from './types';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function getPhotoUrl(photoKey: string | null | undefined): string | null {
  if (!photoKey) return null;
  if (
    photoKey.startsWith('http://') ||
    photoKey.startsWith('https://') ||
    photoKey.startsWith('data:') ||
    photoKey.startsWith('/')
  ) {
    return photoKey;
  }
  return `/api/media/${photoKey}`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

export function yearOf(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = value.match(/\d{4}/);
  return match ? match[0] : value;
}

export function lifeSpan(person: Person): string {
  const birth = yearOf(person.birthDate);
  const death = yearOf(person.deathDate);
  if (birth && death) return `b. ${birth} – d. ${death}`;
  if (birth) return `b. ${birth}`;
  if (death) return `d. ${death}`;
  return 'Dates unknown';
}

export function displayPersonName(person: Person): string {
  return person.maidenName
    ? `${person.name} (${person.maidenName})`
    : person.name;
}

export function personImage(person: Person): string | null {
  return getPhotoUrl(person.photoKey);
}

export function pendingChangesForPerson(
  proposals: Proposal[],
  personId: string,
): number {
  let count = 0;
  for (const proposal of proposals) {
    if (proposal.status !== 'pending') continue;
    for (const change of proposal.changes ?? []) {
      if (change.entity === 'person' && change.entityId === personId) {
        count += 1;
      } else if (change.entity === 'relationship') {
        const payload = change.payload ?? {};
        if (
          payload.fromPersonId === personId ||
          payload.toPersonId === personId
        ) {
          count += 1;
        }
      }
    }
  }
  return count;
}

export interface ChangeSummary {
  headline: string;
  detail: string;
}

export function describeChange(
  change: ProposalChange,
  personsById: Map<string, Person>,
): ChangeSummary {
  const payload = change.payload ?? {};
  const personName =
    typeof payload.name === 'string'
      ? payload.name
      : change.entityId
        ? personsById.get(change.entityId)?.name
        : null;

  if (change.entity === 'person') {
    if (change.action === 'create') {
      return {
        headline: `Add ${personName ?? 'new person'}`,
        detail: 'Creates a new person in this tree',
      };
    }
    if (change.action === 'update') {
      const fields = Object.keys(payload)
        .filter((key) => key !== 'positionX' && key !== 'positionY')
        .map((key) => key.replace(/([A-Z])/g, ' $1').toLowerCase());
      return {
        headline: `Edit ${personName ?? 'person'}`,
        detail: fields.length ? `Updates ${fields.join(', ')}` : 'Updates details',
      };
    }
    return {
      headline: `Remove ${personName ?? 'person'}`,
      detail: 'Deletes this person and their connections',
    };
  }

  const fromName =
    (typeof payload.fromPersonId === 'string'
      ? personsById.get(payload.fromPersonId)?.name
      : null) ??
    (change.entityId ? personsById.get(change.entityId)?.name : null) ??
    'person';
  const toName =
    typeof payload.toPersonId === 'string'
      ? (personsById.get(payload.toPersonId)?.name ?? 'person')
      : 'person';
  const type = typeof payload.type === 'string' ? payload.type : 'relationship';

  if (change.action === 'delete') {
    return {
      headline: `Remove ${type} connection`,
      detail: 'Deletes an existing relationship',
    };
  }

  return {
    headline: `${change.action === 'create' ? 'Add' : 'Update'} ${type} connection`,
    detail: `${fromName} → ${toName}`,
  };
}
