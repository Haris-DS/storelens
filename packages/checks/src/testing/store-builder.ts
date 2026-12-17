/**
 * Programmatic Shopify-like fixture pages. Each option toggles one CRO feature so a check's
 * pass and fail fixtures differ only in the feature under test. Layout CSS is deliberately
 * realistic (header heights, gallery sizes) because several checks depend on geometry.
 */

export interface StoreChromeOptions {
  announcementText?: string | null;
  /** Show a search icon/button in the header. */
  headerSearch?: boolean;
  /** Footer policy links to include. */
  footerLinks?: Array<{ href: string; text: string }>;
  footerEmail?: string | null;
  footerPhone?: string | null;
  /** Inline chat widget markup (fixed button). */
  chatWidget?: boolean;
  /** Additional raw HTML appended to <head>. */
  head?: string;
  /** Additional raw HTML appended at the end of <body>. */
  bodyExtra?: string;
  /** window.Shopify globals script. */
  shopifyGlobals?: boolean;
  themeName?: string;
  lang?: string;
  /** Product id published in `ShopifyAnalytics.meta.product` (default 1). */
  shopifyProductId?: number;
  /** Raw HTML between `</main>` and the footer (page-builder sections often sit there). */
  afterMain?: string;
}

export const DEFAULT_FOOTER_LINKS = [
  { href: '/policies/shipping-policy', text: 'Shipping' },
  { href: '/policies/refund-policy', text: 'Returns & Refunds' },
  { href: '/policies/privacy-policy', text: 'Privacy Policy' },
  { href: '/policies/terms-of-service', text: 'Terms of Service' },
  { href: '/pages/contact', text: 'Contact us' },
];

const BASE_CSS = `
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; font-family: system-ui, sans-serif; color: #111; }
  a { color: inherit; }
  button, .btn { font: inherit; }
  .announcement { background: #111; color: #fff; text-align: center; padding: 8px 12px; font-size: 14px; }
  header.site-header { display: flex; align-items: center; justify-content: space-between; padding: 12px 16px; height: 64px; border-bottom: 1px solid #ddd; }
  .logo { font-weight: 700; font-size: 20px; }
  .header-icons { display: flex; gap: 12px; }
  .header-icons a, .header-icons button { width: 44px; height: 44px; display: inline-flex; align-items: center; justify-content: center; background: none; border: 0; }
  main { padding: 16px; }
  footer.site-footer { background: #f5f5f5; padding: 32px 16px; margin-top: 64px; font-size: 14px; }
  footer ul { list-style: none; padding: 0; margin: 0 0 16px; display: flex; flex-wrap: wrap; gap: 12px 24px; }
  .btn-primary { display: block; width: 100%; padding: 14px 20px; background: #111; color: #fff; border: 0; border-radius: 6px; font-size: 16px; min-height: 48px; }
  .btn-secondary { display: block; width: 100%; padding: 14px 20px; background: #fff; color: #111; border: 1px solid #111; border-radius: 6px; font-size: 16px; min-height: 48px; }
  .price { font-size: 20px; font-weight: 600; }
  .price--compare { text-decoration: line-through; color: #777; font-weight: 400; margin-left: 8px; font-size: 16px; }
  .chat-widget { position: fixed; right: 16px; bottom: 16px; width: 56px; height: 56px; border-radius: 50%; background: #0b5; border: 0; color: #fff; }
  .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 16px; }
  @media (min-width: 900px) { .grid { grid-template-columns: repeat(4, 1fr); } main { padding: 32px 64px; } }
  .card { border: 1px solid #eee; border-radius: 8px; overflow: hidden; }
  .card .media { background: #ddd; aspect-ratio: 1 / 1; position: relative; }
  .card .body { padding: 12px; }
  .badge { position: absolute; top: 8px; left: 8px; background: #c00; color: #fff; font-size: 12px; padding: 2px 6px; border-radius: 3px; }
  .sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
`;

export function storeChrome(content: string, options: StoreChromeOptions = {}): string {
  const {
    announcementText = 'Free shipping on orders over $50',
    headerSearch = true,
    footerLinks = DEFAULT_FOOTER_LINKS,
    footerEmail = 'hello@fixture.test',
    footerPhone = null,
    chatWidget = false,
    head = '',
    bodyExtra = '',
    shopifyGlobals = true,
    themeName = 'Dawn',
    lang = 'en',
    shopifyProductId = 1,
    afterMain = '',
  } = options;

  const globals = shopifyGlobals
    ? `<script>window.Shopify = { shop: 'fixture.myshopify.com', currency: { active: 'USD' }, country: 'US', locale: 'en', theme: { id: 1, name: '${themeName}', schema_name: '${themeName}', schema_version: '15.0.0', role: 'main' } }; window.ShopifyAnalytics = { meta: { page: { pageType: 'product' }, product: { id: ${shopifyProductId} } } };</script>`
    : '';

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Fixture Store</title>
<style>${BASE_CSS}</style>
${globals}
${head}
</head>
<body>
${announcementText ? `<div class="announcement announcement-bar" id="shopify-section-announcement-bar"><p>${announcementText}</p></div>` : ''}
<header class="site-header" id="shopify-section-header">
  <a class="logo" href="/">Fixture Store</a>
  <div class="header-icons">
    ${headerSearch ? '<a href="/search" class="header__search" aria-label="Search"><svg width="24" height="24" aria-hidden="true"><use href="#icon-search"></use></svg></a>' : ''}
    <a href="/account" aria-label="Account"><svg width="24" height="24" aria-hidden="true"><use href="#icon-account"></use></svg></a>
    <a href="/cart" class="header__icon--cart" aria-label="Cart"><svg width="24" height="24" aria-hidden="true"><use href="#icon-cart"></use></svg></a>
  </div>
</header>
<main>
${content}
</main>
${afterMain}
<footer class="site-footer" id="shopify-section-footer">
  <ul class="footer-links">
    ${footerLinks.map((l) => `<li><a href="${l.href}">${l.text}</a></li>`).join('\n    ')}
  </ul>
  ${footerEmail ? `<p>Email us: <a href="mailto:${footerEmail}">${footerEmail}</a></p>` : ''}
  ${footerPhone ? `<p>Call us: <a href="tel:${footerPhone.replace(/\s/g, '')}">${footerPhone}</a></p>` : ''}
  <p>© 2026 Fixture Store</p>
</footer>
${chatWidget ? '<button class="chat-widget" aria-label="Chat with us">Chat</button>' : ''}
${bodyExtra}
</body>
</html>`;
}

export interface ProductPageOptions extends StoreChromeOptions {
  title?: string;
  price?: string;
  compareAtPrice?: string | null;
  savingsText?: string | null;
  /** Height of the gallery on mobile in px (large pushes ATC below the fold). */
  galleryHeight?: number;
  imageCount?: number;
  hasZoom?: boolean;
  hasVideo?: boolean;
  ratingNearTitle?: boolean;
  stickyAtc?: boolean;
  expressPayments?: boolean;
  shippingNote?: string | null;
  returnsNote?: string | null;
  deliveryEstimate?: string | null;
  trustBadges?: boolean;
  description?: string;
  variants?: 'none' | 'select' | 'radios' | 'swatches';
  soldOutVariant?: boolean;
  crossSell?: boolean;
  bundle?: boolean;
  urgency?: string | null;
  countdown?: boolean;
  giftOption?: boolean;
  soldOut?: boolean;
  /**
   * Render Dawn's Shop Pay Installments form (`form#product-form-installment-…`, posting to
   * `/cart/add` but holding no button) between the price and the real product form.
   */
  installmentsForm?: boolean;
  /**
   * Another product shown in a card below this one, on sale (struck-through compare-at price and
   * a saving) and with a subscription offer. `'dawn'` renders Dawn's `product-recommendations`
   * section; `'plain'` renders the same card in a section without recommendation class names,
   * tied to the other product only by its `/products/…` links.
   */
  recommendationCard?: 'dawn' | 'plain' | null;
  /**
   * A subscription option in this product's own form: a selling plan radio with this label that
   * submits plan 690001.
   */
  subscriptionOffer?: string | null;
  /** The offer's field name, when an app uses one of its own instead of Shopify's `selling_plan`. */
  subscriptionField?: string;
  /**
   * Put the price and `subscriptionOffer` in a purchase-details section of their own, between the
   * title and the product form (the offer's inputs join the form through their `form` attribute),
   * so the title and the buy form sit outside the section. `'offer'` leaves the price outside too.
   */
  purchaseDetailsSection?: boolean | 'offer';
  /** False when the offer's inputs outside the form do not name it (joined by a script, say). */
  offerNamesForm?: boolean;
  /** An ordinary link to another product inside the purchase-details section. */
  alternativeLink?: { handle: string; text: string; picture?: boolean } | null;
  /** False leaves this product's buy form out, as when the capture missed it. */
  purchaseForm?: boolean;
  /**
   * A card for another product (Chocolate Protein, on sale) below this one, with that product's
   * own `selling_plan` selector. It has no heading, recommendation class name or product form:
   * only its `/products/…` links say whose it is. `offer` is its visible subscription copy.
   * `planId` is the plan its selector submits (690015 unless given).
   * `bare` leaves only the product link and the selector; `inColumn` puts the card in this
   * product's own column, under the buy form. `addToCart` gives it a purchase button, alone or in
   * a form that does not say which product it adds.
   */
  sellingPlanCard?: {
    offer: string | null;
    planId?: number;
    bare?: boolean;
    inColumn?: boolean;
    addToCart?: 'button' | 'form';
  } | null;
}

/** The other product in `recommendationCard`: a greens powder on sale, with subscribe & save. */
function recommendationCardMarkup(kind: 'dawn' | 'plain'): string {
  const img = `<img src="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='400'></svg>" alt="Greens Powder Tub" width="400" height="400" style="width:100%;height:auto">`;
  if (kind === 'dawn') {
    return `<div id="shopify-section-template--1__related-products" class="shopify-section">
<product-recommendations class="related-products page-width" data-url="/recommendations/products?product_id=123">
  <h2 class="related-products__heading">You may also like</h2>
  <ul class="grid product-grid">
    <li class="grid__item"><div class="card-wrapper product-card-wrapper">
      <div class="card__media">${img}</div>
      <h3 class="card__heading"><a href="/products/greens-powder-tub" class="full-unstyled-link">Greens Powder Tub</a></h3>
      <div class="price price--on-sale"><div class="price__sale"><s class="price-item price-item--regular">$59.99</s> <span class="price-item price-item--sale price-item--last">$39.99</span></div><span class="badge price__badge-sale">Save 33%</span></div>
      <p class="card__meta">30 servings</p>
      <p class="card__subscription">Subscribe &amp; save 15% on every order</p>
    </div></li>
  </ul>
</product-recommendations></div>`;
  }
  return `<div class="gp-section"><h2 class="gp-heading">Customers also bought</h2>
  <div class="gp-row"><div class="gp-col">
    <a href="/products/greens-powder-tub" class="gp-image-link">${img}</a>
    <a href="/products/greens-powder-tub" class="gp-title">Greens Powder Tub</a>
    <div class="gp-pricing"><s class="gp-was">$59.99</s> <span class="gp-now">$39.99</span> <span class="gp-save">Save 33%</span></div>
    <p class="gp-meta">30 servings</p>
    <p class="gp-text">Subscribe &amp; save 15% on every order</p>
  </div></div></div>`;
}

/** The other product in `sellingPlanCard`. */
function sellingPlanCardMarkup({
  offer,
  planId = 690015,
  bare = false,
  addToCart,
}: NonNullable<ProductPageOptions['sellingPlanCard']>): string {
  const img = `<img src="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='400' height='400'></svg>" alt="Chocolate Protein" width="400" height="400" style="width:100%;height:auto">`;
  return `<div class="gp-section"><div class="gp-row"><div class="gp-col">
    ${bare ? '' : `<a href="/products/chocolate-protein" class="gp-image-link">${img}</a>`}
    <a href="/products/chocolate-protein" class="gp-title">Chocolate Protein</a>
    ${bare ? '' : '<div class="gp-pricing"><s class="gp-was">$65.00</s> <span class="gp-now">$52.00</span> <span class="gp-save">Save 20%</span></div>'}
    ${offer ? `<p class="gp-text">${offer}</p>` : ''}
    ${addToCart === 'form' ? '<form method="post" action="/cart/add" class="gp-form">' : ''}<label class="gp-label">Purchase options <select name="selling_plan" class="gp-select"><option value="">One-time purchase</option><option value="${planId}">Monthly</option></select></label>${addToCart ? `<button type="${addToCart === 'form' ? 'submit' : 'button'}" class="gp-button">Add to cart</button>` : ''}${addToCart === 'form' ? '</form>' : ''}
  </div></div></div>`;
}

export function productPage(options: ProductPageOptions = {}): string {
  const {
    title = 'Everyday Blue Hoodie',
    price = '$49.00',
    compareAtPrice = null,
    savingsText = null,
    galleryHeight = 300,
    imageCount = 4,
    hasZoom = false,
    hasVideo = false,
    ratingNearTitle = false,
    stickyAtc = false,
    expressPayments = false,
    shippingNote = null,
    returnsNote = null,
    deliveryEstimate = null,
    trustBadges = false,
    description = '<p>A soft, heavyweight hoodie for everyday wear.</p>',
    variants = 'none',
    soldOutVariant = false,
    crossSell = false,
    bundle = false,
    urgency = null,
    countdown = false,
    giftOption = false,
    soldOut = false,
    installmentsForm = false,
    recommendationCard = null,
    subscriptionOffer = null,
    subscriptionField = 'selling_plan',
    purchaseDetailsSection = false,
    offerNamesForm = true,
    alternativeLink = null,
    purchaseForm = true,
    sellingPlanCard = null,
    ...chrome
  } = options;

  const images = Array.from({ length: imageCount }, (_, i) => {
    const placeholder = `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='800' height='800'></svg>`;
    return `<img src="${placeholder}" alt="${title} view ${i + 1}" class="product__media-img${hasZoom ? ' zoomable' : ''}" width="800" height="800"${hasZoom ? ' data-zoom="true"' : ''}>`;
  }).join('\n      ');

  const variantMarkup = (() => {
    switch (variants) {
      case 'select':
        return `<div class="product-form__input"><label for="Option1">Size</label><select id="Option1" name="options[Size]"><option value="S">S</option><option value="M">M</option><option value="L"${soldOutVariant ? ' disabled' : ''}>L${soldOutVariant ? ' - Sold out' : ''}</option></select></div>`;
      case 'radios':
        return `<variant-radios><fieldset class="product-form__input"><legend>Size</legend>
          <input type="radio" id="s" name="options[Size]" value="S" checked><label for="s">S</label>
          <input type="radio" id="m" name="options[Size]" value="M"><label for="m">M</label>
          <input type="radio" id="l" name="options[Size]" value="L"${soldOutVariant ? ' class="disabled" disabled' : ''}><label for="l" class="${soldOutVariant ? 'disabled' : ''}">L</label>
        </fieldset></variant-radios>`;
      case 'swatches':
        return `<fieldset class="product-form__input product-form__input--swatch"><legend>Color</legend>
          <input type="radio" id="c1" name="options[Color]" value="Blue" checked><label for="c1" class="swatch" style="background:#36c;display:inline-block;width:32px;height:32px;border-radius:50%"></label>
          <input type="radio" id="c2" name="options[Color]" value="Black"><label for="c2" class="swatch" style="background:#111;display:inline-block;width:32px;height:32px;border-radius:50%"></label>
          <input type="radio" id="c3" name="options[Color]" value="Red"${soldOutVariant ? ' disabled class="swatch--sold-out"' : ''}><label for="c3" class="swatch${soldOutVariant ? ' swatch--sold-out' : ''}" style="background:#c33;display:inline-block;width:32px;height:32px;border-radius:50%"></label>
        </fieldset>`;
      default:
        return '';
    }
  })();

  const priceMarkup = `<div class="price" id="price-template">
      <span class="price-item price-item--sale">${price}</span>
      ${compareAtPrice ? `<s class="price-item price-item--regular price--compare">${compareAtPrice}</s>` : ''}
      ${savingsText ? `<span class="badge price__badge-sale">${savingsText}</span>` : ''}
    </div>`;
  // Outside the form, the offer's inputs name it in their `form` attribute.
  const formAttr = purchaseDetailsSection && offerNamesForm ? ' form="product-form-template"' : '';
  const offerMarkup = subscriptionOffer
    ? `<fieldset class="purchase-options"><legend>Purchase options</legend><label><input type="radio" name="purchase_option" value="once"${formAttr} checked> One-time purchase</label><label class="purchase-options__plan"><input type="radio" name="${subscriptionField}" value="690001"${formAttr}> ${subscriptionOffer}</label></fieldset>`
    : '';
  const alternativeMarkup = alternativeLink
    ? `<p class="purchase-details__alternative"><a href="/products/${alternativeLink.handle}">${alternativeLink.picture ? `<img src="data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='40' height='40'></svg>" alt="" width="40" height="40"> ` : ''}${alternativeLink.text}</a></p>`
    : '';

  const content = `
<style>
  .product { display: grid; gap: 16px; }
  .product__media { height: ${galleryHeight}px; overflow: hidden; background: #eee; display: grid; grid-auto-flow: column; }
  .product__media img { height: ${galleryHeight}px; width: auto; object-fit: cover; }
  .product__info h1 { font-size: 24px; margin: 0 0 8px; }
  .sticky-atc { position: fixed; bottom: 0; left: 0; right: 0; background: #fff; border-top: 1px solid #ddd; padding: 12px 16px; display: flex; gap: 12px; align-items: center; z-index: 20; }
  .sticky-atc .btn-primary { margin: 0; }
  .shopify-payment-button__button { display: block; width: 100%; min-height: 48px; background: #5a31f4; color: #fff; border: 0; border-radius: 6px; margin-top: 8px; }
  .trust-badges { display: flex; gap: 16px; font-size: 13px; color: #444; margin-top: 12px; }
  .cross-sell .grid .card .media { aspect-ratio: 1 / 1; }
  @media (min-width: 900px) { .product { grid-template-columns: 1fr 1fr; } .product__media { height: 560px; } }
</style>
<div class="product" id="MainProduct">
  <div class="product__media" id="ProductGallery">
      ${images}
      ${hasVideo ? '<video controls src="data:video/mp4;base64," class="product__media-video" width="800" height="800"></video>' : ''}
  </div>
  <div class="product__info">
    <h1 class="product__title">${title}</h1>
    ${ratingNearTitle ? '<div class="product-rating" aria-label="4.8 out of 5 stars"><span class="stars">★★★★★</span> <span class="rating-count">4.8 (212 reviews)</span></div>' : ''}
    ${purchaseDetailsSection === true ? '' : priceMarkup}
    ${purchaseDetailsSection ? `<section class="purchase-details">${purchaseDetailsSection === true ? priceMarkup : ''}${offerMarkup}${alternativeMarkup}</section>` : ''}
    ${urgency ? `<p class="inventory inventory--low">${urgency}</p>` : ''}
    ${countdown ? '<div class="countdown-timer" data-countdown="true">Sale ends in <span class="timer">02:14:09</span></div>' : ''}
    ${installmentsForm ? '<form method="post" action="/cart/add" id="product-form-installment-template" class="installment caption-large"><input type="hidden" name="id" value="123"><p class="shopify-installments">Pay in 4 interest-free installments of $12.25 with Shop Pay</p></form>' : ''}
    ${
      purchaseForm
        ? `<product-form>
      <form method="post" action="/cart/add" id="product-form-template" class="form">
        <input type="hidden" name="id" value="123">
        ${variantMarkup}
        ${giftOption ? '<label><input type="checkbox" name="properties[Gift wrap]"> Add gift wrap (+$5)</label>' : ''}
        ${purchaseDetailsSection ? '' : offerMarkup}
        <div class="product-form__buttons">
          <button type="submit" name="add" class="btn-primary product-form__submit"${soldOut ? ' disabled' : ''}>${soldOut ? 'Sold out' : 'Add to cart'}</button>
          ${expressPayments ? '<div class="shopify-payment-button" data-shopify="payment-button"><button type="button" class="shopify-payment-button__button">Buy it now</button></div>' : ''}
        </div>
      </form>
    </product-form>`
        : ''
    }
    ${sellingPlanCard?.inColumn ? sellingPlanCardMarkup(sellingPlanCard) : ''}
    ${shippingNote ? `<p class="product__shipping-note">${shippingNote}</p>` : ''}
    ${returnsNote ? `<p class="product__returns-note">${returnsNote}</p>` : ''}
    ${deliveryEstimate ? `<p class="delivery-estimate">${deliveryEstimate}</p>` : ''}
    ${trustBadges ? '<div class="trust-badges"><span>🔒 Secure checkout</span><span>✓ 30-day money-back guarantee</span></div>' : ''}
    ${bundle ? '<div class="bundle-offer quantity-breaks"><h3>Bundle &amp; save</h3><p>Buy 2, save 10% · Buy 3, save 15%</p></div>' : ''}
    <div class="product__description rte">${description}</div>
  </div>
</div>
${
  crossSell
    ? `<section class="cross-sell complementary-products"><h2>Pairs well with</h2><div class="grid">
  <div class="card"><div class="media"></div><div class="body"><a href="/products/beanie">Wool Beanie</a><div class="price">$19.00</div></div></div>
  <div class="card"><div class="media"></div><div class="body"><a href="/products/socks">Crew Socks</a><div class="price">$12.00</div></div></div>
</div></section>`
    : ''
}
${recommendationCard ? recommendationCardMarkup(recommendationCard) : ''}
${sellingPlanCard && !sellingPlanCard.inColumn ? sellingPlanCardMarkup(sellingPlanCard) : ''}
${stickyAtc ? `<div class="sticky-atc" id="StickyAtc"><span class="price">${price}</span><button type="button" class="btn-primary sticky-atc__button">Add to cart</button></div>` : ''}
`;
  return storeChrome(content, chrome);
}

export interface BuilderProductPageOptions extends StoreChromeOptions {
  /** The product sold by this page (its own `/cart/add` form posts it). */
  productId?: number;
  title?: string;
  price?: string;
  /** Gallery height on mobile; 830 puts the purchase button about 1.5 screens down. */
  galleryHeight?: number;
  /**
   * How the purchase control renders. Page builders often hide the theme's real submit button
   * and show a styled link that submits the form by script (`link`). `button` shows the real
   * button; `hidden` shows neither, as in a capture taken before the builder's script ran.
   * `absent` renders no form for this product at all, as when the builder's purchase section
   * did not load; other products' forms further down are unchanged.
   */
  purchaseControl?: 'link' | 'button' | 'hidden' | 'absent';
  buttonLabel?: string;
  /** Selling-plan picker: one-time or subscription, with its delivery schedule. */
  subscription?: boolean;
  /** Text or HTML under the purchase button, such as an arrival estimate. */
  noteBelowButton?: string | null;
  /** Height of the content between the product section and the pack-size cards. */
  contentHeight?: number;
  /**
   * Pack-size cards for other products (single, 6-pack, 3-pack), each with its own
   * `/cart/add` form and a visible "SUBSCRIBE NOW" submit button.
   */
  packCards?: boolean;
  /** Pack-size cards show a saving and a regular price (default) or only their price. */
  packSavings?: boolean;
  /**
   * The saving on each pack-size card (single, 6-pack, 3-pack) when `packSavings` is on;
   * `null` shows none on that card, leaving its price and regular price.
   */
  packSavingTexts?: readonly [string | null, string | null, string | null];
  /** The regular price on each pack-size card (single, 6-pack, 3-pack). */
  packRegularPrices?: readonly [string, string, string];
  /** A fixed bar at the bottom of the screen with its own purchase button. */
  stickyBar?: boolean;
  /** A shipping policy panel that is in the DOM but hidden. */
  hiddenShippingPolicy?: boolean;
  /** A newsletter sign-up form with a "Subscribe" button above the footer. */
  newsletter?: boolean;
}

/**
 * A non-Dawn product page as page builders (Shogun, PageFly, GemPages) render it on an older
 * theme. A sanitized reconstruction of the layout behind three wrong product-page findings:
 * the purchase control is a link standing in for a hidden submit button, the delivery wording
 * near it is a subscription schedule, and other products' forms sit lower on the page.
 */
export function builderProductPage(options: BuilderProductPageOptions = {}): string {
  const {
    productId = 3001,
    title = '2 Bottles of Daily Greens',
    price = '$44.99',
    galleryHeight = 830,
    purchaseControl = 'link',
    buttonLabel = 'SUBSCRIBE NOW',
    subscription = true,
    noteBelowButton = null,
    contentHeight = 6000,
    packCards = true,
    packSavings = true,
    packSavingTexts = ['Save 43%', 'Save 47%', 'Save 45%'],
    packRegularPrices = ['$43.99', '$224.94', '$112.47'],
    stickyBar = false,
    hiddenShippingPolicy = true,
    newsletter = true,
    ...chrome
  } = options;

  const packCard = (
    id: number,
    heading: string,
    priceText: string,
    unit: string,
    saving: string | null,
    regular: string,
    action: 'submit' | 'link',
    badge = '',
  ) => `
    <div class="shg-c product-card" id="s-pack-${id}">
      ${badge ? `<div class="mst-pop">${badge}</div>` : ''}
      <div class="pack-prdt product-options-top"><h5 class="shg-product-title">${heading}</h5></div>
      <div class="shg-product-image" style="height:280px;background:#eee"></div>
      <form method="post" action="/cart/add" data-productid="${id}">
        <input type="hidden" name="id" value="${id}1">
        <div class="recharge_options"><span class="au-a1">Auto Subscription Price</span> <span class="au-a2">Single Purchase</span></div>
        <div class="p-prdt-price"><span class="sub-price">${priceText}</span> <span>${unit}</span>${packSavings && saving ? ` <button type="button" class="rc_saving">${saving}</button>` : ''}</div>
        ${packSavings ? `<p>Regular Price <span class="rg_price">${regular}</span></p>` : ''}
        ${
          action === 'submit'
            ? '<button type="submit" class="p-add-cart p-ac">SUBSCRIBE NOW</button>'
            : `<a class="p-ac select-options" href="/products/pack-${id}">SELECT OPTIONS</a>`
        }
      </form>
      <p class="card-help">Questions? <a href="mailto:care@fixture.test">care@fixture.test</a></p>
    </div>`;

  const content = `
<style>
  #PageContainer { padding: 0 16px; }
  .product-single__media { height: ${galleryHeight}px; background: #eee; }
  .product-single__title { font-size: 22px; text-transform: uppercase; margin: 12px 0 4px; }
  .rc-widget label { display: block; border: 1px solid #ccc; padding: 12px; margin: 6px 0; }
  .rc-widget input[type="radio"] { position: absolute; opacity: 0; width: 0; height: 0; }
  .product-form__cart-submit { display: block; text-align: center; background: #111; color: #fff; padding: 18px; margin-top: 12px; }
  .product-form__cart-submit.is-hidden { display: none; }
  .pack-compare .product-card { border: 1px solid #ddd; padding: 16px; margin: 24px 0; }
  .p-ac { display: block; width: 100%; padding: 14px; background: #111; color: #fff; text-align: center; }
</style>
<div id="PageContainer" class="page-container drawer-page-content">
  <div class="product-single">
    <div class="product-single__media"></div>
    <h1 class="product-single__title">${title}</h1>
    <div class="tagline">Daily greens support*</div>
    <div class="p_price rc-widget-product-price"><span class="money">${price}</span></div>
    ${
      purchaseControl === 'absent'
        ? ''
        : `<form method="post" action="/cart/add" class="product-form product-form-product-template" data-productid="${productId}" data-product-form>
      <input type="hidden" name="form_type" value="product">
      ${
        subscription
          ? `<div class="rc-widget">
        <input type="radio" name="selling_plan" id="selling_plan_onetime" value="">
        <label for="selling_plan_onetime" class="rc_label__onetime">Single Purchase</label>
        <input type="radio" name="selling_plan" id="selling_plan_30" value="30" checked>
        <label for="selling_plan_30" class="rc_label rc_label__autodeliver">Subscribe (45% off)</label>
        <div class="rc_label__frequency">Delivery every 30 Days. <span class="cancel">Cancel anytime. No fees.</span></div>
      </div>`
          : ''
      }
      <div class="selector-wrapper product-form__item">
        <label for="SingleOptionSelector-0">Flavor</label>
        <select id="SingleOptionSelector-0" class="single-option-selector product-form__input"><option>Original</option><option>Berry</option></select>
      </div>
      <input type="number" name="quantity" value="1" class="product-form__input--quantity" hidden>
      <button type="submit" name="add" class="btn product-form__cart-submit${purchaseControl === 'button' ? '' : ' is-hidden'}" data-add-to-cart><span>${purchaseControl === 'button' ? buttonLabel : 'Subscribe Now'}</span></button>
      ${purchaseControl === 'link' ? `<a class="btn product-form__cart-submit jumpbutton addToCart" href="#add"><span class="purchase-btn">${buttonLabel}</span></a>` : ''}
      <input type="hidden" name="product-id" value="${productId}">
    </form>`
    }
    ${noteBelowButton ? `<div class="product-single__note">${noteBelowButton}</div>` : ''}
  </div>
</div>
`;
  // The builder's sections render after the theme's <main>, before the footer.
  const builderSections = `
<div class="product-story" style="height:${contentHeight}px"><h2>Why customers love it</h2><p>Long-form product story, ingredients and FAQs.</p></div>
${
  packCards
    ? `<section class="shogun-root pack-compare" id="s-pack-compare">
  ${packCard(3101, 'Daily Greens', '$24.99', 'Per Bottle', packSavingTexts[0], packRegularPrices[0], 'submit')}
  ${packCard(3106, '6 Bottles of Daily Greens', '$119.95', 'Total Saving', packSavingTexts[1], packRegularPrices[1], 'link', 'MOST POPULAR')}
  ${packCard(3103, '3 Bottles of Daily Greens', '$61.49', 'Total Saving', packSavingTexts[2], packRegularPrices[2], 'link')}
</section>`
    : ''
}
${
  hiddenShippingPolicy
    ? `<div id="__shipping-policy" style="display:none"><div class="shogun-root"><h3>Shipping Policy</h3><p>We ship worldwide! Please allow 24 hours for orders to be shipped and scanned by the carrier. We do not ship on weekends.</p></div></div>`
    : ''
}
${stickyBar ? `<div class="sticky-atc" style="position:fixed;bottom:0;left:0;right:0;background:#fff;padding:12px"><button type="button" class="sticky-atc__button">${buttonLabel}</button></div>` : ''}
${
  newsletter
    ? `<form method="post" action="/contact#ContactFooter" class="newsletter-form"><label for="NewsletterEmail">Email address</label><input type="email" name="contact[email]" id="NewsletterEmail"><button type="submit" class="newsletter__submit">Subscribe</button></form>`
    : ''
}
`;
  return storeChrome(content, {
    themeName: 'Debut',
    shopifyProductId: productId,
    ...chrome,
    afterMain: `${builderSections}${chrome.afterMain ?? ''}`,
  });
}

export interface PackPickerPageOptions extends StoreChromeOptions {
  /**
   * The `selling_plan` field in the product's own form: `preset` submits plan 690030 without the
   * shopper choosing it, `empty` waits for a script to fill it, `none` leaves it out.
   */
  planField?: 'preset' | 'empty' | 'none';
  /**
   * Two options above the button, neither of which says that the order repeats: “One-time purchase”
   * and “Best value”. `works`: a tap on the first one empties the form's `selling_plan` field, also
   * when it was selected already; the form holds the plan until then. `broken`: nothing happens.
   * `div`: boxes a script listens to instead of radio buttons, with a class on the selected one.
   * `select`: a dropdown.
   * `selected`: the option chosen when the page opens.
   */
  buyingOptions?: {
    script: 'works' | 'broken';
    markup?: 'radio' | 'div' | 'select';
    selected?: 'one-time' | 'plan';
  } | null;
  /** The product's price in an element of its own under the title, as HTML; null = none. */
  priceUnderTitle?: string | null;
  /** The subscription block is always in the page; shoppers see it only when this is true. */
  offerVisible?: boolean;
  /** Small print directly above the purchase button. */
  noteAboveButton?: string | null;
  /** A closing section far below the purchase area. */
  closingText?: string | null;
  /** Label of the button in the sticky bar that slides in after scrolling; null = no bar. */
  stickyButton?: string | null;
  /** The sticky bar shows the product's name and price next to its button. */
  stickyDetails?: boolean;
  /** Heading over three customer videos under the button; null = no videos. */
  videoHeading?: string | null;
  /** Label over a strip of photos lower down; null = no strip. */
  photoHeading?: string | null;
  /** A star rating directly under the title. */
  starsUnderTitle?: boolean;
  /** A reviews section with stars, far below the purchase area. */
  reviewsSection?: boolean;
  /** The pack's old price is crossed out by its style (no `<s>` and no telling class name). */
  oldPrice?: boolean;
}

/**
 * A supplement page that sells packs (1, 3 or 5 jars) through a bundle app: the pack prices sit in
 * rows between the title and the purchase button, the app's subscription block is in the page, and
 * the theme's own sticky bar, customer videos and quotes use names of their own.
 */
export function packPickerPage(options: PackPickerPageOptions = {}): string {
  const {
    planField = 'preset',
    buyingOptions = null,
    priceUnderTitle = null,
    offerVisible = false,
    noteAboveButton = null,
    closingText = null,
    stickyButton = 'Pick my pack',
    stickyDetails = true,
    videoHeading = 'Hear from our community',
    photoHeading = null,
    starsUnderTitle = false,
    reviewsSection = false,
    oldPrice = true,
    shopifyProductId = 4100,
    ...chrome
  } = options;
  const title = 'Magnesium Glycinate 400 mg';
  const pixel = (w: number, h: number) =>
    `data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}'></svg>`;

  const pack = (label: string, saving: string, perDay: string, price: string, old: string) => `
      <div class="packs__row"><label class="packs__label">
        <input type="radio" name="pack" class="packs__radio">
        <div class="packs__left"><div><span class="packs__title">${label}</span> <span class="packs__tag">${saving}</span></div><div class="packs__sub">Just ${perDay}/day</div></div>
        <div class="packs__pricing"><div class="packs__now">${price}</div>${oldPrice ? `<div class="packs__full">${old}</div>` : ''}</div>
      </label></div>`;
  const buying = ((): string => {
    if (!buyingOptions) return '';
    const { script, markup = 'radio', selected = 'plan' } = buyingOptions;
    const option = (value: string, label: string) =>
      markup === 'div'
        ? `<div class="buy-box${value === selected ? ' is-active' : ''}" data-buy="${value}">${label}</div>`
        : `<label class="buy-row"><input type="radio" name="buy_type" value="${value}"${value === selected ? ' checked' : ''}> ${label}</label>`;
    const listen = `<script>
document.querySelectorAll('[data-buy], [name="buy_type"]').forEach((el) => el.addEventListener('click', () => {
  document.querySelector('#pm-form [name="selling_plan"]').value = (el.value ?? el.dataset.buy) === 'one-time' ? '' : '690030';
}));
</script>`;
    if (markup === 'select') {
      const item = (value: string, label: string) =>
        `<option value="${value}"${value === selected ? ' selected' : ''}>${label}</option>`;
      return `<select class="buy-list"${script === 'works' ? ` onchange="document.querySelector('#pm-form [name=selling_plan]').value = this.value === 'one-time' ? '' : '690030'"` : ''}>${item('one-time', 'One-time purchase')}${item('plan', 'Best value')}</select>`;
    }
    return `<div class="buy-list">${option('one-time', 'One-time purchase')}${option('plan', 'Best value')}</div>${script === 'works' ? listen : ''}`;
  })();
  const quote = (text: string, author: string) =>
    `<div class="hero-review-card"><p>“${text}”</p><span class="hero-review-author">${author}</span></div>`;

  const content = `
<style>
  .pm-gallery { height: 340px; background: #eee; }
  .hero-reviews { height: 110px; overflow: hidden; }
  .hero-review-card { height: 110px; }
  .pm-title { font-size: 26px; margin: 12px 0; }
  .pm-benefits { height: 230px; margin: 0; }
  .packs__row { height: 112px; margin-bottom: 12px; border: 1px solid #ccc; }
  .packs__label { display: flex; justify-content: space-between; padding: 12px; font-size: 16px; }
  .packs__radio { position: absolute; opacity: 0; width: 0; height: 0; }
  .packs__full { text-decoration: line-through; color: #777; font-size: 14px; }
  .packs__sub { font-size: 14px; }
  .packs__subscription { ${offerVisible ? '' : 'display: none;'} }
  .community-videos { display: flex; gap: 4px; }
  .community-videos video { width: 111px; height: 198px; background: #ccc; }
  .photo-strip { display: flex; gap: 12px; overflow: hidden; }
  .photo-strip img { width: 240px; height: 240px; }
  .sticky-atc { position: fixed; left: 0; right: 0; bottom: 0; height: 110px; transform: translateY(100%); background: #fff; display: flex; justify-content: space-between; align-items: center; padding: 0 16px; }
  .pm-story { height: 5000px; }
</style>
<div class="pm">
  <div class="pm-gallery"></div>
  <div class="hero-reviews">${quote('I fall asleep faster and my legs no longer cramp at night. Second jar already.', 'Maya T.')}${quote('Easy on my stomach, which no other magnesium was.', 'Jonas R.')}</div>
  <h1 class="pm-title">${title}</h1>
  ${starsUnderTitle ? '<div class="pm-score"><span class="pm-score__stars">★★★★★</span> 4.8 (212 reviews)</div>' : ''}
  ${priceUnderTitle ?? ''}
  <ul class="pm-benefits"><li>Supports calm evenings</li><li>60 capsules per jar</li></ul>
  <div class="packs">
      ${pack('1 Jar', 'SAVE $10', '$0.97', '$28.95', '$38.95')}
      ${pack('Buy 2, get 1 free', 'SAVE $59', '$0.64', '$57.90', '$116.85')}
      ${pack('Buy 3, get 2 free', 'SAVE $108', '$0.58', '$86.85', '$194.75')}
    <div class="packs__subscription"><div>Subscribe &amp; Save</div><div>Zero commitment, cancel anytime</div></div>
  </div>
  ${noteAboveButton ? `<p class="pm-note">${noteAboveButton}</p>` : ''}
  ${buying}
  <form method="post" action="/cart/add" id="pm-form" class="shopify-product-form">
    ${planField === 'none' ? '' : `<input type="hidden" name="selling_plan" value="${planField === 'preset' ? '690030' : ''}">`}
    <input type="hidden" name="id" value="${shopifyProductId * 10 + 1}">
    <button type="submit" class="btn-primary"><span>Add to cart</span></button>
  </form>
  <p>90-day money-back guarantee</p>
  ${videoHeading ? `<div class="community"><h3>${videoHeading}</h3><div class="community-videos">${'<div class="community-card"><video muted playsinline></video></div>'.repeat(3)}</div></div>` : ''}
  <div class="pm-story"><h2>Take it every day for 90 days</h2><p>Magnesium supports normal muscle function and helps the body wind down after a long day.</p><p>We bind each magnesium atom to two glycine molecules, which keeps it gentle on the stomach and easy to absorb. The capsules are made in small batches, tested by an outside lab for purity, and packed in glass jars that you can refill or recycle. Most people take two capsules with water an hour before bed and notice calmer evenings within the first two weeks.</p></div>
  ${photoHeading ? `<div class="strip"><header><p class="strip__eyebrow">${photoHeading}</p><h2>Evenings at home</h2></header><div class="photo-strip"><img src="${pixel(240, 240)}" alt=""><span>Maya T.</span><img src="${pixel(240, 240)}" alt=""><span>Jonas R.</span></div></div>` : ''}
  ${reviewsSection ? '<section class="wall"><h2>Verified reviews</h2><div class="wall__summary"><span class="wall__stars">★★★★★</span> Rated 4.8 / 5</div></section>' : ''}
  ${closingText ? `<section class="closing"><h2>Start tonight</h2><p>${closingText}</p></section>` : ''}
</div>
${
  stickyButton
    ? `<div class="sticky-atc" aria-hidden="true">${stickyDetails ? `<div><div>${title}</div><div>$28.95 · Free shipping</div></div>` : ''}<button type="button" tabindex="-1">${stickyButton}</button></div>`
    : ''
}`;
  return storeChrome(content, { shopifyProductId, ...chrome });
}

export interface HomePageOptions extends StoreChromeOptions {
  heroHeadline?: string | null;
  heroCta?: string | null;
  /** Height of the hero on mobile. */
  heroHeight?: number;
  socialProof?: boolean;
  featuredProducts?: number;
  featuredWithPrices?: boolean;
  pressLogos?: boolean;
}

export function homePage(options: HomePageOptions = {}): string {
  const {
    heroHeadline = 'Heavyweight basics, made to last',
    heroCta = 'Shop the collection',
    heroHeight = 420,
    socialProof = false,
    featuredProducts = 4,
    featuredWithPrices = true,
    pressLogos = false,
    ...chrome
  } = options;

  const products = Array.from({ length: featuredProducts }, (_, i) => {
    return `<div class="card product-card"><div class="media"></div><div class="body"><a href="/products/item-${i + 1}" class="card__heading">Product ${i + 1}</a>${featuredWithPrices ? `<div class="price">$${29 + i * 10}.00</div>` : ''}</div></div>`;
  }).join('\n');

  const content = `
<style>
  .hero { height: ${heroHeight}px; background: #246; color: #fff; display: flex; flex-direction: column; justify-content: center; padding: 24px; }
  .hero h1 { font-size: 32px; margin: 0 0 12px; }
  .hero .btn-primary { width: auto; display: inline-block; background: #fff; color: #111; }
  .social-proof { display: flex; gap: 12px; align-items: center; padding: 16px 0; }
  .press { display: flex; gap: 24px; padding: 16px 0; opacity: .7; }
</style>
<section class="hero banner" id="shopify-section-hero">
  ${heroHeadline ? `<h1>${heroHeadline}</h1>` : ''}
  ${heroCta ? `<a href="/collections/all" class="btn-primary button">${heroCta}</a>` : ''}
</section>
${socialProof ? '<section class="social-proof"><span class="stars" aria-label="4.9 out of 5 stars">★★★★★</span><span>Rated 4.9/5 by 2,300+ customers</span></section>' : ''}
${pressLogos ? '<section class="press logo-bar"><span>As seen in</span><img alt="Vogue" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="80" height="24"><img alt="GQ" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" width="80" height="24"></section>' : ''}
<section class="featured-collection" id="shopify-section-featured-collection">
  <h2>Best sellers</h2>
  <div class="grid">${products}</div>
</section>`;
  return storeChrome(content, chrome);
}

export interface CollectionPageOptions extends StoreChromeOptions {
  filters?: boolean;
  sort?: boolean;
  productCount?: number;
  showPrices?: boolean;
  showCompareAt?: boolean;
  quickAdd?: boolean;
  badges?: boolean;
  /**
   * Each card is one tall link around the picture, name and price, with the price near its end and
   * the old price crossed out by its style.
   */
  cardIsLink?: boolean;
}

export function collectionPage(options: CollectionPageOptions = {}): string {
  const {
    filters = false,
    sort = false,
    productCount = 8,
    showPrices = true,
    showCompareAt = false,
    quickAdd = false,
    badges = false,
    cardIsLink = false,
    ...chrome
  } = options;

  const products = Array.from({ length: productCount }, (_, i) => {
    if (cardIsLink) {
      return `<a class="product-card tall-card" href="/products/item-${i + 1}"><div class="tall-card__media"></div><p>Calm evenings, steady sleep and no chalky taste</p><h3>Product ${i + 1}</h3>${showPrices ? `<div class="tall-card__price">From $${29 + i * 5}.00${showCompareAt ? ` <span class="tall-card__old">$${49 + i * 5}.00</span>` : ''}</div>` : ''}<span>Shop now</span></a>`;
    }
    const onSale = showCompareAt && i % 2 === 0;
    return `<div class="card product-card grid__item">
  <div class="media">${badges && i % 3 === 0 ? '<span class="badge card__badge">Sale</span>' : ''}${badges && i % 3 === 1 ? '<span class="badge card__badge">Best seller</span>' : ''}</div>
  <div class="body">
    <a href="/products/item-${i + 1}" class="card__heading">Product ${i + 1}</a>
    ${showPrices ? `<div class="price"><span class="price-item">$${29 + i * 5}.00</span>${onSale ? `<s class="price-item price-item--regular">$${49 + i * 5}.00</s>` : ''}</div>` : ''}
    ${quickAdd ? `<form method="post" action="/cart/add" class="quick-add"><input type="hidden" name="id" value="${100 + i}"><button type="submit" class="btn-secondary quick-add__submit">Add to cart</button></form>` : ''}
  </div>
</div>`;
  }).join('\n');

  const content = `
<style>
  .facets { display: flex; gap: 12px; align-items: center; padding: 12px 0; }
  .facets select, .facets button { min-height: 44px; padding: 0 12px; font: inherit; }
  .tall-card { display: block; grid-column: 1 / -1; }
  .tall-card__media { height: 420px; background: #ddd; }
  .tall-card__old { text-decoration: line-through; }
</style>
<h1 class="collection-hero__title">Hoodies</h1>
<div class="facets collection-filters" id="FacetFiltersForm">
  ${filters ? '<button type="button" class="facets__disclosure" aria-expanded="false">Filter</button><details class="facet-filter"><summary>Size</summary><div><label><input type="checkbox" name="filter.v.option.size" value="S"> S</label></div></details>' : ''}
  ${sort ? '<label for="SortBy">Sort by</label><select id="SortBy" name="sort_by" class="facet-filters__sort"><option value="manual">Featured</option><option value="best-selling">Best selling</option><option value="price-ascending">Price, low to high</option></select>' : ''}
</div>
<div class="grid product-grid" id="product-grid">${products}</div>`;
  return storeChrome(content, chrome);
}

export interface CartPageOptions extends StoreChromeOptions {
  freeShippingBar?: boolean;
  upsell?: boolean;
  expressCheckout?: boolean;
  totalsNote?: string | null;
  discountField?: 'none' | 'prominent' | 'collapsed';
  items?: number;
  asDrawer?: boolean;
  /**
   * Lay the cart out as Dawn does: items and footer in separate page-template sections, the
   * footer as `#shopify-section-template--…__cart-footer > #main-cart-footer`.
   */
  dawnSections?: boolean;
}

export function cartPage(options: CartPageOptions = {}): string {
  const {
    freeShippingBar = false,
    upsell = false,
    expressCheckout = false,
    totalsNote = null,
    discountField = 'none',
    items = 1,
    asDrawer = false,
    dawnSections = false,
    ...chrome
  } = options;

  const lines = Array.from({ length: items }, (_, i) => {
    return `<tr class="cart-item"><td class="cart-item__media"><div class="media" style="width:80px;height:80px;background:#ddd"></div></td><td class="cart-item__details"><a href="/products/item-${i + 1}">Everyday Blue Hoodie</a><div class="price">$49.00</div></td><td class="cart-item__quantity"><input type="number" name="updates[]" value="1" min="0" aria-label="Quantity" style="width:56px;height:44px"></td></tr>`;
  }).join('\n');

  const footer = `<div class="cart__footer">
    <div class="totals"><span class="totals__subtotal">Subtotal</span> <span class="totals__subtotal-value price">$49.00</span></div>
    ${totalsNote ? `<p class="tax-note rte">${totalsNote}</p>` : ''}
    <button type="submit" name="checkout"${dawnSections ? ' form="cart"' : ''} class="btn-primary cart__checkout-button">Check out</button>
    ${expressCheckout ? '<div class="additional-checkout-buttons" data-shopify="dynamic-checkout-cart"><button type="button" class="shopify-payment-button__button">Buy with Shop Pay</button></div>' : ''}
  </div>`;

  const inner = `
<style>
  .cart__footer { margin-top: 24px; }
  .free-shipping-bar { background: #eef; padding: 12px; border-radius: 6px; margin-bottom: 16px; }
  .free-shipping-bar .progress { height: 8px; background: #ccd; border-radius: 4px; overflow: hidden; }
  .free-shipping-bar .progress__fill { width: 60%; height: 100%; background: #36c; }
  .cart-drawer { position: fixed; top: 0; right: 0; bottom: 0; width: 90vw; max-width: 420px; background: #fff; box-shadow: -4px 0 24px rgba(0,0,0,.2); padding: 16px; overflow: auto; z-index: 30; }
  .discount-field { display: flex; gap: 8px; margin: 16px 0; }
  .discount-field input { flex: 1; min-height: 44px; padding: 0 12px; }
  .discount-field button { min-height: 44px; padding: 0 16px; }
  .additional-checkout-buttons button { min-height: 48px; width: 100%; margin-top: 8px; background: #5a31f4; color: #fff; border: 0; border-radius: 6px; }
</style>
<h1 class="cart__title">Your cart</h1>
${freeShippingBar ? '<div class="free-shipping-bar shipping-progress"><p>You are $21.00 away from free shipping!</p><div class="progress"><div class="progress__fill"></div></div></div>' : ''}
${dawnSections ? '<div id="shopify-section-template--1__cart-items" class="shopify-section">' : ''}
<form action="/cart" method="post" id="cart">
  <table class="cart-items"><tbody>${lines}</tbody></table>
  ${discountField === 'prominent' ? '<div class="discount-field"><input type="text" name="discount" placeholder="Discount code" aria-label="Discount code"><button type="button">Apply</button></div>' : ''}
  ${discountField === 'collapsed' ? '<details class="discount-field--collapsed"><summary>Have a discount code?</summary><div class="discount-field"><input type="text" name="discount" placeholder="Discount code" aria-label="Discount code"><button type="button">Apply</button></div></details>' : ''}
  ${dawnSections ? '' : footer}
</form>
${dawnSections ? `</div>\n<div id="shopify-section-template--1__cart-footer" class="shopify-section cart__footer-wrapper"><div id="main-cart-footer" class="page-width">${footer}</div></div>` : ''}
${upsell ? '<section class="cart-upsell cart-recommendations"><h3>You may also like</h3><div class="grid"><div class="card"><div class="media"></div><div class="body"><a href="/products/beanie">Wool Beanie</a><div class="price">$19.00</div><button type="button" class="btn-secondary">Add</button></div></div></div></section>' : ''}
`;
  const content = asDrawer
    ? `<div class="cart-drawer drawer" id="CartDrawer" role="dialog" aria-modal="true">${inner}</div>`
    : inner;
  return storeChrome(content, chrome);
}
