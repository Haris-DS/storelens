import type { Evidence, OverlayReport, PopupObservation } from '@storelens/shared';
import type { CheckContext, PageView } from '../context';

/** The first mobile page with an overlay report (a shopper's first visit). */
export function firstVisit(ctx: CheckContext): PageView | undefined {
  return ctx.pages.find(
    (p) => p.device === 'mobile' && p.capture.overlays && p.capture.overlays.watchedMs > 0,
  );
}

/** Popups a shopper must deal with (cookie banners are legally required, so judged apart). */
export function marketingPopups(popups: PopupObservation[]): PopupObservation[] {
  return popups.filter((p) => p.kind !== 'cookie' && p.kind !== 'age_gate');
}

export const secs = (ms: number) => `${Math.round(ms / 100) / 10}s`;

/**
 * Shortest popup watch that can show "no popup interrupts shoppers": most popups open 3–8 s
 * after arrival. Watches end early when a page loads slowly or the audit runs out of time.
 */
export const MIN_POPUP_WATCH_MS = 5_000;

/** Why a watch was too short to claim that no (other) popup appears, or null when long enough. */
export function shortWatchReason(report: OverlayReport): string | null {
  if (report.watchedMs >= MIN_POPUP_WATCH_MS) return null;
  return `We could only watch for popups for ${secs(report.watchedMs)} of a first visit on mobile (at least ${secs(MIN_POPUP_WATCH_MS)} is needed; the page loaded slowly or the audit ran short of time), so this could not be checked.`;
}

/**
 * Whether a popup was already open the first time we looked (the page may have loaded slowly):
 * it may have opened at any moment before, so its `appearedAfterMs` is only an upper bound.
 * Older reports have no `firstLookMs` and are taken at face value.
 */
export function seenAtFirstLook(report: OverlayReport, p: PopupObservation): boolean {
  return report.firstLookMs !== undefined && p.appearedAfterMs <= report.firstLookMs;
}

/** Evidence pointing at the screenshot taken when the popup appeared. */
export function popupEvidence(page: PageView, p: PopupObservation, note: string): Evidence {
  return {
    kind: 'screenshot',
    pageType: page.pageType,
    device: page.device,
    pageUrl: page.url,
    text: p.text.slice(0, 240) || undefined,
    ...(p.screenshot ? { screenshotUrl: p.screenshot.url } : {}),
    note,
  };
}
