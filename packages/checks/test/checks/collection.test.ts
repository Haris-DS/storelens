import { describe, expect, it } from 'vitest';
import filtersSort from '../../src/checks/collection/collection.filters_sort.js';
import priceVisible from '../../src/checks/collection/collection.price_visible.js';
import quickAdd from '../../src/checks/collection/collection.quick_add.js';
import badges from '../../src/checks/collection/collection.badges.js';
import { collectionPage, contextFor } from '../../src/testing/index.js';
import { evaluate, expectEvidence } from '../helpers.js';

describe('collection.filters_sort', () => {
  it('passes with filters and sort', async () => {
    const ctx = await contextFor(collectionPage({ filters: true, sort: true }), 'collection', {
      devices: ['mobile'],
    });
    const res = evaluate(filtersSort, ctx);
    expect(res.status).toBe('pass');
    expect(res.evidence).toHaveLength(2);
  });
  it('fails with neither', async () => {
    const ctx = await contextFor(
      collectionPage({ filters: false, sort: false, productCount: 24 }),
      'collection',
      { devices: ['mobile'] },
    );
    const res = evaluate(filtersSort, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
  it('warns softly for a small collection with sort but no filters', async () => {
    const ctx = await contextFor(
      collectionPage({ filters: false, sort: true, productCount: 6 }),
      'collection',
      { devices: ['mobile'] },
    );
    const res = evaluate(filtersSort, ctx);
    expect(res.status).toBe('warning');
    expect(res.impact).toBe(2);
  });
  it('warns for a large collection missing filters', async () => {
    const ctx = await contextFor(
      collectionPage({ filters: false, sort: true, productCount: 24 }),
      'collection',
      { devices: ['mobile'] },
    );
    const res = evaluate(filtersSort, ctx);
    expect(res.status).toBe('warning');
    expect(res.impact).toBeUndefined();
  });
});

describe('collection.price_visible', () => {
  it('passes with prices and compare-at', async () => {
    const ctx = await contextFor(
      collectionPage({ showPrices: true, showCompareAt: true }),
      'collection',
      { devices: ['mobile'] },
    );
    const res = evaluate(priceVisible, ctx);
    expect(res.status).toBe('pass');
    expect(res.evidence.some((e) => /Compare-at/.test(e.note))).toBe(true);
  });
  it('passes with prices only', async () => {
    const ctx = await contextFor(collectionPage({ showPrices: true }), 'collection', {
      devices: ['mobile'],
    });
    expect(evaluate(priceVisible, ctx).status).toBe('pass');
  });
  it('warns when sale badges exist without a compare-at price', async () => {
    const ctx = await contextFor(
      collectionPage({ showPrices: true, badges: true, showCompareAt: false }),
      'collection',
      { devices: ['mobile'] },
    );
    const res = evaluate(priceVisible, ctx);
    expect(res.status).toBe('warning');
  });
  it('fails when cards hide prices', async () => {
    const ctx = await contextFor(collectionPage({ showPrices: false }), 'collection', {
      devices: ['mobile'],
    });
    const res = evaluate(priceVisible, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
});

describe('collection.quick_add', () => {
  it('passes with quick add buttons', async () => {
    const ctx = await contextFor(collectionPage({ quickAdd: true }), 'collection', {
      devices: ['mobile'],
    });
    expect(evaluate(quickAdd, ctx).status).toBe('pass');
  });
  it('fails without', async () => {
    const ctx = await contextFor(collectionPage({ quickAdd: false }), 'collection', {
      devices: ['mobile'],
    });
    const res = evaluate(quickAdd, ctx);
    expect(res.status).toBe('fail');
    expectEvidence(res);
  });
});

describe('collection.badges', () => {
  it('passes with badges', async () => {
    const ctx = await contextFor(collectionPage({ badges: true }), 'collection', {
      devices: ['mobile'],
    });
    const res = evaluate(badges, ctx);
    expect(res.status).toBe('pass');
    expect(res.summary).toMatch(/Sale|Best seller/);
  });
  it('fails without', async () => {
    const ctx = await contextFor(collectionPage({ badges: false }), 'collection', {
      devices: ['mobile'],
    });
    expect(evaluate(badges, ctx).status).toBe('fail');
  });
});
