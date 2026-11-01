import { useEffect, useState } from 'react';
import { cn } from '../../lib/utils';
import { api, ApiError } from '../../lib/api';
import type { PlanLimits, PlanTier, User } from '../../lib/types';
import { Modal } from '../ui/Modal';

const TIER_ORDER: PlanTier[] = ['free', 'pro', 'patron'];

const PLAN_ICONS: Record<PlanTier, string> = {
  free: '🌱',
  pro: '🌿',
  patron: '🏛️',
};

function formatStorage(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(0)} GB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(0)} MB`;
}

interface PlanComparisonModalProps {
  open: boolean;
  onClose: () => void;
  currentPlan?: PlanTier;
  user?: User | null;
  onPlanChange?: (updatedUser?: User) => void;
  onSignIn?: () => void;
}

export function PlanComparisonModal({
  open,
  onClose,
  currentPlan = 'free',
  user,
  onPlanChange,
  onSignIn,
}: PlanComparisonModalProps) {
  const [plans, setPlans] = useState<Record<PlanTier, PlanLimits> | null>(null);
  const [loading, setLoading] = useState<PlanTier | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (open) {
      void fetchPlans();
    }
  }, [open]);

  async function fetchPlans() {
    try {
      const result = await api.getPlans();
      setPlans(result.plans);
    } catch (error) {
      if (error instanceof ApiError) {
        setMessage({ type: 'error', text: error.message });
      } else {
        setMessage({ type: 'error', text: 'Failed to load plans.' });
      }
    }
  }

  const handleUpgrade = async (tier: PlanTier) => {
    if (tier === currentPlan) return;
    if (tier === 'pro' || tier === 'patron') {
      setMessage({
        type: 'error',
        text: 'Payment checkout integration is currently in progress. Direct plan upgrades are disabled.',
      });
      return;
    }
    if (!user) {
      onSignIn?.();
      return;
    }
    setLoading(tier);
    setMessage(null);
    try {
      const res = await api.updatePlan(tier);
      setMessage({ type: 'success', text: `Plan updated to ${tier.toUpperCase()}.` });
      onPlanChange?.(res.user);
      window.minilytics?.('goal', 'upgrade_completed', { plan: tier });
      setTimeout(() => {
        onClose();
      }, 1200);
    } catch (error) {
      if (error instanceof ApiError) {
        setMessage({ type: 'error', text: error.message });
      } else {
        setMessage({ type: 'error', text: 'Failed to update plan.' });
      }
    } finally {
      setLoading(null);
    }
  };

  const displayedPlans: Record<PlanTier, PlanLimits> = plans ?? {
    free: buildFallbackPlan('free'),
    pro: buildFallbackPlan('pro'),
    patron: buildFallbackPlan('patron'),
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Lineage Plans"
      description="Choose the plan that fits your family history needs."
      size="lg"
    >
      <div className="space-y-6">
        {message && (
          <div
            className={cn(
              'rounded-xl px-4 py-2.5 text-center text-xs font-medium',
              message.type === 'error'
                ? 'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300'
                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
            )}
          >
            {message.text}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-3 max-w-5xl">
          {TIER_ORDER.map((tier) => {
            const plan = displayedPlans[tier];
            const isPro = tier === 'pro';
            const isPatron = tier === 'patron';
            const isHighlighted = isPro || isPatron;
            const isActive = currentPlan === tier;

            return (
              <div
                key={tier}
                className={cn(
                  'relative flex flex-col rounded-2xl border p-5 transition',
                  isHighlighted
                    ? 'border-sepia/40 bg-sepia/[0.03] ring-1 ring-sepia/25 dark:border-sepia/40 dark:bg-sepia/5'
                    : 'border-ink/10 bg-white dark:border-zinc-800 dark:bg-zinc-900',
                )}
              >
                {isHighlighted && (
                  <div className="absolute -top-2.5 right-4 rounded-full bg-sepia px-2.5 py-0.5 text-[10px] font-semibold text-parchment">
                    Best Value
                  </div>
                )}

                <div className="flex items-center gap-2">
                  <span className="text-xl">{PLAN_ICONS[tier]}</span>
                  <div>
                    <h3 className="font-display font-semibold text-base text-ink dark:text-zinc-100">
                      {plan.name}
                    </h3>
                  </div>
                </div>

                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="font-display text-3xl font-semibold text-ink dark:text-zinc-100">
                    {tier === 'free'
                      ? 'Free'
                      : isPatron
                        ? `$${plan.priceTotal ?? plan.priceYearly * 10}`
                        : `$${plan.priceYearly}`}
                  </span>
                  <span className="text-xs text-ink/50 dark:text-zinc-400">
                    {tier === 'free'
                      ? 'forever'
                      : isPatron
                        ? plan.periodLabel ?? '/ 10 years ($4/yr)'
                        : '/ year'}
                  </span>
                </div>

                <p className="mt-2 text-xs text-ink/60 dark:text-zinc-400">
                  {plan.tagline}
                </p>

                <div className="my-4 border-t border-ink/5 dark:border-zinc-800" />

                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-ink/60 dark:text-zinc-400">Storage</span>
                    <span className="font-semibold text-ink dark:text-zinc-200">
                      {formatStorage(plan.storageLimitBytes)} ({tier === 'free' ? '~500 photos' : isPatron ? '~50,000 photos' : '~25,000 photos'})
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink/60 dark:text-zinc-400">Lineages</span>
                    <span className="font-medium text-ink dark:text-zinc-200">{plan.maxLineages} trees</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink/60 dark:text-zinc-400">Relatives</span>
                    <span className="font-medium text-ink dark:text-zinc-200">{plan.maxPersonsPerLineage.toLocaleString()} relatives</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink/60 dark:text-zinc-400">Collaborators</span>
                    <span className="font-medium text-ink dark:text-zinc-200">{plan.maxCollaboratorsPerLineage} collaborators</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink/60 dark:text-zinc-400">Pending proposals</span>
                    <span className="font-medium text-ink dark:text-zinc-200">{plan.maxPendingProposals} queue cap</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink/60 dark:text-zinc-400">GEDCOM & 4K Vector SVG</span>
                    <span className="font-medium text-ink dark:text-zinc-200">{plan.gedcomExport ? '✓ Included' : '✕'}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink/60 dark:text-zinc-400">Photo archive (.zip)</span>
                    <span className="font-medium text-ink dark:text-zinc-200">{plan.bulkMediaExport ? '✓ Included' : '✕ Pro only'}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-ink/60 dark:text-zinc-400">Audit log & history</span>
                    <span className="font-medium text-ink dark:text-zinc-200">Lifetime</span>
                  </div>
                </div>

                <div className="mt-auto pt-5">
                  {isActive ? (
                    <button
                      type="button"
                      disabled
                      className="w-full rounded-full border border-ink/10 bg-ink/5 py-2 text-xs font-medium text-ink/60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400"
                    >
                      Active plan
                    </button>
                  ) : isPatron || isPro ? (
                    <button
                      type="button"
                      disabled
                      className="w-full rounded-full border border-ink/10 bg-ink/5 py-2 text-xs font-medium text-ink/40 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-500 cursor-not-allowed"
                      title="Payment checkout integration is in progress"
                    >
                      Checkout Coming Soon
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleUpgrade(tier)}
                      data-ml-goal="pricing_cta"
                      data-ml-goal-plan={tier}
                      disabled={loading === tier}
                      className="w-full rounded-full py-2 text-xs font-semibold transition border border-ink/15 bg-white text-ink hover:bg-ink/5 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100"
                    >
                      {loading === tier ? 'Updating…' : 'Switch to Free'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </Modal>
  );
}

function buildFallbackPlan(tier: PlanTier): PlanLimits {
  const fallback: Record<PlanTier, PlanLimits> = {
    free: {
      tier: 'free',
      name: 'Free',
      badge: 'Free Forever',
      tagline: 'Ideal for getting started and sharing family roots.',
      priceYearly: 0,
      maxLineages: 3,
      storageLimitBytes: 104857600, // 100 MB
      maxPersonsPerLineage: 500,
      maxCollaboratorsPerLineage: 5,
      maxPendingProposals: 50,
      gedcomExport: true,
      highResExport: true,
      bulkMediaExport: false,
    },
    pro: {
      tier: 'pro',
      name: 'Pro',
      badge: 'Best Value',
      tagline: '5 GB archival media storage and expanded family trees.',
      priceYearly: 5, // $5/year
      maxLineages: 25,
      storageLimitBytes: 5368709120, // 5 GB
      maxPersonsPerLineage: 10000,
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
      tagline:
        '10 GB archival storage, unlimited lineages, all Pro features, and 10 years of guaranteed preservation.',
      priceYearly: 4,
      priceTotal: 40,
      periodLabel: '/ 10 years ($4/yr)',
      maxLineages: 100,
      storageLimitBytes: 10737418240, // 10 GB
      maxPersonsPerLineage: 50000,
      maxCollaboratorsPerLineage: 250,
      maxPendingProposals: 500,
      gedcomExport: true,
      highResExport: true,
      bulkMediaExport: true,
    },
  };
  return fallback[tier];
}
