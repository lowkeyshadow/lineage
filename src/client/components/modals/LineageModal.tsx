import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { Visibility } from '../../lib/types';
import { Modal, ModalButton } from '../ui/Modal';
import { inputClass } from './AddPersonModal';

interface LineageModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (input: {
    name: string;
    description: string;
    visibility: Visibility;
  }) => Promise<void>;
  signedIn: boolean;
}

export function LineageModal({
  open,
  onClose,
  onCreate,
  signedIn,
}: LineageModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setDescription('');
    setVisibility('private');
    setBusy(false);
    setError(null);
  }, [open]);

  const submit = async () => {
    if (!name.trim()) {
      setError('Give your lineage a name.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onCreate({
        name: name.trim(),
        description: description.trim(),
        visibility,
      });
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to create lineage');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Start a new lineage"
      description="A shared family tree you can build with relatives and trusted researchers."
      size="md"
      footer={
        <>
          <ModalButton variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </ModalButton>
          <ModalButton onClick={submit} disabled={busy || !signedIn}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Create lineage
          </ModalButton>
        </>
      }
    >
      {!signedIn ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
          Sign in with Google to create and manage a lineage. You can still explore
          the demo tree without an account.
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
              <option value="private">Private — admins only</option>
              <option value="unlisted">Unlisted — anyone with the link</option>
              <option value="public">Public — discoverable</option>
            </select>
          </label>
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
