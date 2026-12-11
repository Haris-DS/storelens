import type { Logger } from 'pino';
import {
  BRAND_LOGO_MAX_BYTES,
  BRAND_LOGO_TYPES,
  brandFromPage,
  brandLogoType,
  type PageCapture,
  type StoreBrand,
} from '@storelens/shared';
import { auditAssetKey, type Storage } from '../../services/storage';

/** Fetches an image through the audit browser; null when it is unavailable or too large. */
export type ImageFetcher = (
  url: string,
  maxBytes: number,
) => Promise<{ contentType: string | null; bytes: Buffer } | null>;

/** The page the brand is read from: the home page (desktop first), else the first capture. */
export function brandPage(captures: PageCapture[]): PageCapture | null {
  return (
    captures.find((c) => c.pageType === 'home' && c.device === 'desktop') ??
    captures.find((c) => c.pageType === 'home') ??
    captures[0] ??
    null
  );
}

/**
 * Reads the store's declared name and logo from a captured page and keeps a copy of the logo in
 * our storage (report covers embed the copy, never the store's URL). Never fails the audit:
 * anything missing or unusable leaves that part null, and the report falls back to the domain
 * and no logo.
 */
export async function captureBrand(input: {
  auditId: string;
  captures: PageCapture[];
  fetchImage: ImageFetcher;
  storage: Storage;
  log: Logger;
  now?: () => Date;
}): Promise<StoreBrand | null> {
  const page = brandPage(input.captures);
  if (!page) return null;
  const found = brandFromPage({
    url: page.dom.url,
    meta: page.dom.meta,
    jsonLd: page.dom.jsonLd,
    html: page.dom.html,
  });

  let logo: StoreBrand['logo'] = null;
  if (found.logoUrl) {
    try {
      const image = await input.fetchImage(found.logoUrl, BRAND_LOGO_MAX_BYTES);
      const type = image ? brandLogoType(image.contentType) : null;
      if (image && type && image.bytes.byteLength <= BRAND_LOGO_MAX_BYTES) {
        const stored = await input.storage.put(
          auditAssetKey(input.auditId, BRAND_LOGO_TYPES[type], 'brand-logo'),
          image.bytes,
          type,
        );
        logo = { key: stored.key, contentType: type, bytes: image.bytes.byteLength };
      } else {
        input.log.info({ logoUrl: found.logoUrl }, 'brand logo unusable; covers use the name');
      }
    } catch (error) {
      input.log.info({ err: error, logoUrl: found.logoUrl }, 'brand logo fetch failed');
    }
  }

  if (!found.name && !found.logoUrl) return null;
  return {
    name: found.name,
    nameSource: found.nameSource,
    logoSourceUrl: found.logoUrl,
    logo,
    capturedAt: (input.now?.() ?? new Date()).toISOString(),
  };
}
