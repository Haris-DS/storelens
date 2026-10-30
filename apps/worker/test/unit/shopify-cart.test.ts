import { describe, expect, it } from 'vitest';
import { toProductSummary } from '../../src/browser/shopify-cart.js';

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
  it('rejects garbage', () => {
    expect(toProductSummary({ nope: true })).toBeNull();
  });
});
