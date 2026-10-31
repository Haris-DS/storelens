import { describe, expect, it } from 'vitest';
import { UpliftRangeSchema } from '@storelens/shared';
import { CHECK_UPLIFTS, UPLIFT_SOURCES } from '../src/lib/uplift';
import { ALL_CHECKS } from '../src/registry';

describe('sourced uplift ranges (B1)', () => {
  const ids = new Set(ALL_CHECKS.map((c) => c.id));
  const sourceUrls = new Set<string>(Object.values(UPLIFT_SOURCES).map((s) => s.url));

  it('every range belongs to a registered check and cites one of the documented sources', () => {
    for (const [checkId, range] of Object.entries(CHECK_UPLIFTS)) {
      expect(ids.has(checkId), `${checkId} is not a registered check`).toBe(true);
      expect(UpliftRangeSchema.safeParse(range).success).toBe(true);
      expect(sourceUrls.has(range.source.url), `${checkId} cites an undocumented source`).toBe(
        true,
      );
      expect(range.source.note).toMatch(/\d/); // the derivation always quotes the figure used
    }
  });

  it('is attached to the registered definitions and stays conservative', () => {
    for (const check of ALL_CHECKS) {
      const expected = CHECK_UPLIFTS[check.id];
      expect(check.meta.uplift).toEqual(expected);
      if (expected) {
        expect(expected.high).toBeLessThanOrEqual(0.2);
        expect(expected.low).toBeGreaterThan(0);
      }
    }
  });

  it('leaves checks without a defensible source free of any estimate', () => {
    // AOV levers have no published controlled study we can cite yet (ADR-015).
    for (const id of ['cart.upsell', 'pdp.cross_sell', 'pdp.bundle_or_volume_discount']) {
      expect(CHECK_UPLIFTS[id]).toBeUndefined();
    }
  });
});
