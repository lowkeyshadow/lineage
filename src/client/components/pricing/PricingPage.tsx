import { useEffect, useState } from 'react';
import { ArrowLeft, Sparkles } from 'lucide-react';
import { cn } from '../../lib/utils';
import { api, ApiError } from '../../lib/api';
import type { PlanLimits, PlanTier, User } from '../../lib/types';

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

interface PricingPageProps {
  currentPlan?: PlanTier;
  user?: User | null;
  onPlanChange?: (updatedUser?: User) => void;
  onGoBack?: () => void;
  onSignIn?: () => void;
}

export function PricingPage({
  currentPlan = 'free',
  user,
  onPlanChange,
  onGoBack,
  onSignIn,
}: PricingPageProps) {
  const [plans, setPlans] = useState<Record<PlanTier, PlanLimits> | null>(null);
  const [loading, setLoading] = useState<PlanTier | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  useEffect(() => {
    void fetchPlans();
  }, []);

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
      setMessage({ type: 'success', text: `Plan successfully updated to ${tier.toUpperCase()}.` });
      onPlanChange?.(res.user);
      window.minilytics?.('goal', 'upgrade_completed', { plan: tier });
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
      tagline: '5 GB archival media storage, expanded trees, and bulk photo zip exports.',
      priceYearly: 5,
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

  return (
    <div className="h-full w-full overflow-y-auto bg-parchment text-ink dark:bg-[#090909] dark:text-zinc-100">
      <div className="mx-auto max-w-6xl px-6 py-12">
        {onGoBack && (
          <button
            type="button"
            onClick={onGoBack}
            className="mb-6 inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white/80 px-3.5 py-1.5 text-xs font-medium text-ink transition hover:bg-white dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back
          </button>
        )}
        <div className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-sepia/10 px-3 py-1 text-xs font-semibold text-sepia dark:bg-sepia/20 dark:text-sepia-300">
            <Sparkles className="h-3.5 w-3.5" /> Simple, Transparent Pricing
          </span>
          <h1 className="mt-4 font-display text-4xl font-semibold tracking-tight text-ink dark:text-zinc-100 sm:text-5xl">
            Preserve your roots with living history.
          </h1>
          <p className="mt-4 max-w-2xl mx-auto text-base text-ink/60 dark:text-zinc-400">
            Build your family tree for free, upgrade to Pro for $5/year, or secure the 10-Year Decade Vault for $40 with 10 GB archival storage and guaranteed preservation.
          </p>
        </div>

        {message && (
          <div
            className={cn(
              'mx-auto mt-6 max-w-md rounded-full px-4 py-2 text-center text-sm font-medium',
              message.type === 'error'
                ? 'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300'
                : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300',
            )}
          >
            {message.text}
          </div>
        )}

        {/* Plan Cards */}
        <div className="mt-12 grid gap-8 lg:grid-cols-3 max-w-6xl mx-auto">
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
                  'relative flex flex-col rounded-3xl border bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/80',
                  isHighlighted
                    ? 'border-sepia/40 ring-2 ring-sepia/25 shadow-xl shadow-sepia/5 dark:border-sepia/40 dark:ring-sepia/30'
                    : 'border-ink/10 dark:border-zinc-800',
                )}
              >
                {isHighlighted && (
                  <div className="absolute -top-3.5 left-1/2 -translate-x-1/2 rounded-full bg-sepia px-3.5 py-1 text-[11px] font-semibold text-parchment shadow-md">
                    {isPatron ? 'Best Value' : 'Recommended'}
                  </div>
                )}

                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">{PLAN_ICONS[tier]}</span>
                      <h2 className="font-display text-2xl font-semibold text-ink dark:text-zinc-100">
                        {plan.name}
                      </h2>
                    </div>
                    <span
                      className={cn(
                        'mt-1.5 inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium',
                        isHighlighted
                          ? 'border-sepia/20 bg-sepia/10 text-sepia dark:border-sepia/30 dark:bg-sepia/20 dark:text-sepia-200'
                          : 'border-ink/10 bg-ink/5 text-ink/60 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400',
                      )}
                    >
                      {plan.badge}
                    </span>
                  </div>
                </div>

                <div className="mt-6 flex items-baseline gap-2">
                  <span className="font-display text-4xl font-semibold text-ink dark:text-zinc-100">
                    {tier === 'free'
                      ? 'Free'
                      : isPatron
                        ? `$${plan.priceTotal ?? plan.priceYearly * 10}`
                        : `$${plan.priceYearly}`}
                  </span>
                  <span className="text-sm text-ink/50 dark:text-zinc-400">
                    {tier === 'free'
                      ? 'forever'
                      : isPatron
                        ? plan.periodLabel ?? '/ 10 years ($4/yr)'
                        : '/ year'}
                  </span>
                </div>

                <p className="mt-3 text-sm text-ink/60 dark:text-zinc-400">
                  {plan.tagline}
                </p>

                <div className="my-6 border-t border-ink/10 dark:border-zinc-800" />

                <div className="space-y-3">
                  <FeatureItem label={`${formatStorage(plan.storageLimitBytes)} storage (${tier === 'free' ? '~500 photos' : isPatron ? '~50,000 photos' : '~25,000 photos'})`} supported={true} highlight={isHighlighted} />
                  <FeatureItem label={`Up to ${plan.maxLineages} lineages`} supported={true} />
                  <FeatureItem label={`Up to ${plan.maxPersonsPerLineage.toLocaleString()} relatives`} supported={true} />
                  <FeatureItem label={`Up to ${plan.maxCollaboratorsPerLineage} collaborators`} supported={true} />
                  <FeatureItem label={`Up to ${plan.maxPendingProposals} pending proposals`} supported={true} />
                  <FeatureItem label="Dual-language & multi-script names" supported={true} />
                  <FeatureItem label="Interactive collaborative canvas" supported={true} />
                  <FeatureItem label="GEDCOM export" supported={plan.gedcomExport} />
                  <FeatureItem label="High-res 4K vector SVG export" supported={plan.highResExport} />
                  <FeatureItem label="Lifetime revision log & rollback" supported={true} />
                  <FeatureItem label="Bulk media & photo archive (.zip)" supported={plan.bulkMediaExport} highlight={isHighlighted} />
                </div>

                <div className="mt-auto pt-8">
                  {isActive ? (
                    <button
                      type="button"
                      disabled
                      className="w-full rounded-full border border-ink/15 bg-ink/5 py-2.5 text-sm font-medium text-ink/70 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                    >
                      Current plan
                    </button>
                  ) : isPatron || isPro ? (
                    <button
                      type="button"
                      disabled
                      className="w-full rounded-full border border-ink/15 bg-ink/5 py-2.5 text-sm font-medium text-ink/40 dark:border-zinc-800 dark:bg-zinc-800/50 dark:text-zinc-500 cursor-not-allowed"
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
                      className="w-full rounded-full py-2.5 text-sm font-semibold transition border border-ink/15 bg-white text-ink hover:bg-ink/5 dark:border-zinc-700 dark:bg-zinc-800 dark:hover:bg-zinc-700"
                    >
                      {loading === tier ? 'Updating…' : 'Switch to Free'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Plan comparison table */}
        <div className="mt-16 rounded-3xl border border-ink/10 bg-white p-8 dark:border-zinc-800 dark:bg-zinc-900/80">
          <h2 className="font-display text-2xl font-semibold text-ink dark:text-zinc-100">
            Feature Comparison
          </h2>
          <div className="mt-6 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink/10 dark:border-zinc-800">
                  <th className="text-left font-medium pb-3 text-ink/50 dark:text-zinc-400">
                    Feature
                  </th>
                  <th className="text-center font-semibold pb-3 text-ink dark:text-zinc-200 w-32">
                    Free ($0)
                  </th>
                  <th className="text-center font-semibold pb-3 text-ink/80 dark:text-zinc-300 w-36">
                    Pro ($5/yr)
                  </th>
                  <th className="text-center font-semibold pb-3 text-sepia dark:text-sepia-300 w-48">
                    Decade Vault ($40/10 yrs)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink/5 dark:divide-zinc-800">
                <ComparisonRow label="Price" values={['$0', '$5 / year', '$40 for 10 years ($4/yr)']} />
                <ComparisonRow label="Archival Lifespan" values={['Active', '1 year renewable', '10 years guaranteed']} highlightVault />
                <ComparisonRow label="Storage per lineage" values={['100 MB (~500 photos)', '5 GB (~25,000 photos)', '10 GB (~50,000 photos)']} highlightVault />
                <ComparisonRow label="Owned lineages" values={['3 lineages', '25 lineages', '100 lineages']} />
                <ComparisonRow label="Relatives capacity" values={['500 relatives', '10,000 relatives', '50,000 relatives']} />
                <ComparisonRow label="Collaborator invites" values={['5 collaborators', '50 collaborators', '250 collaborators']} />
                <ComparisonRow label="Pending proposal queue" values={['50 proposals', '300 proposals', '500 proposals']} />
                <ComparisonRow label="Dual-language scripts" values={['✓ Included', '✓ Included', '✓ Included']} />
                <ComparisonRow label="Cloudflare R2 & D1 Edge" values={['✓ Included', '✓ Included', '✓ Included']} />
                <ComparisonRow label="GEDCOM import / export" values={['✓ Included', '✓ Included', '✓ Included']} />
                <ComparisonRow label="High-res 4K vector export" values={['✓ Included', '✓ Included', '✓ Included']} />
                <ComparisonRow label="Bulk media archive (.zip)" values={['✕', '✓ Included', '✓ Included']} positive={[false, true, true]} />
                <ComparisonRow label="Revision log & rollback" values={['Lifetime full history', 'Lifetime full history', 'Lifetime full history']} />
              </tbody>
            </table>
          </div>
        </div>

        <FaqSection />
      </div>
    </div>
  );
}

function FeatureItem({
  label,
  supported,
  highlight = false,
}: {
  label: string;
  supported: boolean;
  highlight?: boolean;
}) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <span
        className={cn(
          'flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold',
          supported
            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
            : 'bg-ink/5 text-ink/30 dark:bg-zinc-800 dark:text-zinc-600',
        )}
      >
        {supported ? '✓' : '✕'}
      </span>
      <span className={cn('text-ink/75 dark:text-zinc-300', highlight && 'font-medium text-ink dark:text-zinc-100')}>
        {label}
      </span>
    </div>
  );
}

function ComparisonRow({
  label,
  values,
  positive,
  highlightVault = false,
}: {
  label: string;
  values: [string, string, string];
  positive?: [boolean, boolean, boolean];
  highlightVault?: boolean;
}) {
  return (
    <tr>
      <td className="py-3 text-xs sm:text-sm text-ink/70 dark:text-zinc-300">{label}</td>
      <td
        className={cn(
          'py-3 text-center text-xs sm:text-sm',
          positive && !positive[0] ? 'text-ink/40 dark:text-zinc-500' : 'text-ink dark:text-zinc-200',
        )}
      >
        {values[0]}
      </td>
      <td
        className={cn(
          'py-3 text-center text-xs sm:text-sm',
          positive && !positive[1] ? 'text-ink/40 dark:text-zinc-500' : 'text-ink dark:text-zinc-200',
        )}
      >
        {values[1]}
      </td>
      <td
        className={cn(
          'py-3 text-center text-xs sm:text-sm font-medium',
          highlightVault || (positive && positive[2])
            ? 'text-sepia dark:text-sepia-300 font-semibold'
            : 'text-ink dark:text-zinc-100',
        )}
      >
        {values[2]}
      </td>
    </tr>
  );
}

function FaqSection() {
  const faqs = [
    {
      q: 'What is the Decade Vault ($40 for 10 years)?',
      a: 'The Decade Vault is an archival pass designed for families who want guaranteed long-term preservation without worrying about annual renewals. You get 10 GB of high-speed R2 archival media storage (~50,000 ancestor photos), up to 100 lineages, 50,000 relatives per tree, 250 collaborators, all Pro features (including bulk photo archive .zip packaging), and 10 full years of guaranteed edge hosting for just $40 (equivalent to $4.00/year).',
    },
    {
      q: 'What is included in the Free plan?',
      a: 'The Free plan is completely free forever. You get 3 lineages, up to 500 relatives per tree, 100 MB of storage (~500 optimized WebP photos), 5 collaborators, full role-based permissions, GEDCOM file exchange, and 4K vector exports.',
    },
    {
      q: 'What do I get with Pro for $5/year?',
      a: 'Pro unlocks 5 GB of media storage (enough for ~25,000 photos), up to 25 lineages, 10,000 relatives per tree, 50 collaborators, 300 pending proposals, and bulk media photo archive (.zip) exports.',
    },
    {
      q: 'How does the storage quota work?',
      a: 'Photos uploaded to your tree are automatically cropped and compressed to WebP format to minimize storage while preserving portrait detail. Your quota is tracked in real time in Lineage Settings.',
    },
    {
      q: 'Can collaborators propose edits for free?',
      a: 'Yes! Anyone invited to your lineage can view the tree and propose corrections or additions without needing a paid plan. Pending proposals are capped at 50 on Free, 300 on Pro, and 500 on Decade Vault.',
    },
  ];

  return (
    <div className="mt-16 rounded-3xl border border-ink/10 bg-white p-8 dark:border-zinc-800 dark:bg-zinc-900/80">
      <h2 className="font-display text-2xl font-semibold text-ink dark:text-zinc-100">
        Frequently Asked Questions
      </h2>
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        {faqs.map((faq) => (
          <div key={faq.q} className="rounded-2xl border border-ink/5 bg-ink/[0.02] p-5 dark:border-zinc-800/80 dark:bg-zinc-800/40">
            <h3 className="font-semibold text-sm text-ink dark:text-zinc-100">{faq.q}</h3>
            <p className="mt-2 text-xs leading-relaxed text-ink/60 dark:text-zinc-400">{faq.a}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
