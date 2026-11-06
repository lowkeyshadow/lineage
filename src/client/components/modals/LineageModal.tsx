import { useEffect, useMemo, useRef, useState } from 'react';
import { Image as ImageIcon, Loader2, Trash2, Upload } from 'lucide-react';
import type { Lineage, Visibility } from '../../lib/types';
import { api } from '../../lib/api';
import { checkImageNsfw } from '../../lib/nsfwCheck';
import { cn, getPhotoUrl } from '../../lib/utils';
import type { CroppedImage } from '../../lib/crop';
import { Modal, ModalButton } from '../ui/Modal';
import { GoogleButton } from '../ui/GoogleButton';
import { PhotoCropModal } from './PhotoCropModal';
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
    coverImageKey?: string | null;
  }) => Promise<void>;
  onUpdate?: (input: {
    name: string;
    description: string;
    visibility: Visibility;
    primaryLanguage: string;
    secondaryLanguage: string;
    coverImageKey?: string | null;
  }) => Promise<void>;
  lineageToEdit?: Lineage | null;
  signedIn: boolean;
  isOwner?: boolean;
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
  isOwner = false,
  onSignIn,
  onUpgradePlan,
}: LineageModalProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [primaryLanguage, setPrimaryLanguage] = useState('Primary');
  const [secondaryLanguage, setSecondaryLanguage] = useState('');
  const [coverImageKey, setCoverImageKey] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isEditing = Boolean(lineageToEdit);
  const isOwnerAllowed = !isEditing || Boolean(isOwner);

  useEffect(() => {
    if (!open) return;
    if (lineageToEdit) {
      setName(lineageToEdit.name);
      setDescription(lineageToEdit.description || '');
      setVisibility(lineageToEdit.visibility);
      setPrimaryLanguage(lineageToEdit.primaryLanguage || 'Primary');
      setSecondaryLanguage(lineageToEdit.secondaryLanguage || '');
      setCoverImageKey(lineageToEdit.coverImageKey ?? null);
    } else {
      setName('');
      setDescription('');
      setVisibility('private');
      setPrimaryLanguage('Primary');
      setSecondaryLanguage('');
      setCoverImageKey(null);
    }
    setCropOpen(false);
    setCropSrc(null);
    setUploadingImage(false);
    setBusy(false);
    setError(null);
  }, [open, lineageToEdit]);

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file (JPEG, PNG, WebP).');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      setCropSrc(String(reader.result));
      setCropOpen(true);
    };
    reader.onerror = () => setError('Unable to read selected image.');
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  const handleCropSave = async (cropped: CroppedImage) => {
    setCoverImageKey(cropped.dataUrl);
    setCropOpen(false);
    setCropSrc(null);
    setUploadingImage(true);
    setError(null);
    try {
      const nsfw = await checkImageNsfw(cropped.dataUrl);
      if (nsfw.isNsfw) {
        setCoverImageKey(lineageToEdit?.coverImageKey ?? null);
        setError('Image could not be uploaded. Please choose a different photo.');
        return;
      }
      const uploaded = await api.uploadMedia(
        cropped.blob,
        'lineage-cover.jpg',
        lineageToEdit?.id,
      );
      setCoverImageKey(uploaded.key);
    } catch (caught) {
      console.warn('Backend media upload error, using local dataUrl', caught);
      // Keep cropped.dataUrl as fallback
    } finally {
      setUploadingImage(false);
    }
  };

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
          visibility: isOwnerAllowed ? visibility : (lineageToEdit?.visibility ?? 'private'),
          primaryLanguage: primaryLanguage.trim() || 'Primary',
          secondaryLanguage: secondaryLanguage.trim(),
          coverImageKey: isOwnerAllowed ? coverImageKey : (lineageToEdit?.coverImageKey ?? null),
        });
      } else {
        await onCreate({
          name: name.trim(),
          description: description.trim(),
          visibility,
          primaryLanguage: primaryLanguage.trim() || 'Primary',
          secondaryLanguage: secondaryLanguage.trim(),
          coverImageKey,
        });
      }
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to save lineage');
    } finally {
      setBusy(false);
    }
  };

  const coverUrl = getPhotoUrl(coverImageKey);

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

          {/* Lineage Cover & Social Preview Image */}
          <div className="space-y-1.5">
            <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
              Lineage preview &amp; cover photo
            </span>
            <div className="flex items-center gap-3 rounded-2xl border border-ink/10 bg-white/70 p-3 shadow-sm dark:border-zinc-800 dark:bg-zinc-800/50">
              <div className="relative h-16 w-24 shrink-0 overflow-hidden rounded-xl border border-ink/10 bg-gradient-to-br from-[#e7ddca] via-[#d9cbb4] to-[#c4b395] dark:border-zinc-700 dark:from-zinc-800 dark:to-zinc-900">
                {coverUrl ? (
                  <img
                    src={coverUrl}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-ink/30 dark:text-zinc-600">
                    <ImageIcon className="h-5 w-5" />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-xs font-semibold text-ink dark:text-zinc-100">
                  {coverUrl ? 'Custom preview photo' : 'No photo uploaded'}
                </p>
                <p className="line-clamp-1 text-[11px] text-ink/50 dark:text-zinc-400">
                  Shown on home dashboard and when sharing on WhatsApp or Twitter.
                </p>
                <div className="flex items-center gap-2 pt-0.5">
                  {isOwnerAllowed ? (
                    <>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadingImage}
                        className="inline-flex items-center gap-1 rounded-lg border border-ink/15 bg-white px-2.5 py-1 text-[11px] font-medium text-ink transition hover:bg-ink/5 active:scale-[0.98] disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700 touch-manipulation"
                      >
                        {uploadingImage ? (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <Upload className="h-3 w-3" />
                        )}
                        {coverUrl ? 'Change photo' : 'Upload photo'}
                      </button>
                      {coverUrl && (
                        <button
                          type="button"
                          onClick={() => setCoverImageKey(null)}
                          disabled={uploadingImage}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-rose-600 transition hover:bg-rose-50 active:scale-[0.98] disabled:opacity-50 dark:text-rose-400 dark:hover:bg-rose-950/40 touch-manipulation"
                        >
                          <Trash2 className="h-3 w-3" />
                          Remove
                        </button>
                      )}
                    </>
                  ) : (
                    <p className="text-[11px] text-ink/45 dark:text-zinc-500">
                      Only the lineage creator/owner can change the lineage photo.
                    </p>
                  )}
                </div>
              </div>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif"
              className="hidden"
              onClick={(e) => { (e.currentTarget as HTMLInputElement).value = ''; }}
              onChange={handleFileSelect}
            />
          </div>

          <label className="block space-y-1">
            <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
              Visibility
            </span>
            <select
              value={visibility}
              disabled={!isOwnerAllowed}
              onChange={(event) => setVisibility(event.target.value as Visibility)}
              className={cn(inputClass, !isOwnerAllowed && 'cursor-not-allowed opacity-60')}
            >
              <option value="private">Private — only invited members and admins</option>
              <option value="unlisted">Unlisted — anyone with the unguessable link</option>
              <option value="public">Public — open to everyone</option>
            </select>
            {!isOwnerAllowed && (
              <p className="text-[11px] text-ink/45 dark:text-zinc-500">
                Only the lineage creator/owner can change visibility.
              </p>
            )}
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

      {cropOpen && (
        <PhotoCropModal
          open={cropOpen}
          imageSrc={cropSrc}
          onClose={() => {
            setCropOpen(false);
            setCropSrc(null);
          }}
          onSave={handleCropSave}
          aspect={1200 / 630}
          outputWidth={1200}
          outputHeight={630}
          quality={0.80}
          mimeType="image/jpeg"
          title="Crop lineage cover image"
          description="Frame a landscape cover image. This will appear as the lineage profile preview on dashboard and when sharing."
        />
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
