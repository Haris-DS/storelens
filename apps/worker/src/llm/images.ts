import sharp from 'sharp';
import type { LlmImageRef } from '@storelens/checks';
import { VIEWPORTS, type PageCapture } from '@storelens/shared';
import type { CaptureArtifacts } from '../browser/capture.js';
import { artifactKey } from '../pipeline/steps/capture-all.js';
import type { LlmImage } from './provider.js';

/** Long edge kept under Anthropic's 1568px guidance; above-the-fold shots are ~1.5× smaller. */
const MAX_LONG_EDGE = 1568;
const ATF_MAX_WIDTH = 640;

/**
 * Build the image payload a check asked for from the capture artifacts. Above-the-fold shots
 * are cropped from the full-page PNG; full-page shots are downscaled to the long-edge limit.
 */
export async function prepareImages(
  refs: readonly LlmImageRef[],
  captures: readonly PageCapture[],
  artifacts: Map<string, CaptureArtifacts>,
): Promise<LlmImage[]> {
  const out: LlmImage[] = [];
  for (const ref of refs) {
    const art = artifacts.get(artifactKey(ref.pageType, ref.device));
    const capture = captures.find((c) => c.pageType === ref.pageType && c.device === ref.device);
    if (!art?.fullPagePng || !capture) continue;
    const vp = VIEWPORTS[ref.device];
    try {
      let img = sharp(art.fullPagePng, { limitInputPixels: 80_000_000 });
      const meta = await img.metadata();
      const w = meta.width ?? 0;
      const h = meta.height ?? 0;
      if (!w || !h) continue;
      if (ref.kind === 'aboveFold') {
        const height = Math.min(h, Math.round(vp.height * art.scale));
        img = img
          .extract({ left: 0, top: 0, width: w, height })
          .resize({ width: Math.min(w, ATF_MAX_WIDTH), withoutEnlargement: true });
      } else {
        img = img.resize({
          width: Math.min(w, MAX_LONG_EDGE),
          height: MAX_LONG_EDGE,
          fit: 'inside',
          withoutEnlargement: true,
        });
      }
      out.push({ data: await img.webp({ quality: 70 }).toBuffer(), mediaType: 'image/webp' });
    } catch {
      // skip unusable image
    }
  }
  return out;
}
