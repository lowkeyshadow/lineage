import { useEffect, useState } from 'react';
import { HelpCircle } from 'lucide-react';
import { cn } from '../../lib/utils';
import { api, ApiError } from '../../lib/api';
import type { PlanLimits, PlanTier, User } from '../../lib/types';
import { Modal } from '../ui/Modal';

const TIER_ORDER: PlanTier[] = ['free', 'pro', 'patron'];

const PLAN_ICONS: Record<PlanTier, string> = {
  free: '🌱',
  pro: '🌿',
  patron: '🌳',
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
  onPlanChange?: () => void;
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
  const [annual, setAnnual] = useState(false);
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
    if (!user) {
      onSignIn?.();
      return;
    }
    setLoading(tier);
    setMessage(null);
    try {
      await api.updatePlan(tier);
      setMessage({ type: 'success', text: `Plan updated to ${tier.toUpperCase()}.` });
      onPlanChange?.();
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

  const displayedPlans = plans ?? {
    free: buildFallbackPlan('free'),
    pro: buildFallbackPlan('pro'),
    patron: buildFallbackPlan('patron'),
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Compare plans"
      description="Choose the plan that fits your family tree needs."
      size="xl"
    >
      <div className="space-y-6">
        <div className="flex items-center justify-center gap-4">
          <span className={cn('text-sm font-medium', annual ? 'text-ink/40' : 'text-ink')}>
            Monthly
          </span>
          <button
            type="button"
            role="switch"
            aria-label="Toggle billing period"
            onClick={() => setAnnual(!annual)}
            className={cn(
              'relative inline-flex h-6 w-11 items-center rounded-full transition-colors',
              annual ? 'bg-sepia' : 'bg-ink/20',
            )}
          >
            <span
              className={cn(
                'absolute top-0.5 h-5 w-5 rounded-full bg-white shadow',
                annual ? 'left-5' : 'left-0.5',
              )}
            />
          </button>
          <span className="text-sm font-medium text-ink">Annual</span>
          <span className="inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            Save 18%
          </span>
        </div>

        {message && (
          <div
            className={cn(
              'rounded-full px-4 py-2 text-center text-sm font-medium',
              message.type === 'error'
                ? 'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300'
                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
            )}
          >
            {message.text}
          </div>
        )}

        <div className="grid gap-6 sm:grid-cols-3">
          {TIER_ORDER.map((tier) => {
            const plan = displayedPlans[tier];
            const isPopular = plan.badge === 'Most Popular';
            const isActive = currentPlan === tier;
            const price = annual ? plan.priceYearly : plan.priceMonthly;

            return (
              <div
                key={tier}
                className={cn(
                  'flex flex-col rounded-2xl border bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900/80',
                  isPopular && 'border-sepia/30 ring-2 ring-sepia/20 dark:border-sepia/40',
                )}
              >
                <div className="flex items-center gap-2">
                  <span className="text-xl">{PLAN_ICONS[tier]}</span>
                  <h3 className="font-display text-lg font-semibold text-ink dark:text-zinc-100">
                    {plan.name}
                  </h3>
                </div>
                <span
                  className={cn(
                    'mt-1 inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium',
                    tier === 'free'
                      ? 'border-ink/10 bg-ink/5 text-ink/60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400'
                      : 'border-sepia/20 bg-sepia/10 text-sepia dark:border-sepia/30 dark:bg-sepia/20 dark:text-sepia-200',
                  )}
                >
                  {plan.badge}
                </span>

                <div className="mt-4">
                  {price === 0 ? (
                    <span className="font-display text-3xl font-semibold text-ink dark:text-zinc-100">
                      Free
                    </span>
                  ) : (
                    <div className="flex items-baseline gap-1">
                      <span className="font-display text-3xl font-semibold text-ink dark:text-zinc-100">
                        ${price}
                      </span>
                      <span className="text-xs text-ink/50 dark:text-zinc-400">
                        /mo
                      </span>
                    </div>
                  )}
                </div>

                <p className="mt-2 text-sm text-ink/60 dark:text-zinc-400">
                  {plan.tagline}
                </p>

                <div className="mt-4 space-y-2">
                  <FeatureItem label="Lineages" value={plan.maxLineages} />
                  <FeatureItem label="Storage" value={formatStorage(plan.storageLimitBytes)} />
                  <FeatureItem label="Relatives" value={plan.maxPersonsPerLineage.toLocaleString()} />
                  <FeatureItem label="Collaborators" value={plan.maxCollaboratorsPerLineage} />
                  <FeatureItem label="Pending proposals" value={plan.maxPendingProposals} />
                </div>

                <div className="mt-auto pt-4">
                  {isActive ? (
                    <button
                      type="button"
                      disabled
                      className="w-full rounded-full border border-ink/15 bg-ink/5 py-2 text-sm font-medium text-ink dark:border-zinc-700 dark:bg-zinc-800"
                    >
                      Current plan
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleUpgrade(tier)}
                      disabled={loading === tier}
                      className={cn(
                        'w-full rounded-full py-2 text-sm font-medium transition',
                        isPopular
                          ? 'bg-sepia text-parchment hover:bg-sepia/90 dark:bg-sepia'
                          : 'border border-ink/15 bg-white text-ink hover:bg-ink/5 dark:border-zinc-700 dark:bg-zinc-800',
                      )}
                    >
                      {loading === tier
                        ? 'Upgrading…'
                        : tier === 'free'
                          ? 'Downgrade to Free'
                          : 'Upgrade to ' + plan.name}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="border-t border-ink/10 pt-4 dark:border-zinc-800">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-ink/10 dark:border-zinc-800">
                <th className="text-left font-medium text-ink/50 dark:text-zinc-400">
                  Feature
                </th>
                <th className="text-center font-medium text-ink/50 dark:text-zinc-400">Free</th>
                <th className="text-center font-medium text-ink/50 dark:text-zinc-400">Pro</th>
                <th className="text-center font-medium text-ink/50 dark:text-zinc-400">Patron</th>
              </tr>
            </thead>
            <tbody>
              <ComparisonRow label="Owned lineages" values={['3', '15', '100']} />
              <ComparisonRow label="Storage per lineage" values={[formatStorage(104857600), formatStorage(2147483648), formatStorage(10737418240)]} />
              <ComparisonRow label="Relatives per lineage" values={['500', '5,000', '50,000']} />
              <ComparisonRow label="Collaborators per lineage" values={['5', '25', '250']} />
              <ComparisonRow label="Pending proposals" values={['20', '100', '500']} />
              <ComparisonRow label="GEDCOM export" values={['✕', '✓', '✓']} positive={[false, true, true]} />
              <ComparisonRow label="High-res export" values={['✕', '4K', '8K']} positive={[false, true, true]} />
              <ComparisonRow label="Audit log" values={['30 days', 'Full', 'Lifetime']} positive={[false, true, true]} />
              <ComparisonRow label="Priority support" values={['✕', '✓', '✓']} positive={[false, true, true]} />
            </tbody>
          </table>
        </div>
      </div>
    </Modal>
  );
}

function buildFallbackPlan(tier: PlanTier): PlanLimits {
  const fallback: Record<PlanTier, PlanLimits> = {
    free: {
      tier: 'free',
      name: 'Free Standard',
      badge: 'Free Forever',
      tagline: 'Ideal for getting started and sharing family roots.',
      priceMonthly: 0,
      priceYearly: 0,
      maxLineages: 3,
      storageLimitBytes: 104857600,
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
      storageLimitBytes: 2147483648,
      maxPersonsPerLineage: 5000,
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
      storageLimitBytes: 10737418240,
      maxPersonsPerLineage: 50000,
      maxCollaboratorsPerLineage: 250,
      maxPendingProposals: 500,
      gedcomExport: true,
      highResExport: true,
      prioritySupport: true,
    },
  };
  return fallback[tier];
}

function FeatureItem({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex justify-between text-sm">
      <span className="text-ink/60 dark:text-zinc-400">{label}</span>
      <span className="font-medium text-ink dark:text-zinc-100">{value}</span>
    </div>
  );
}

function ComparisonRow({
  label,
  values,
  positive,
}: {
  label: string;
  values: string[];
  positive?: boolean[];
}) {
  return (
    <tr className="border-b border-ink/5 dark:border-zinc-800">
      <td className="py-2 text-xs text-ink/50 dark:text-zinc-400">{label}</td>
      {values.map((value, index) => (
        <td
          key={index}
          className={cn(
            'py-2 text-center text-xs',
            positive &&
              positive[index] !== undefined &&
              (positive[index]
                ? 'font-medium text-emerald-700 dark:text-emerald-300'
                : 'text-ink/40 dark:text-zinc-500'),
          )}
        >
          {value}
        </td>
      ))}
    </tr>
  );
}
