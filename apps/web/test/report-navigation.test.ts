import { describe, expect, it } from 'vitest';
import { inPageTarget, sectionAtLine } from '@/lib/report-navigation';

describe('sectionAtLine', () => {
  const at = (issues: number, cro: number, seo: number) => [
    { id: 'issues', top: issues },
    { id: 'cro', top: cro },
    { id: 'seo', top: seo },
  ];

  it('is the section that was jumped to, not the one above it', () => {
    expect(sectionAtLine(at(-7000, 96, 900), 160)).toBe('cro');
  });

  it('stays on a long section until the next one reaches the line', () => {
    expect(sectionAtLine(at(-5000, 161, 900), 160)).toBe('issues');
    expect(sectionAtLine(at(-5001, 160, 899), 160)).toBe('cro');
  });

  it('is the first section above the first one, and the last one past the end', () => {
    expect(sectionAtLine(at(300, 2000, 3000), 160)).toBe('issues');
    expect(sectionAtLine(at(-9000, -2000, -900), 160)).toBe('seo');
  });

  it('goes by the place on the page, not the order of the menu', () => {
    const tops = [
      { id: 'growth-plan', top: 1200 },
      { id: 'tests', top: -600 },
      { id: 'measurement', top: 100 },
    ];
    expect(sectionAtLine(tops, 160)).toBe('measurement');
    expect(sectionAtLine([], 160)).toBeNull();
  });
});

describe('inPageTarget', () => {
  it('reads the target of links within the page only', () => {
    expect(inPageTarget('#f-pdp-sticky_atc')).toBe('f-pdp-sticky_atc');
    expect(inPageTarget('#a%20b')).toBe('a b');
    for (const href of [null, '', '#', '#%', '/#audit', 'https://example.com/#cro'])
      expect(inPageTarget(href)).toBeNull();
  });
});
