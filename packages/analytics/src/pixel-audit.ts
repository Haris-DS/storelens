import { PIXELS, type PixelCategory, type PixelSpec } from '@storelens/shared';
import { shopifyWebPixels, type CapturedPage } from './site-signals';

export type PixelStatus = 'firing' | 'installed' | 'missing';

export interface PixelRow {
  key: string;
  name: string;
  category: PixelCategory;
  purpose: string;
  status: PixelStatus;
  /** Account / container IDs seen (beacons or page source). */
  ids: string[];
  /** Page types where we saw it fire. */
  firedOn: string[];
  /** How it is installed, when we can tell. */
  via: 'theme' | 'shopify_app' | 'unknown' | null;
  /** Plain-language note for the merchant. */
  note: string;
}

export interface PixelAudit {
  rows: PixelRow[];
  firingCount: number;
  installedCount: number;
  /** Pixels running through Shopify Customer Events (apps + custom pixels). */
  webPixels: { app: number; custom: number };
  /** Notable problems (duplicates, installed-but-silent, missing essentials). */
  issues: string[];
  /** False when no capture recorded network traffic (older audits): firing is unknown. */
  networkObserved: boolean;
}

/** Tags most stores should have; shown as "missing" when absent. */
const ESSENTIAL = new Set(['ga4', 'meta', 'google_ads', 'tiktok', 'clarity', 'klaviyo']);

const CATEGORY_ORDER: Record<PixelCategory, number> = {
  analytics: 0,
  ads: 1,
  behaviour: 2,
  testing: 3,
  email_sms: 4,
};
const STATUS_ORDER: Record<PixelStatus, number> = { firing: 0, installed: 1, missing: 2 };

function idsInHtml(spec: PixelSpec, html: string): string[] {
  if (!spec.idInHtml) return [];
  return [...new Set(html.match(spec.idInHtml) ?? [])].slice(0, 5);
}

/**
 * Per-pixel status from the captured pages: FIRING when we saw its tracking requests while
 * loading the store (strongest evidence; includes Shopify's sandboxed web pixels), INSTALLED
 * when the tag is in the page but sent nothing during our visit (often waits for cookie consent
 * or a later event), MISSING for essentials we found no trace of.
 */
export function buildPixelAudit(pages: CapturedPage[]): PixelAudit {
  const html = pages.map((p) => [p.html ?? '', ...(p.scriptSrcs ?? [])].join('\n')).join('\n');
  const web = shopifyWebPixels(pages);
  const networkObserved = pages.some((p) => p.pixelHits !== undefined);
  const rows: PixelRow[] = [];

  for (const spec of PIXELS) {
    const hits = pages.flatMap((p) =>
      (p.pixelHits ?? [])
        .filter((h) => h.key === spec.key && h.count > 0)
        .map((h) => ({ page: p.pageType, ids: h.ids })),
    );
    const inPage = spec.script.test(html);
    const ids = [...new Set([...hits.flatMap((h) => h.ids), ...idsInHtml(spec, html)])].slice(0, 5);
    const firedOn = [...new Set(hits.map((h) => h.page))];
    let status: PixelStatus;
    if (firedOn.length > 0) status = 'firing';
    else if (inPage) status = 'installed';
    else if (ESSENTIAL.has(spec.key)) status = 'missing';
    else continue;

    const via: PixelRow['via'] =
      status === 'missing'
        ? null
        : inPage
          ? 'theme'
          : status === 'firing' && web.count > 0
            ? 'shopify_app'
            : 'unknown';
    const pagesLabel = `${firedOn.join(', ')} page${firedOn.length > 1 ? 's' : ''}`;
    const note =
      status === 'firing'
        ? `Sent data on the ${pagesLabel}${via === 'shopify_app' ? ' (runs through a Shopify app / Customer Events)' : ''}.`
        : status === 'installed'
          ? networkObserved
            ? 'Installed, but sent nothing while we loaded the pages: it may wait for cookie consent or a later event (add to cart, purchase). Check it in the platform’s test tool.'
            : 'Installed (this audit did not record network traffic, so firing was not checked).'
          : `Not found. ${spec.purpose}`;
    rows.push({
      key: spec.key,
      name: spec.name,
      category: spec.category,
      purpose: spec.purpose,
      status,
      ids,
      firedOn,
      via,
      note,
    });
  }

  rows.sort(
    (a, b) =>
      CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category] ||
      STATUS_ORDER[a.status] - STATUS_ORDER[b.status],
  );

  const issues: string[] = [];
  for (const r of rows) {
    if ((r.key === 'ga4' || r.key === 'gtm' || r.key === 'meta') && r.ids.length > 1)
      issues.push(
        `${r.ids.length} ${r.name} IDs (${r.ids.join(', ')}): make sure each has a purpose, otherwise visits and sales may be counted twice.`,
      );
  }
  const silent = rows.filter((r) => r.status === 'installed');
  if (silent.length > 0 && networkObserved)
    issues.push(
      `${silent.map((r) => r.name).join(', ')} ${silent.length > 1 ? 'are' : 'is'} installed but sent no data during our visit.`,
    );
  const missing = new Set(rows.filter((r) => r.status === 'missing').map((r) => r.key));
  if (missing.has('ga4') && !rows.some((r) => r.key === 'gtm' && r.status === 'firing'))
    issues.push('No Google Analytics 4 found: you cannot see where shoppers drop off.');
  if (missing.has('meta') && missing.has('google_ads'))
    issues.push('No Meta Pixel or Google Ads tag: paid ads cannot optimise for purchases.');

  return {
    rows,
    firingCount: rows.filter((r) => r.status === 'firing').length,
    installedCount: rows.filter((r) => r.status !== 'missing').length,
    webPixels: { app: web.app, custom: web.custom },
    issues,
    networkObserved,
  };
}
