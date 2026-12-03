import type { Evidence, PopupObservation } from '@storelens/shared';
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
