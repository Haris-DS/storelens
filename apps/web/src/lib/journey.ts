import type { Device, FindingView, PageType } from '@storelens/shared';

/**
 * Mystery-shopper journey: the pages we walked through as a first-time mobile shopper
 * (home → collection → product → cart), each with its screenshot, load time, the popups that
 * interrupted it and the friction found on that step. Built only from what the audit captured.
 */

export type JourneyKey = 'home' | 'collection' | 'product' | 'cart_drawer' | 'cart';

export interface JourneyPopup {
  kind: string;
  appearedAfterMs: number;
  coverage: number;
  text: string;
  hasOffer: boolean;
  hasEmailInput: boolean;
  screenshotUrl: string | null;
}

export interface JourneyFriction {
  checkId: string;
  title: string;
  status: 'fail' | 'warning';
  impact: number;
}

export interface JourneyStep {
  key: JourneyKey;
  label: string;
  /** What the shopper is trying to do on this step. */
  goal: string;
  url: string;
  device: Device;
  screenshot: { url: string; width: number; height: number } | null;
  loadTimeMs: number | null;
  popups: JourneyPopup[];
  /** What covered Add to cart on this page (product pages), or null. */
  atcCoveredBy: string | null;
  /** Visible friction (respecting the viewer's restrictions), worst first. */
  friction: JourneyFriction[];
  /** Friction on this step the viewer cannot see (free/gated reports). */
  hiddenFriction: number;
}

export interface MeasurementStatus {
  key: 'ga4' | 'behaviour' | 'testing';
  label: string;
  status: 'yes' | 'partial' | 'no' | 'unknown';
  detail: string;
}

export interface Journey {
  steps: JourneyStep[];
  measurement: MeasurementStatus[];
}

/** The page rows the journey reads (subset of Prisma AuditPage). */
export interface PageRowLike {
  pageType: PageType;
  device: Device;
  url: string;
  finalUrl: string | null;
  screenshotUrls: unknown;
  metrics: unknown;
}

const STEPS: Array<{ key: JourneyKey; label: string; goal: string }> = [
  {
    key: 'home',
    label: 'Lands on the homepage',
    goal: 'Understand what you sell and why to buy from you, then find a product.',
  },
  {
    key: 'collection',
    label: 'Browses a collection',
    goal: 'Compare products quickly and pick one to look at.',
  },
  {
    key: 'product',
    label: 'Opens a product page',
    goal: 'Get convinced (photos, price, reviews, delivery) and add to cart.',
  },
  {
    key: 'cart_drawer',
    label: 'Adds to cart',
    goal: 'See the item was added and go to checkout — or add one more thing.',
  },
  { key: 'cart', label: 'Reviews the cart', goal: 'Trust the total and start checkout.' },
];

const MEASUREMENT: Array<{ key: MeasurementStatus['key']; checkId: string; label: string }> = [
  { key: 'ga4', checkId: 'global.analytics_ga4', label: 'Google Analytics 4' },
  { key: 'behaviour', checkId: 'global.behaviour_analytics', label: 'Heatmaps & recordings' },
  { key: 'testing', checkId: 'global.ab_testing_ready', label: 'A/B testing tool' },
];

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function image(v: unknown): JourneyStep['screenshot'] {
  if (!isRec(v)) return null;
  const url = str(v.url);
  const width = num(v.width);
  const height = num(v.height);
  const scale = num(v.scale) ?? 1;
  return url && width && height
    ? { url, width: Math.round(width / scale), height: Math.round(height / scale) }
    : null;
}

function popupsOf(metrics: Rec): JourneyPopup[] {
  const overlays = isRec(metrics.overlays) ? metrics.overlays : null;
  const list = Array.isArray(overlays?.popups) ? overlays.popups : [];
  return list.filter(isRec).map((p) => ({
    kind: str(p.kind) || 'other',
    appearedAfterMs: num(p.appearedAfterMs) ?? 0,
    coverage: num(p.coverage) ?? 0,
    text: str(p.text),
    hasOffer: p.hasOffer === true,
    hasEmailInput: p.hasEmailInput === true,
    screenshotUrl: image(p.screenshot)?.url ?? null,
  }));
}

function coveredBy(metrics: Rec): string | null {
  const overlays = isRec(metrics.overlays) ? metrics.overlays : null;
  const c = overlays && isRec(overlays.atcCoveredBy) ? overlays.atcCoveredBy : null;
  return c ? str(c.label) || str(c.kind) : null;
}

const actionable = (f: FindingView): f is FindingView & { status: 'fail' | 'warning' } =>
  f.status === 'fail' || f.status === 'warning';

/** Friction on a step: page-specific checks only (store-wide checks are listed elsewhere). */
function frictionFor(key: JourneyKey, findings: FindingView[]): FindingView[] {
  return findings
    .filter(actionable)
    .filter((f) => f.pageType === key && !f.checkId.startsWith('global.'))
    .filter((f) => f.category !== 'speed' && f.category !== 'measurement')
    .sort((a, b) => (a.status === b.status ? b.impact - a.impact : a.status === 'fail' ? -1 : 1));
}

export function buildJourney(input: {
  pages: PageRowLike[];
  /** Every finding of the audit (used for counts only when restricted). */
  allFindings: FindingView[];
  /** The findings this viewer may see. */
  visibleFindings: FindingView[];
}): Journey {
  const visibleIds = new Set(input.visibleFindings.map((f) => f.id));
  const steps: JourneyStep[] = [];
  for (const s of STEPS) {
    const page =
      input.pages.find((p) => p.pageType === s.key && p.device === 'mobile') ??
      input.pages.find((p) => p.pageType === s.key);
    if (!page) continue;
    const shots = isRec(page.screenshotUrls) ? page.screenshotUrls : {};
    const metrics = isRec(page.metrics) ? page.metrics : {};
    const all = frictionFor(s.key, input.allFindings);
    const visible = all.filter((f) => visibleIds.has(f.id));
    steps.push({
      ...s,
      url: page.finalUrl ?? page.url,
      device: page.device,
      screenshot: image(shots.aboveFold) ?? image(shots.fullPage),
      loadTimeMs: num(metrics.loadTimeMs),
      popups: popupsOf(metrics),
      atcCoveredBy: coveredBy(metrics),
      friction: visible.slice(0, 6).map((f) => ({
        checkId: f.checkId,
        // What we observed reads as a problem; the check title reads as the goal.
        title: f.summary ?? f.personalizedTitle ?? f.title,
        status: f.status as 'fail' | 'warning',
        impact: f.impact,
      })),
      hiddenFriction: all.length - Math.min(visible.length, 6),
    });
  }
  const measurement = MEASUREMENT.map((m): MeasurementStatus => {
    const f = input.allFindings.find((x) => x.checkId === m.checkId);
    if (!f || f.status === 'not_detectable')
      return { key: m.key, label: m.label, status: 'unknown', detail: 'Could not be checked.' };
    const status = f.status === 'pass' ? 'yes' : f.status === 'warning' ? 'partial' : 'no';
    const detail = f.summary ?? f.evidence[0]?.note ?? '';
    return { key: m.key, label: m.label, status, detail };
  });
  return { steps, measurement };
}
