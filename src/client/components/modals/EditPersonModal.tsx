import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Loader2, Sparkles } from 'lucide-react';
import { api } from '../../lib/api';
import type { CroppedImage } from '../../lib/crop';
import type { Person, PersonDraft, User } from '../../lib/types';
import { cn, getPhotoUrl, initials, lifeSpan } from '../../lib/utils';
import { Modal, ModalButton } from '../ui/Modal';
import { TurnstileWidget } from '../ui/TurnstileWidget';
import { PhotoCropModal } from './PhotoCropModal';
import { inputClass } from './AddPersonModal';
import { checkImageNsfw, warmupNsfwModel } from '../../lib/nsfwCheck';
import { useLocale } from '../../hooks/useLocale';
import { getScriptNotice } from '../../lib/scriptCheck';

interface EditPersonModalProps {
  open: boolean;
  onClose: () => void;
  person: Person | null;
  lineageId: string | null;
  user: User | null;
  demoMode: boolean;
  turnstileSiteKey: string | null;
  onSubmit: (
    person: Person,
    draft: PersonDraft,
    turnstileToken?: string,
  ) => Promise<void>;
}

export function EditPersonModal({
  open,
  onClose,
  person,
  lineageId,
  user,
  demoMode,
  turnstileSiteKey,
  onSubmit,
}: EditPersonModalProps) {
  const [draft, setDraft] = useState<PersonDraft | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const { t, isHindi } = useLocale();

  const primaryNotice = getScriptNotice('primary', draft?.name, isHindi);
  const secondaryNotice = getScriptNotice('secondary', draft?.nameAlt, isHindi);

  // Warm up the NSFW model as soon as this modal opens.
  useEffect(() => {
    if (open) warmupNsfwModel();
  }, [open]);

  useEffect(() => {
    if (!open || !person) return;
    setDraft({
      name: person.name,
      nameAlt: person.nameAlt ?? '',
      maidenName: person.maidenName ?? '',
      maidenNameAlt: person.maidenNameAlt ?? '',
      gender: person.gender,
      birthDate: person.birthDate ?? '',
      deathDate: person.deathDate ?? '',
      birthPlace: person.birthPlace ?? '',
      deathPlace: person.deathPlace ?? '',
      bio: person.bio ?? '',
      photoKey: person.photoKey,
      positionX: person.positionX,
      positionY: person.positionY,
    });
    setPhotoPreview(getPhotoUrl(person.photoKey));
    setError(null);
    setSubmitting(false);
    setUploading(false);
    setScanning(false);
    setCropOpen(false);
    setCropSrc(null);
    setTurnstileToken(null);
  }, [open, person]);

  const setField = <K extends keyof PersonDraft>(key: K, value: PersonDraft[K]) =>
    setDraft((current) => (current ? { ...current, [key]: value } : current));

  const pickFile = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError('Please choose an image file.');
      return;
    }
    setError(null);
    const reader = new FileReader();
    reader.onload = () => {
      setCropSrc(String(reader.result));
      setCropOpen(true);
    };
    reader.readAsDataURL(file);
  };

  const handleCropSave = async (image: CroppedImage) => {
    setPhotoPreview(image.dataUrl);
    setField('photoKey', image.dataUrl);
    setError(null);
    try {
      const result = await checkImageNsfw(image.dataUrl);
      if (result.isNsfw) {
        setPhotoPreview(null);
        setField('photoKey', null);
        setError('This photo appears to contain explicit content and cannot be uploaded. Please choose a different portrait.');
        return;
      }
    } catch {
      // pass-through on error
    }
    if (demoMode || !lineageId || lineageId === 'demo') {
      return;
    }
    setUploading(true);
    try {
      const uploaded = await api.uploadMedia(image.blob, 'portrait.jpg', lineageId);
      if (uploaded?.key) {
        setField('photoKey', uploaded.key);
      }
    } catch (caught) {
      console.warn('Backend photo upload failed, using local dataUrl', caught);
      setField('photoKey', image.dataUrl);
    } finally {
      setUploading(false);
    }
  };

  const submit = async () => {
    if (!person || !draft) return;
    if (!draft.name.trim()) {
      setError('A name is required.');
      return;
    }
    if (turnstileSiteKey && !turnstileToken) {
      setError('Please complete the human verification challenge.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await onSubmit(
        person,
        {
          ...draft,
          name: draft.name.trim(),
          nameAlt: draft.nameAlt.trim(),
          maidenName: draft.maidenName.trim(),
          maidenNameAlt: draft.maidenNameAlt.trim(),
          birthDate: draft.birthDate.trim(),
          deathDate: draft.deathDate.trim(),
          birthPlace: draft.birthPlace.trim(),
          deathPlace: draft.deathPlace.trim(),
          bio: draft.bio.trim(),
        },
        turnstileToken ?? undefined,
      );
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to submit edits');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToken = useCallback((token: string | null) => {
    setTurnstileToken(token);
  }, []);

  if (!person || !draft) {
    return (
      <Modal open={false} onClose={onClose} title="Edit person">
        <div />
      </Modal>
    );
  }

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={`Edit ${person.name}`}
        description={lifeSpan(person)}
        size="lg"
        footer={
          <>
            <ModalButton variant="secondary" onClick={onClose} disabled={submitting}>
              Cancel
            </ModalButton>
            <ModalButton
              onClick={submit}
              disabled={
                submitting ||
                uploading ||
                scanning ||
                (Boolean(turnstileSiteKey) && !turnstileToken)
              }
            >
              {(submitting || uploading || scanning) && (
                <Loader2 className="h-4 w-4 animate-spin" />
              )}
              Submit proposal
            </ModalButton>
          </>
        }
      >
        <div className="grid gap-6 sm:grid-cols-[150px_1fr]">
          <div className="space-y-3">
            <div className="relative mx-auto aspect-[3/4] w-[136px] overflow-hidden rounded-2xl border border-ink/10 bg-gradient-to-br from-[#e7ddca] to-[#c4b395] dark:border-zinc-700 dark:from-zinc-800 dark:to-zinc-700">
              {photoPreview ? (
                <img
                  src={photoPreview}
                  alt={person.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center font-display text-3xl text-ink/35 dark:text-zinc-500">
                  {initials(person.name)}
                </div>
              )}
              {uploading || scanning ? (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-ink/40 text-parchment">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  {scanning && (
                    <span className="text-[10px] font-medium opacity-90">Checking…</span>
                  )}
                </div>
              ) : null}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/heic,image/heif,.jpg,.jpeg,.png,.webp,.gif,.heic,.heif"
              className="hidden"
              onClick={(e) => { (e.currentTarget as HTMLInputElement).value = ''; }}
              onChange={(event) => pickFile(event.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={scanning || uploading}
              className="w-full rounded-full border border-ink/15 bg-white px-3 py-2 text-xs font-medium text-ink transition hover:bg-white/70 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700 touch-manipulation"
            >
              {photoPreview ? 'Change photo' : 'Add photo'}
            </button>
          </div>

          <div className="space-y-3">
            <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
              <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                Your edits become a proposal. A lineage admin can approve or reject
                the change, keeping the shared record trustworthy.
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
                  {t('drawer.fullName')}
                </span>
                <input
                  value={draft.name}
                  onChange={(event) => setField('name', event.target.value)}
                  className={inputClass}
                />
                {primaryNotice.hasWarning && (
                  <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                    <span>ℹ</span>
                    <span>{primaryNotice.message}</span>
                  </p>
                )}
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
                  {t('drawer.maidenName')}
                </span>
                <input
                  value={draft.maidenName}
                  onChange={(event) => setField('maidenName', event.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
                  {t('drawer.nativeName')}
                </span>
                <input
                  value={draft.nameAlt}
                  onChange={(event) => setField('nameAlt', event.target.value)}
                  className={inputClass}
                />
                {secondaryNotice.hasWarning && (
                  <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                    <span>ℹ</span>
                    <span>{secondaryNotice.message}</span>
                  </p>
                )}
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
                  {t('drawer.nativeMaidenName')}
                </span>
                <input
                  value={draft.maidenNameAlt}
                  onChange={(event) => setField('maidenNameAlt', event.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
                  {t('drawer.gender')}
                </span>
                <select
                  value={draft.gender}
                  onChange={(event) =>
                    setField('gender', event.target.value as PersonDraft['gender'])
                  }
                  className={inputClass}
                >
                  <option value="unknown">{t('drawer.unknown')}</option>
                  <option value="female">{t('drawer.female')}</option>
                  <option value="male">{t('drawer.male')}</option>
                  <option value="other">{t('drawer.other')}</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
                  {t('drawer.birthDate')}
                </span>
                <input
                  value={draft.birthDate}
                  onChange={(event) => setField('birthDate', event.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
                  {t('drawer.deathDate')}
                </span>
                <input
                  value={draft.deathDate}
                  onChange={(event) => setField('deathDate', event.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
                  {t('drawer.birthPlace')}
                </span>
                <input
                  value={draft.birthPlace}
                  onChange={(event) => setField('birthPlace', event.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
                  {t('drawer.deathPlace')}
                </span>
                <input
                  value={draft.deathPlace}
                  onChange={(event) => setField('deathPlace', event.target.value)}
                  className={inputClass}
                />
              </label>
              <label className="block space-y-1 sm:col-span-2">
                <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
                  {t('drawer.bio')}
                </span>
                <textarea
                  value={draft.bio}
                  onChange={(event) => setField('bio', event.target.value)}
                  rows={4}
                  className={cn(inputClass, 'resize-none')}
                />
              </label>
            </div>

            <TurnstileWidget siteKey={turnstileSiteKey} onToken={handleToken} />

            {error && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-300">
                {error}
              </p>
            )}
          </div>
        </div>
      </Modal>

      <PhotoCropModal
        open={cropOpen}
        imageSrc={cropSrc}
        onClose={() => setCropOpen(false)}
        onSave={handleCropSave}
      />
    </>
  );
}
