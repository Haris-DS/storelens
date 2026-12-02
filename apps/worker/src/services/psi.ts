import pLimit from 'p-limit';
import { z } from 'zod';
import { PsiResultSchema, type PsiBundle, type PsiResult } from '@storelens/shared';
import type { Logger } from 'pino';
import type { SafeHttpClient } from '../net/http';

const PSI_ENDPOINT = 'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';

/** Only the parts of the PSI response we use; everything else is ignored. */
const PsiResponseSchema = z.object({
  id: z.string().optional(),
  loadingExperience: z
    .object({
      metrics: z
        .record(
          z.string(),
          z.object({ percentile: z.number().optional(), category: z.string().optional() }),
        )
        .optional(),
      overall_category: z.enum(['FAST', 'AVERAGE', 'SLOW']).optional(),
      origin_fallback: z.boolean().optional(),
    })
    .optional(),
  lighthouseResult: z
    .object({
      finalUrl: z.string().optional(),
      finalDisplayedUrl: z.string().optional(),
      categories: z
        .object({ performance: z.object({ score: z.number().nullable().optional() }).optional() })
        .optional(),
      audits: z
        .record(
          z.string(),
          z.object({
            numericValue: z.number().optional(),
            details: z
              .object({
                items: z.array(z.unknown()).optional(),
                summary: z
                  .object({ wastedMs: z.number().optional(), wastedBytes: z.number().optional() })
                  .optional(),
                overallSavingsMs: z.number().optional(),
                overallSavingsBytes: z.number().optional(),
              })
              .optional(),
          }),
        )
        .optional(),
    })
    .optional(),
});

/** Map a raw PSI response to our normalized PsiResult. Exported for unit tests. */
export function normalizePsi(raw: unknown, url: string, strategy: 'mobile' | 'desktop'): PsiResult {
  const data = PsiResponseSchema.parse(raw);
  const audits = data.lighthouseResult?.audits ?? {};
  const num = (id: string): number | null => {
    const v = audits[id]?.numericValue;
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  };
  const thirdParty = audits['third-party-summary'];
  const savingsMs = (id: string): number | null => {
    const v = audits[id]?.details?.overallSavingsMs;
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  };
  const savingsBytes = (id: string): number | null => {
    const v = audits[id]?.details?.overallSavingsBytes;
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  };
  const imageParts = [
    'modern-image-formats',
    'offscreen-images',
    'uses-responsive-images',
    'uses-optimized-images',
  ]
    .map(savingsBytes)
    .filter((v): v is number => v !== null);
  const field = data.loadingExperience?.metrics;
  const fieldLcp = field?.['LARGEST_CONTENTFUL_PAINT_MS']?.percentile;
  const fieldCls = field?.['CUMULATIVE_LAYOUT_SHIFT_SCORE']?.percentile;
  const fieldInp = field?.['INTERACTION_TO_NEXT_PAINT']?.percentile;
  const hasField = fieldLcp !== undefined || fieldCls !== undefined || fieldInp !== undefined;
  const score = data.lighthouseResult?.categories?.performance?.score;

  return PsiResultSchema.parse({
    strategy,
    url,
    finalUrl: data.lighthouseResult?.finalDisplayedUrl ?? data.lighthouseResult?.finalUrl,
    fetchedAt: new Date().toISOString(),
    performanceScore: typeof score === 'number' ? Math.round(score * 100) : null,
    lab: {
      lcpMs: num('largest-contentful-paint'),
      cls: num('cumulative-layout-shift'),
      tbtMs: num('total-blocking-time'),
      fcpMs: num('first-contentful-paint'),
      speedIndexMs: num('speed-index'),
      ttfbMs: num('server-response-time'),
      totalByteWeight: num('total-byte-weight'),
      thirdPartyCount: thirdParty?.details?.items ? thirdParty.details.items.length : null,
      thirdPartyBlockingMs: thirdParty?.details?.summary?.wastedMs ?? null,
      renderBlockingMs: savingsMs('render-blocking-resources'),
      unusedJsBytes: savingsBytes('unused-javascript'),
      imageSavingsBytes: imageParts.length ? imageParts.reduce((a, b) => a + b, 0) : null,
      bootupMs: num('bootup-time'),
    },
    field: hasField
      ? {
          lcpMs: fieldLcp ?? null,
          // CrUX reports CLS ×100 as an integer percentile.
          cls: fieldCls !== undefined ? fieldCls / 100 : null,
          inpMs: fieldInp ?? null,
          overallCategory: data.loadingExperience?.overall_category ?? null,
          scope: data.loadingExperience?.origin_fallback ? 'origin' : 'page',
        }
      : null,
  });
}

export interface PsiClientOptions {
  http: SafeHttpClient;
  apiKey: string | undefined;
  log: Logger;
  /** Per-request timeout; PSI often takes 20–40s. */
  timeoutMs?: number;
}

export async function fetchPsi(
  url: string,
  strategy: 'mobile' | 'desktop',
  options: PsiClientOptions,
): Promise<PsiResult | null> {
  const params = new URLSearchParams({ url, strategy, category: 'PERFORMANCE' });
  if (options.apiKey) params.set('key', options.apiKey);
  try {
    const res = await options.http.fetch(`${PSI_ENDPOINT}?${params.toString()}`, {
      timeoutMs: options.timeoutMs ?? 60_000,
      maxBodyBytes: 15_000_000,
      headers: { accept: 'application/json' },
    });
    if (res.status !== 200) {
      options.log.warn(
        { status: res.status, strategy, url, body: res.body.slice(0, 300) },
        'PSI request failed',
      );
      return null;
    }
    return normalizePsi(JSON.parse(res.body), url, strategy);
  } catch (error) {
    options.log.warn({ err: error, strategy, url }, 'PSI request errored');
    return null;
  }
}

/** Home + product × mobile + desktop, two at a time. Failures become null (checks → not_detectable). */
export async function fetchPsiBundle(
  homeUrl: string,
  productUrl: string | null,
  options: PsiClientOptions,
): Promise<PsiBundle> {
  const limit = pLimit(2);
  const [homeMobile, homeDesktop, productMobile, productDesktop] = await Promise.all([
    limit(() => fetchPsi(homeUrl, 'mobile', options)),
    limit(() => fetchPsi(homeUrl, 'desktop', options)),
    productUrl ? limit(() => fetchPsi(productUrl, 'mobile', options)) : Promise.resolve(null),
    productUrl ? limit(() => fetchPsi(productUrl, 'desktop', options)) : Promise.resolve(null),
  ]);
  return {
    home: { mobile: homeMobile, desktop: homeDesktop },
    product: { mobile: productMobile, desktop: productDesktop },
  };
}
