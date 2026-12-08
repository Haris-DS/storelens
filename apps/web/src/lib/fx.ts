import 'server-only';
import {
  ECB_DAILY_RATES_URL,
  needsUsdRates,
  parseEcbRates,
  type UsdRates,
} from '@storelens/shared';

/** The ECB publishes once per working day; a few refreshes a day keep the rates current. */
const REVALIDATE_SECONDS = 6 * 60 * 60;
const TIMEOUT_MS = 3_000;

/**
 * The European Central Bank's latest daily reference rates, in units per US dollar (ADR-017).
 * Free and keyless; the request carries no user data. Cached by Next.js for six hours. Returns
 * null when the rates cannot be fetched: amounts then keep their exact value and ISO code.
 */
export async function getUsdRates(): Promise<UsdRates | null> {
  try {
    const res = await fetch(ECB_DAILY_RATES_URL, {
      next: { revalidate: REVALIDATE_SECONDS },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) {
      console.warn(`exchange rates unavailable (HTTP ${res.status}); amounts keep their currency`);
      return null;
    }
    const rates = parseEcbRates(await res.text());
    if (!rates) console.warn('exchange rates unreadable; amounts keep their currency');
    return rates;
  } catch {
    console.warn('exchange rates unreachable; amounts keep their currency');
    return null;
  }
}

/**
 * Rates for showing amounts in these currencies in US dollars. Nothing is fetched when every
 * currency is already USD or pegged to it (the common case).
 */
export async function usdRatesFor(
  ...currencies: Array<string | null | undefined>
): Promise<UsdRates | null> {
  return currencies.some((c) => c != null && needsUsdRates(c)) ? getUsdRates() : null;
}
