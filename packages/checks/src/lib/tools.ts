import { PIXELS, type PixelCategory } from '@storelens/shared';
import type { CheckContext, PageView } from '../context';

export interface ToolSighting {
  key: string;
  name: string;
  category: PixelCategory;
  /** firing = its tracking requests were sent while we browsed; installed = only its script. */
  status: 'firing' | 'installed';
  page: PageView;
}

/**
 * Analytics / heatmap / A/B-testing tools seen on the captured pages, using the same registry
 * as the pixel audit (packages/shared/src/pixels.ts).
 */
export function detectTools(ctx: CheckContext, categories: PixelCategory[]): ToolSighting[] {
  const out = new Map<string, ToolSighting>();
  for (const spec of PIXELS) {
    if (!categories.includes(spec.category)) continue;
    for (const page of ctx.pages) {
      const fired = page.capture.pixelHits?.some((h) => h.key === spec.key && h.count > 0);
      const installed =
        page.dom.scriptSrcs.some((s) => spec.script.test(s)) || spec.script.test(page.dom.html);
      if (!fired && !installed) continue;
      const prev = out.get(spec.key);
      if (!prev || (fired && prev.status !== 'firing'))
        out.set(spec.key, {
          key: spec.key,
          name: spec.name,
          category: spec.category,
          status: fired ? 'firing' : 'installed',
          page,
        });
    }
  }
  return [...out.values()];
}

/** Whether any captured page recorded network traffic (older captures did not). */
export function networkObserved(ctx: CheckContext): boolean {
  return ctx.pages.some((p) => p.capture.pixelHits !== undefined);
}
