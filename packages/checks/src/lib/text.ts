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

/**
 * Wording about when an order arrives: "Arrives in 3–5 business days", "Get it by Friday",
 * "Estimated delivery". It counts as an estimate only with a time (`TIME_PROMISE_RE`).
 */
export const ARRIVAL_RE =
  /\b(arrives?|arriving) (in|by|on|between|within|from|today|tomorrow)\b|\bget it (by|on|between|in|within|today|tomorrow)\b|\breceive (it|your order|them)? ?(by|on|between|in|within)\b|\b(estimated|expected) (delivery|arrival)\b|\bdelivery (estimate|date|by|on|between|in|within|time)\b|\bdeliver(ed|s)? (by|on|between|in|within)\b|\b(at|to) your (door|doorstep) (by|in|within)\b/i;

const MONTH =
  '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const COUNT = '(?:\\d+|an?|one|two|three|four|five|six|seven|eight|nine|ten)';

/**
 * A date, range or time a shopper can plan around: "3–5 business days", "24 hours", "a week",
 * "tomorrow", "Friday", "Nov 7", "7 November", "11/07".
 */
export const TIME_PROMISE_RE = new RegExp(
  [
    `\\b${COUNT}(?:\\s?(?:[-–—]|to|or)\\s?${COUNT})?\\+?\\s?(?:business |working )?(?:hours?|hrs?|days?|weeks?)\\b`,
    '\\b(?:today|tonight|tomorrow|overnight|next[- ](?:business |working )?day|same[- ]day)\\b',
    '\\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\\b',
    `\\b${MONTH}\\.? \\d{1,2}\\b`,
    `\\b\\d{1,2}(?:st|nd|rd|th)? ${MONTH}\\b`,
    '\\b\\d{1,2}/\\d{1,2}\\b',
  ].join('|'),
  'i',
);

/** A delivery date, estimate or time named as the subject: "Delivery date", "Estimated arrival time". */
const ESTIMATE_SUBJECT =
  '(?:(?:estimated|expected) )?(?:delivery|arrival|shipping) (?:dates?|estimates?|times?|windows?)';

/**
 * A delivery-date widget that has no date to show: "Delivery estimate unavailable", "Enter your
 * zip code to see your delivery date". Whether shoppers see a date depends on what they enter or
 * where they are, which a capture cannot tell.
 */
export const ESTIMATE_UNAVAILABLE_RE = new RegExp(
  `\\b${ESTIMATE_SUBJECT}\\b[^.!?]{0,30}\\b(?:unavailable|not available|unknown|could ?n[o'’]t be (?:calculated|estimated|determined|found))\\b|\\b(?:enter|add|provide) (?:your |a )?(?:zip|zip code|postcode|post code|postal code|pin ?code|location|address)\\b[^.!?]{0,40}\\b(?:delivery|arrival)\\b`,
  'i',
);

/** A delivery date left to checkout: "Delivery date calculated at checkout". */
export const ESTIMATE_AT_CHECKOUT_RE = new RegExp(
  `\\b${ESTIMATE_SUBJECT}\\b[^.!?]{0,40}\\b(?:at|during|in) checkout\\b`,
  'i',
);

/**
 * A recurring subscription schedule: "Delivered every 30 days", "Ships monthly". "Every day" alone
 * is how often a product is used ("Take it every day for 90 days"), not how often it is delivered.
 */
export const DELIVERY_CADENCE_RE =
  /\b(every|each) (?:(?:\d+|other|two|three|four|six|eight|twelve) ?days?|(?:\d+|other|two|three|four|six|eight|twelve)? ?(?:weeks?|months?))\b|\bevery (mon|tues|wednes|thurs|fri|satur|sun)day\b|\b(delivered|delivery|deliveries|ships?|shipped|shipments?) (monthly|weekly|quarterly|bi-?weekly|bi-?monthly)\b|\b(monthly|weekly|quarterly) (delivery|deliveries|shipments?)\b/i;

/** A return-policy window: "30-day returns", "Return within 30 days". */
export const RETURN_WINDOW_RE = /\b(returns?|returned|refunds?|exchanges?|money[- ]back)\b/i;

/** When an order leaves the warehouse: "Ships within 2 days", "Dispatched today". */
export const DISPATCH_RE =
  /\b(ships?|dispatch(es|ed)?|shipped|processed) (with)?in \d|\b(ships?|dispatch(es|ed)?) (today|tomorrow|same[- ]day|next[- ](business )?day)\b|\bsame[- ]day (dispatch|shipping)\b|\bleaves (our|the) warehouse\b|\ballow \d+[^.!?]{0,40}\b(to ship|to be shipped|to be dispatched|for processing|to process)\b/i;

/**
 * Transit time as a range ("Free shipping: 3–5 business days") or a delivery date
 * ("Delivery: Nov 7 – Nov 10"). Checked after schedules, so "Delivery every Monday" is not one.
 */
const TRANSIT_RE =
  /\b(shipping|delivery)\b[^.!?]{0,40}\b\d+ ?(?:[-–]|to) ?\d+ (business |working )?days?\b|\b\d+ ?(?:[-–]|to) ?\d+ (business |working )?days?\b[^.!?]{0,20}\b(shipping|delivery)\b|\b(delivery|delivered|arrival)\b[^.!?]{0,20}\b(mon|tue|wed|thu|fri|sat|sun|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,? \d{1,2}\b/i;

/**
 * Shipping information in the text: shipping wording, or when the order ships or arrives.
 * Sentences that only give a subscription schedule ("Delivery every 30 days" says how often) or
 * stand in for a delivery date ("Delivery date calculated at checkout") do not count.
 */
export function mentionsShipping(text: string): boolean {
  return text.split(/[.!?;•·|\n]+/).some((s) => {
    const kind = classifyDeliveryText(s);
    if (kind === 'arrival' || kind === 'dispatch') return true;
    if (kind === 'cadence' || kind === 'unavailable' || kind === 'deferred') return false;
    return SHIPPING_RE.test(s);
  });
}

/**
 * `unavailable`: a delivery-date widget with no date to show. `deferred`: the date is left to
 * checkout. Neither is an arrival estimate.
 */
export type DeliveryTextKind =
  'arrival' | 'dispatch' | 'cadence' | 'returns' | 'unavailable' | 'deferred';

const DELIVERY_KIND_RANK: Record<DeliveryTextKind, number> = {
  arrival: 3,
  dispatch: 2,
  cadence: 1,
  returns: 1,
  unavailable: 1,
  deferred: 1,
};

/**
 * What a piece of delivery wording tells a shopper, sentence by sentence: when the order
 * arrives (with a date, range or time), when it ships, a recurring subscription schedule, a
 * returns window, or a placeholder where a date would be. The most useful kind in the text wins
 * (arrival, then dispatch). Null when it says none of these.
 */
export function classifyDeliveryText(text: string): DeliveryTextKind | null {
  let best: DeliveryTextKind | null = null;
  // A full stop ends a sentence only before a capital, so "Nov. 7" and "$4.99" stay whole.
  for (const raw of text.split(/(?<=[.!?])\s+(?=\p{Lu})|[;•·|\n]+/u)) {
    const sentence = raw.trim();
    if (!sentence) continue;
    let kind: DeliveryTextKind | null = null;
    if (ESTIMATE_UNAVAILABLE_RE.test(sentence)) kind = 'unavailable';
    else if (ESTIMATE_AT_CHECKOUT_RE.test(sentence)) kind = 'deferred';
    else if (ARRIVAL_RE.test(sentence) && TIME_PROMISE_RE.test(sentence)) kind = 'arrival';
    else if (DELIVERY_CADENCE_RE.test(sentence)) kind = 'cadence';
    else if (RETURN_WINDOW_RE.test(sentence)) kind = 'returns';
    else if (DISPATCH_RE.test(sentence)) kind = 'dispatch';
    else if (TRANSIT_RE.test(sentence)) kind = 'arrival';
    if (kind && (!best || DELIVERY_KIND_RANK[kind] > DELIVERY_KIND_RANK[best])) best = kind;
  }
  return best;
}

const NUMBER_WORDS: Record<string, number> = {
  single: 1,
  one: 1,
  two: 2,
  twin: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  eight: 8,
  ten: 10,
  twelve: 12,
};

const PACK_UNITS =
  'bottles?|jars?|tubs?|tins?|cans?|bags?|boxes|box|packs?|pairs?|units?|pouches|pouch|cartons?|sets?';

/** "6 Bottles", "Two jars", "3-pack", "Pack of 4", "(2 Pack)". Not "60 capsules" (a size). */
const PACK_SIZE_RE = new RegExp(
  `\\b(\\d{1,3}|${Object.keys(NUMBER_WORDS).join('|')}) ?[- ]?(x )?(${PACK_UNITS})\\b|\\b(pack|set|box|bundle) of (\\d{1,3}|${Object.keys(NUMBER_WORDS).join('|')})\\b`,
  'i',
);

/** The number of units a pack-size phrase names, e.g. 6 for "6 Bottles of …". */
export function packSize(text: string): { count: number; unit: string } | undefined {
  const m = PACK_SIZE_RE.exec(text);
  if (!m) return undefined;
  const raw = (m[1] ?? m[5] ?? '').toLowerCase();
  const count = /^\d+$/.test(raw) ? Number(raw) : NUMBER_WORDS[raw];
  if (count === undefined || count < 1) return undefined;
  const unit = (m[3] ?? m[4] ?? 'pack').toLowerCase();
  return { count, unit };
}

/** A product name with its pack-size phrase removed, normalized for comparison. */
export function productBaseName(title: string): string {
  return title
    .replace(PACK_SIZE_RE, ' ')
    .replace(/[™®©*]/g, ' ')
    .replace(/\b(of|the)\b/gi, ' ')
    .replace(/[()[\]\-–,:|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

const SAVING_AMOUNT = '(?:[$€£]\\s?\\d+(?:,\\d{3})*(?:\\.\\d{1,2})?)';
const SAVING_PERCENT = '(?:\\d+(?:\\.\\d+)?\\s?%)';

/**
 * A visible saving with its whole figure: "Save 47%", "Save $12.50", "20% off", "$10 off",
 * "You save $5". A bare label ("Total saving") or a regular price shown alone is not one.
 */
export const SAVING_RE = new RegExp(
  `\\bsave (?:up to )?(?:${SAVING_PERCENT}|${SAVING_AMOUNT})|\\b${SAVING_PERCENT} off\\b|${SAVING_AMOUNT} off\\b|\\byou save:? ?(?:${SAVING_AMOUNT}|${SAVING_PERCENT})`,
  'i',
);

/**
 * Text shortened to about `max` characters for a summary or note, never inside a word or an
 * amount ("$12.50"), with an ellipsis when something was left out.
 */
export function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const rest = /^\S*/.exec(t.slice(max))?.[0] ?? '';
  const cut = t.slice(0, max + rest.length).trimEnd();
  return cut.length < t.length ? `${cut}…` : cut;
}

/** The saving a text quotes, with its whole amount: "Save $12.50" from "Save $12.50 today". */
export function savingPhrase(text: string): string | undefined {
  return SAVING_RE.exec(text.replace(/\s+/g, ' '))?.[0].trim();
}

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

/**
 * Wording that tells a shopper an order repeats: subscription terms in the larger store languages,
 * or a delivery schedule.
 */
const RECURRING_ORDER_RE = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:subscri(?:be|bed|ption|ptions)|auto-?(?:ship|renews?|renewal|deliver(?:y|ies)|replenish)|recurring (?:orders?|payments?|charges?|billing|deliver(?:y|ies)|shipments?|purchases?)|renews? (?:automatically|every|each|monthly|weekly|yearly|annually|until)|cancel(?: or (?:skip|pause))? any ?time|abo|abonnements?|abonnieren|s['’]abonner|suscr[ií]b\\p{L}*|suscripci[oó]n(?:es)?|abbonament\\p{L}*|assinaturas?|abonnemang|prenumer\\p{L}*|подписк\\p{L}*)(?![\\p{L}\\p{N}])|اشتراك|定期(?:便|購入|购)|订阅|訂閱|구독|${DELIVERY_CADENCE_RE.source}`,
  'giu',
);

/** A newsletter or text-message sign-up also says "Subscribe". */
const SIGN_UP_RE =
  /\b(newsletter|e-?mails?|inbox|mailing list|sms|text (?:messages?|alerts?)|updates|first to know|(?:off|discount on) your (?:first|next) order)\b/i;

/** "No subscription", "not a subscription", "without auto-renewal": the opposite of the wording. */
const NEGATED_BEFORE_RE =
  /\b(?:no|not|non|isn['’]t|without|zero|never|kein(?:e[nrsm]?)?|ohne|sans|sin)[\s-]+(?:(?:an?|any|hidden|recurring|monthly)\s+)*$/i;

/** The wording in a text that says an order repeats, with a few words around it. */
export function recurringOrderWording(text: string): string | undefined {
  const clean = text.replace(/\s+/g, ' ').trim();
  for (const m of clean.matchAll(RECURRING_ORDER_RE)) {
    const around = clean.slice(Math.max(0, m.index - 60), m.index + m[0].length + 60);
    if (/^subscribed?$/i.test(m[0]) && SIGN_UP_RE.test(around)) continue;
    if (NEGATED_BEFORE_RE.test(clean.slice(Math.max(0, m.index - 40), m.index))) continue;
    const sentence = clean
      .split(/(?<=[.!?][†‡*§]*)\s+/)
      .find((s) => s.includes(m[0]) && s.length <= 100);
    return (sentence ?? m[0]).replace(/[†‡*§]+$/, '');
  }
  return undefined;
}

/** A choice to buy once, next to a subscription. Not "one-time offer" or "take once daily". */
export const ONE_TIME_RE =
  /\b(?:one[- ]?time|single) (?:purchase|order|buy|delivery|payment)\b|^\W*one[- ]?time\W*$|\b(?:buy|purchase|order|deliver(?:ed)?) (?:just |only )?once\b|\beinmal(?:ige[rsn]? (?:kauf|lieferung|bestellung)|kauf)\b|\bachat unique\b|\bcompra [uú]nica\b/i;

/** A promise that the order does not repeat: "No subscription", "not a subscription". */
const NO_SUBSCRIPTION_RE =
  /\b(?:no|not an?|without an?|zero)[\s-]+(?:(?:any|hidden|recurring|monthly)\s+)*(?:subscriptions?|auto-?(?:ship|renewal)|recurring (?:charges?|payments?|orders?))\b/i;

/** Whether a text offers or promises a one-time purchase, rather than ruling one out. */
export function offersOneTime(text: string): boolean {
  const m = ONE_TIME_RE.exec(text);
  if (m && !NEGATED_BEFORE_RE.test(text.slice(Math.max(0, m.index - 40), m.index))) return true;
  return NO_SUBSCRIPTION_RE.test(text);
}
