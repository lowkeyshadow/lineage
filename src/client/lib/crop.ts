import type { Area } from 'react-easy-crop';

export interface CroppedImage {
  blob: Blob;
  dataUrl: string;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (src.startsWith('http')) image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Unable to load image'));
    image.src = src;
  });
}

export async function cropImage(
  src: string,
  area?: Area | null,
  outputWidth = 1200,
  outputHeight = 1600,
): Promise<CroppedImage> {
  const image = await loadImage(src);

  const canvas = document.createElement('canvas');
  canvas.width = outputWidth;
  canvas.height = outputHeight;

  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not supported');

  let sx = area?.x ?? 0;
  let sy = area?.y ?? 0;
  let sWidth = area?.width ?? 0;
  let sHeight = area?.height ?? 0;

  if (!sWidth || !sHeight) {
    // Default to center 3:4 aspect crop if user didn't move the cropper
    const imgAspect = image.naturalWidth / image.naturalHeight;
    const targetAspect = 3 / 4;
    if (imgAspect > targetAspect) {
      sHeight = image.naturalHeight;
      sWidth = sHeight * targetAspect;
      sx = (image.naturalWidth - sWidth) / 2;
      sy = 0;
    } else {
      sWidth = image.naturalWidth;
      sHeight = sWidth / targetAspect;
      sx = 0;
      sy = (image.naturalHeight - sHeight) / 2;
    }
  }

  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    image,
    sx,
    sy,
    sWidth,
    sHeight,
    0,
    0,
    outputWidth,
    outputHeight,
  );

  const dataUrl = canvas.toDataURL('image/webp', 0.85);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) resolve(result);
        else reject(new Error('Unable to crop image'));
      },
      'image/webp',
      0.85,
    );
  });

  return { blob, dataUrl };
}
