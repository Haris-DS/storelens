import { BRAND_LOGO_MAX_BYTES, type BrandLogoType } from '@storelens/shared';
import { env } from './env';

const TYPE_BY_EXT: Record<string, BrandLogoType> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
};

/** Pure: the logo key the worker writes for this audit (`audits/<id>/brand-logo-<token>.<ext>`). */
export function brandLogoKeyType(key: string, auditId: string): BrandLogoType | null {
  if (!/^[A-Za-z0-9_-]+$/.test(auditId)) return null;
  const m = new RegExp(
    `^audits/${auditId}/brand-logo-[A-Za-z0-9_-]+\\.(png|jpg|webp|gif|svg)$`,
  ).exec(key);
  return m?.[1] ? (TYPE_BY_EXT[m[1]] ?? null) : null;
}

/** Pure: do the bytes look like the image type they claim to be? (No broken image on a cover.) */
export function looksLikeImage(bytes: Uint8Array, type: BrandLogoType): boolean {
  const starts = (...sig: number[]) => sig.every((b, i) => bytes[i] === b);
  switch (type) {
    case 'image/png':
      return starts(0x89, 0x50, 0x4e, 0x47);
    case 'image/jpeg':
      return starts(0xff, 0xd8, 0xff);
    case 'image/gif':
      return starts(0x47, 0x49, 0x46, 0x38);
    case 'image/webp':
      return starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45;
    case 'image/svg+xml': {
      const head = new TextDecoder().decode(bytes.subarray(0, 512)).trimStart().toLowerCase();
      return head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'));
    }
  }
}

/**
 * The audit's stored logo as a data URI for a report cover, or null (name-only cover). Only
 * keys our worker writes for this audit are read, from our own storage; the bytes must be a
 * real image of the stored type and within the size limit. Inlining means the PDF render makes
 * no request for the logo, so a cover can never show a broken image.
 */
export async function loadBrandLogo(key: string | null, auditId: string): Promise<string | null> {
  if (!key) return null;
  const type = brandLogoKeyType(key, auditId);
  const base = env().STORAGE_PUBLIC_URL?.replace(/\/+$/, '');
  if (!type || !base) return null;
  try {
    const res = await fetch(`${base}/${key}`, {
      // Logo copies are immutable (unique key per upload).
      cache: 'force-cache',
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > BRAND_LOGO_MAX_BYTES) return null;
    if (!looksLikeImage(bytes, type)) return null;
    return `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
  } catch {
    return null;
  }
}
