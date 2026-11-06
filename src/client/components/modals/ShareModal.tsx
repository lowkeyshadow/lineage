import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Globe2,
  Link2,
  Lock,
  Loader2,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import type { Lineage, Visibility } from '../../lib/types';
import { api } from '../../lib/api';
import { checkImageNsfw } from '../../lib/nsfwCheck';
import { cn, getPhotoUrl } from '../../lib/utils';
import type { CroppedImage } from '../../lib/crop';
import { Modal, ModalButton } from '../ui/Modal';
import { PhotoCropModal } from './PhotoCropModal';

interface ShareModalProps {
  open: boolean;
  onClose: () => void;
  lineage: Lineage | null;
  canEdit: boolean;
  isOwner?: boolean;
  onVisibilityChange: (visibility: Visibility) => Promise<void>;
  onCoverImageChange?: (coverImageKey: string | null) => Promise<void>;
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
  isOwner = false,
  onVisibilityChange,
  onCoverImageChange,
}: ShareModalProps) {
  const [copied, setCopied] = useState(false);
  const [updating, setUpdating] = useState<Visibility | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [localCoverPreview, setLocalCoverPreview] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const canModifySettings = Boolean(isOwner);

  useEffect(() => {
    if (open) {
      setCopied(false);
      setError(null);
      setUpdating(null);
      setCropOpen(false);
      setCropSrc(null);
      setLocalCoverPreview(null);
    }
  }, [open]);

  if (!lineage) {
    return null;
  }

  const publicUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/l/${lineage.id}`
      : '';

  const cover = localCoverPreview ?? getPhotoUrl(lineage.coverImageKey);
  const hasCover = Boolean(cover);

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
    if (!canModifySettings || visibility === lineage.visibility) return;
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
    setLocalCoverPreview(cropped.dataUrl);
    setCropOpen(false);
    setCropSrc(null);
    setUploadingCover(true);
    setError(null);
    try {
      const nsfw = await checkImageNsfw(cropped.dataUrl);
      if (nsfw.isNsfw) {
        setLocalCoverPreview(null);
        setError('Image could not be uploaded. Please choose a different photo.');
        return;
      }
      const uploaded = await api.uploadMedia(
        cropped.blob,
        'share-cover.jpg',
        lineage.id,
      );
      await onCoverImageChange?.(uploaded.key);
    } catch (caught) {
      setLocalCoverPreview(null);
      setError(
        caught instanceof Error ? caught.message : 'Unable to upload cover image',
      );
    } finally {
      setUploadingCover(false);
    }
  };

  const handleRemoveCover = async () => {
    setError(null);
    setLocalCoverPreview(null);
    setUploadingCover(true);
    try {
      await onCoverImageChange?.(null);
    } catch (caught) {
      setError(
        caught instanceof Error ? caught.message : 'Unable to remove cover image',
      );
    } finally {
      setUploadingCover(false);
    }
  };

  const triggerFileInput = () => {
    fileInputRef.current?.click();
  };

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
            <div className="absolute inset-0 bg-gradient-to-t from-ink/50 via-transparent to-black/20" />

            {/* Quick action pill on the card itself */}
            {canModifySettings && (
              <button
                type="button"
                onClick={triggerFileInput}
                disabled={uploadingCover}
                className="absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1.5 rounded-full bg-black/45 hover:bg-black/65 active:scale-[0.98] px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur border border-white/20 transition disabled:opacity-50 touch-manipulation"
                title={hasCover ? 'Change share preview image' : 'Upload share preview image'}
              >
                {uploadingCover ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Upload className="h-3 w-3" />
                )}
                {hasCover ? 'Change' : 'Upload image'}
              </button>
            )}

            <div className="absolute bottom-3 left-4 right-4 flex items-end justify-between gap-3">
              <div>
                <p className="text-[10px] uppercase tracking-[0.24em] text-parchment/80">
                  Lineage
                </p>
                <h3 className="font-display text-lg font-semibold text-white">
                  {lineage.name}
                </h3>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2.5 py-1 text-[10px] font-medium text-white backdrop-blur">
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

        {canModifySettings && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-ink/10 bg-white/70 p-3.5 shadow-sm dark:border-zinc-800 dark:bg-zinc-800/40">
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-ink dark:text-zinc-100">
                Social preview &amp; cover image
              </p>
              <p className="text-[11px] text-ink/60 dark:text-zinc-400">
                Shown when sharing this lineage on WhatsApp, Telegram, Twitter, and messages.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={triggerFileInput}
                disabled={uploadingCover}
                className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-3 py-1.5 text-xs font-medium text-parchment shadow-sm transition hover:bg-ink/90 active:scale-[0.98] disabled:opacity-50 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-200 touch-manipulation"
              >
                {uploadingCover ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Upload className="h-3.5 w-3.5" />
                )}
                {hasCover ? 'Change image' : 'Upload image'}
              </button>
              {hasCover && (
                <button
                  type="button"
                  onClick={handleRemoveCover}
                  disabled={uploadingCover}
                  title="Remove preview image"
                  className="inline-flex items-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 transition hover:bg-rose-100 active:scale-[0.98] disabled:opacity-50 dark:border-rose-900/50 dark:bg-rose-950/40 dark:text-rose-300 dark:hover:bg-rose-900/60 touch-manipulation"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              )}
            </div>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif"
          className="hidden"
          onClick={(e) => { (e.currentTarget as HTMLInputElement).value = ''; }}
          onChange={handleFileSelect}
        />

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
                  disabled={!canModifySettings || updating !== null}
                  onClick={() => changeVisibility(option.value)}
                  className={cn(
                    'flex flex-col gap-1 rounded-xl border p-3 text-left transition',
                    active
                      ? 'border-sepia bg-white shadow-sm dark:bg-zinc-800'
                      : 'border-ink/10 bg-white/50 hover:border-sepia/40 dark:border-zinc-700 dark:bg-zinc-800/40 dark:hover:border-sepia/50',
                    !canModifySettings && 'cursor-not-allowed opacity-60',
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
          {!canModifySettings && (
            <p className="text-[11px] text-ink/45 dark:text-zinc-500">
              Only the lineage creator/owner can change the share link type or visibility.
            </p>
          )}
        </div>

        {error && (
          <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </p>
        )}
      </div>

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
          title="Crop share preview image"
          description="Frame a landscape cover image. This is shown when sharing this lineage on WhatsApp, Twitter, and messages."
        />
      )}
    </Modal>
  );
}
