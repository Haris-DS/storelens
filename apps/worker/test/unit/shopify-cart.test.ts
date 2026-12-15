import { describe, expect, it } from 'vitest';
import { toProductSummary } from '../../src/browser/shopify-cart';

describe('toProductSummary', () => {
  it('normalizes Shopify product JSON and picks the first available variant', () => {
    const out = toProductSummary({
      id: 1,
      title: 'Everyday Blue Hoodie',
      handle: 'everyday-blue-hoodie',
      vendor: 'Fixture',
      type: 'Hoodies',
      description: '<p>Soft &amp; warm.</p><ul><li>400gsm</li></ul>',
      tags: ['bestseller', 'winter'],
      price: 4900,
      compare_at_price: 5900,
      available: true,
      images: ['a.jpg', 'b.jpg', 'c.jpg'],
      media: [{ media_type: 'image' }, { media_type: 'image' }, { media_type: 'video' }],
      options: [{ name: 'Size', values: ['S', 'M', 'L'] }],
      variants: [
        { id: 11, available: false, price: 4900, compare_at_price: 5900, title: 'S' },
        { id: 12, available: true, price: 4900, compare_at_price: 5900, title: 'M' },
        { id: 13, available: true, price: 4900, title: 'L' },
      ],
    });
    expect(out).not.toBeNull();
    expect(out!.firstAvailableVariantId).toBe(12);
    expect(out!.summary).toMatchObject({
      handle: 'everyday-blue-hoodie',
      price: 4900,
      compareAtPrice: 5900,
      imageCount: 3,
      hasVideo: true,
      variantCount: 3,
      unavailableVariantCount: 1,
      descriptionText: 'Soft & warm. 400gsm',
      tags: ['bestseller', 'winter'],
    });
    expect(out!.summary.options[0]).toEqual({ name: 'Size', values: ['S', 'M', 'L'] });
  });
  it('accepts legacy string options and comma-separated tags', () => {
    const out = toProductSummary({
      title: 'T',
      handle: 't',
      options: ['Title'],
      tags: 'a, b',
      variants: [{ id: 1 }],
    });
    expect(out?.summary.options).toEqual([{ name: 'Title', values: [] }]);
    expect(out?.summary.tags).toEqual(['a', 'b']);
  });
  describe('selling plans', () => {
    const product = {
      title: 'Vanilla Protein',
      handle: 'vanilla-protein',
      price: 4900,
      variants: [{ id: 1, available: true, price: 4900 }],
    };
    const plansOf = (fields: object) => {
      const out = toProductSummary({ ...product, ...fields });
      // Whatever the selling plans look like, the rest of the product data is kept.
      expect(out?.summary).toMatchObject({ handle: 'vanilla-protein', price: 4900 });
      return out?.summary.sellingPlans;
    };

    it('keeps each plan’s id, name and whether it recurs, across groups', () => {
      // The shape of Shopify's Ajax Product API example.
      const plans = plansOf({
        requires_selling_plan: false,
        selling_plan_groups: [
          {
            id: 14699254537353206000,
            name: 'Subscribe and save',
            options: [{ name: 'Delivery', position: 1, values: ['Monthly'] }],
            selling_plans: [
              {
                id: 690001,
                name: ' Delivered\n monthly ',
                description: null,
                options: [{ name: 'Delivery', position: 1, value: 'Monthly' }],
                recurring_deliveries: true,
              },
            ],
          },
          {
            id: 2,
            name: 'Pre-order',
            selling_plans: [{ id: '690002', name: 'Pre-order', recurring_deliveries: false }],
          },
        ],
      });
      expect(plans).toEqual({
        count: 2,
        plans: [
          { id: '690001', name: 'Delivered monthly', recurring: true },
          { id: '690002', name: 'Pre-order', recurring: false },
        ],
      });
    });

    it('tells “no plans” from “unknown”', () => {
      expect(plansOf({ requires_selling_plan: false, selling_plan_groups: [] })).toEqual({
        count: 0,
        plans: [],
      });
      for (const unknown of [
        {},
        { selling_plan_groups: null },
        { selling_plan_groups: 'none' },
        { selling_plan_groups: [{ name: 'No plans listed' }] },
        { selling_plan_groups: [{ selling_plans: [] }] },
        // Contradicts itself: a plan is required, but none is listed.
        { requires_selling_plan: true, selling_plan_groups: [] },
      ]) {
        expect(plansOf(unknown), JSON.stringify(unknown)).toBeUndefined();
      }
    });

    it('caps the list but keeps the count, and never invents an id', () => {
      const plan = { name: 'P'.repeat(300), recurring_deliveries: 'yes' };
      const plans = plansOf({
        selling_plan_groups: [
          {
            selling_plans: [
              // Past 2^53, JSON parsing has already rounded the number.
              { ...plan, id: 14699254537353206000 },
              { ...plan, id: 'gid://shopify/SellingPlan/1' },
              ...Array.from({ length: 70 }, (_, i) => ({ ...plan, id: 700 + i })),
            ],
          },
        ],
      });
      expect(plans?.count).toBe(72);
      expect(plans?.plans).toHaveLength(50);
      expect(plans?.plans.slice(0, 3)).toEqual([
        { id: null, name: 'P'.repeat(100), recurring: null },
        { id: null, name: 'P'.repeat(100), recurring: null },
        { id: '700', name: 'P'.repeat(100), recurring: null },
      ]);
    });
  });
  it('rejects garbage', () => {
    expect(toProductSummary({ nope: true })).toBeNull();
  });
});
