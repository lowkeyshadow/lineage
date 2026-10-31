import { useEffect, useState } from 'react';
import { ArrowLeft, Check, HelpCircle, TreePine } from 'lucide-react';
import { cn } from '../../lib/utils';
import { api, ApiError } from '../../lib/api';
import type { PlanLimits, PlanTier, User } from '../../lib/types';
import { GoogleIcon } from '../ui/GoogleButton';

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

interface PricingPageProps {
  currentPlan?: PlanTier;
  user?: User | null;
  onPlanChange?: () => void;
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
  const [annual, setAnnual] = useState(false);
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
    if (!user) {
      onSignIn?.();
      return;
    }
    setLoading(tier);
    setMessage(null);
    try {
      await api.updatePlan(tier);
      setMessage({ type: 'success', text: `Plan successfully updated to ${tier.toUpperCase()}.` });
      onPlanChange?.();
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

  const annualSavings = 18;

  return (
    <div className="min-h-[100dvh] bg-parchment text-ink dark:bg-[#090909] dark:text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-ink/10 bg-parchment/90 backdrop-blur-md dark:border-zinc-800 dark:bg-[#090909]/90">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-4">
            {onGoBack && (
              <button
                type="button"
                onClick={onGoBack}
                className="inline-flex items-center gap-1.5 rounded-full border border-ink/15 bg-white/80 px-3.5 py-1.5 text-xs font-medium text-ink transition hover:bg-white dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </button>
            )}
            <div className="flex items-center gap-2">
              <TreePine className="h-5 w-5 text-sepia" />
              <span className="font-display font-semibold tracking-tight text-ink dark:text-zinc-100">
                Lineage
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {user ? (
              <div className="flex items-center gap-2 rounded-full border border-ink/10 bg-white/60 px-3 py-1 text-xs dark:border-zinc-800 dark:bg-zinc-800/60">
                <span className="font-medium">{user.name}</span>
                {user.plan && user.plan !== 'free' && (
                  <span className="rounded-full bg-sepia/20 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-sepia">
                    {user.plan}
                  </span>
                )}
              </div>
            ) : (
              onSignIn && (
                <button
                  type="button"
                  onClick={onSignIn}
                  className="inline-flex items-center gap-2 rounded-full border border-ink/15 bg-white px-3.5 py-1.5 text-xs font-medium text-ink shadow-sm transition hover:bg-ink/5 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
                >
                  <GoogleIcon className="h-3.5 w-3.5" />
                  Sign in
                </button>
              )
            )}
          </div>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-6 py-12">
        <div className="text-center">
          <h1 className="font-display text-4xl font-semibold tracking-tight text-ink dark:text-zinc-100 sm:text-5xl">
            Preserving family history, together.
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-ink/60 dark:text-zinc-400">
            Choose a plan that fits your family tree. Every plan includes our
            collaborative canvas, dual-language support, and proposal-based
            fact-checking.
          </p>
        </div>

        <div className="mt-12 flex items-center justify-center gap-4">
          <span
            className={cn('text-sm font-medium', annual ? 'text-ink/40' : 'text-ink')}
          >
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
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            Save {annualSavings}%
          </span>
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

        <div className="mt-12 grid gap-8 lg:grid-cols-3">
          {TIER_ORDER.map((tier) => {
            const plan = displayedPlans[tier];
            const isPopular = plan.badge === 'Most Popular';
            const isActive = currentPlan === tier;
            const price = annual ? plan.priceYearly : plan.priceMonthly;
            const pricePeriod = annual ? 'annually' : 'per month';

            return (
              <div
                key={tier}
                className={cn(
                  'relative flex flex-col rounded-3xl border bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/80',
                  isPopular
                    ? 'border-sepia/30 ring-2 ring-sepia/20 dark:border-sepia/40 dark:ring-sepia/30'
                    : 'border-ink/10 dark:border-zinc-800',
                  tier === 'patron' && !isPopular
                    ? 'border-amber-200 dark:border-amber-900/60'
                    : '',
                )}
              >
                {isPopular && (
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2 rounded-full bg-sepia px-4 py-1 text-xs font-semibold text-parchment">
                    Most Popular
                  </div>
                )}

                <div className="flex items-start justify-between">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">{PLAN_ICONS[tier]}</span>
                      <h2 className="font-display text-xl font-semibold text-ink dark:text-zinc-100">
                        {plan.name}
                      </h2>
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
                  </div>
                </div>

                <div className="mt-6">
                  {price === 0 ? (
                    <div className="flex items-baseline gap-1">
                      <span className="font-display text-4xl font-semibold text-ink dark:text-zinc-100">
                        Free
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-baseline gap-2">
                      <span className="font-display text-4xl font-semibold text-ink dark:text-zinc-100">
                        ${price}
                      </span>
                      <span className="text-sm text-ink/50 dark:text-zinc-400">
                        {pricePeriod}
                      </span>
                    </div>
                  )}
                </div>

                <p className="mt-3 text-sm text-ink/60 dark:text-zinc-400">
                  {plan.tagline}
                </p>

                <div className="mt-6 space-y-3">
                  <FeatureItem label={`${plan.maxLineages} lineages`} supported={true} />
                  <FeatureItem label={`${formatStorage(plan.storageLimitBytes)} storage`} supported={true} />
                  <FeatureItem label={`${plan.maxPersonsPerLineage.toLocaleString()} relatives`} supported={true} />
                  <FeatureItem label={`${plan.maxCollaboratorsPerLineage} collaborators`} supported={true} />
                  <FeatureItem label="GEDCOM export" supported={plan.gedcomExport} />
                  <FeatureItem label="High-res export (4K/8K)" supported={plan.highResExport} />
                  <FeatureItem label="Priority support" supported={plan.prioritySupport} />
                </div>

                <div className="mt-auto pt-6">
                  {isActive ? (
                    <button
                      type="button"
                      disabled
                      className="w-full rounded-full border border-ink/15 bg-ink/5 py-2.5 text-sm font-medium text-ink dark:border-zinc-700 dark:bg-zinc-800"
                    >
                      Current plan
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleUpgrade(tier)}
                      disabled={loading === tier}
                      className={cn(
                        'w-full rounded-full py-2.5 text-sm font-medium transition',
                        isPopular
                          ? 'bg-sepia text-parchment shadow-lg shadow-sepia/20 hover:bg-sepia/90 dark:bg-sepia dark:shadow-black/40'
                          : 'border border-ink/15 bg-white text-ink hover:bg-ink/5 dark:border-zinc-700 dark:bg-zinc-800 dark:hover:bg-zinc-700',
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

        <div className="mt-16 rounded-3xl border border-ink/10 bg-white p-8 dark:border-zinc-800 dark:bg-zinc-900/80">
          <h2 className="font-display text-2xl font-semibold text-ink dark:text-zinc-100">
            Plan comparison
          </h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-ink/10 dark:border-zinc-800">
                  <th className="text-left font-medium text-ink/50 dark:text-zinc-400">
                    Feature
                  </th>
                  <th className="text-center font-medium text-ink/50 dark:text-zinc-400">
                    Free
                  </th>
                  <th className="text-center font-medium text-ink/50 dark:text-zinc-400">
                    Pro
                  </th>
                  <th className="text-center font-medium text-ink/50 dark:text-zinc-400">
                    Patron
                  </th>
                </tr>
              </thead>
              <tbody>
                <ComparisonRow label="Owned lineages" values={['3', '15', '100']} />
                <ComparisonRow
                  label="Storage per lineage"
                  values={[
                    formatStorage(104857600),
                    formatStorage(2147483648),
                    formatStorage(10737418240),
                  ]}
                />
                <ComparisonRow
                  label="Relatives per lineage"
                  values={['500', '5,000', '50,000']}
                />
                <ComparisonRow
                  label="Collaborators per lineage"
                  values={['5', '25', '250']}
                />
                <ComparisonRow
                  label="Pending proposals per lineage"
                  values={['20', '100', '500']}
                />
                <ComparisonRow
                  label="GEDCOM export"
                  values={['✕', '✓', '✓']}
                  positive={[false, true, true]}
                />
                <ComparisonRow
                  label="High-res export (4K/8K)"
                  values={['✕', '4K', '8K']}
                  positive={[false, true, true]}
                />
                <ComparisonRow
                  label="Audit log & revisions"
                  values={['30 days', 'Full', 'Lifetime']}
                  positive={[false, true, true]}
                />
                <ComparisonRow
                  label="Priority support"
                  values={['✕', '✓', '✓']}
                  positive={[false, true, true]}
                />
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
}: {
  label: string;
  supported: boolean;
}) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <span
        className={cn(
          'flex h-5 w-5 items-center justify-center rounded-full text-xs',
          supported
            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300'
            : 'bg-ink/5 text-ink/30 dark:bg-zinc-800 dark:text-zinc-600',
        )}
      >
        {supported ? '✓' : '✕'}
      </span>
      <span className="text-ink/70 dark:text-zinc-300">{label}</span>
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
      <td className="py-3 text-xs text-ink/50 dark:text-zinc-400">{label}</td>
      {values.map((value, index) => (
        <td
          key={index}
          className={cn(
            'py-3 text-center text-xs',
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

function FaqSection() {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const faqs = [
    {
      question: 'Can I cancel at any time?',
      answer:
        'Yes. You can downgrade to the free plan at any time. Your lineages will be capped to free plan limits on the next billing cycle.',
    },
    {
      question: 'What happens to my data if I downgrade?',
      answer:
        'Your existing data is preserved, but new uploads, relatives, and lineages are restricted to your new plan limits.',
    },
    {
      question: 'Do storage limits reset if I upgrade?',
      answer:
        'No — storage usage carries forward. Upgrading simply raises your storage ceiling so you have more room immediately.',
    },
    {
      question: 'Is my family data private?',
      answer:
        'Yes. Only you and collaborators you invite can view private lineages. Public and unlisted lineages are viewable via their direct link only.',
    },
    {
      question: 'How do contributors submit changes?',
      answer:
        'Anyone with the link can propose additions or edits. Owners and admins review and approve proposals on the canvas.',
    },
  ];

  return (
    <div className="mt-12">
      <h2 className="font-display text-2xl font-semibold text-ink dark:text-zinc-100">
        Frequently asked questions
      </h2>
      <div className="mt-6 space-y-2">
        {faqs.map((faq, index) => {
          const isOpen = openIndex === index;
          return (
            <div
              key={index}
              className="rounded-xl border border-ink/10 bg-white dark:border-zinc-800 dark:bg-zinc-900/80"
            >
              <button
                type="button"
                onClick={() => setOpenIndex(isOpen ? null : index)}
                className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left"
              >
                <span className="text-sm font-medium text-ink dark:text-zinc-100">
                  {faq.question}
                </span>
                <HelpCircle
                  className={cn(
                    'h-4 w-4 text-ink/40 transition-transform dark:text-zinc-500',
                    isOpen && 'rotate-180',
                  )}
                />
              </button>
              {isOpen && (
                <div className="px-5 pb-3">
                  <p className="text-sm text-ink/60 dark:text-zinc-400">
                    {faq.answer}
                  </p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
