/**
 * Display currency: StoreLens shows every amount in US dollars (owner decision, 2026-12-08;
 * ADR-017).
 *
 * - An amount that is really in another currency is converted at the latest daily reference
 *   rate and marked "≈", with where the rate came from: the European Central Bank's euro
 *   reference rates (free, public, no key), plus the official US-dollar pegs of the UAE dirham
 *   and the Saudi riyal, which the ECB does not publish.
 * - An amount that cannot be converted (no published rate, or the rates are unreachable) keeps
 *   its exact value next to its ISO code ("PKR 5,000"), never another currency's sign.
 * - Billing amounts are never converted: they are what a customer is charged. Text quoted from a
 *   store's own pages is evidence and stays verbatim.
 */

export interface UsdRates {
  /** Reference date of the rates (YYYY-MM-DD, the ECB's publication day). */
  date: string;
  /** Units of each currency per one US dollar, e.g. { USD: 1, EUR: 0.92, GBP: 0.77 }. */
  perUsd: Readonly<Record<string, number>>;
}

/** Official fixed rates (units per US dollar) for currencies the ECB does not publish. */
export const USD_PEGS: Readonly<Record<string, number>> = { AED: 3.6725, SAR: 3.75 };

/** The ECB's daily euro reference rates (XML, about 30 currencies, updated each working day). */
export const ECB_DAILY_RATES_URL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml';

function code(currency: string | null | undefined): string {
  return (currency ?? 'USD').trim().toUpperCase() || 'USD';
}

/** Whether converting `currency` to US dollars needs the daily rates (not USD, not pegged). */
export function needsUsdRates(currency: string | null | undefined): boolean {
  const c = code(currency);
  return c !== 'USD' && USD_PEGS[c] === undefined;
}

/** Units of `currency` per one US dollar, or null when there is no rate for it. */
export function unitsPerUsd(
  currency: string | null | undefined,
  rates: UsdRates | null | undefined,
): number | null {
  const c = code(currency);
  if (c === 'USD') return 1;
  const rate = rates?.perUsd[c] ?? USD_PEGS[c];
  return rate !== undefined && Number.isFinite(rate) && rate > 0 ? rate : null;
}

/** `amount` (in `currency`) in US dollars, or null when it cannot be converted. */
export function toUsd(
  amount: number,
  currency: string | null | undefined,
  rates: UsdRates | null | undefined,
): number | null {
  const per = unitsPerUsd(currency, rates);
  return per === null ? null : amount / per;
}

/**
 * Intl options that never print a foreign currency sign: "$" for US dollars and the ISO code
 * for anything else ("GBP 61.04"), which only appears when an amount could not be converted or
 * must stay exact (billing).
 */
export function currencyFormatOptions(currency: string): Intl.NumberFormatOptions {
  const c = code(currency);
  return { style: 'currency', currency: c, currencyDisplay: c === 'USD' ? 'symbol' : 'code' };
}

/** "$1,234.56"; compact: "$1.2K"; an amount that could not be converted: "GBP 61.04". */
export function formatMoney(
  amount: number,
  currency: string,
  opts: { compact?: boolean; maximumFractionDigits?: number } = {},
): string {
  try {
    return new Intl.NumberFormat('en-US', {
      ...currencyFormatOptions(currency),
      ...(opts.compact ? { notation: 'compact' as const, maximumFractionDigits: 1 } : {}),
      ...(opts.maximumFractionDigits === undefined
        ? {}
        : { maximumFractionDigits: opts.maximumFractionDigits }),
    }).format(amount);
  } catch {
    // Not an ISO currency code: the number plus the code as given.
    return `${amount.toFixed(2)} ${code(currency)}`;
  }
}

function formatRateDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * The marker shown with amounts converted from `currency`, e.g. "≈ converted from GBP at the
 * European Central Bank reference rate of Dec 7, 2026". Empty when `currency` is not converted.
 */
export function conversionNote(currency: string, rates: UsdRates | null | undefined): string {
  const c = code(currency);
  if (c === 'USD') return '';
  if (rates?.perUsd[c] !== undefined)
    return `≈ converted from ${c} at the European Central Bank reference rate of ${formatRateDate(rates.date)}`;
  const peg = USD_PEGS[c];
  if (peg !== undefined)
    return `≈ converted from ${c} at the official fixed rate of ${peg} ${c} per US dollar`;
  return '';
}

/**
 * Parse the ECB's daily reference rates (rates per euro) into units per US dollar. Returns null
 * when the document has no date or no US-dollar rate.
 */
export function parseEcbRates(xml: string): UsdRates | null {
  const date = /time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(xml)?.[1];
  const perEur: Record<string, number> = { EUR: 1 };
  for (const m of xml.matchAll(/currency=['"]([A-Z]{3})['"]\s+rate=['"](\d+(?:\.\d+)?)['"]/g)) {
    const [, currency, value] = m;
    const rate = Number(value);
    if (currency && Number.isFinite(rate) && rate > 0) perEur[currency] = rate;
  }
  const usdPerEur = perEur.USD;
  if (!date || usdPerEur === undefined) return null;
  const perUsd: Record<string, number> = {};
  for (const [currency, rate] of Object.entries(perEur)) perUsd[currency] = rate / usdPerEur;
  perUsd.USD = 1;
  return { date, perUsd };
}
