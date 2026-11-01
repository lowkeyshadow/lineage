import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Camera, Loader2, Sparkles } from 'lucide-react';
import { api } from '../../lib/api';
import type { CroppedImage } from '../../lib/crop';
import type { Person, PersonDraft, RelationKind, User } from '../../lib/types';
import { cn, initials } from '../../lib/utils';
import { Modal, ModalButton } from '../ui/Modal';
import { TurnstileWidget } from '../ui/TurnstileWidget';
import { PhotoCropModal } from './PhotoCropModal';
import { checkImageNsfw, warmupNsfwModel } from '../../lib/nsfwCheck';
import { useLocale } from '../../hooks/useLocale';
import { getScriptNotice } from '../../lib/scriptCheck';

interface AddPersonModalProps {
  open: boolean;
  onClose: () => void;
  anchor: Person | null;
  initialRelation: RelationKind;
  initialGender?: 'male' | 'female';
  lineageId: string | null;
  canEditDirect: boolean;
  user: User | null;
  turnstileSiteKey: string | null;
  onSubmit: (input: {
    draft: PersonDraft;
    relation: RelationKind;
    anchorPersonId: string | null;
    turnstileToken?: string;
  }) => Promise<void>;
}

const RELATIONS: Array<{ value: RelationKind; label: string }> = [
  { value: 'parent', label: 'Parent of this person' },
  { value: 'child', label: 'Child of this person' },
  { value: 'spouse', label: 'Spouse / partner' },
  { value: 'sibling', label: 'Sibling' },
];

const emptyDraft: PersonDraft = {
  name: '',
  nameAlt: '',
  maidenName: '',
  maidenNameAlt: '',
  gender: 'unknown',
  birthDate: '',
  deathDate: '',
  birthPlace: '',
  deathPlace: '',
  bio: '',
  photoKey: null,
};

export function AddPersonModal({
  open,
  onClose,
  anchor,
  initialRelation,
  initialGender,
  lineageId,
  canEditDirect,
  user,
  turnstileSiteKey,
  onSubmit,
}: AddPersonModalProps) {
  const [draft, setDraft] = useState<PersonDraft>(emptyDraft);
  const [relation, setRelation] = useState<RelationKind>(initialRelation);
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

  const primaryNotice = getScriptNotice('primary', draft.name, isHindi);
  const secondaryNotice = getScriptNotice('secondary', draft.nameAlt, isHindi);

  // Warm up the NSFW model as soon as this modal opens so it's ready when
  // the user picks a photo (model loads in background, ~2–4 s on first use).
  useEffect(() => {
    if (open) warmupNsfwModel();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setDraft({
      ...emptyDraft,
      gender: initialGender ?? 'unknown',
    });
    setRelation(initialRelation);
    setPhotoPreview(null);
    setError(null);
    setSubmitting(false);
    setUploading(false);
    setScanning(false);
    setCropOpen(false);
    setCropSrc(null);
    setTurnstileToken(null);
  }, [open, initialRelation, initialGender, anchor?.id]);

  const setField = <K extends keyof PersonDraft>(key: K, value: PersonDraft[K]) =>
    setDraft((current) => ({ ...current, [key]: value }));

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
    reader.onerror = () => setError('Unable to read that image.');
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
    if (!lineageId || lineageId === 'demo') return;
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
      await onSubmit({
        draft: {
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
        relation,
        anchorPersonId: anchor?.id ?? null,
        turnstileToken: turnstileToken ?? undefined,
      });
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to add this person');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToken = useCallback((token: string | null) => {
    setTurnstileToken(token);
  }, []);

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={canEditDirect ? 'Add a person' : 'Propose a new person'}
        description={
          anchor
            ? `Connected to ${anchor.name} as ${
                RELATIONS.find((item) => item.value === relation)?.label.toLowerCase() ??
                'relative'
              }.`
            : 'Start this lineage with its first person.'
        }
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
              {canEditDirect ? 'Add person' : 'Submit proposal'}
            </ModalButton>
          </>
        }
      >
        <div className="grid gap-6 sm:grid-cols-[150px_1fr]">
          <div className="space-y-3">
            <div className="relative mx-auto aspect-[3/4] w-[136px] overflow-hidden rounded-2xl border border-ink/10 bg-gradient-to-br from-[#e7ddca] to-[#c4b395] shadow-inner dark:border-zinc-700 dark:from-zinc-800 dark:to-zinc-700">
              {photoPreview ? (
                <img
                  src={photoPreview}
                  alt="Portrait preview"
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center font-display text-3xl text-ink/35 dark:text-zinc-500">
                  {draft.name ? initials(draft.name) : <Camera className="h-7 w-7" />}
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
              {photoPreview ? 'Change photo' : 'Upload photo'}
            </button>
            <p className="text-center text-[10px] leading-4 text-ink/45 dark:text-zinc-500">
              3:4 portrait crop
            </p>
          </div>

          <div className="space-y-3">
            {!canEditDirect && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  You are proposing this addition. A lineage admin will review it
                  before it appears in the tree.
                </span>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t('drawer.fullName')} className="sm:col-span-2">
                <input
                  value={draft.name}
                  onChange={(event) => setField('name', event.target.value)}
                  placeholder="e.g. Margaret Clarke"
                  autoFocus
                  className={inputClass}
                />
                {primaryNotice.hasWarning && (
                  <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                    <span>ℹ</span>
                    <span>{primaryNotice.message}</span>
                  </p>
                )}
              </Field>
              <Field label={t('drawer.maidenName')}>
                <input
                  value={draft.maidenName}
                  onChange={(event) => setField('maidenName', event.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label={t('drawer.nativeName')} className="sm:col-span-2">
                <input
                  value={draft.nameAlt}
                  onChange={(event) => setField('nameAlt', event.target.value)}
                  placeholder="Name in Hindi / native script"
                  className={inputClass}
                />
                {secondaryNotice.hasWarning && (
                  <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-400">
                    <span>ℹ</span>
                    <span>{secondaryNotice.message}</span>
                  </p>
                )}
              </Field>
              <Field label={t('drawer.nativeMaidenName')}>
                <input
                  value={draft.maidenNameAlt}
                  onChange={(event) => setField('maidenNameAlt', event.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label={t('drawer.gender')}>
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
              </Field>
              <Field label={t('drawer.birthDate')}>
                <input
                  value={draft.birthDate}
                  onChange={(event) => setField('birthDate', event.target.value)}
                  placeholder="1958 or 1958-04-12"
                  className={inputClass}
                />
              </Field>
              <Field label={t('drawer.deathDate')}>
                <input
                  value={draft.deathDate}
                  onChange={(event) => setField('deathDate', event.target.value)}
                  placeholder="Optional"
                  className={inputClass}
                />
              </Field>
              <Field label={t('drawer.birthPlace')}>
                <input
                  value={draft.birthPlace}
                  onChange={(event) => setField('birthPlace', event.target.value)}
                  className={inputClass}
                />
              </Field>
              <Field label={t('drawer.deathPlace')}>
                <input
                  value={draft.deathPlace}
                  onChange={(event) => setField('deathPlace', event.target.value)}
                  className={inputClass}
                />
              </Field>
              {anchor && (
                <Field label="Relationship" className="sm:col-span-2">
                  <select
                    value={relation}
                    onChange={(event) =>
                      setRelation(event.target.value as RelationKind)
                    }
                    className={inputClass}
                  >
                    {RELATIONS.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label} — {anchor.name}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <Field label={t('drawer.bio')} className="sm:col-span-2">
                <textarea
                  value={draft.bio}
                  onChange={(event) => setField('bio', event.target.value)}
                  rows={3}
                  placeholder="A short life story, occupation, or note…"
                  className={cn(inputClass, 'resize-none')}
                />
              </Field>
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

const inputClass =
  'w-full rounded-xl border border-ink/15 bg-white px-3 py-2 text-sm text-ink outline-none transition placeholder:text-ink/30 focus:border-sepia focus:ring-2 focus:ring-sepia/20 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-sepia';

function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('block space-y-1', className)}>
      <span className="text-[11px] font-medium uppercase tracking-wide text-ink/50 dark:text-zinc-400">
        {label}
      </span>
      {children}
    </label>
  );
}

export { inputClass };
