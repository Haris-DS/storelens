/** Price text detection and parsing. Conservative by design. */

const CURRENCY_SYMBOLS =
  '\\$|€|£|¥|₹|₩|₪|₺|₴|₦|₱|฿|zł|kr\\.?|Rs\\.?|R\\$|CHF|AED|SAR|QAR|KWD|PKR|INR|USD|EUR|GBP|CAD|AUD|NZD|SGD|HKD|JPY|CNY|MXN|BRL|ZAR|SEK|NOK|DKK|PLN|CZK|HUF|TRY|ILS|THB|MYR|IDR|PHP|VND|KRW|TWD|NGN|KES|EGP';

/** "$29.99", "29,99 €", "Rs. 1,299", "USD 20", "20.00 USD" … */
export const PRICE_RE = new RegExp(
  `(?:(?:${CURRENCY_SYMBOLS})\\s?\\d{1,3}(?:[.,\\s]\\d{3})*(?:[.,]\\d{1,2})?)|(?:\\d{1,3}(?:[.,\\s]\\d{3})*(?:[.,]\\d{1,2})?\\s?(?:${CURRENCY_SYMBOLS})(?![a-z]))`,
  'i',
);

export const PRICE_RE_GLOBAL = new RegExp(PRICE_RE.source, 'gi');

export function looksLikePrice(text: string): boolean {
  return PRICE_RE.test(text);
}

/** Parse the first price in a string to a number (major units). Returns null when none. */
export function parsePrice(text: string): number | null {
  const m = PRICE_RE.exec(text);
  if (!m) return null;
  const digits = m[0].replace(new RegExp(`(${CURRENCY_SYMBOLS})`, 'gi'), '').replace(/\s/g, '');
  // Decide the decimal separator: the last separator with exactly 1–2 trailing digits.
  const lastSep = Math.max(digits.lastIndexOf('.'), digits.lastIndexOf(','));
  let normalized: string;
  if (lastSep >= 0 && digits.length - lastSep - 1 <= 2) {
    normalized = `${digits.slice(0, lastSep).replace(/[.,]/g, '')}.${digits.slice(lastSep + 1)}`;
  } else {
    normalized = digits.replace(/[.,]/g, '');
  }
  const value = Number.parseFloat(normalized);
  return Number.isFinite(value) ? value : null;
}

/** Count distinct price strings in a text. */
export function countPrices(text: string): number {
  return new Set(Array.from(text.matchAll(PRICE_RE_GLOBAL)).map((m) => m[0].replace(/\s/g, '')))
    .size;
}

/** Class names that usually mark a compare-at (struck-through) price. */
export const COMPARE_AT_CLASS_RE =
  /compare|was-price|old-price|regular-price|price--on-sale|price__sale|original|strike|rrp|msrp/i;

/**
 * Text that states a saving: "Save 20%", "Save $10", "-20%", "20% off", "You save …".
 * Note: `%` is a non-word character, so a trailing `\b` would never match at end of string;
 * use an explicit non-word/end lookahead instead.
 */
export const SAVINGS_RE =
  /(?:^|[^\w])(save\s*[$€£]?\d+(?:[.,]\d+)?\s*%?|-\s?\d+\s*%|\d+\s*%\s*off|you save)(?=[^\w]|$)/i;
