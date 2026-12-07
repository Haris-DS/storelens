/**
 * Text patterns used by checks. Multilingual where cheap; English is the primary target.
 * Keep patterns conservative: a false "pass" hides a real problem from the merchant.
 *
 * Word edges: `\b` only knows ASCII letters, so it never matches next to "é", Cyrillic or
 * Arabic (`\bдобавить в корзину\b` can never match). Multilingual patterns use the `u` flag
 * with `(?<![\p{L}\p{M}\p{N}_])` … `(?![\p{L}\p{M}\p{N}_])` instead, which behaves exactly like
 * `\b` on English text. Chinese and Japanese do not separate words, so they get no edge at all.
 */

export const ADD_TO_CART_RE =
  /(?<![\p{L}\p{M}\p{N}_])(add to (cart|bag|basket)|add to cart|buy (it )?now|buy now|purchase|pre-?order|in den warenkorb|ajouter au panier|añadir al carrito|agregar al carrito|aggiungi al carrello|adicionar ao carrinho|toevoegen aan winkelwagen|lägg i varukorgen|добавить в корзину|أضف إلى السلة)(?![\p{L}\p{M}\p{N}_])|カートに(入れる|追加)|加入购物车|添加到购物车|加入購物車/iu;

export const SOLD_OUT_RE =
  /(?<![\p{L}\p{M}\p{N}_])(sold out|out of stock|unavailable|notify me|back in stock|ausverkauft|épuisé|agotado)(?![\p{L}\p{M}\p{N}_])/iu;

export const CHECKOUT_RE =
  /\b(check ?out|proceed to checkout|zur kasse|passer la commande|finalizar compra)\b/i;

export const VIEW_CART_RE = /\b(view (cart|bag|basket)|go to cart|cart|bag|basket)\b/i;

export const SHIPPING_RE =
  /(?<![\p{L}\p{M}\p{N}_])(shipping|delivery|dispatch|ships? (in|within|from|free)|versand|livraison|envío|spedizione)(?![\p{L}\p{M}\p{N}_])/iu;

export const FREE_SHIPPING_RE =
  /(?<![\p{L}\p{M}\p{N}_])(free (standard |express |worldwide |uk |us |eu )?(shipping|delivery)|ships? free|kostenloser versand|livraison (gratuite|offerte)|envío gratis)(?![\p{L}\p{M}\p{N}_])/iu;

/** "Free shipping on orders over $50", "Spend $25 more for free shipping" … */
export const FREE_SHIPPING_THRESHOLD_RE =
  /free (shipping|delivery)[^.!?\n]{0,40}?(over|above|from|on orders? (over|above|of)|orders? \+?)\s*([$€£¥₹]|[A-Z]{3}\s?)?\s?(\d[\d,.]*)|(spend|add)\s+([$€£¥₹]|[A-Z]{3}\s?)?\s?(\d[\d,.]*)[^.!?\n]{0,40}?free (shipping|delivery)|([$€£¥₹]|[A-Z]{3}\s?)?\s?(\d[\d,.]*)\s*(away from|more (for|to get|to unlock|until)|to (get|unlock|qualify for)) free (shipping|delivery)/i;

export const RETURNS_RE =
  /(?<![\p{L}\p{M}\p{N}_])(returns?|refunds?|exchanges?|money[- ]back|30[- ]day|60[- ]day|90[- ]day|rückgabe|retours?|devoluci[oó]n(es)?|reso)(?![\p{L}\p{M}\p{N}_])/iu;

export const GUARANTEE_RE =
  /(?<![\p{L}\p{M}\p{N}_])(guarantee[ds]?|warranty|risk[- ]free|satisfaction|money[- ]back|garantie|garantía|garanzia)(?![\p{L}\p{M}\p{N}_])/iu;

export const SECURE_PAYMENT_RE =
  /\b(secure (checkout|payment|payments|transactions?)|ssl|encrypted|100% secure|safe (checkout|payment)|pci)\b/i;

export const DELIVERY_ESTIMATE_RE =
  /\b(estimated (delivery|arrival|shipping)|get it by|arrives? (by|between|in)|delivery (by|between|in|estimate|date|time)|order (within|in the next|by)[^.!?\n]{0,60}(to receive|for delivery|get it)|ships? (within|in) \d|\d+[-–]\d+ (business |working )?days|\d+ (business |working )?days)\b/i;

export const CONTACT_RE =
  /\b(contact( us)?|customer (service|support|care)|help ?(center|centre|desk)?|support|get in touch|kontakt|contactez|contacto)\b/i;

export const CHAT_RE = /\b(live ?chat|chat with us|chat now|message us|whatsapp|messenger)\b/i;

export const REVIEWS_RE =
  /(?<![\p{L}\p{M}\p{N}_])(reviews?|ratings?|stars?|testimonials?|rated|trustpilot|bewertungen|avis|reseñas|recensioni)(?![\p{L}\p{M}\p{N}_])/iu;

export const SEARCH_RE = /\b(search|suche|recherche|buscar|cerca)\b/i;

export const SALE_BADGE_RE =
  /^\s*(sale|save\s*\d+%?|-\s?\d+%|\d+%\s*off|new( arrival)?|best ?seller|bestselling|popular|trending|limited|low stock|only \d+ left|sold out|hot|top rated|staff pick|exclusive)(?=[^\w]|$)/i;

export const QUICK_ADD_RE = /\b(quick (add|view|buy|shop)|add to cart|add to bag|\+ add|add)\b/i;

export const FILTER_RE = /\b(filter|filters|refine|refine by|narrow by|filtern|filtrer|filtrar)\b/i;
export const SORT_RE =
  /\b(sort( by)?|sortieren|trier|ordenar|featured|best selling|price, low to high|price: low to high|alphabetically)\b/i;

export const URGENCY_RE =
  /\b(only \d+ left|\d+ left in stock|low stock|selling fast|almost gone|hurry|limited time|ends (in|soon|tonight|today)|offer ends|sale ends|\d+ people (are )?(viewing|looking)|\d+ sold (in|today)|last chance)\b/i;

/** Words that put a time on a running clock: "ends in 09:59", "time left: 14:59". */
const COUNTDOWN_CUE = String.raw`(?<![\p{L}\p{N}_])(?:(?:ends?|ending|expires?|closes?)\s+in|time\s+(?:left|remaining)|remaining|left|countdown|hurry|within|reserved\s+for)\s*[:!-]?\s*`;
/** Not part of a longer number or word ("112:30:45", "v2:30"). */
const NUM_START = String.raw`(?<![\p{L}\p{N}_:.,])`;
/** Duration units, short ("2h 15m") or long ("2 hours 15 minutes"). */
const DAYS = String.raw`(?:d|days?)`;
const HOURS = String.raw`(?:h|hrs?|hours?)`;
const MINUTES = String.raw`(?:m|mins?|minutes?)`;
const SECONDS = String.raw`(?:s|secs?|seconds?)`;
/** "14 hours", "14h", followed by an optional ":" or "," separator. */
const amount = (unit: string) => String.raw`\d{1,3}\s*${unit}(?![\p{L}])\s*[:,]?\s*`;
/** Units that follow each other in a countdown, with the first unit's one-letter form. */
const UNIT_PAIRS: [letter: string, unit: string, next: string][] = [
  ['d', DAYS, HOURS],
  ['h', HOURS, MINUTES],
  ['m', MINUTES, SECONDS],
];

/**
 * A running countdown timer: "02:14:33", "Sale ends in 09:59", "09:59 left", "2h 15m",
 * "1d 4h 22m", "02 days 14 hours 33 minutes", "order within 2 hours 15 minutes".
 *
 * Times of day are not countdowns, so these do not match: opening hours ("Mon–Fri
 * 9:00–17:00"), dispatch cut-offs ("order before 2:00pm / by 14:00 for same-day dispatch")
 * and durations without a cue ("battery life 12 hours 30 minutes").
 */
export const COUNTDOWN_RE = new RegExp(
  [
    // H:MM:SS on its own, unless it reads as a clock time ("at 10:00:00", "10:00:00 pm", ranges).
    String.raw`${NUM_START}(?<!(?:at|by|before|until|till|from|after|between|to|[-–—])\s*)\d{1,2}\s?:\s?\d{2}\s?:\s?\d{2}(?!\d)(?!\s*(?:[ap]\.?\s?m(?![\p{L}])|[-–—]\s*\d|to\s+\d))`,
    // MM:SS or H:MM right after a cue ("ends in 09:59") or before "left" / "remaining".
    String.raw`${COUNTDOWN_CUE}\d{1,2}\s?:\s?\d{2}(?!\d)(?!\s*[ap]\.?\s?m(?![\p{L}]))`,
    String.raw`${NUM_START}\d{1,2}\s?:\s?\d{2}(?:\s?:\s?\d{2})?\s*(?:mins?\s+|minutes\s+)?(?:left|remaining)(?![\p{L}])`,
    // Short units in a row: "2h 15m", "1d 4h", "15m 30s" (the first unit is a single letter).
    ...UNIT_PAIRS.map(
      ([letter, , next]) =>
        String.raw`${NUM_START}\d{1,3}\s*${letter}(?![\p{L}])\s*[:,]?\s*\d{1,2}\s*${next}(?![\p{L}])`,
    ),
    // Three units in a row: "2 days 14 hours 33 minutes", "14 hrs 33 mins 10 secs".
    String.raw`${NUM_START}${amount(DAYS)}${amount(HOURS)}${amount(MINUTES)}`,
    String.raw`${NUM_START}${amount(HOURS)}${amount(MINUTES)}${amount(SECONDS)}`,
    // Two units right after a cue: "ends in 2 hours 15 minutes", "order within 2 hrs 15 mins".
    ...UNIT_PAIRS.map(([, unit, next]) => COUNTDOWN_CUE + amount(unit) + amount(next)),
  ].join('|'),
  'iu',
);

/** A cart that shows no products ("Your cart is empty"), in the languages we match above. */
export const EMPTY_CART_RE =
  /(?<![\p{L}\p{M}\p{N}_])((your )?(shopping )?(cart|bag|basket) is (currently )?empty|there are no (items|products) in your (cart|bag|basket)|no (items|products) in (your )?(shopping )?(cart|bag|basket)|ihr warenkorb ist leer|dein warenkorb ist leer|votre panier est vide|tu carrito está vacío|su carrito está vacío|il tuo carrello è vuoto|seu carrinho está vazio|uw winkelwagen is leeg|je winkelwagen is leeg|din varukorg är tom|ваша корзина пуста|корзина пуста|سلة التسوق فارغة|سلتك فارغة)(?![\p{L}\p{M}\p{N}_])|カートは空です|カートに商品がありません|购物车是空的|您的购物车为空|購物車是空的/iu;

export const UPSELL_RE =
  /\b(you may also like|you might also like|pairs? well with|goes well with|complete the look|frequently bought together|customers also (bought|viewed|purchased)|recommended for you|related products|complementary products|complete your (order|set)|add[- ]ons?|people also bought|bought together|don'?t forget|upgrade your order|add to your order)\b/i;

export const BUNDLE_RE =
  /\b(bundle( and save| & save)?|buy \d+,? (get|save)|save \d+% when you buy|quantity (discount|break)|volume (discount|pricing)|multi[- ]?buy|buy more,? save more|\d+ for [$€£]\d|(\d+)[- ]pack|build your (own )?(bundle|box|set|kit)|starter (kit|set|bundle)|value (pack|set))\b/i;

export const GIFT_RE =
  /\b(gift ?wrap(ping)?|gift (note|message|receipt|option|box|card)|add a gift|is this a gift|send as a gift)\b/i;

export const POLICY_PATHS = {
  shipping:
    /\/policies\/shipping-policy|\/(pages|help|faqs?|support)\/[^?#]*(shipping|delivery|versand|livraison|envio)/i,
  returns:
    /\/policies\/refund-policy|\/(pages|help|faqs?|support)\/[^?#]*(return|refund|exchange|rückgabe|retour|devolucion)|\/\/(returns|exchanges?)\./i,
  privacy:
    /\/policies\/privacy-policy|\/(pages|help|faqs?|support)\/[^?#]*(privacy|datenschutz|confidentialite|privacidad)/i,
  terms: /\/policies\/terms-of-service|\/pages\/[^/?#]*(terms|agb|conditions)/i,
  contact: /\/pages\/[^/?#]*(contact|kontakt|contacto)|\/contact|^mailto:/i,
} as const;

export const POLICY_TEXT = {
  shipping:
    /(?<![\p{L}\p{M}\p{N}_])(shipping|delivery|versand|livraison|envío|envios)(?![\p{L}\p{M}\p{N}_])/iu,
  returns:
    /(?<![\p{L}\p{M}\p{N}_])(returns?|refunds?|exchanges?|rückgabe|retours?|devoluciones)(?![\p{L}\p{M}\p{N}_])/iu,
  privacy:
    /(?<![\p{L}\p{M}\p{N}_])(privacy|datenschutz|confidentialité|privacidad)(?![\p{L}\p{M}\p{N}_])/iu,
  terms: /\b(terms|agb|conditions)\b/i,
  contact: /\b(contact|kontakt|contacto|get in touch|help|support)\b/i,
} as const;

export const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i;
export const PHONE_RE = /(\+?\d[\d\s().-]{7,}\d)/;

export function normalizeText(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

/** Whether the text looks like a short label (badge/button) rather than a paragraph. */
export function isShortLabel(s: string, max = 40): boolean {
  const t = normalizeText(s);
  return t.length > 0 && t.length <= max;
}

/** Count words. */
export function wordCount(s: string): number {
  const t = normalizeText(s);
  return t ? t.split(' ').length : 0;
}

/** First match of a regex in text, as a trimmed snippet with some context. */
export function snippetAround(text: string, re: RegExp, context = 60): string | undefined {
  const m = re.exec(text);
  if (!m || m.index === undefined) return undefined;
  const start = Math.max(0, m.index - context);
  const end = Math.min(text.length, m.index + m[0].length + context);
  return normalizeText(text.slice(start, end));
}
