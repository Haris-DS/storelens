import { z } from 'zod';

/** Normalized PageSpeed Insights result for one URL + strategy (raw API response stays in the worker). */
export const PsiResultSchema = z.object({
  strategy: z.enum(['mobile', 'desktop']),
  url: z.url(),
  finalUrl: z.url().optional(),
  fetchedAt: z.iso.datetime({ offset: true }),
  /** Lighthouse performance category score 0–100. */
  performanceScore: z.number().min(0).max(100).nullable(),
  lab: z.object({
    lcpMs: z.number().min(0).nullable(),
    cls: z.number().min(0).nullable(),
    tbtMs: z.number().min(0).nullable(),
    fcpMs: z.number().min(0).nullable(),
    speedIndexMs: z.number().min(0).nullable(),
    ttfbMs: z.number().min(0).nullable(),
    totalByteWeight: z.number().min(0).nullable(),
    /** Count of third-party entities reported by Lighthouse `third-party-summary`. */
    thirdPartyCount: z.number().int().min(0).nullable(),
    thirdPartyBlockingMs: z.number().min(0).nullable(),
    /** Lighthouse opportunities (optional: absent on audits stored before they were parsed). */
    renderBlockingMs: z.number().min(0).nullable().optional(),
    unusedJsBytes: z.number().min(0).nullable().optional(),
    /** Modern formats + offscreen + properly sized images, summed. */
    imageSavingsBytes: z.number().min(0).nullable().optional(),
    bootupMs: z.number().min(0).nullable().optional(),
  }),
  /** CrUX field data when the origin/page has enough traffic. */
  field: z
    .object({
      lcpMs: z.number().min(0).nullable(),
      cls: z.number().min(0).nullable(),
      inpMs: z.number().min(0).nullable(),
      overallCategory: z.enum(['FAST', 'AVERAGE', 'SLOW']).nullable(),
      /** 'page' when page-level data was returned, 'origin' when it fell back to the origin. */
      scope: z.enum(['page', 'origin']),
    })
    .nullable(),
});
export type PsiResult = z.infer<typeof PsiResultSchema>;

/** PSI results keyed by what the pipeline fetched (home + product page × strategy). */
export const PsiBundleSchema = z.object({
  home: z.object({ mobile: PsiResultSchema.nullable(), desktop: PsiResultSchema.nullable() }),
  product: z.object({ mobile: PsiResultSchema.nullable(), desktop: PsiResultSchema.nullable() }),
});
export type PsiBundle = z.infer<typeof PsiBundleSchema>;
