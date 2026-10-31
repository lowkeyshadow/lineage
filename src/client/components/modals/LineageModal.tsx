import { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { Lineage, Visibility } from '../../lib/types';
import { Modal, ModalButton } from '../ui/Modal';
import { GoogleButton } from '../ui/GoogleButton';
import { inputClass } from './AddPersonModal';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['MB', 'GB'];
  let value = bytes / (1024 * 1024);
  let unitIndex = 0;
  if (value >= 1024) {
    value /= 1024;
    unitIndex = 1;
  }
  return `${value.toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 1)} ${units[unitIndex]}`;
}

interface LineageModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: {
    name: string;
    description: string;
    visibility: Visibility;
    primaryLanguage: string;
    secondaryLanguage: string;
  }) => Promise<void>;
  onUpdate?: (input: {
    name: string;
    description: string;
    visibility: Visibility;
    primaryLanguage: string;
    secondaryLanguage: string;
  }) => Promise<void>;
  lineageToEdit?: Lineage | null;
  signedIn: boolean;
  onSignIn?: () => void;
  onUpgradePlan?: () => void;
}

export function LineageModal({
  open,
  onClose,
  onCreate,
  onUpdate,
  lineageToEdit,
  signedIn,
  onSignIn,
  onUpgradePlan,
}: LineageModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [primaryLanguage, setPrimaryLanguage] = useState('Primary');
  const [secondaryLanguage, setSecondaryLanguage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isEditing = Boolean(lineageToEdit);

  useEffect(() => {
    if (!open) return;
    if (lineageToEdit) {
      setName(lineageToEdit.name);
      setDescription(lineageToEdit.description || '');
      setVisibility(lineageToEdit.visibility);
      setPrimaryLanguage(lineageToEdit.primaryLanguage || 'Primary');
      setSecondaryLanguage(lineageToEdit.secondaryLanguage || '');
    } else {
      setName('');
      setDescription('');
      setVisibility('private');
      setPrimaryLanguage('Primary');
      setSecondaryLanguage('');
    }
    setBusy(false);
    setError(null);
  }, [open, lineageToEdit]);

  const submit = async () => {
    if (!name.trim()) {
      setError('Give your lineage a name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (isEditing && onUpdate) {
        await onUpdate({
          name: name.trim(),
          description: description.trim(),
          visibility,
          primaryLanguage: primaryLanguage.trim() || 'Primary',
          secondaryLanguage: secondaryLanguage.trim(),
        });
      } else {
        await onCreate({
          name: name.trim(),
          description: description.trim(),
          visibility,
          primaryLanguage: primaryLanguage.trim() || 'Primary',
          secondaryLanguage: secondaryLanguage.trim(),
        });
      }
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to save lineage');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEditing ? 'Rename & edit lineage' : 'Start a new lineage'}
      description={
        isEditing
          ? 'Update the name, description, or visibility for this family tree.'
          : 'A shared family tree you can build with relatives and trusted researchers.'
      }
      size="md"
      footer={
        !signedIn && !isEditing ? (
          <ModalButton variant="secondary" onClick={onClose}>
            Cancel
          </ModalButton>
        ) : (
          <>
            <ModalButton variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </ModalButton>
            <ModalButton onClick={submit} disabled={busy}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {isEditing ? 'Save changes' : 'Create lineage'}
            </ModalButton>
          </>
        )
      }
    >
      {!signedIn && !isEditing ? (
        <div className="rounded-2xl border border-ink/10 bg-gradient-to-br from-white/90 to-parchment/60 px-6 py-8 text-center shadow-sm dark:border-zinc-700 dark:from-zinc-800/80 dark:to-zinc-900/60">
          <h3 className="font-display text-xl font-semibold text-ink dark:text-zinc-100">
            Sign in to create your lineage
          </h3>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-ink/60 dark:text-zinc-400">
            Sign in with your Google account to create, preserve, and
            collaborate on family trees.
          </p>
          <GoogleButton
            onClick={onSignIn ?? (() => { window.location.href = '/api/auth/google'; })}
            className="mt-6 w-full"
          />
        </div>
      ) : (
        <div className="space-y-4">
          <label className="block space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
              Lineage name
            </span>
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="e.g. The Bennett Family"
              className={inputClass}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
              Description
            </span>
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              rows={3}
              placeholder="Where the family is from, what you hope to document…"
              className={inputClass}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
              Visibility
            </span>
            <select
              value={visibility}
              onChange={(event) => setVisibility(event.target.value as Visibility)}
              className={inputClass}
            >
              <option value="private">Private — only invited members and admins</option>
              <option value="unlisted">Unlisted — anyone with the unguessable link</option>
              <option value="public">Public — open to everyone</option>
            </select>
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
                Primary language label
              </span>
              <input
                value={primaryLanguage}
                onChange={(event) => setPrimaryLanguage(event.target.value)}
                placeholder="e.g. English"
                className={inputClass}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
                Secondary language label
              </span>
              <input
                value={secondaryLanguage}
                onChange={(event) => setSecondaryLanguage(event.target.value)}
                placeholder="e.g. Hindi, Mandarin"
                className={inputClass}
              />
            </label>
           </div>

           {isEditing && lineageToEdit && (
             <StorageMeter
               usedBytes={lineageToEdit.storageUsedBytes}
               limitBytes={lineageToEdit.storageLimitBytes}
               onUpgradePlan={onUpgradePlan}
             />
           )}

           {error && (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
              {error}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}

function StorageMeter({
  usedBytes,
  limitBytes,
  onUpgradePlan,
}: {
  usedBytes: number;
  limitBytes: number;
  onUpgradePlan?: () => void;
}) {
  const usedMB = useMemo(() => formatBytes(usedBytes), [usedBytes]);
  const limitMB = useMemo(() => formatBytes(limitBytes), [limitBytes]);
  const percent = useMemo(
    () => (limitBytes > 0 ? Math.min((usedBytes / limitBytes) * 100, 100) : 0),
    [usedBytes, limitBytes],
  );

  let fillClass = 'bg-sepia';
  if (percent >= 95) fillClass = 'bg-rose-500';
  else if (percent >= 80) fillClass = 'bg-amber-500';

  const percentLabel = percent < 1 ? 0 : Math.round(percent);

  return (
    <div className="space-y-2">
      <p className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
        Storage used
      </p>
      <div className="flex items-center justify-between text-xs text-ink/70 dark:text-zinc-300">
        <span>
          {usedMB} of {limitMB} used ({percentLabel}%)
        </span>
        {onUpgradePlan && (
          <button
            type="button"
            onClick={onUpgradePlan}
            className="font-medium text-sepia hover:underline dark:text-sepia-200"
          >
            Upgrade plan →
          </button>
        )}
      </div>
      <div className="h-2 w-full overflow-hidden rounded-full bg-ink/10">
        <div
          className={`h-full transition-all ${fillClass}`}
          style={{ width: `${percent}%` }}
        />
      </div>
      <p className="text-[10px] text-ink/45 dark:text-zinc-500">
        Portraits are automatically optimized so 100 MB holds ~500 family photos.
      </p>
    </div>
  );
}
