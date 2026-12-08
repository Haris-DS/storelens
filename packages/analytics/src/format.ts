import { currencyFormatOptions } from '@storelens/shared';
import type { ValueFormat } from './types';

/** Shared number formatting so KPI cards, tables and insight sentences agree. */

export function formatNumber(n: number): string {
  if (Math.abs(n) >= 100_000) {
    return new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(
      n,
    );
  }
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(n);
}

/** 0.0213 → "2.13%" (2 decimals under 10%, 1 decimal above — CVR needs the precision). */
export function formatPercent(fraction: number, digits?: number): string {
  const pct = fraction * 100;
  const d = digits ?? (Math.abs(pct) < 10 ? 2 : 1);
  return `${pct.toFixed(d)}%`;
}

export function formatCurrency(n: number, currency: string, compact = false): string {
  try {
    return new Intl.NumberFormat('en-US', {
      // "$" for dollars; any other currency shows its ISO code, never its sign (ADR-017).
      ...currencyFormatOptions(currency),
      notation: compact && Math.abs(n) >= 10_000 ? 'compact' : 'standard',
      maximumFractionDigits: compact || Math.abs(n) >= 1000 ? 0 : 2,
    }).format(n);
  } catch {
    // Unknown currency code: fall back to the number plus the code.
    return `${formatNumber(n)} ${currency}`;
  }
}

/** +0.124 → "+12.4%"; null → "—". */
export function formatDelta(delta: number | null): string {
  if (delta == null || !Number.isFinite(delta)) return '—';
  const pct = delta * 100;
  const sign = pct > 0.05 ? '+' : pct < -0.05 ? '−' : '';
  return `${sign}${Math.abs(pct).toFixed(1)}%`;
}

export function formatValue(value: number, format: ValueFormat, currency: string): string {
  switch (format) {
    case 'percent':
      return formatPercent(value);
    case 'currency':
      return formatCurrency(value, currency);
    default:
      return formatNumber(value);
  }
}

/** "2026-11-22" → "Sat, Nov 22" (UTC, so the label never shifts a day). */
export function formatDay(iso: string, withWeekday = true): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return d.toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    ...(withWeekday ? { weekday: 'short' } : {}),
  });
}

/** "40% below" / "25% above" for relative comparisons in sentences. */
export function describeRelative(rel: number): string {
  const pct = Math.round(Math.abs(rel) * 100);
  return rel < 0 ? `${pct}% below` : `${pct}% above`;
}
