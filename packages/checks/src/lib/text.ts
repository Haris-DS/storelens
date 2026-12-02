/**
 * Text patterns used by checks. Multilingual where cheap; English is the primary target.
 * Keep patterns conservative: a false "pass" hides a real problem from the merchant.
 */

export const ADD_TO_CART_RE =
  /\b(add to (cart|bag|basket)|add to cart|buy (it )?now|buy now|purchase|pre-?order|in den warenkorb|ajouter au panier|añadir al carrito|agregar al carrito|aggiungi al carrello|adicionar ao carrinho|toevoegen aan winkelwagen|lägg i varukorgen|добавить в корзину|カートに入れる|加入购物车|أضف إلى السلة)\b/i;

export const SOLD_OUT_RE =
  /\b(sold out|out of stock|unavailable|notify me|back in stock|ausverkauft|épuisé|agotado)\b/i;

export const CHECKOUT_RE =
  /\b(check ?out|proceed to checkout|zur kasse|passer la commande|finalizar compra)\b/i;

export const VIEW_CART_RE = /\b(view (cart|bag|basket)|go to cart|cart|bag|basket)\b/i;

export const SHIPPING_RE =
  /\b(shipping|delivery|dispatch|ships? (in|within|from|free)|versand|livraison|envío|spedizione)\b/i;

export const FREE_SHIPPING_RE =
  /\bfree (standard |express |worldwide |uk |us |eu )?(shipping|delivery)\b|\bships? free\b|\bkostenloser versand\b|\blivraison (gratuite|offerte)\b|\benvío gratis\b/i;

/** "Free shipping on orders over $50", "Spend $25 more for free shipping" … */
export const FREE_SHIPPING_THRESHOLD_RE =
  /free (shipping|delivery)[^.!?\n]{0,40}?(over|above|from|on orders? (over|above|of)|orders? \+?)\s*([$€£¥₹]|[A-Z]{3}\s?)?\s?(\d[\d,.]*)|(spend|add)\s+([$€£¥₹]|[A-Z]{3}\s?)?\s?(\d[\d,.]*)[^.!?\n]{0,40}?free (shipping|delivery)|([$€£¥₹]|[A-Z]{3}\s?)?\s?(\d[\d,.]*)\s*(away from|more (for|to get|to unlock|until)|to (get|unlock|qualify for)) free (shipping|delivery)/i;

export const RETURNS_RE =
  /\b(returns?|refunds?|exchanges?|money[- ]back|30[- ]day|60[- ]day|90[- ]day|rückgabe|retours?|devoluci[oó]n(es)?|reso)\b/i;

export const GUARANTEE_RE =
  /\b(guarantee[ds]?|warranty|risk[- ]free|satisfaction|money[- ]back|garantie|garantía|garanzia)\b/i;

export const SECURE_PAYMENT_RE =
  /\b(secure (checkout|payment|payments|transactions?)|ssl|encrypted|100% secure|safe (checkout|payment)|pci)\b/i;

export const DELIVERY_ESTIMATE_RE =
  /\b(estimated (delivery|arrival|shipping)|get it by|arrives? (by|between|in)|delivery (by|between|in|estimate|date|time)|order (within|in the next|by)[^.!?\n]{0,60}(to receive|for delivery|get it)|ships? (within|in) \d|\d+[-–]\d+ (business |working )?days|\d+ (business |working )?days)\b/i;

export const CONTACT_RE =
  /\b(contact( us)?|customer (service|support|care)|help ?(center|centre|desk)?|support|get in touch|kontakt|contactez|contacto)\b/i;

export const CHAT_RE = /\b(live ?chat|chat with us|chat now|message us|whatsapp|messenger)\b/i;

export const REVIEWS_RE =
  /\b(reviews?|ratings?|stars?|testimonials?|rated|trustpilot|bewertungen|avis|reseñas|recensioni)\b/i;

export const SEARCH_RE = /\b(search|suche|recherche|buscar|cerca)\b/i;

export const SALE_BADGE_RE =
  /^\s*(sale|save\s*\d+%?|-\s?\d+%|\d+%\s*off|new( arrival)?|best ?seller|bestselling|popular|trending|limited|low stock|only \d+ left|sold out|hot|top rated|staff pick|exclusive)(?=[^\w]|$)/i;

export const QUICK_ADD_RE = /\b(quick (add|view|buy|shop)|add to cart|add to bag|\+ add|add)\b/i;

export const FILTER_RE = /\b(filter|filters|refine|refine by|narrow by|filtern|filtrer|filtrar)\b/i;
export const SORT_RE =
  /\b(sort( by)?|sortieren|trier|ordenar|featured|best selling|price, low to high|price: low to high|alphabetically)\b/i;

export const URGENCY_RE =
  /\b(only \d+ left|\d+ left in stock|low stock|selling fast|almost gone|hurry|limited time|ends (in|soon|tonight|today)|offer ends|sale ends|\d+ people (are )?(viewing|looking)|\d+ sold (in|today)|last chance)\b/i;

export const COUNTDOWN_RE =
  /\b(\d{1,2}:\d{2}(:\d{2})?)\b|\b(\d+)\s*(hrs?|hours?)\s*(\d+)\s*(mins?|minutes?)/i;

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
  shipping: /\b(shipping|delivery|versand|livraison|envío|envios)\b/i,
  returns: /\b(returns?|refunds?|exchanges?|rückgabe|retours?|devoluciones)\b/i,
  privacy: /\b(privacy|datenschutz|confidentialité|privacidad)\b/i,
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
