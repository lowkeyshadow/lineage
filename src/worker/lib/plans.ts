export type PlanTier = 'free' | 'pro' | 'patron';

export interface PlanLimits {
  tier: PlanTier;
  name: string;
  badge: string;
  tagline: string;
  priceMonthly: number;
  priceYearly: number;
  priceTotal?: number;
  periodLabel?: string;
  maxLineages: number;
  storageLimitBytes: number;
  maxPersonsPerLineage: number;
  maxCollaboratorsPerLineage: number;
  maxPendingProposals: number;
  gedcomExport: boolean;
  highResExport: boolean;
  bulkMediaExport: boolean;
}

export const PLAN_LIMITS: Record<PlanTier, PlanLimits> = {
  free: {
    tier: 'free',
    name: 'Free',
    badge: 'Free Forever',
    tagline: 'Ideal for getting started and sharing your family roots.',
    priceMonthly: 0,
    priceYearly: 0,
    maxLineages: 3,
    storageLimitBytes: 104_857_600, // 100 MB (~500 portraits)
    maxPersonsPerLineage: 500,
    maxCollaboratorsPerLineage: 5,
    maxPendingProposals: 50, // generous backlog
    gedcomExport: true,
    highResExport: true,
    bulkMediaExport: false,
  },
  pro: {
    tier: 'pro',
    name: 'Pro',
    badge: 'Best Value',
    tagline: '5 GB archival media storage, expanded trees, and bulk photo zip exports.',
    priceMonthly: 0,
    priceYearly: 5,
    maxLineages: 25,
    storageLimitBytes: 5_368_709_120, // 5 GB (~25,000 portraits)
    maxPersonsPerLineage: 10_000,
    maxCollaboratorsPerLineage: 50,
    maxPendingProposals: 300,
    gedcomExport: true,
    highResExport: true,
    bulkMediaExport: true,
  },
  patron: {
    tier: 'patron',
    name: 'Decade Vault',
    badge: '10-Year Archival',
    tagline: '10 GB archival storage, unlimited lineages, all Pro features, and 10 years of guaranteed preservation.',
    priceMonthly: 0,
    priceYearly: 4,
    priceTotal: 40,
    periodLabel: '/ 10 years ($4/yr)',
    maxLineages: 100,
    storageLimitBytes: 10_737_418_240, // 10 GB
    maxPersonsPerLineage: 50_000,
    maxCollaboratorsPerLineage: 250,
    maxPendingProposals: 500,
    gedcomExport: true,
    highResExport: true,
    bulkMediaExport: true,
  },
};

export function getPlanLimits(tier?: string | null): PlanLimits {
  if (tier === 'patron') return PLAN_LIMITS.patron;
  if (tier === 'pro') return PLAN_LIMITS.pro;
  return PLAN_LIMITS.free;
}

export function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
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
