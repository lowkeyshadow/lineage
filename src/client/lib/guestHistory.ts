import type { Lineage } from './types';

const STORAGE_KEY = 'lineage_guest_history';

export interface GuestHistoryEntry {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  updatedAt: string;
  visitedAt: string;
}

function isEntry(value: unknown): value is GuestHistoryEntry {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as GuestHistoryEntry).id === 'string' &&
    typeof (value as GuestHistoryEntry).name === 'string'
  );
}

export function getGuestHistory(): GuestHistoryEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isEntry);
  } catch {
    return [];
  }
}

export function saveGuestHistory(lineage: Lineage): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = getGuestHistory().filter((entry) => entry.id !== lineage.id);
    const next: GuestHistoryEntry[] = [
      {
        id: lineage.id,
        name: lineage.name,
        slug: lineage.slug,
        description: lineage.description,
        updatedAt: lineage.updatedAt,
        visitedAt: new Date().toISOString(),
      },
      ...existing,
    ];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // storage quota or private window
  }
}

export function removeGuestHistory(id: string): void {
  if (typeof window === 'undefined') return;
  try {
    const next = getGuestHistory().filter((entry) => entry.id !== id);
    if (next.length === 0) {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // storage quota or private window
  }
}

export function clearGuestHistory(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage quota or private window
  }
}
