import { describe, expect, it } from 'vitest';
import {
  analyzeCatalog,
  type CatalogProduct,
  catalogToCsv,
  diffCatalogs,
  parseCollectionsFeed,
  parseProductsFeed,
} from '../src/catalog';

const feed = {
  products: [
    {
      id: 1,
      handle: 'tee',
      title: 'Linen Tee',
      vendor: 'Acme',
      product_type: 'Shirts',
      tags: ['linen', 'summer'],
      published_at: '2026-11-25T10:00:00Z',
      variants: [
        { price: '40.00', compare_at_price: '50.00', available: true },
        { price: '45.00', compare_at_price: null, available: false },
      ],
      images: [{}, {}],
    },
    {
      id: 2,
      handle: 'cap',
      title: 'Cap',
      vendor: 'Acme',
      product_type: 'Hats',
      tags: 'summer, sale',
      published_at: '2026-06-01T10:00:00Z',
      variants: [{ price: '20.00', compare_at_price: '20.00', available: false }],
      images: [{}],
    },
    { nonsense: true },
  ],
};

describe('parseProductsFeed', () => {
  const products = parseProductsFeed(feed);
  it('normalises prices, sale price, stock and tags; skips malformed products', () => {
    expect(products).toHaveLength(2);
    expect(products[0]).toMatchObject({
      price: 40,
      priceMax: 45,
      compareAt: 50,
      available: true,
      variants: 2,
      images: 2,
    });
    // compare_at equal to price is not a sale.
    expect(products[1]).toMatchObject({
      price: 20,
      compareAt: null,
      available: false,
      tags: ['summer', 'sale'],
    });
  });
  it('returns nothing for a non-feed response', () => {
    expect(parseProductsFeed({ error: 'nope' })).toEqual([]);
  });
});

describe('analyzeCatalog', () => {
  const products = parseProductsFeed(feed);
  const s = analyzeCatalog(
    products,
    parseCollectionsFeed({ collections: [{ handle: 'all', title: 'All', products_count: 2 }] }),
    new Date('2026-12-03T00:00:00Z'),
  );
  it('summarises stock, prices, discounts and new products', () => {
    expect(s.productCount).toBe(2);
    expect(s.soldOutCount).toBe(1);
    expect(s.price).toEqual({ min: 20, median: 40, average: 30, max: 40 });
    expect(s.discountedCount).toBe(1);
    expect(s.averageDiscount).toBe(0.2);
    expect(s.topDiscounts[0]).toMatchObject({ handle: 'tee', off: 0.2 });
    expect(s.newLast30Days).toBe(1);
    expect(s.vendors[0]).toEqual({ name: 'Acme', count: 2 });
    expect(s.tags[0]).toEqual({ name: 'summer', count: 2 });
    expect(s.collectionCount).toBe(1);
    expect(s.singleImageCount).toBe(1);
  });
});

describe('diffCatalogs', () => {
  const before = parseProductsFeed(feed);
  const after: CatalogProduct[] = before
    .filter((p) => p.id !== 2)
    .map((p): CatalogProduct => ({ ...p, price: 35, compareAt: 50, available: false }))
    .concat([{ ...before[1]!, id: 3, handle: 'new', title: 'New Bag', available: true }]);
  const d = diffCatalogs(before, after);
  it('finds new, removed, price moves and stock changes', () => {
    expect(d.added.map((x) => x.handle)).toEqual(['new']);
    expect(d.removed.map((x) => x.handle)).toEqual(['cap']);
    expect(d.priceDown[0]).toMatchObject({ handle: 'tee', before: 40, after: 35 });
    expect(d.soldOut.map((x) => x.handle)).toEqual(['tee']);
  });
});

describe('catalogToCsv', () => {
  it('writes one row per product with links, and neutralises spreadsheet formulas', () => {
    const products = parseProductsFeed(feed);
    products[0]!.title = '=HYPERLINK("evil")';
    const csv = catalogToCsv(products, 'https://shop.example');
    const lines = csv.split('\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toContain('https://shop.example/products/tee');
    expect(lines[1]).toContain(`"'=HYPERLINK(""evil"")"`);
  });
});
