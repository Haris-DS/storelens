import type { FocusItem } from '@storelens/analytics';
import type { FindingView } from '@storelens/shared';

/**
 * "Your growth plan": the audit's actionable findings grouped into three phases a developer can
 * quote for, with rough effort in hours and how each phase is measured. Hours are planning
 * estimates from each check's effort rating, not a quote; no revenue outcome is promised.
 */
export interface PlanItem {
  title: string;
  /** Anchor to the full issue, when the item is an audit finding. */
  checkId: string | null;
  hours: [number, number];
  /** Why it is in this phase, in a few words. */
  note: string;
}

export interface PlanPhase {
  key: 'quick-wins' | 'conversion' | 'growth';
  title: string;
  timeframe: string;
  goal: string;
  items: PlanItem[];
  hours: [number, number];
  measure: string;
}

export interface GrowthPlan {
  phases: PlanPhase[];
  hours: [number, number];
  itemCount: number;
}

/** Effort 1–5 (check rating) → rough implementation hours. */
const HOURS_BY_EFFORT: Record<number, [number, number]> = {
  1: [0.5, 1],
  2: [1, 3],
  3: [3, 6],
  4: [8, 16],
  5: [16, 32],
};

const MAX_ITEMS = { 'quick-wins': 6, conversion: 8, growth: 6 } as const;

function hoursFor(effort: number): [number, number] {
  return HOURS_BY_EFFORT[Math.max(1, Math.min(5, Math.round(effort)))] ?? [2, 4];
}

function sum(items: PlanItem[]): [number, number] {
  return items.reduce<[number, number]>(
    (acc, i) => [acc[0] + i.hours[0], acc[1] + i.hours[1]],
    [0, 0],
  );
}

function marketHours(title: string): [number, number] {
  if (/storefront/i.test(title)) return [6, 12];
  if (/^offer /i.test(title)) return [1, 3];
  return [2, 4];
}

const findingTitle = (f: FindingView) => f.personalizedTitle ?? f.title;

export function buildGrowthPlan(input: {
  findings: FindingView[];
  /** Share-ranked multi-country fixes, when the merchant sells in several countries. */
  marketFocus?: FocusItem[] | null;
}): GrowthPlan {
  const actionable = input.findings
    .filter((f) => f.status === 'fail' || f.status === 'warning')
    .sort((a, b) => b.priorityScore - a.priorityScore || b.impact - a.impact);
  const used = new Set<string>();
  const take = (f: FindingView, note: string): PlanItem => {
    used.add(f.id);
    return { title: findingTitle(f), checkId: f.checkId, hours: hoursFor(f.effort), note };
  };

  const quick = actionable
    .filter((f) => f.effort <= 2)
    .slice(0, MAX_ITEMS['quick-wins'])
    .map((f) => take(f, f.status === 'fail' ? 'Low effort, clear fix' : 'Low effort polish'));

  const conversion = actionable
    .filter((f) => !used.has(f.id) && f.impact >= 3)
    .slice(0, MAX_ITEMS.conversion)
    .map((f) => take(f, f.isAov ? 'Raises order value' : 'Removes a conversion blocker'));

  const growth: PlanItem[] = (input.marketFocus ?? [])
    .filter((m) => m.priority === 'high' || m.reach >= 20)
    .slice(0, 3)
    .map((m) => ({
      title: m.title,
      checkId: null,
      hours: marketHours(m.title),
      note: `Reaches ${m.reach}% of sales (${m.markets.map((x) => x.name).join(', ')})`,
    }));
  for (const f of actionable) {
    if (growth.length >= MAX_ITEMS.growth) break;
    if (used.has(f.id)) continue;
    growth.push(take(f, f.isAov ? 'Order-value growth' : 'Further improvement'));
  }

  const phases: PlanPhase[] = [
    {
      key: 'quick-wins' as const,
      title: 'Quick wins',
      timeframe: 'Week 1',
      goal: 'Fix the low-effort issues first so shoppers stop hitting them right away.',
      items: quick,
      hours: sum(quick),
      measure:
        'Add-to-cart rate and checkout starts, 2 weeks before vs 2 weeks after (Shopify Analytics).',
    },
    {
      key: 'conversion' as const,
      title: 'Conversion sprint',
      timeframe: 'Weeks 2–4',
      goal: 'Rework the product page, cart and trust signals where the audit found the biggest gaps.',
      items: conversion,
      hours: sum(conversion),
      measure:
        'Conversion rate and cart-to-checkout rate; A/B test the larger changes where traffic allows.',
    },
    {
      key: 'growth' as const,
      title: 'Growth & markets',
      timeframe: 'Month 2',
      goal: 'Grow order value and the markets you sell in, with tested changes.',
      items: growth,
      hours: sum(growth),
      measure: 'Average order value, revenue per visitor and conversion per country.',
    },
  ].filter((p) => p.items.length > 0);

  const total = phases.reduce<[number, number]>(
    (acc, p) => [acc[0] + p.hours[0], acc[1] + p.hours[1]],
    [0, 0],
  );
  return {
    phases,
    hours: total,
    itemCount: phases.reduce((n, p) => n + p.items.length, 0),
  };
}

/** "6–14 h" style label; whole days above 16 hours. */
export function hoursLabel([lo, hi]: [number, number]): string {
  const round = (n: number) => (n < 2 ? Math.round(n * 2) / 2 : Math.round(n));
  if (hi > 16) return `${Math.max(1, Math.round(lo / 8))}–${Math.round(hi / 8)} days`;
  return `${round(lo)}–${round(hi)} h`;
}
