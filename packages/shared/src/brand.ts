import { z } from 'zod';

/**
 * Store branding for report covers, read from the store's own metadata at audit time.
 *
 * The name comes from what the store declares about itself (`og:site_name`, its JSON-LD
 * Organization, `application-name`), never from a guess; the page title is not used because it
 * usually carries a tagline. The logo is the store's declared logo (JSON-LD) or its header logo
 * image. When neither is found the report uses the store's domain and no logo.
 */
export const BRAND_NAME_SOURCES = ['site_name', 'organization', 'application_name'] as const;
export type BrandNameSource = (typeof BRAND_NAME_SOURCES)[number];

/**
 * Logo formats a report cover may embed. The worker stores an SVG logo as a PNG drawn from it
 * (storage refuses SVG files); `image/svg+xml` stays here so a store's SVG logo is accepted.
 */
export const BRAND_LOGO_TYPES = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/svg+xml': 'svg',
} as const;
export type BrandLogoType = keyof typeof BRAND_LOGO_TYPES;

/** Largest logo file the worker stores (a cover logo is small; anything bigger is skipped). */
export const BRAND_LOGO_MAX_BYTES = 1_000_000;

/** `Audit.brand`: what the audit read about the store's brand. */
export const StoreBrandSchema = z.object({
  name: z.string().min(1).max(80).nullable(),
  nameSource: z.enum(BRAND_NAME_SOURCES).nullable(),
  /** Where the store declared its logo (kept for review; the report uses the stored copy). */
  logoSourceUrl: z.string().max(2048).nullable(),
  /** Our stored copy of the logo, or null when there was none or it could not be fetched. */
  logo: z
    .object({
      key: z.string().max(300),
      contentType: z.enum(Object.keys(BRAND_LOGO_TYPES) as [BrandLogoType, ...BrandLogoType[]]),
      bytes: z.number().int().min(1).max(BRAND_LOGO_MAX_BYTES),
    })
    .nullable(),
  capturedAt: z.iso.datetime({ offset: true }),
});
export type StoreBrand = z.infer<typeof StoreBrandSchema>;

export interface BrandCandidates {
  name: string | null;
  nameSource: BrandNameSource | null;
  /** Absolute http(s) URL of the declared or header logo. */
  logoUrl: string | null;
}

/** The parts of a captured page the brand is read from (a DomSnapshot fits). */
export interface BrandSource {
  url: string;
  meta: Record<string, string>;
  jsonLd: unknown[];
  html: string;
}

const ORGANIZATION_TYPES = new Set([
  'organization',
  'corporation',
  'onlinestore',
  'onlinebusiness',
  'store',
  'localbusiness',
]);

function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const name = value.replace(/\s+/g, ' ').trim();
  if (name.length === 0 || name.length > 80) return null;
  // A URL or an e-mail address is not a display name.
  if (/^https?:\/\//i.test(name) || /\S+@\S+\.\S+/.test(name)) return null;
  return name;
}

function absoluteUrl(value: unknown, base: string): string | null {
  if (typeof value !== 'string') return null;
  const raw = value.trim();
  if (!raw || raw.startsWith('data:') || raw.length > 2048) return null;
  try {
    const url = new URL(raw.startsWith('//') ? `https:${raw}` : raw, base);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    return url.toString();
  } catch {
    return null;
  }
}

function typesOf(node: Record<string, unknown>): string[] {
  const t = node['@type'];
  const list = Array.isArray(t) ? t : [t];
  return list.filter((x): x is string => typeof x === 'string').map((x) => x.toLowerCase());
}

/** Every JSON-LD object, flattening arrays and `@graph`. */
function jsonLdNodes(blocks: unknown[]): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  const visit = (value: unknown, depth: number) => {
    if (depth > 4 || out.length > 200) return;
    if (Array.isArray(value)) value.forEach((v) => visit(v, depth + 1));
    else if (value && typeof value === 'object') {
      const node = value as Record<string, unknown>;
      out.push(node);
      if (Array.isArray(node['@graph'])) visit(node['@graph'], depth + 1);
    }
  };
  visit(blocks, 0);
  return out;
}

function logoOf(node: Record<string, unknown>): unknown {
  const logo = node.logo;
  if (typeof logo === 'string') return logo;
  if (logo && typeof logo === 'object') {
    const l = logo as Record<string, unknown>;
    return l.url ?? l.contentUrl ?? null;
  }
  return null;
}

const attr = (tag: string, name: string): string | null => {
  const m = new RegExp(`\\s${name}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag);
  return m ? (m[2] ?? m[3] ?? null) : null;
};

/** Largest candidate of a srcset ("a.png 1x, b.png 2x" or "a.png 100w, b.png 400w"). */
function largestFromSrcset(srcset: string): string | null {
  let best: { url: string; size: number } | null = null;
  for (const part of srcset.split(',')) {
    const [url, descriptor = '1x'] = part.trim().split(/\s+/);
    if (!url) continue;
    const size = Number.parseFloat(descriptor) || 1;
    if (!best || size > best.size) best = { url, size };
  }
  return best?.url ?? null;
}

/** The header logo image: the first `<img>` whose class, id or alt names a logo. */
function headerLogo(html: string, base: string): string | null {
  const head = html.slice(0, 400_000);
  for (const m of head.matchAll(/<img\b[^>]*>/gi)) {
    const tag = m[0];
    const marker = [attr(tag, 'class'), attr(tag, 'id'), attr(tag, 'alt')].join(' ');
    if (!/logo/i.test(marker)) continue;
    const srcset = attr(tag, 'srcset');
    const src = (srcset ? largestFromSrcset(srcset) : null) ?? attr(tag, 'src');
    const url = absoluteUrl(src?.replace(/&amp;/g, '&'), base);
    if (url) return url;
  }
  return null;
}

/**
 * Pure: the store's display name and logo URL from one captured page. Name: `og:site_name`,
 * then a JSON-LD Organization (or store) name, then `application-name`. Logo: the JSON-LD
 * logo, then the header logo image.
 */
export function brandFromPage(page: BrandSource): BrandCandidates {
  const nodes = jsonLdNodes(page.jsonLd);
  const orgs = nodes.filter((n) => typesOf(n).some((t) => ORGANIZATION_TYPES.has(t)));
  const meta = (key: string) => page.meta[key] ?? page.meta[key.toLowerCase()];

  let name: string | null = null;
  let nameSource: BrandNameSource | null = null;
  const siteName = cleanName(meta('og:site_name'));
  const orgName = orgs.map((o) => cleanName(o.name)).find((n) => n !== null) ?? null;
  const appName = cleanName(meta('application-name'));
  if (siteName) [name, nameSource] = [siteName, 'site_name'];
  else if (orgName) [name, nameSource] = [orgName, 'organization'];
  else if (appName) [name, nameSource] = [appName, 'application_name'];

  const declared = orgs.map((o) => absoluteUrl(logoOf(o), page.url)).find((u) => u !== null);
  const logoUrl = declared ?? headerLogo(page.html, page.url);
  return { name, nameSource, logoUrl };
}

/** Pure: the content type of a logo response, when it is a format a cover may embed. */
export function brandLogoType(contentType: string | null): BrandLogoType | null {
  const type = (contentType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
  return type in BRAND_LOGO_TYPES ? (type as BrandLogoType) : null;
}

export type StoreNameSource = 'override' | BrandNameSource | 'domain';

/**
 * Pure: the store name a report shows: an admin's explicit override, else the name the store
 * declares in its metadata, else its domain. The worker (file names) and the web (covers) both
 * use this, so a document and its file always name the same store.
 */
export function resolveStoreName(input: {
  override: string | null | undefined;
  brand: Pick<StoreBrand, 'name' | 'nameSource'> | null;
  domain: string;
}): { name: string; source: StoreNameSource } {
  const override = cleanName(input.override);
  if (override) return { name: override, source: 'override' };
  if (input.brand?.name && input.brand.nameSource)
    return { name: input.brand.name, source: input.brand.nameSource };
  return { name: input.domain, source: 'domain' };
}

/** Reads `Audit.brand`; anything malformed reads as "no brand recorded". */
export function readStoreBrand(value: unknown): StoreBrand | null {
  const parsed = StoreBrandSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
