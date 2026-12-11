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
  } = options;

  const globals = shopifyGlobals
    ? `<script>window.Shopify = { shop: 'fixture.myshopify.com', currency: { active: 'USD' }, country: 'US', locale: 'en', theme: { id: 1, name: '${themeName}', schema_name: '${themeName}', schema_version: '15.0.0', role: 'main' } }; window.ShopifyAnalytics = { meta: { page: { pageType: 'product' }, product: { id: 1 } } };</script>`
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
    <div class="price" id="price-template">
      <span class="price-item price-item--sale">${price}</span>
      ${compareAtPrice ? `<s class="price-item price-item--regular price--compare">${compareAtPrice}</s>` : ''}
      ${savingsText ? `<span class="badge price__badge-sale">${savingsText}</span>` : ''}
    </div>
    ${urgency ? `<p class="inventory inventory--low">${urgency}</p>` : ''}
    ${countdown ? '<div class="countdown-timer" data-countdown="true">Sale ends in <span class="timer">02:14:09</span></div>' : ''}
    ${installmentsForm ? '<form method="post" action="/cart/add" id="product-form-installment-template" class="installment caption-large"><input type="hidden" name="id" value="123"><p class="shopify-installments">Pay in 4 interest-free installments of $12.25 with Shop Pay</p></form>' : ''}
    <product-form>
      <form method="post" action="/cart/add" id="product-form-template" class="form">
        <input type="hidden" name="id" value="123">
        ${variantMarkup}
        ${giftOption ? '<label><input type="checkbox" name="properties[Gift wrap]"> Add gift wrap (+$5)</label>' : ''}
        <div class="product-form__buttons">
          <button type="submit" name="add" class="btn-primary product-form__submit"${soldOut ? ' disabled' : ''}>${soldOut ? 'Sold out' : 'Add to cart'}</button>
          ${expressPayments ? '<div class="shopify-payment-button" data-shopify="payment-button"><button type="button" class="shopify-payment-button__button">Buy it now</button></div>' : ''}
        </div>
      </form>
    </product-form>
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
${stickyAtc ? `<div class="sticky-atc" id="StickyAtc"><span class="price">${price}</span><button type="button" class="btn-primary sticky-atc__button">Add to cart</button></div>` : ''}
`;
  return storeChrome(content, chrome);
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
    ...chrome
  } = options;

  const products = Array.from({ length: productCount }, (_, i) => {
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
