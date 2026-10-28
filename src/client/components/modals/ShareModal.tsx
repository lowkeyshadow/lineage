import { useEffect, useState } from 'react';
import { Check, Copy, Globe2, Link2, Lock, Users } from 'lucide-react';
import type { Lineage, Visibility } from '../../lib/types';
import { cn, getPhotoUrl } from '../../lib/utils';
import { Modal, ModalButton } from '../ui/Modal';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  lineage: Lineage | null;
  canEdit: boolean;
  onVisibilityChange: (visibility: Visibility) => Promise<void>;
}

const VISIBILITY_OPTIONS: Array<{
  value: Visibility;
  label: string;
  description: string;
  icon: typeof Globe2;
}> = [
  {
    value: 'public',
    label: 'Public',
    description: 'Anyone with the link can view this tree.',
    icon: Globe2,
  },
  {
    value: 'unlisted',
    label: 'Unlisted',
    description: 'Only people with the link can find it.',
    icon: Link2,
  },
  {
    value: 'private',
    label: 'Private',
    description: 'Only lineage admins can view this tree.',
    icon: Lock,
  },
];

export function ShareModal({
  open,
  onClose,
  lineage,
  canEdit,
  onVisibilityChange,
}: ShareModalProps) {
  const [copied, setCopied] = useState(false);
  const [updating, setUpdating] = useState<Visibility | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCopied(false);
      setError(null);
      setUpdating(null);
    }
  }, [open]);

  if (!lineage) {
    return null;
  }

  const publicUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?lineage=${lineage.slug || lineage.id}`
      : '';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Copy failed. Select the link and copy it manually.');
    }
  };

  const changeVisibility = async (visibility: Visibility) => {
    if (!canEdit || visibility === lineage.visibility) return;
    setUpdating(visibility);
    setError(null);
    try {
      await onVisibilityChange(visibility);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Unable to update visibility',
      );
    } finally {
      setUpdating(null);
    }
  };

  const cover = getPhotoUrl(lineage.coverImageKey);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Share this lineage"
      description="Invite relatives to explore, contribute corrections, and preserve the story together."
      size="md"
      footer={
        <ModalButton variant="secondary" onClick={onClose}>
          Done
        </ModalButton>
      }
    >
      <div className="space-y-5">
        <div className="overflow-hidden rounded-2xl border border-ink/10 bg-white shadow-sm dark:border-zinc-700 dark:bg-zinc-900">
          <div className="relative h-28 bg-gradient-to-br from-[#e7ddca] via-[#d9cbb4] to-[#c4b395] dark:from-zinc-800 dark:via-zinc-800 dark:to-zinc-700">
            {cover && (
              <img
                src={cover}
                alt=""
                className="h-full w-full object-cover opacity-80"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-ink/45 to-transparent" />
            <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-3">
              <div>
                <p className="text-[10px] uppercase tracking-[0.24em] text-parchment/80">
                  Lineage
                </p>
                <h3 className="font-display text-lg font-semibold text-white">
                  {lineage.name}
                </h3>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-1 text-[10px] font-medium text-white backdrop-blur">
                {lineage.visibility === 'private' ? (
                  <Lock className="h-3 w-3" />
                ) : lineage.visibility === 'unlisted' ? (
                  <Link2 className="h-3 w-3" />
                ) : (
                  <Users className="h-3 w-3" />
                )}
                {lineage.visibility}
              </span>
            </div>
          </div>
          <div className="space-y-1 px-4 py-3">
            <p className="line-clamp-2 text-sm text-ink/70 dark:text-zinc-300">
              {lineage.description ||
                'A collaborative family tree, preserved one story at a time.'}
            </p>
            <p className="truncate text-xs text-sepia">{publicUrl}</p>
          </div>
        </div>

        <div className="flex gap-2">
          <input
            readOnly
            value={publicUrl}
            onFocus={(event) => event.currentTarget.select()}
            className="min-w-0 flex-1 rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm text-ink/70 outline-none focus:border-sepia dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
          />
          <button
            type="button"
            onClick={copy}
            className="inline-flex items-center gap-2 rounded-xl bg-ink px-4 py-2 text-sm font-medium text-parchment transition hover:bg-ink/90 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200"
          >
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        <div className="space-y-2">
          <p className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
            Who can view this tree
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            {VISIBILITY_OPTIONS.map((option) => {
              const Icon = option.icon;
              const active = lineage.visibility === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  disabled={!canEdit || updating !== null}
                  onClick={() => changeVisibility(option.value)}
                  className={cn(
                    'flex flex-col gap-1 rounded-xl border p-3 text-left transition',
                    active
                      ? 'border-sepia bg-white shadow-sm dark:bg-zinc-800'
                      : 'border-ink/10 bg-white/50 hover:border-sepia/40 dark:border-zinc-700 dark:bg-zinc-800/40 dark:hover:border-sepia/50',
                    !canEdit && 'cursor-not-allowed opacity-60',
                  )}
                >
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-ink dark:text-zinc-100">
                    <Icon className="h-3.5 w-3.5" />
                    {option.label}
                    {updating === option.value && (
                      <span className="text-[9px] font-normal text-ink/40 dark:text-zinc-500">…</span>
                    )}
                  </span>
                  <span className="text-[10px] leading-4 text-ink/50 dark:text-zinc-400">
                    {option.description}
                  </span>
                </button>
              );
            })}
          </div>
          {!canEdit && (
            <p className="text-[11px] text-ink/45 dark:text-zinc-500">
              Only lineage admins with edit permission can change visibility.
            </p>
          )}
        </div>

        {error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
