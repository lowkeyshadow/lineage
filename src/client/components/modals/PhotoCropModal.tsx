import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import type { Area } from 'react-easy-crop';
import { Loader2 } from 'lucide-react';
import { cropImage, type CroppedImage } from '../../lib/crop';
import { Modal, ModalButton } from '../ui/Modal';

const Cropper = lazy(() => import('react-easy-crop'));

interface PhotoCropModalProps {
  open: boolean;
  imageSrc: string | null;
  onClose: () => void;
  onSave: (image: CroppedImage) => void;
  aspect?: number;
  title?: string;
  description?: string;
  outputWidth?: number;
  outputHeight?: number;
  mimeType?: 'image/webp' | 'image/jpeg';
  quality?: number;
}

export function PhotoCropModal({
  open,
  imageSrc,
  onClose,
  onSave,
  aspect = 3 / 4,
  title = 'Crop portrait',
  description = 'Frame a crisp 3:4 portrait. This is how the person appears in the tree.',
  outputWidth = 600,
  outputHeight = 800,
  mimeType = 'image/jpeg',
  quality = 0.82,
}: PhotoCropModalProps) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [area, setArea] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Keep a ref so apply() always reads the latest area even if re-render
  // hasn't flushed yet (race between zoom slider change and onCropComplete).
  const areaRef = useRef<Area | null>(null);

  useEffect(() => {
    if (!open) return;
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setArea(null);
    areaRef.current = null;
    setBusy(false);
    setError(null);
  }, [open, imageSrc]);

  const handleCropComplete = (_: Area, pixels: Area) => {
    areaRef.current = pixels;
    setArea(pixels);
  };

  const apply = async () => {
    if (!imageSrc) return;
    // Use the ref value first (most up-to-date), fall back to state.
    const cropArea = areaRef.current ?? area;
    setBusy(true);
    setError(null);
    try {
      const cropped = await cropImage(imageSrc, cropArea ?? undefined, outputWidth, outputHeight, mimeType, quality);
      onSave(cropped);
      onClose();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Unable to crop photo');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      size="md"
      footer={
        <>
          <ModalButton variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </ModalButton>
          <ModalButton onClick={apply} disabled={busy || !imageSrc}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Use photo
          </ModalButton>
        </>
      }
    >
      <div className="space-y-4">
        <div className="relative h-[46vh] min-h-[320px] overflow-hidden rounded-2xl bg-ink dark:bg-zinc-950">
          {imageSrc ? (
            <Suspense
              fallback={
                <div className="flex h-full items-center justify-center text-parchment/60">
                  <Loader2 className="h-6 w-6 animate-spin" />
                </div>
              }
            >
              <Cropper
                image={imageSrc}
                crop={crop}
                zoom={zoom}
                aspect={aspect}
                cropShape="rect"
                showGrid
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onCropAreaChange={handleCropComplete}
                onCropComplete={handleCropComplete}
              />
            </Suspense>
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-parchment/60">
              No image selected
            </div>
          )}
        </div>

        <label className="flex items-center gap-3 text-xs font-medium text-ink/60 dark:text-zinc-400">
          Zoom
          <input
            type="range"
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
            className="h-1.5 flex-1 cursor-pointer accent-ink"
          />
        </label>

        {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
      </div>
    </Modal>
  );
}
