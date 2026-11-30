import { describe, expect, it } from 'vitest';
import {
  MAX_RANGE_DAYS,
  addDays,
  eachDay,
  parseIsoDate,
  parseRangeQuery,
  presetRange,
  previousRange,
  rangeLength,
} from '../src';

const TODAY = new Date('2026-11-30T15:00:00Z');

describe('date helpers', () => {
  it('rejects impossible dates', () => {
    expect(parseIsoDate('2026-02-30')).toBeNull();
    expect(parseIsoDate('2026-11-3')).toBeNull();
    expect(parseIsoDate('2026-11-30')).not.toBeNull();
  });

  it('adds days across month and year boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('counts inclusive ranges', () => {
    expect(rangeLength({ start: '2026-11-01', end: '2026-11-28' })).toBe(28);
    expect(eachDay({ start: '2026-11-01', end: '2026-11-03' })).toEqual([
      '2026-11-01',
      '2026-11-02',
      '2026-11-03',
    ]);
  });
});

describe('presetRange / previousRange', () => {
  it('ends yesterday', () => {
    expect(presetRange('7d', TODAY)).toEqual({ start: '2026-11-23', end: '2026-11-29' });
  });

  it('previous period has the same length and ends the day before', () => {
    const r = presetRange('28d', TODAY);
    const p = previousRange(r);
    expect(rangeLength(p)).toBe(28);
    expect(addDays(p.end, 1)).toBe(r.start);
  });
});

describe('parseRangeQuery', () => {
  it('defaults to 28 days with comparison on', () => {
    const q = parseRangeQuery({}, TODAY);
    expect(q.preset).toBe('28d');
    expect(q.compare).toBe(true);
    expect(rangeLength(q.range)).toBe(28);
  });

  it('accepts presets and compare=0', () => {
    const q = parseRangeQuery({ range: '90d', compare: '0' }, TODAY);
    expect(q.preset).toBe('90d');
    expect(q.compare).toBe(false);
  });

  it('accepts custom ranges, swapping and clamping them', () => {
    const q = parseRangeQuery({ start: '2026-12-15', end: '2026-11-01' }, TODAY);
    expect(q.preset).toBe('custom');
    expect(q.range).toEqual({ start: '2026-11-01', end: '2026-11-29' });
  });

  it('caps very long ranges', () => {
    const q = parseRangeQuery({ start: '2020-01-01', end: '2026-11-20' }, TODAY);
    expect(rangeLength(q.range)).toBe(MAX_RANGE_DAYS);
  });

  it('falls back on garbage', () => {
    expect(parseRangeQuery({ range: 'x', start: 'nope', end: '2026-11-01' }, TODAY).preset).toBe(
      '28d',
    );
  });
});
