import { describe, expect, it } from 'vitest';
import {
  classifyDeliveryText,
  mentionsShipping,
  packSize,
  productBaseName,
  SAVING_RE,
} from '../src/index';

describe('classifyDeliveryText', () => {
  it.each([
    ['Arrives in 3–5 business days', 'arrival'],
    ['Order within 3 hours to get it by Friday, Nov 7', 'arrival'],
    ['Estimated delivery Nov 7–10', 'arrival'],
    ['Delivery: Nov 7 – Nov 10', 'arrival'],
    ['Free shipping: 3–5 business days', 'arrival'],
    ['Usually delivered within 2 days', 'arrival'],
    ['Ships within 2 days', 'dispatch'],
    ['Please allow 24 hours for orders to be shipped and scanned by the carrier', 'dispatch'],
    ['Delivered every 30 days', 'cadence'],
    ['Delivery every 30 Days. Cancel anytime. No fees.', 'cadence'],
    ['Delivery every Monday', 'cadence'],
    ['30-day returns', 'returns'],
    ['Return within 30 days of delivery', 'returns'],
    ['Returns accepted within 30 days of arrival', 'returns'],
  ] as const)('“%s” is %s', (text, kind) => {
    expect(classifyDeliveryText(text)).toBe(kind);
  });

  it('prefers the arrival estimate when a text also has a schedule or returns', () => {
    expect(classifyDeliveryText('Delivered every 30 days. First order arrives in 3–5 days.')).toBe(
      'arrival',
    );
    expect(classifyDeliveryText('Arrives in 3-5 days, free returns')).toBe('arrival');
    expect(classifyDeliveryText('Ships within 2 days. Delivered every month.')).toBe('dispatch');
  });

  it('ignores wording without timing', () => {
    expect(classifyDeliveryText('Free shipping on orders over $50')).toBeNull();
    expect(classifyDeliveryText('Worldwide Shipping Available')).toBeNull();
  });
});

describe('mentionsShipping', () => {
  it('ignores a subscription schedule', () => {
    expect(mentionsShipping('Delivery every 30 Days. Cancel anytime.')).toBe(false);
    expect(mentionsShipping('Free shipping. Delivered every month.')).toBe(true);
    expect(mentionsShipping('Free delivery on orders over $50')).toBe(true);
  });
});

describe('pack sizes', () => {
  it('reads the number of units', () => {
    expect(packSize('2 Bottles of Daily Greens')).toEqual({ count: 2, unit: 'bottles' });
    expect(packSize('6 BOTTLES OF DAILY GREENS™')).toEqual({ count: 6, unit: 'bottles' });
    expect(packSize('Crew Socks 3-pack')).toEqual({ count: 3, unit: 'pack' });
    expect(packSize('Pack of 4 Tea Towels')?.count).toBe(4);
    expect(packSize('Two jars of honey')?.count).toBe(2);
  });
  it('does not read a size or a capsule count as a pack', () => {
    expect(packSize('Vitamin D 60 capsules')).toBeUndefined();
    expect(packSize('Everyday Blue Hoodie')).toBeUndefined();
  });
  it('compares product names without the pack size', () => {
    expect(productBaseName('2 BOTTLES OF DAILY GREENS™')).toBe('daily greens');
    expect(productBaseName('6 Bottles of Daily Greens')).toBe('daily greens');
    expect(productBaseName('Daily Greens®')).toBe('daily greens');
    expect(productBaseName('Daily greens support*')).toBe('daily greens support');
  });
});

describe('SAVING_RE', () => {
  it('needs a figure', () => {
    for (const t of ['Save 47%', 'Save $20', '20% off', 'Regular Price $69.99', 'You save $5'])
      expect(SAVING_RE.test(t)).toBe(true);
    for (const t of ['Total Saving', 'Bundle & Save', 'Subscribe & save'])
      expect(SAVING_RE.test(t)).toBe(false);
  });
});
