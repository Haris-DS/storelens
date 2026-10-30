import sharp from 'sharp';
import type { EvaluatedFinding } from '@storelens/checks';
import type { Box, Device, Evidence, PageType } from '@storelens/shared';
import type { Logger } from 'pino';
import type { CaptureArtifacts } from '../../browser/capture.js';
import { artifactKey } from './capture-all.js';
import { auditAssetKey, type Storage } from '../../services/storage.js';

const MAX_CROP_W = 1200;
const MAX_CROP_H = 900;
const MAX_CROPS_PER_FINDING = 3;

export interface RenderEvidenceInput {
  auditId: string;
  findings: EvaluatedFinding[];
  artifacts: Map<string, CaptureArtifacts>;
  storage: Storage;
  log: Logger;
  /** Stop rendering crops after this time (ms since epoch) to protect the audit deadline. */
  deadline?: number;
}

/**
 * Crop the referenced region out of the full-page screenshot, draw a highlight around the
 * element, upload it, and attach the URL to the evidence. Pure image work; never throws.
 */
export async function renderEvidenceCrops(input: RenderEvidenceInput): Promise<number> {
  let rendered = 0;
  for (const finding of input.findings) {
    if (finding.status === 'pass' && finding.evidence.length > 1) {
      // Keep passes cheap: one illustrative crop is enough.
      finding.evidence = [finding.evidence[0] as Evidence];
    }
    let count = 0;
    for (const ev of finding.evidence) {
      if (count >= MAX_CROPS_PER_FINDING) break;
      if (input.deadline && Date.now() > input.deadline) return rendered;
      if (!ev.crop || ev.screenshotUrl || !ev.device) continue;
      const art = input.artifacts.get(artifactKey(ev.pageType, ev.device));
      if (!art?.fullPagePng) continue;
      try {
        const buffer = await cropWithHighlight(
          art.fullPagePng,
          ev.crop,
          art.scale,
          ev.kind === 'element',
        );
        if (!buffer) continue;
        const stored = await input.storage.put(
          auditAssetKey(input.auditId, 'webp', `ev-${finding.check.id.replace('.', '-')}`),
          buffer,
          'image/webp',
        );
        ev.screenshotUrl = stored.url;
        rendered += 1;
        count += 1;
      } catch (error) {
        input.log.debug({ err: error, checkId: finding.check.id }, 'evidence crop failed');
      }
    }
  }
  return rendered;
}

/**
 * Crop `box` (CSS px, document coordinates) from a device-scaled PNG. For element evidence the
 * crop is the padded element box (padding was added by PageView.evidenceFor) and we draw the
 * highlight around the inner element; for region evidence we just crop.
 */
export async function cropWithHighlight(
  png: Buffer,
  box: Box,
  scale: number,
  highlight: boolean,
): Promise<Buffer | null> {
  const image = sharp(png, { limitInputPixels: 80_000_000 });
  const meta = await image.metadata();
  const W = meta.width ?? 0;
  const H = meta.height ?? 0;
  if (!W || !H) return null;

  // Scale CSS px → image px and clamp to the image.
  let left = Math.max(0, Math.round(box.x * scale));
  let top = Math.max(0, Math.round(box.y * scale));
  let width = Math.round(box.w * scale);
  let height = Math.round(box.h * scale);
  if (left >= W || top >= H) return null;
  width = Math.min(width, W - left);
  height = Math.min(height, H - top);
  if (width < 4 || height < 4) return null;

  // Very large regions: shrink to a sensible crop around the top-left of the box.
  const maxW = MAX_CROP_W * scale;
  const maxH = MAX_CROP_H * scale;
  if (width > maxW) width = Math.round(maxW);
  if (height > maxH) height = Math.round(maxH);
  left = Math.min(left, W - width);
  top = Math.min(top, H - height);

  // Pass 1: extract and downscale 2x shots to CSS px so crops are reasonably sized.
  let pipeline = image.extract({ left, top, width, height });
  if (scale > 1)
    pipeline = pipeline.resize({ width: Math.round(width / scale), withoutEnlargement: true });
  const base = await pipeline.png().toBuffer();

  if (!highlight) return sharp(base).webp({ quality: 82 }).toBuffer();

  // Pass 2: draw the highlight at final dimensions (sharp composites after resize, so the
  // overlay must match the output size). The element sits inside the 24 CSS px padding that
  // PageView.evidenceFor added around it.
  const outMeta = await sharp(base).metadata();
  const ow = outMeta.width ?? Math.round(width / scale);
  const oh = outMeta.height ?? Math.round(height / scale);
  const pad = 24;
  const rx = Math.min(pad, Math.max(0, ow / 2 - 2));
  const ry = Math.min(pad, Math.max(0, oh / 2 - 2));
  const rw = Math.max(2, ow - 2 * rx);
  const rh = Math.max(2, oh - 2 * ry);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${ow}" height="${oh}"><rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" fill="none" stroke="#ef4444" stroke-width="2" rx="4"/></svg>`;
  return sharp(base)
    .composite([{ input: Buffer.from(svg), top: 0, left: 0 }])
    .webp({ quality: 82 })
    .toBuffer();
}

export type { Device, PageType };
