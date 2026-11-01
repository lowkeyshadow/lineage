/**
 * Client-side NSFW pre-screen for portrait uploads.
 *
 * Uses nsfwjs (MobileNet V2 fine-tuned on NSFW data) running entirely in the
 * browser via TensorFlow.js. The model is lazy-loaded on first call and then
 * cached for the lifetime of the page — so normal page load is unaffected.
 *
 * Design invariants:
 *  - Never blocks a legitimate family photo. Threshold is intentionally
 *    generous (0.65) to avoid false-positives on swimwear, medical photos,
 *    breastfeeding, etc.
 *  - If the model fails to load (offline, CDN blocked, WASM unsupported) the
 *    check silently passes so users are never stuck.
 *  - Only `Porn` and `Hentai` categories trigger a block. `Sexy` (e.g.
 *    low-cut clothing) is intentionally excluded from blocking.
 */

import type { NSFWJS, PredictionType } from 'nsfwjs';

const NSFW_THRESHOLD = 0.65; // 65% confidence required to block
const BLOCKED_CATEGORIES: PredictionType['className'][] = ['Porn', 'Hentai'];

// Singleton promise so the model is only fetched once per page session.
let modelPromise: Promise<NSFWJS | null> | null = null;

/**
 * Lazily and dynamically loads the nsfwjs model in a separate chunk.
 * Returns null if loading fails so callers can opt to pass-through.
 */
async function getModel(): Promise<NSFWJS | null> {
  if (!modelPromise) {
    modelPromise = (async () => {
      try {
        const { load } = await import('nsfwjs');
        return await load('MobileNetV2');
      } catch (err: unknown) {
        console.warn('[nsfwCheck] Model failed to load, skipping check:', err);
        return null;
      }
    })();
  }
  return await modelPromise;
}

/**
 * Checks whether a data URL contains explicit NSFW content.
 *
 * @param dataUrl  A `data:image/...;base64,...` string (e.g. from FileReader or canvas).
 * @returns        `{ isNsfw: true, category, score }` if blocked, or
 *                 `{ isNsfw: false }` if clean / check skipped.
 */
export async function checkImageNsfw(dataUrl: string): Promise<
  | { isNsfw: false }
  | { isNsfw: true; category: string; score: number }
> {
  const model = await getModel();
  if (!model) {
    // Graceful degradation — model unavailable, let the upload proceed.
    return { isNsfw: false };
  }

  // Create an off-screen HTMLImageElement for classification.
  const img = new Image();
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('Image decode failed'));
    img.src = dataUrl;
  });

  // Downscale to 224x224 off-screen canvas for blazing-fast MobileNetV2 classification.
  // This eliminates main-thread CPU freezes when analyzing multi-megapixel camera photos.
  const canvas = document.createElement('canvas');
  canvas.width = 224;
  canvas.height = 224;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { isNsfw: false };
  ctx.drawImage(img, 0, 0, 224, 224);

  let predictions: PredictionType[];
  try {
    // Race with a 1.5s timeout so users are never stuck or frozen under heavy load
    predictions = await Promise.race([
      model.classify(canvas),
      new Promise<PredictionType[]>((_, reject) =>
        setTimeout(() => reject(new Error('NSFW timeout')), 1500),
      ),
    ]);
  } catch (err) {
    console.warn('[nsfwCheck] Classification skipped or timed out:', err);
    return { isNsfw: false };
  }

  for (const pred of predictions) {
    if (
      BLOCKED_CATEGORIES.includes(pred.className) &&
      pred.probability >= NSFW_THRESHOLD
    ) {
      return {
        isNsfw: true,
        category: pred.className,
        score: Math.round(pred.probability * 100),
      };
    }
  }

  return { isNsfw: false };
}

/**
 * Warms up the NSFW model in the background.
 * Call this early (e.g. when a modal first mounts) so the model is ready
 * by the time the user picks an image. Errors are silently ignored.
 */
export function warmupNsfwModel(): void {
  const schedule =
    typeof window !== 'undefined' && 'requestIdleCallback' in window
      ? (window as any).requestIdleCallback
      : (cb: () => void) => setTimeout(cb, 1200);

  schedule(() => {
    getModel().catch(() => {/* silent */});
  });
}
