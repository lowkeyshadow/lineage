export type PlanTier = 'free' | 'pro' | 'patron';

export interface PlanLimits {
  tier: PlanTier;
  name: string;
  badge: string;
  tagline: string;
  priceMonthly: number;
  priceYearly: number;
  maxLineages: number;
  storageLimitBytes: number;
  maxPersonsPerLineage: number;
  maxCollaboratorsPerLineage: number;
  maxPendingProposals: number;
  gedcomExport: boolean;
  highResExport: boolean;
  prioritySupport: boolean;
}

export const PLAN_LIMITS: Record<PlanTier, PlanLimits> = {
  free: {
    tier: 'free',
    name: 'Free Standard',
    badge: 'Free Forever',
    tagline: 'Ideal for getting started and sharing family roots.',
    priceMonthly: 0,
    priceYearly: 0,
    maxLineages: 3,
    storageLimitBytes: 104_857_600, // 100 MB (~500 photos)
    maxPersonsPerLineage: 500,
    maxCollaboratorsPerLineage: 5,
    maxPendingProposals: 20,
    gedcomExport: false,
    highResExport: false,
    prioritySupport: false,
  },
  pro: {
    tier: 'pro',
    name: 'Pro Heritage',
    badge: 'Most Popular',
    tagline: 'Deep research, multi-branch genealogy, and extended archival media.',
    priceMonthly: 8,
    priceYearly: 79,
    maxLineages: 15,
    storageLimitBytes: 2_147_483_648, // 2 GB (~10,000 photos)
    maxPersonsPerLineage: 5_000,
    maxCollaboratorsPerLineage: 25,
    maxPendingProposals: 100,
    gedcomExport: true,
    highResExport: true,
    prioritySupport: true,
  },
  patron: {
    tier: 'patron',
    name: 'Patron Archival',
    badge: 'Comprehensive',
    tagline: 'Unlimited genealogical breadth, full archival resolution, and lifetime preservation.',
    priceMonthly: 19,
    priceYearly: 189,
    maxLineages: 100,
    storageLimitBytes: 10_737_418_240, // 10 GB
    maxPersonsPerLineage: 50_000,
    maxCollaboratorsPerLineage: 250,
    maxPendingProposals: 500,
    gedcomExport: true,
    highResExport: true,
    prioritySupport: true,
  },
};

export function getPlanLimits(tier?: string | null): PlanLimits {
  if (tier === 'pro') return PLAN_LIMITS.pro;
  if (tier === 'patron') return PLAN_LIMITS.patron;
  return PLAN_LIMITS.free;
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * Calculates accurate approximate byte size of a stored photoKey.
 * - For base64 data URLs: 3/4 length of base64 payload.
 * - For R2 keys: default estimate of 200 KB if not otherwise tracked.
 */
export function estimatePhotoBytes(photoKey?: string | null): number {
  if (!photoKey) return 0;
  if (photoKey.startsWith('data:image/')) {
    const commaIndex = photoKey.indexOf(',');
    const base64Data = commaIndex >= 0 ? photoKey.slice(commaIndex + 1) : photoKey;
    return Math.max(0, Math.round(base64Data.length * 0.75));
  }
  // R2 key reference
  return 200 * 1024;
}
