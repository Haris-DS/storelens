import type { ElementSnapshot } from '@storelens/shared';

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

/** Text the shopper sees crossed out. */
export function isStruck(e: ElementSnapshot): boolean {
  return e.struck === true || e.tag === 's' || e.tag === 'del' || e.tag === 'strike';
}

/** A price shown as the old one: a crossed-out tag or style, or a telling class name. */
export function isCompareAtPrice(e: ElementSnapshot): boolean {
  return isStruck(e) || e.classes.some((c) => COMPARE_AT_CLASS_RE.test(c));
}

/** One price with nothing else but words like "From" or "Now": not "SAVE $10" or "over $50". */
export function isPlainPrice(text: string): boolean {
  if (countPrices(text) !== 1) return false;
  const rest = text
    .replace(PRICE_RE_GLOBAL, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return (
    rest === '' ||
    /^(?:(?:from|now|only|just|price|sale|regular|total|each|usd|cad|aud|nzd|gbp|eur) ?)+$/i.test(
      rest,
    )
  );
}

/** Words that can stand before a price without changing it, in the languages we see most. */
const PRICE_WORDS =
  'from|now|only|just|price|sale|regular|total|each|ab|nur|jetzt|preis|dès|à partir de|prix|desde|precio|ahora|da|prezzo|vanaf|nu|prijs|fra|från|pris';

/** How shops write currencies that PRICE_RE does not know, next to the ISO codes. */
const LOCAL_CURRENCY_RE =
  /^(?:[a-z]{0,3}\p{Sc}[a-z]{0,2}|kč|ft|lei|leu|лв|ден|дин|din|руб|р|грн|сум|сўм|тг|kn|km|tl|rm|rp|tk|s\/|nu|br|lek|bs|dhs?|dt|[ktu]sh|f?cfa|د\.إ|ر\.س|د\.ك|د\.ب|ر\.ق|ر\.ع|ج\.م)\.?$/iu;
const ISO_CURRENCIES = new Set(Intl.supportedValuesOf('currency'));
const isCurrency = (token: string): boolean =>
  LOCAL_CURRENCY_RE.test(token) || ISO_CURRENCIES.has(token);

/** A number as prices are written: with groups of three, with cents, or neither. */
const NUMBER = "\\d{1,3}(?:[.,\\s'\\u2019]\\d{3})+(?:[.,]\\d{1,2})?|\\d+(?:[.,]\\d{1,2})?";
const numberIn = (written: string): number | null =>
  parsePrice(`$${written.replace(/['’]/g, ',')}`);

/** One number with at most a short word or sign on each side: "৳ 1,200", "299,-", "2 days". */
const BARE_PRICE_RE = new RegExp(
  `^(?:(?:${PRICE_WORDS})[\\s:]+)*(?:([^\\d\\s]{1,5})\\s?)?(${NUMBER})(?:[.,:]?[-–])?(?:\\s?([^\\d\\s]{1,5}))?$`,
  'iu',
);

/**
 * The amount in a price element whose currency PRICE_RE does not know, or that names none:
 * "29.95", "৳ 1,200", "ab 29,95". Null when the text only has a number in it, such as "Ships in 2
 * days". `productPrice` counts whatever the words around it, when it is written with cents or
 * thousands, which counts of days and pieces are not.
 */
export function bareAmountIn(
  text: string,
  productPrice?: number,
): { amount: number; plain: boolean } | null {
  const oneLine = text.replace(/\s+/g, ' ').replace(/^[\s(*~|]+|[\s)*~|]+$/g, '');
  const m = BARE_PRICE_RE.exec(oneLine);
  const amount = m?.[2] === undefined ? null : numberIn(m[2]);
  if (m && amount !== null) {
    // Rand, quetzal and lempira are one letter before the number. After it, "L" is litres.
    const before = m[1] === undefined || /^[RQL]$/.test(m[1]) || isCurrency(m[1]);
    if (before && (m[3] === undefined || isCurrency(m[3]))) return { amount, plain: true };
  }
  if (productPrice === undefined) return null;
  const written = oneLine.match(new RegExp(`(?<![\\d.,])(?:${NUMBER})(?![.,]?\\d)`, 'gu')) ?? [];
  return written.some((n) => /\D/.test(n) && numberIn(n) === productPrice)
    ? { amount: productPrice, plain: false }
    : null;
}

const UNIT_PRICE_OF = (unit: string): string =>
  `(?:${PRICE_RE.source})\\s?(?:\\/|an? |per |each )\\s?(?:\\d+\\s?)?(?:${unit})s?\\b`;

/** A price for part of the product, such as "$1.00/day" or "$0.50 per serving". */
export const UNIT_PRICE_RE = new RegExp(
  UNIT_PRICE_OF(
    'day|night|serving|scoop|dose|use|wash|cup|capsule|tablet|gumm(?:y|ies)|pill|stick|sachet|unit|count|ct|piece|ml|cl|l|g|kg|oz|fl\\.? ?oz|lb',
  ),
  'i',
);

/** A price per container. It is the full price when the product is one container. */
const CONTAINER_PRICE_RE = new RegExp(
  UNIT_PRICE_OF('bottle|jar|bag|pouch|can|tub|box|pack|packet|tube'),
  'i',
);

/**
 * The amounts in a text that are prices for part of the product, in major units. A price per
 * container counts unless it is `productPrice`, what the whole product costs.
 */
export function unitAmountsIn(text: string, productPrice?: number): number[] {
  const all = (re: RegExp) =>
    Array.from(text.matchAll(new RegExp(re.source, 'gi')))
      .map((m) => parsePrice(m[0]))
      .filter((n): n is number => n !== null);
  return [...all(UNIT_PRICE_RE), ...all(CONTAINER_PRICE_RE).filter((n) => n !== productPrice)];
}

/**
 * Amounts that words around them make a saving, a threshold, a gift, a delivery fee, a part payment
 * or an old price.
 */
const OTHER_AMOUNT_RE = new RegExp(
  `(?<!\\bfree )\\b(?:shipping|delivery|postage)(?: (?:from|fee|costs?|is|for|only))*:?\\s*(?:${PRICE_RE.source})|\\b(?:payments?|instal?lments?) of\\s*(?:${PRICE_RE.source})|\\b(?:sav(?:e|es|ings?)|over|above|under|below|spend|worth|valued at|was|were|compare at|retail|msrp|rrp|minimum|up to)\\b(?: (?:of|price|at))?:?\\s*(?:${PRICE_RE.source})|(?:${PRICE_RE.source})\\s?(?:\\+|off\\b|or more\\b|and up\\b|value\\b|credit\\b|savings?\\b|minimum\\b|(?:flat )?(?:shipping|delivery|postage)\\b(?! incl))`,
  'gi',
);

/**
 * The amounts in a text that can be what the product costs: "$29.95" in "$29.95 · Free shipping",
 * and none in "$0.97/day", "SAVE $10" or "Free shipping over $50".
 */
export function sellingAmountsIn(text: string, productPrice?: number): number[] {
  const units = unitAmountsIn(text, productPrice);
  return Array.from(text.replace(OTHER_AMOUNT_RE, ' ').matchAll(PRICE_RE_GLOBAL))
    .map((m) => parsePrice(m[0]))
    .filter((n): n is number => n !== null && !units.includes(n));
}

/**
 * Text that states a saving: "Save 20%", "Save $10", "-20%", "20% off", "You save …".
 * Note: `%` is a non-word character, so a trailing `\b` would never match at end of string;
 * use an explicit non-word/end lookahead instead.
 */
export const SAVINGS_RE =
  /(?:^|[^\w])(save\s*[$€£]?\d+(?:[.,]\d+)?\s*%?|-\s?\d+\s*%|\d+\s*%\s*off|you save)(?=[^\w]|$)/i;
