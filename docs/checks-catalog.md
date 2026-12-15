# Check catalog

> Generated from `packages/checks/src/registry.ts` by `pnpm --filter @storelens/checks catalog`. Do not edit by hand.

Total checks: **61** (59 rule, 1 LLM, 1 hybrid).

| Category               | Checks |
| ---------------------- | ------ |
| Speed                  | 9      |
| Trust                  | 11     |
| Product Page           | 8      |
| Navigation & Discovery | 10     |
| Cart & Checkout        | 5      |
| AOV Levers             | 8      |
| Mobile UX              | 7      |
| Measurement & testing  | 3      |

## Columns

- **Method**: `rule` = deterministic, `llm` = vision/DOM judgment by the model, `hybrid` = rule first, LLM for ambiguous cases.
- **Impact / Effort**: defaults 1–5 (PRD §4); a check may override them per finding.
- **Applies to**: `shopify` only, or `*` (also runs in “Limited audit” mode for non-Shopify stores).
- **Owner / Hours**: who typically implements the fix and the typical time (Phase 2 action plan).
- **Uplift**: sourced relative uplift range used for revenue estimates (Phase 2, ADR-015); “—” means no estimate is shown for this check.

## Speed

| Id                            | Title                                                                   | Page | Devices | Method | Impact | Effort | Applies to | Tags | Owner    | Hours | Uplift       |
| ----------------------------- | ----------------------------------------------------------------------- | ---- | ------- | ------ | ------ | ------ | ---------- | ---- | -------- | ----- | ------------ |
| `global.lcp_mobile`           | Mobile page loads fast (LCP under 2.5s)                                 | home | mobile  | rule   | 4      | 3      | *          | —    | merchant | 4     | 4.2%–8.4% CR |
| `global.inp_mobile`           | Taps and clicks respond quickly on mobile (INP under 200ms)             | home | mobile  | rule   | 4      | 3      | *          | —    | merchant | 4     | —            |
| `global.main_thread_blocking` | JavaScript does not freeze the page on mobile (TBT under 200ms)         | home | mobile  | rule   | 3      | 3      | *          | —    | merchant | 4     | —            |
| `global.render_blocking`      | No render-blocking files delay the first paint                          | home | mobile  | rule   | 3      | 3      | *          | —    | merchant | 4     | —            |
| `global.image_delivery`       | Images are served efficiently (modern formats, right size, lazy-loaded) | home | mobile  | rule   | 3      | 2      | *          | —    | merchant | 1.5   | —            |
| `global.third_party_cost`     | Third-party scripts do not slow the page down                           | home | mobile  | rule   | 3      | 3      | *          | —    | merchant | 4     | —            |
| `global.unused_javascript`    | Little unused JavaScript is downloaded                                  | home | mobile  | rule   | 2      | 3      | *          | —    | merchant | 4     | —            |
| `global.cls`                  | Page layout is stable while loading (CLS under 0.1)                     | home | mobile  | rule   | 3      | 3      | *          | —    | merchant | 4     | —            |
| `global.page_weight`          | Pages are not bloated by heavy assets or too many app scripts           | home | mobile  | rule   | 3      | 2      | *          | —    | merchant | 1.5   | 2.1%–4.2% CR |

### `global.lcp_mobile` — Mobile page loads fast (LCP under 2.5s)

_Why it matters:_ Shoppers abandon slow pages before they see your products; every extra second of load time on mobile costs conversions.

**Fix:** Bring the mobile Largest Contentful Paint (the time until the main hero image or heading appears) under 2.5 seconds on your homepage and product pages.

Steps:

1. In Shopify admin go to Online Store → Themes → Customize and open the homepage.
2. Click the hero/banner section. Reduce the image to the size it is displayed at (a 1600px-wide image is plenty for a full-width hero) and re-upload it; Shopify serves WebP automatically.
3. In the same section, turn off “lazy load” for the first image if your theme ({{themeName}}) offers that setting — the first image must load immediately.
4. Go to Online Store → Themes → … → Edit code is NOT needed: instead open Apps and uninstall any app you no longer use. Each app adds scripts that delay the page.
5. Open Settings → Apps and sales channels → Develop apps only if you need to find leftover scripts; otherwise remove unused “App embeds” under Theme settings → App embeds.
6. Replace slideshows above the fold with a single static hero image; carousels load several large images at once.
7. Re-test on https://pagespeed.web.dev with your store URL after each change.

- _Free option:_ Compress and resize hero images (free tools: Squoosh, TinyPNG), remove unused apps and app embeds, and use a single static hero instead of a slideshow.
- _App option:_ A theme speed / image optimization app (category: speed optimization) can compress images in bulk and defer non-critical scripts. Review any change on a test theme first.
- _Measure:_ Mobile LCP in PageSpeed Insights (field data if available) should drop below 2.5s. Watch mobile conversion rate in Shopify Analytics over the following 2–4 weeks.
- _Revenue estimate basis:_ 4.2%–8.4% relative conversion-rate uplift — Deloitte/Google 2019: +8.4% retail conversions per 0.1 s faster on mobile. Range credits half to one such step for taking LCP from poor to good. ([source](https://web.dev/case-studies/milliseconds-make-millions))

### `global.inp_mobile` — Taps and clicks respond quickly on mobile (INP under 200ms)

_Why it matters:_ When buttons, variant pickers or the cart react slowly, shoppers tap again, get confused or give up — slow interactions quietly cost add-to-carts.

**Fix:** Bring mobile Interaction to Next Paint (how quickly the page responds to taps) under 200ms.

Steps:

1. Open Theme settings → App embeds and switch off embeds you do not need; each one adds JavaScript that runs on every tap.
2. Uninstall apps you no longer use (Settings → Apps and sales channels); uninstalling usually removes their scripts.
3. Load chat widgets, pop-up builders and review carousels only on the pages that need them (each app’s settings).
4. Ask your developer to profile slow interactions (variant selection, add to cart, menu) with Chrome DevTools Performance.
5. Re-check INP in PageSpeed Insights after 28 days (field data is a rolling 28-day window).

- _Free option:_ Remove unused apps and app embeds; reduce third-party widgets on product pages.
- _App option:_ A script-management or speed app can defer non-critical scripts; test on a duplicate theme first.
- _Measure:_ Field INP in PageSpeed Insights (p75, mobile) below 200ms; watch mobile add-to-cart rate.

### `global.main_thread_blocking` — JavaScript does not freeze the page on mobile (TBT under 200ms)

_Why it matters:_ Heavy JavaScript freezes the page while it loads, so early taps on menus, images or Add to cart do nothing — a frustrating first impression on mobile.

**Fix:** Reduce Total Blocking Time (the time JavaScript freezes the page while loading) on mobile below 200ms.

Steps:

1. List installed apps and app embeds; remove or disable what you do not use.
2. Move marketing tags (analytics, pixels) into Shopify’s Customer Events where possible instead of theme scripts.
3. Ask your developer to defer non-critical scripts and remove duplicate libraries.
4. Re-test in PageSpeed Insights (mobile) after each change.

- _Free option:_ Remove unused apps and embeds; consolidate tracking into Shopify Customer Events.
- _App option:_ A script-deferral / speed app can delay non-critical JavaScript; test carefully.
- _Measure:_ Mobile Total Blocking Time in PageSpeed Insights below 200ms.

### `global.render_blocking` — No render-blocking files delay the first paint

_Why it matters:_ Stylesheets and scripts that must load before anything appears keep shoppers looking at a blank screen, especially on mobile networks.

**Fix:** Remove or defer the CSS and JavaScript files that block the page from rendering.

Steps:

1. Check which apps inject stylesheets or scripts in the page head (Theme settings → App embeds) and disable unused ones.
2. Ask your developer to load app and font files asynchronously and inline only critical CSS.
3. Limit custom web fonts to one or two families and weights.
4. Re-test in PageSpeed Insights; the “Eliminate render-blocking resources” opportunity should shrink.

- _Free option:_ Disable unused app embeds and extra font weights.
- _App option:_ Speed apps can defer non-critical CSS/JS; test on a duplicate theme.
- _Measure:_ Lighthouse render-blocking savings below 150ms; first paint and LCP improve.

### `global.image_delivery` — Images are served efficiently (modern formats, right size, lazy-loaded)

_Why it matters:_ Oversized images, or images below the fold that load up front, waste mobile data and slow down the page shoppers are waiting to see.

**Fix:** Serve images at the size they are displayed, in modern formats, and lazy-load images below the fold.

Steps:

1. Re-upload hero and banner images at the size they display (around 1600–2000px wide for full-width).
2. Make sure theme sections use Shopify’s responsive image settings rather than fixed large images.
3. Keep lazy loading on for images below the fold (most Online Store 2.0 themes do this by default).
4. Replace large GIFs with short videos or static images.
5. Re-test in PageSpeed Insights.

- _Free option:_ Resize and compress images before uploading (Squoosh, TinyPNG).
- _App option:_ An image-optimization app can compress existing images in bulk.
- _Measure:_ Lighthouse image savings (modern formats, offscreen, sizing) below 100 KB.

### `global.third_party_cost` — Third-party scripts do not slow the page down

_Why it matters:_ Every app, chat widget and tracking tag competes with your product page for the shopper’s phone; too many make the store feel sluggish.

**Fix:** Reduce the main-thread time taken by third-party scripts (apps, widgets, tags).

Steps:

1. Review the third-party list in PageSpeed Insights (“Reduce the impact of third-party code”).
2. Remove apps and widgets that do not earn their keep; prefer apps built with theme app extensions.
3. Load chat and review widgets only where needed, or on interaction.
4. Consolidate tracking through Google Tag Manager or Shopify Customer Events instead of separate scripts.

- _Free option:_ Remove unused apps, widgets and duplicate tracking tags.
- _App option:_ Tag management through GTM or Shopify Customer Events.
- _Measure:_ Third-party blocking time in PageSpeed Insights below 250ms.

### `global.unused_javascript` — Little unused JavaScript is downloaded

_Why it matters:_ JavaScript that is downloaded but never used still costs data and processing time on every visit.

**Fix:** Reduce the amount of JavaScript loaded that the page does not use.

Steps:

1. Remove leftover code from uninstalled apps (ask your developer to check the theme layout and snippets).
2. Disable app embeds you do not use.
3. Ask your developer to load page-specific scripts only on the pages that need them.

- _Free option:_ Clean up leftover app code and unused app embeds.
- _App option:_ A developer review of theme scripts.
- _Measure:_ Lighthouse unused JavaScript savings below 150 KB.

### `global.cls` — Page layout is stable while loading (CLS under 0.1)

_Why it matters:_ When content jumps around as the page loads, shoppers mis-tap and lose trust — a moving add-to-cart button is a lost sale.

**Fix:** Reduce Cumulative Layout Shift so images, banners and app widgets do not push content around while the page loads.

Steps:

1. Open Online Store → Themes → Customize. In every image section, make sure an image is actually uploaded (empty image slots render placeholders of a different size).
2. For announcement bars and promo banners, set a fixed height in the section settings if {{themeName}} offers one, so they do not appear late and push the header down.
3. Check app embeds under Theme settings → App embeds: review widgets, sticky bars and popups that inject late. Disable the ones you do not need.
4. If a reviews widget sits under the product title, set its “minimum height” or “placeholder” option in the review app settings so space is reserved before it loads.
5. Avoid custom fonts that swap in late: in Theme settings → Typography, prefer system fonts or keep one font family.
6. Re-test on https://pagespeed.web.dev and confirm CLS is below 0.1.

- _Free option:_ Upload correctly sized images everywhere, fix banner heights in the theme editor, and disable unused app embeds.
- _App option:_ Most layout shift comes from apps, not the theme. Before adding a speed app, audit your installed apps and remove the ones that inject widgets late.
- _Measure:_ CLS in PageSpeed Insights (mobile) below 0.1. Also watch “Added to cart” rate on mobile in Shopify Analytics.

### `global.page_weight` — Pages are not bloated by heavy assets or too many app scripts

_Why it matters:_ Every extra megabyte and every extra app script slows the page on mobile data connections, which directly lowers conversion rate.

**Fix:** Cut page weight (aim for under 3 MB on mobile) and reduce the number of third-party scripts loaded on your key pages.

Steps:

1. In Shopify admin open Apps. Uninstall any app you do not actively use — this is the single biggest win.
2. Go to Online Store → Themes → Customize → Theme settings → App embeds and switch off embeds for apps you keep but do not need on every page.
3. Open Online Store → Preferences and review tracking pixels under “Customer events” (Settings → Customer events): remove pixels for channels you no longer run.
4. In the theme editor, replace any homepage video background with a poster image, and keep slideshows to 1–3 slides.
5. Resize product and hero images before upload (max 2048px on the long edge for product images, 1600px for banners).
6. Re-run PageSpeed Insights; the “Reduce JavaScript execution time” and “Reduce the impact of third-party code” audits list what remains.

- _Free option:_ Uninstall unused apps, disable unused app embeds and pixels, compress images before upload.
- _App option:_ If you must keep many apps, a script-deferral / speed app (category: speed optimization) can delay non-essential scripts until after the page is interactive. Test on a theme copy first.
- _Measure:_ Total transfer size and third-party host count on the homepage and product page (PageSpeed Insights → “Avoid enormous network payloads” and “Third-party usage”).
- _Revenue estimate basis:_ 2.1%–4.2% relative conversion-rate uplift — Deloitte/Google 2019: +8.4% retail conversions per 0.1 s faster on mobile. Range credits a quarter to half of one step for trimming heavy assets and scripts. ([source](https://web.dev/case-studies/milliseconds-make-millions))

## Trust

| Id                            | Title                                                                    | Page    | Devices         | Method | Impact | Effort | Applies to | Tags                | Owner    | Hours | Uplift       |
| ----------------------------- | ------------------------------------------------------------------------ | ------- | --------------- | ------ | ------ | ------ | ---------- | ------------------- | -------- | ----- | ------------ |
| `landing.social_proof`        | Your page shows reviews or testimonials                                  | landing | mobile          | rule   | 3      | 2      | *          | —                   | merchant | 1.5   | —            |
| `global.announcement_bar`     | Announcement bar communicates an offer or free-shipping threshold        | home    | mobile          | rule   | 2      | 1      | *          | quick_win_candidate | merchant | 0.5   | —            |
| `global.policies_linked`      | Shipping, returns, privacy and contact pages are linked in the footer    | home    | mobile          | rule   | 3      | 1      | *          | quick_win_candidate | merchant | 0.5   | 1.5%–4.6% CR |
| `global.contact_reachability` | A real way to reach you (email, phone or chat) is visible                | home    | mobile          | rule   | 3      | 1      | *          | quick_win_candidate | merchant | 0.5   | —            |
| `global.reviews_app`          | Customer reviews are collected and displayed                             | product | mobile, desktop | rule   | 4      | 2      | *          | —                   | merchant | 1.5   | 5%–15% CR    |
| `global.broken_console`       | Key pages load without JavaScript errors                                 | product | mobile          | rule   | 3      | 3      | *          | —                   | merchant | 4     | 2%–6% CR     |
| `home.value_prop_above_fold`  | The first screen makes clear what you sell, for whom, and why here       | home    | mobile, desktop | llm    | 4      | 2      | *          | —                   | merchant | 1.5   | —            |
| `home.social_proof`           | Homepage shows social proof (reviews, ratings, press or customer photos) | home    | mobile, desktop | rule   | 3      | 2      | *          | quick_win_candidate | merchant | 1.5   | —            |
| `pdp.trust_badges`            | Guarantee and secure-payment reassurance near the buy button             | product | mobile          | rule   | 3      | 1      | *          | quick_win_candidate | merchant | 0.5   | 2.2%–6.6% CR |
| `pdp.photo_reviews`           | Customer photos or videos appear on the product page                     | product | mobile          | rule   | 3      | 2      | *          | —                   | merchant | 1.5   | —            |
| `pdp.urgency_honest`          | Urgency cues are present and honest (no fake countdowns)                 | product | mobile          | rule   | 2      | 1      | *          | trust_risk          | merchant | 0.5   | —            |

### `landing.social_proof` — Your page shows reviews or testimonials

_Why it matters:_ Visitors arriving on a content page often do not know the brand yet. Reviews from real customers make the claims on the page believable.

**Fix:** Add a few customer reviews, a star rating summary or testimonials to the page, near the shopping button.

Steps:

1. Pick 3–5 reviews that match the topic of this page.
2. Add your reviews app’s carousel or testimonial block to the page template ({{themeName}}).
3. Or add a “Testimonials” / “Multicolumn” section with quotes, names and star ratings.
4. Place it near the shopping button.

- _Free option:_ A Multicolumn section with customer quotes (with permission) — no app needed.
- _App option:_ A reviews app (category: reviews) with a carousel block.
- _Measure:_ Click-through from this page to products, before and after adding reviews.

### `global.announcement_bar` — Announcement bar communicates an offer or free-shipping threshold

_Why it matters:_ The top bar is the first thing every visitor reads; a clear offer or shipping threshold lifts both conversion and average order value.

**Fix:** Add an announcement bar at the top of every page with one concrete message: your free-shipping threshold, a current offer, or your guarantee.

Steps:

1. Open Online Store → Themes → Customize.
2. In the left panel, find the “Announcement bar” section in the header group (in {{themeName}} it is above the Header). If it is missing, click “Add section” → Announcement bar.
3. Add one announcement with a specific message, for example “Free shipping on orders over {{freeShippingThreshold|$75}}” or “Save 15% with code WELCOME15”.
4. Optionally link the bar to the relevant collection or shipping policy page.
5. Keep it to one or two short messages; auto-rotating bars with many slides are ignored.
6. Save and check the bar on a phone: it must not take more than about 10% of the screen height.

- _Free option:_ The built-in Announcement bar section in every Shopify theme — no app needed.
- _App option:_ An announcement / free-shipping bar app (category: promotion bar) can show a dynamic “You are $X away from free shipping” message that updates with the cart.
- _Measure:_ Compare AOV and conversion rate in Shopify Analytics for the 2 weeks before and after. If you add a discount code, track its usage under Discounts.

### `global.policies_linked` — Shipping, returns, privacy and contact pages are linked in the footer

_Why it matters:_ Before paying, shoppers look for how long shipping takes and whether they can return the item; missing policies read as “risky store”.

**Fix:** Link your shipping policy, returns/refund policy, privacy policy and contact page from the footer on every page.

Steps:

1. In Shopify admin go to Settings → Policies. Fill in Refund policy, Privacy policy, Terms of service and Shipping policy (Shopify provides templates — edit them to match what you actually do).
2. Create a contact page: Online Store → Pages → Add page, choose the “contact” template, title it “Contact us”.
3. Go to Online Store → Navigation → Footer menu → Add menu item. Add “Shipping”, “Returns & Refunds”, “Privacy Policy”, “Terms of Service” (pick each under Policies) and “Contact us” (under Pages).
4. Open Online Store → Themes → Customize → Footer section and make sure the Footer menu is selected in the menu setting.
5. On a phone, scroll to the footer and tap each link to confirm it opens.

- _Free option:_ Shopify’s built-in policy pages and footer menu — no app needed.
- _App option:_ Not needed. If you want a richer help experience, a FAQ / help-center app (category: customer support) can complement, not replace, the footer links.
- _Measure:_ Fewer “where is my order / can I return this” messages, and a lower checkout abandonment rate in Shopify Analytics → Sessions by checkout step.
- _Revenue estimate basis:_ 1.5%–4.6% relative conversion-rate uplift — Baymard 2025: 13% of fixable abandonments cite "Returns policy wasn't satisfactory". Range assumes the fix wins back 5–15% of those shoppers (70% abandonment baseline). ([source](https://baymard.com/lists/cart-abandonment-rate))

### `global.contact_reachability` — A real way to reach you (email, phone or chat) is visible

_Why it matters:_ A visible email, phone number or chat tells shoppers a real business stands behind the store — the cheapest trust signal there is.

**Fix:** Show at least one direct contact method — an email address, phone/WhatsApp number or a chat widget — in the footer or header of every page.

Steps:

1. Decide on one support email (e.g. hello@{{storeDomain}}) and, if you can staff it, a WhatsApp or phone number.
2. Open Online Store → Themes → Customize → Footer. Add a “Text” or “Rich text” block with “Questions? Email hello@{{storeDomain}} · WhatsApp +1 555 0100”. Link the email with mailto: and the number with tel: or a wa.me link.
3. Optional: in the Header section of {{themeName}}, some themes offer a “Contact info” or secondary menu — add the same details there.
4. Install Shopify Inbox (free, from the Shopify App Store) to add a chat bubble; set business hours and an away message so it never looks abandoned.
5. Add a Contact page via Online Store → Pages with the “contact” template and link it in the footer menu.

- _Free option:_ A mailto: and tel: link in the footer text block, plus the free Shopify Inbox chat.
- _App option:_ A live chat / helpdesk app (category: customer support) unifies email, chat and social messages and lets you add FAQ answers inside the chat widget.
- _Measure:_ Pre-purchase conversations per 100 sessions (Shopify Inbox analytics) and conversion rate of sessions that chatted vs. did not.

### `global.reviews_app` — Customer reviews are collected and displayed

_Why it matters:_ Products with visible reviews convert far better than products without; reviews are the strongest trust signal a small store can add.

**Fix:** Install a reviews system, display star ratings and reviews on product pages, and automatically ask customers for reviews after delivery.

Steps:

1. In the Shopify App Store choose a reviews app (several have free plans). Install it and connect it to your store.
2. In the app, enable automatic review request emails, sent 7–14 days after fulfillment, with a one-click star rating in the email.
3. Open Online Store → Themes → Customize → Products → Default product. Click “Add block” and add the app’s “Star rating” block directly under the product title, and the “Reviews” block below the description.
4. If you have past orders, use the app’s import or “request reviews for past orders” feature to seed your first reviews.
5. Turn on the app’s rich snippets / JSON-LD option so stars can show in Google results.
6. Add the app’s “all reviews” or “testimonials” block to the homepage via Customize → Add section.

- _Free option:_ Collect reviews by replying to order confirmation emails and add them manually as a “Rich text” or “Collapsible content” block on product pages (no stars, but still social proof).
- _App option:_ A product reviews app (category: reviews) — pick one with automatic request emails, photo reviews and a free tier that fits your order volume.
- _Measure:_ Number of reviews collected per month and product-page conversion rate for products with ≥ 5 reviews vs. none (Shopify Analytics → Conversion by product).
- _Revenue estimate basis:_ 5%–15% relative conversion-rate uplift — Spiegel 2017: five reviews raised purchase likelihood 270% vs none. Range credits 5–15% for starting to collect and display reviews store-wide. ([source](https://spiegel.medill.northwestern.edu/how-online-reviews-influence-sales/))

### `global.broken_console` — Key pages load without JavaScript errors

_Why it matters:_ JavaScript errors silently break add-to-cart buttons, variant pickers and cart drawers — the shopper just sees a button that does nothing.

**Fix:** Fix JavaScript errors on the homepage, product page and cart so theme and app features work reliably.

Steps:

1. Open your product page in Chrome, press F12 (or right-click → Inspect) and open the Console tab. Reload the page and note each red error and the file it comes from.
2. If the file comes from an app (the URL usually contains the app’s name), open Apps in Shopify admin and check that app’s settings, update it, or contact its support with the error text. Uninstall apps you no longer use.
3. If the file is part of the theme ({{themeName}}), check Online Store → Themes → … → Edit code is not needed first: look for a theme update (Themes → Theme library → Update available) and test it on a duplicate.
4. Leftover code from uninstalled apps: in Customize → Theme settings → App embeds, switch off embeds for apps you removed.
5. After each fix, reload with the Console open until no red errors remain, then test adding a product to cart on a phone.

- _Free option:_ Chrome DevTools Console (free) to find the errors; uninstalling or updating the responsible app.
- _App option:_ Not an app problem to solve with another app. If errors come from the theme, a Shopify Expert (theme developer) can fix them in an hour or two.
- _Measure:_ Zero console errors on homepage, product and cart pages; add-to-cart rate in Shopify Analytics should recover if errors were blocking it.
- _Revenue estimate basis:_ 2%–6% relative conversion-rate uplift — Baymard 2025: 17% of fixable abandonments cite "Website had errors / crashed". Range assumes the fix wins back 5–15% of those shoppers (70% abandonment baseline). ([source](https://baymard.com/lists/cart-abandonment-rate))

### `home.value_prop_above_fold` — The first screen makes clear what you sell, for whom, and why here

_Why it matters:_ Visitors decide in a few seconds whether a store is for them; a vague hero (“Welcome!”) loses people who would have bought.

**Fix:** Rewrite the hero headline and subheading on the homepage so that, without scrolling, a new visitor knows what you sell, who it is for, and one reason to buy from {{storeName}}.

Steps:

1. Open Online Store → Themes → Customize and select the first section on the homepage (Image banner / Slideshow / Hero in {{themeName}}).
2. Write a headline of at most 8 words that names the product category and the customer, e.g. “Heavyweight hoodies for cold-weather runners”.
3. Write a one-sentence subheading with your strongest proof or benefit: free returns, made in your country, 10,000+ five-star reviews, or your guarantee.
4. Set the button label to a specific action (“Shop hoodies”) linking to your best-selling collection — not “Learn more”.
5. Switch the preview to mobile and confirm headline, subheading and button are all visible without scrolling. Reduce the banner height if they are not.
6. Remove any second slide that repeats the message; one strong slide beats a carousel.

- _Free option:_ Edit the existing banner section text in the theme editor — no app needed.
- _App option:_ Not needed. If you want to test two headlines, an A/B testing app (category: conversion testing) can split traffic between variants.
- _Measure:_ Homepage bounce rate and click-through rate to collections/products in Shopify Analytics (Sessions → Landing page). Compare 2 weeks before and after.

### `home.social_proof` — Homepage shows social proof (reviews, ratings, press or customer photos)

_Why it matters:_ New visitors look for signs that other people buy from you; a rating summary or press logos on the homepage answers that before they have to ask.

**Fix:** Add at least one social-proof element to the homepage: an aggregate star rating with review count, a reviews carousel, press logos, or real customer photos.

Steps:

1. If you use a reviews app, open Online Store → Themes → Customize → homepage → Add section and add the app’s “Reviews carousel” or “Testimonials” block right under the hero.
2. Without an app: Add section → “Multicolumn” (or “Rich text”) in {{themeName}} and paste 3 short customer quotes with first name and city, each with a star row (★★★★★).
3. If you have been featured anywhere, add a “Logo list” section titled “As seen in” with 3–6 logos.
4. Add an aggregate line near the hero, e.g. “Rated 4.8/5 by 2,300+ customers” — only if the number is real and current.
5. On mobile, check the section appears within the first two screens; move it up if it is buried below collections.

- _Free option:_ Multicolumn / Rich text sections with real quotes, or the free blocks shipped with most reviews apps.
- _App option:_ A reviews app (category: reviews) with a homepage carousel block, or a UGC app (category: social proof) that pulls tagged customer photos from Instagram.
- _Measure:_ Homepage → product page click-through rate and overall conversion rate in Shopify Analytics, 2 weeks before vs after.

### `pdp.trust_badges` — Guarantee and secure-payment reassurance near the buy button

_Why it matters:_ A money-back guarantee and secure-payment cues next to the button lower the perceived risk at the exact moment of commitment.

**Fix:** Add a compact row of 2–4 reassurance items under the add-to-cart button: your guarantee (e.g. “30-day money-back”), secure checkout, and accepted payment icons.

Steps:

1. Write the actual guarantee you offer (check it matches Settings → Policies → Refund policy).
2. Open Online Store → Themes → Customize → Products → Default product → Product information → Add block → “Icon with text” ({{themeName}}) — add “Secure checkout”, “30-day money-back guarantee”, and “Free returns” rows with icons.
3. Place the block directly below Buy buttons.
4. Add payment icons: Theme settings → Payment icons (or footer) — enable them; some themes also offer a “Payment icons” block for the product page.
5. Avoid generic third-party “trust seals” you have not actually earned; use only real guarantees and real payment methods.
6. Keep the row small on mobile (one line of icons, 12–14px text).

- _Free option:_ Theme “Icon with text” blocks and the built-in payment icons setting.
- _App option:_ A trust badges app (category: trust badges) if your theme lacks an icon block; keep it to one row.
- _Measure:_ Add-to-cart rate and checkout completion rate for new visitors (Shopify Analytics → Conversion by new vs returning).
- _Revenue estimate basis:_ 2.2%–6.6% relative conversion-rate uplift — Baymard 2025: 19% of fixable abandonments cite "I didn't trust the site with my credit card information". Range assumes the fix wins back 5–15% of those shoppers (70% abandonment baseline). ([source](https://baymard.com/lists/cart-abandonment-rate))

### `pdp.photo_reviews` — Customer photos or videos appear on the product page

_Why it matters:_ Photos from real customers show fit, size and quality in a way studio images cannot, and they make reviews far more believable.

**Fix:** Collect photo and video reviews and show them on product pages, close to the main gallery or the review summary.

Steps:

1. In your reviews app, switch on photo and video reviews and the post-purchase review request email.
2. Offer a small incentive for photo reviews (e.g. a discount on the next order), as allowed by your reviews app and local rules.
3. Add the app’s media gallery or carousel block to the product template (Online Store → Themes → Customize → Products → Default product → Add block) ({{themeName}}).
4. Import existing customer photos from social media with the creator’s permission.
5. Check on a phone that the photos load quickly and open in a lightbox.

- _Free option:_ Most review apps include photo reviews on their free plans; ask happy customers directly for photos.
- _App option:_ A reviews app (category: reviews) with photo/video reviews and a media gallery.
- _Measure:_ Number of photo reviews collected per month; product page add-to-cart rate before and after adding the gallery.

### `pdp.urgency_honest` — Urgency cues are present and honest (no fake countdowns)

_Why it matters:_ Real stock or deadline information helps shoppers decide now; fake “sale ends in 09:59” timers that reset on reload destroy trust and can breach consumer law.

**Fix:** Use only truthful urgency: real low-stock counts from inventory, real sale end dates, and real shipping cut-off times. Remove countdown timers that are not tied to an actual deadline.

Steps:

1. Open Online Store → Themes → Customize → Products → Default product → Product information. If {{themeName}} has an “Inventory status” block, add it and set “Low inventory threshold” to 5–10 so it shows “Low stock: only 3 left” from real inventory.
2. Remove any countdown timer app or block whose end time is not a real, fixed date. If you keep a timer for a sale, set a fixed end date/time in the app and let it disappear when it passes.
3. If you ship same day, you may show a real cut-off (“Order within 2h 15m for dispatch today”) — only if it reflects your actual cut-off every day.
4. Replace “X people are viewing this” widgets unless they use real analytics; most do not.
5. Check Settings → Policies → Terms of service and your discount wording so sale claims match actual prices.

- _Free option:_ The theme’s Inventory status block tied to real stock levels.
- _App option:_ A countdown timer app (category: urgency) only for sales with a fixed end date; configure it to hide after the deadline.
- _Measure:_ Conversion rate on products showing low-stock messages vs. not, and no increase in complaints/refunds citing misleading offers.

## Product Page

| Id                              | Title                                                                 | Page    | Devices         | Method | Impact | Effort | Applies to | Tags                | Owner    | Hours | Uplift      |
| ------------------------------- | --------------------------------------------------------------------- | ------- | --------------- | ------ | ------ | ------ | ---------- | ------------------- | -------- | ----- | ----------- |
| `pdp.atc_above_fold_mobile`     | Add-to-cart button is visible without scrolling on mobile             | product | mobile          | rule   | 5      | 2      | *          | quick_win_candidate | merchant | 1.5   | —           |
| `pdp.image_count`               | Product has at least 4 images, zoom, and ideally a video              | product | mobile, desktop | rule   | 4      | 3      | *          | —                   | merchant | 4     | —           |
| `pdp.reviews_near_title`        | Star rating is shown next to the product title                        | product | mobile          | rule   | 4      | 1      | *          | quick_win_candidate | merchant | 0.5   | 2%–6% CR    |
| `pdp.price_clarity`             | Price is clear, with compare-at price and savings shown on sale items | product | mobile          | rule   | 4      | 1      | *          | quick_win_candidate | merchant | 0.5   | —           |
| `pdp.shipping_returns_near_atc` | Shipping and returns information sits next to the add-to-cart button  | product | mobile          | rule   | 4      | 1      | *          | quick_win_candidate | merchant | 0.5   | 4.7%–14% CR |
| `pdp.delivery_estimate`         | Product page shows an estimated delivery date or time                 | product | mobile          | rule   | 3      | 2      | *          | —                   | merchant | 1.5   | 2.3%–7% CR  |
| `pdp.description_structure`     | Product description is scannable and benefit-led                      | product | mobile          | hybrid | 3      | 2      | *          | —                   | merchant | 1.5   | —           |
| `pdp.variant_ux`                | Variants use swatches/buttons and show sold-out options clearly       | product | mobile          | rule   | 3      | 1      | *          | —                   | merchant | 0.5   | —           |

### `pdp.atc_above_fold_mobile` — Add-to-cart button is visible without scrolling on mobile

_Why it matters:_ On a phone the first screen is all many shoppers see; if the price and add-to-cart button are below it, a share of ready buyers never acts.

**Fix:** Make the price and the Add to cart button appear within the first screen on mobile product pages (or at least within one short scroll), without shrinking the main image to a thumbnail.

Steps:

1. Open Online Store → Themes → Customize → Products → Default product and switch to mobile preview.
2. Select the Product information section. In the media settings of {{themeName}}, set the mobile gallery layout to “Show thumbnails” or “Hide second image”, and set media size to “Small” or “Medium” so the gallery does not fill the whole screen.
3. In the block list, move Price directly under Title, and move the Buy buttons block right after Price (drag blocks to reorder). Move Variant picker just above Buy buttons.
4. Remove or collapse blocks that sit between the title and the button on mobile (long text, vendor, SKU, share buttons). Put them below the buttons or inside collapsible rows.
5. Reduce the Announcement bar to one line and the header to a compact layout so more of the product fits above the fold.
6. If the layout still pushes the button down, enable a sticky add-to-cart bar (see the “Sticky add-to-cart” finding).

- _Free option:_ Reordering blocks and resizing media in the theme editor — no app needed.
- _App option:_ A sticky add-to-cart app (category: conversion / sticky bar) keeps the button on screen regardless of layout, but fix the layout first.
- _Measure:_ Mobile add-to-cart rate for product page sessions (Shopify Analytics → Online store conversion → Added to cart, filtered by device).

### `pdp.image_count` — Product has at least 4 images, zoom, and ideally a video

_Why it matters:_ Shoppers cannot touch the product; multiple angles, a zoom and a short video are the closest substitute and strongly affect conversion and returns.

**Fix:** Give {{productName}} at least 4 images (front, back, detail, in use/scale), enable zoom, and add a short video or 360 view where possible.

Steps:

1. Go to Products → {{productName}} → Media. Upload at least 4 images: a clean front shot, a back/side shot, a close-up of material or detail, and a lifestyle photo that shows scale.
2. Upload a 15–30 second video (MP4, under 1 GB) showing the product in use, or add a YouTube/Vimeo link via “Add media from URL”.
3. Drag the strongest image to the first position; it is used in collections and ads.
4. Open Online Store → Themes → Customize → Products → Default product → Product information section and enable “Image zoom” (lightbox or hover) in {{themeName}}.
5. Add descriptive alt text to each image (Media → Edit alt text) for accessibility and SEO.
6. Repeat for your top 20 products by revenue first (Analytics → Sales by product).

- _Free option:_ Phone camera + natural light, or free product mockup tools; Shopify hosts video at no extra cost.
- _App option:_ A product media / 3D & video app (category: product media) if you need 360° spins or bulk video hosting.
- _Measure:_ Product page conversion rate and return rate for the updated products (Shopify Analytics → Sales by product; Orders → Returns).

### `pdp.reviews_near_title` — Star rating is shown next to the product title

_Why it matters:_ A star rating beside the title is the first trust signal a shopper sees on the product page; reviews buried at the bottom are rarely found.

**Fix:** Show the aggregate star rating and review count directly under the product title, linking to the full reviews section further down.

Steps:

1. Open Online Store → Themes → Customize → Products → Default product.
2. In the Product information section, click “Add block” and choose your reviews app’s “Star rating” / “Rating badge” block (installed apps appear under “Apps”). If you use Shopify’s product rating metafield, choose the theme’s built-in “Rating” block instead.
3. Drag the rating block so it sits directly below the Title block and above Price.
4. In the reviews app settings, enable “link badge to reviews section” so tapping the stars scrolls to the full reviews.
5. Hide the badge on products with 0 reviews (most apps have this option) to avoid showing empty stars.
6. Check on mobile that stars and count are on one line and at least 14px tall.

- _Free option:_ The theme’s built-in Rating block with Shopify’s product rating metafields (filled by most reviews apps).
- _App option:_ A reviews app (category: reviews) provides the star rating block automatically.
- _Measure:_ Product page → add-to-cart rate for products with ≥ 5 reviews, before vs after moving the rating.
- _Revenue estimate basis:_ 2%–6% relative conversion-rate uplift — Spiegel 2017: displayed reviews drive purchase likelihood. Range credits 2–6% for surfacing an existing rating next to the title where shoppers decide. ([source](https://spiegel.medill.northwestern.edu/how-online-reviews-influence-sales/))

### `pdp.price_clarity` — Price is clear, with compare-at price and savings shown on sale items

_Why it matters:_ An unclear or hard-to-find price is a top reason shoppers leave a product page; on sale items, a visible “was” price and savings do the selling.

**Fix:** Show the current price prominently near the title and the add-to-cart button; on discounted products show the original (compare-at) price struck through plus the saving (“Save 20%”).

Steps:

1. Open Online Store → Themes → Customize → Products → Default product and make sure the Price block sits directly under Title (drag to reorder).
2. In the Price block settings of {{themeName}}, enable “Show sale badge” / “Show savings” and choose “percentage” or “amount” for the badge.
3. For sale products, go to Products → the product → Pricing and set a Compare-at price higher than the price; themes then strike it through automatically.
4. Set Theme settings → Typography so the price is at least 18px on mobile and uses the heading or accent color, not grey.
5. If prices show “From $X” for products with variants, make the variant picker default to the most common variant so a real price shows.
6. Check that tax/shipping wording near the price (e.g. “Tax included. Shipping calculated at checkout.”) is enabled — Settings → Taxes and duties → “Include tax in prices” controls the text.

- _Free option:_ Theme Price block settings and Shopify’s compare-at price field.
- _App option:_ Not needed. A discounts app (category: discounts) can automate compare-at prices during promotions.
- _Measure:_ Product page bounce rate and add-to-cart rate; for sale items, the share of sessions that add to cart.

### `pdp.shipping_returns_near_atc` — Shipping and returns information sits next to the add-to-cart button

_Why it matters:_ “How much is shipping?” and “Can I return it?” are the two questions shoppers ask right before tapping Add to cart; answering them there removes the hesitation.

**Fix:** Place a short shipping line (cost, free threshold, delivery time) and a returns line (e.g. “Free 30-day returns”) within one screen of the add-to-cart button.

Steps:

1. Decide the exact wording: e.g. “Free shipping over {{freeShippingThreshold|$75}} · Ships in 1–2 business days” and “Free 30-day returns”.
2. Open Online Store → Themes → Customize → Products → Default product → Product information section.
3. Click “Add block” → “Icon with text” (in {{themeName}}) or “Text”. Add two rows: a truck icon with the shipping line and a return-arrow icon with the returns line.
4. Drag the block directly below the Buy buttons block.
5. Optionally add a “Collapsible row” block titled “Shipping & returns” with the full policy text, linking to your policy pages.
6. Mirror the same message in the cart (Cart section → Text block) so it stays consistent to checkout.

- _Free option:_ Theme “Icon with text” / “Text” blocks in the product section.
- _App option:_ A shipping & delivery estimate app (category: shipping information) can show dynamic delivery dates by location.
- _Measure:_ Add-to-cart rate and checkout completion rate (Shopify Analytics → Online store conversion funnel).
- _Revenue estimate basis:_ 4.7%–14% relative conversion-rate uplift — Baymard 2025: 40% of fixable abandonments cite "Extra costs too high (shipping, tax, fees)". Range assumes the fix wins back 5–15% of those shoppers (70% abandonment baseline). ([source](https://baymard.com/lists/cart-abandonment-rate))

### `pdp.delivery_estimate` — Product page shows an estimated delivery date or time

_Why it matters:_ “When will I get it?” decides many purchases, especially gifts; a concrete estimate (“Arrives Tue, Nov 4”) converts better than silence or “3–5 days”.

**Fix:** Show an estimated delivery window or date near the add-to-cart button, e.g. “Order by 2pm — arrives Thu, Nov 6”.

Steps:

1. Work out realistic numbers: handling time (days to ship) and transit time per shipping method from Settings → Shipping and delivery.
2. Shopify can show estimated delivery dates at checkout and in some themes on the product page: Settings → Shipping and delivery → Shipping → (your profile) → Add transit time to each rate.
3. Open Online Store → Themes → Customize → Products → Default product and add a “Text” or “Icon with text” block under Buy buttons with “Ships in 1–2 business days · Delivery 3–5 business days” as a baseline.
4. For a dynamic date (“Get it by …”), install a delivery estimate app and enable its app block in the same section of {{themeName}}.
5. Add the daily order cut-off time if you ship same day (“Order within 3h 12m for same-day dispatch”) only if it is true every day.
6. Keep the same wording in the cart and checkout.

- _Free option:_ A static text block with handling + transit time, and transit times configured on shipping rates.
- _App option:_ A delivery date estimate app (category: shipping information) that computes dates from cut-off, handling and transit time by country.
- _Measure:_ Add-to-cart rate and pre-purchase “when will it arrive” support messages.
- _Revenue estimate basis:_ 2.3%–7% relative conversion-rate uplift — Baymard 2025: 20% of fixable abandonments cite "Delivery was too slow". Range assumes the fix wins back 5–15% of those shoppers (70% abandonment baseline). ([source](https://baymard.com/lists/cart-abandonment-rate))

### `pdp.description_structure` — Product description is scannable and benefit-led

_Why it matters:_ Shoppers skim; a wall of text hides the reasons to buy, while short benefit bullets and collapsible details get read and answer objections.

**Fix:** Restructure the description of {{productName}}: a 1–2 sentence benefit summary, 3–5 benefit bullets, then details (materials, sizing, care, shipping) in collapsible rows.

Steps:

1. Go to Products → {{productName}} → Description. Write one opening sentence that states the main benefit and who it is for.
2. Add a bulleted list of 3–5 benefits, each starting with the outcome and followed by the feature that delivers it.
3. Move specifications, materials, sizing, care and shipping details out of the description into collapsible rows: Online Store → Themes → Customize → Products → Default product → Add block → “Collapsible row” ({{themeName}}) — one row per topic.
4. Use product metafields (Settings → Custom data → Products) for specs so each collapsible row pulls the right content per product.
5. Keep paragraphs under 3 lines on mobile; add a subheading every 2–3 paragraphs if the copy is long.
6. Repeat for your top 20 products by revenue.

- _Free option:_ Shopify’s description editor and theme Collapsible row blocks.
- _App option:_ A product page builder (category: page builder) for rich comparison tables or tabs on hero products; not needed for most catalogs.
- _Measure:_ Product page scroll depth and add-to-cart rate for updated products vs. a control group of unchanged products.

### `pdp.variant_ux` — Variants use swatches/buttons and show sold-out options clearly

_Why it matters:_ Dropdowns hide the choices and sold-out surprises after selection frustrate shoppers; visible option buttons with greyed-out sold-out values keep people moving.

**Fix:** Show product options as pills/buttons (and color swatches for colors) instead of dropdowns, and mark unavailable combinations as sold out before the shopper selects them.

Steps:

1. Open Online Store → Themes → Customize → Products → Default product → Product information → Variant picker block.
2. Set the picker type to “Pills”/“Buttons” (not “Dropdown”) in {{themeName}}. For a Color option, enable “Swatches” and configure swatch colors or images (Dawn 13+ supports swatches via Settings → Custom data → Category metafields / product option swatches).
3. Enable “Show unavailable variants as sold out / disabled” in the same block so sold-out combinations appear greyed-out with a strike-through.
4. If a variant is permanently gone, delete it under Products → the product → Variants rather than leaving it sold out.
5. Enable “Notify me when back in stock” via a back-in-stock app or Shopify Inbox for popular sold-out sizes.
6. Test on a phone: options must be tappable (≥ 44px) and the selected option clearly highlighted.

- _Free option:_ Variant picker block settings in the theme editor.
- _App option:_ A variant swatch app (category: product options) for image swatches on older themes; a back-in-stock app (category: back in stock) for sold-out variants.
- _Measure:_ Add-to-cart rate on multi-variant products and the number of “variant unavailable” dead-ends (heatmap/session recording tool).

## Navigation & Discovery

| Id                         | Title                                                             | Page       | Devices | Method | Impact | Effort | Applies to | Tags                | Owner    | Hours | Uplift |
| -------------------------- | ----------------------------------------------------------------- | ---------- | ------- | ------ | ------ | ------ | ---------- | ------------------- | -------- | ----- | ------ |
| `landing.cta_above_fold`   | Your page shows a shopping button in the first screen on mobile   | landing    | mobile  | rule   | 4      | 2      | *          | quick_win_candidate | merchant | 1.5   | —      |
| `landing.product_links`    | Your page links to the products it talks about                    | landing    | mobile  | rule   | 4      | 1      | *          | quick_win_candidate | merchant | 0.5   | —      |
| `landing.seo_basics`       | Your page has a clear title, description and one main heading     | landing    | mobile  | rule   | 2      | 1      | *          | quick_win_candidate | merchant | 0.5   | —      |
| `global.search_visible`    | Search is visible in the header on mobile                         | home       | mobile  | rule   | 3      | 1      | *          | quick_win_candidate | merchant | 0.5   | —      |
| `home.primary_cta`         | A clear call-to-action button is visible above the fold on mobile | home       | mobile  | rule   | 3      | 1      | *          | quick_win_candidate | merchant | 0.5   | —      |
| `home.bestsellers`         | Homepage shows a product grid with prices                         | home       | mobile  | rule   | 3      | 1      | *          | quick_win_candidate | merchant | 0.5   | —      |
| `collection.filters_sort`  | Collection pages offer filters and sorting                        | collection | mobile  | rule   | 3      | 2      | *          | —                   | merchant | 1.5   | —      |
| `collection.price_visible` | Product cards show the price (and compare-at price when on sale)  | collection | mobile  | rule   | 3      | 1      | *          | quick_win_candidate | merchant | 0.5   | —      |
| `collection.quick_add`     | Collection cards offer quick add or quick view                    | collection | mobile  | rule   | 2      | 1      | *          | quick_win_candidate | merchant | 0.5   | —      |
| `collection.badges`        | Product cards use badges (Sale, Best seller, New)                 | collection | mobile  | rule   | 2      | 1      | *          | quick_win_candidate | merchant | 0.5   | —      |

### `landing.cta_above_fold` — Your page shows a shopping button in the first screen on mobile

_Why it matters:_ Visitors who land on a content or campaign page need an obvious next step. Without a button to shop in the first screen, most read and leave.

**Fix:** Add a clear button (e.g. “Shop the collection”) near the top of the page that links to the products the page is about.

Steps:

1. Open the page in Online Store → Themes → Customize and select this page’s template ({{themeName}}).
2. Add a “Rich text” or “Image banner” section at the top with a button.
3. Link the button to the most relevant collection or product, not the homepage.
4. Use action words that match the page (“Shop frequency healing tools”).
5. Check on a phone that the button is visible without scrolling.

- _Free option:_ Theme sections with buttons are built into every Online Store 2.0 theme.
- _App option:_ A page builder app can add sticky or inline shop buttons to content pages.
- _Measure:_ Click-through rate from this page to product pages (Shopify Analytics → Reports → Landing pages).

### `landing.product_links` — Your page links to the products it talks about

_Why it matters:_ Readers who are convinced by the page need a direct path to buy. Pages that only link to the menu leave the sale to chance.

**Fix:** Link to the specific products (or a collection) mentioned on the page, inside the content and at the end.

Steps:

1. List the products or collection this page should sell.
2. In the page editor, link product names in the text to their product pages.
3. Add a “Featured product” or “Featured collection” section at the end of the page ({{themeName}}).
4. Avoid linking only to the homepage.

- _Free option:_ Featured product / collection sections are built into Online Store 2.0 themes.
- _App option:_ A shoppable content app can embed product cards inside blog posts and pages.
- _Measure:_ Product views and add-to-carts from sessions that landed on this page.

### `landing.seo_basics` — Your page has a clear title, description and one main heading

_Why it matters:_ Content pages are often found through Google. A clear title, a written meta description and one main heading help the page rank and earn the click.

**Fix:** Give the page a 30–60 character title, a 70–160 character meta description and exactly one H1 heading.

Steps:

1. Online Store → Pages (or Blog posts) → open this page.
2. Scroll to “Search engine listing” → Edit: write the page title and meta description.
3. Make sure the page has one main heading (the page title usually is the H1) and use H2 for sections.

- _Free option:_ Built into Shopify’s page editor.
- _App option:_ An SEO app can bulk-check titles and descriptions.
- _Measure:_ Impressions and clicks for this page in Google Search Console.

### `global.search_visible` — Search is visible in the header on mobile

_Why it matters:_ Shoppers who search convert 2–3× more often than those who browse; hiding search inside a menu removes that shortcut.

**Fix:** Show a search icon or search field in the mobile header, visible without opening the menu.

Steps:

1. Open Online Store → Themes → Customize and switch the preview to mobile (phone icon at the top).
2. Select the Header section. In {{themeName}}, enable the search icon setting (often named “Show search icon” or part of the header layout options).
3. If your theme hides search inside the hamburger menu on mobile, choose a header layout that keeps the search icon beside the cart icon.
4. Open Online Store → Navigation and make sure the search page (/search) is not blocked or redirected.
5. Save, then on a phone confirm the icon is at least 44×44 px and opens the search field in one tap.

- _Free option:_ Header section settings in the theme editor; every current Shopify theme can show a search icon.
- _App option:_ A search & filters app (category: search and discovery) adds predictive results, typo tolerance and product filters; Shopify’s own Search & Discovery app is free.
- _Measure:_ Shopify Analytics → “Top online store searches” report: searches per session should rise, and conversion rate of sessions with a search is a good health metric.

### `home.primary_cta` — A clear call-to-action button is visible above the fold on mobile

_Why it matters:_ Without an obvious next step on the first screen, mobile visitors scroll aimlessly or leave; one strong button routes them to products.

**Fix:** Show one prominent, specific call-to-action button (e.g. “Shop best sellers”) in the first screen of the mobile homepage.

Steps:

1. Open Online Store → Themes → Customize, switch to mobile preview, and select the first banner section.
2. Enable the button (in {{themeName}} the banner section has “Button label” and “Button link” fields). Use a specific label such as “Shop hoodies” or “Shop best sellers”.
3. Link it to your highest-converting collection (Analytics → Sales by product → group into a collection if needed).
4. Set the button style to the primary/solid style so it contrasts with the image; avoid outline buttons on photos.
5. Reduce the banner height on mobile (section setting “Banner height” → Small/Medium) so the button is visible without scrolling.
6. If there are two buttons, keep one primary and make the second one secondary or remove it.

- _Free option:_ Banner section settings in the theme editor.
- _App option:_ Not needed.
- _Measure:_ Click-through rate from the homepage to collections and product pages (Shopify Analytics → Sessions by landing page, or a free heatmap tool).

### `home.bestsellers` — Homepage shows a product grid with prices

_Why it matters:_ Many visitors want to see products and prices immediately; a featured-collection grid on the homepage shortens the path to the product page.

**Fix:** Add a “Featured collection” section with your best sellers (4–8 products, with prices) high on the homepage.

Steps:

1. In Shopify admin go to Products → Collections → Create collection named “Best sellers”. Use an automated condition (e.g. tag = bestseller) or pick products manually from Analytics → Sales by product.
2. Open Online Store → Themes → Customize → homepage → Add section → “Featured collection” and choose the Best sellers collection.
3. Set “Maximum products to show” to 4–8 and enable “Show price” / “Show vendor” as appropriate in the section settings of {{themeName}}.
4. Drag the section so it sits directly under the hero (or under the social-proof section).
5. Turn on “Show ‘View all’ button” so shoppers can continue to the full collection.
6. On mobile preview, make sure two products per row are shown and prices are legible.

- _Free option:_ The built-in Featured collection section in every Shopify theme.
- _App option:_ A product recommendations app (category: upsell / recommendations) can replace the static grid with “Trending now” based on recent sales.
- _Measure:_ Homepage product click-through rate and the share of sessions that view a product page (Shopify Analytics → Online store conversion funnel).

### `collection.filters_sort` — Collection pages offer filters and sorting

_Why it matters:_ Shoppers who can narrow a collection by size, color or price find a product they want much faster — and those who cannot, leave.

**Fix:** Enable product filters (size, color, price, availability) and a sort dropdown on collection pages, visible on mobile.

Steps:

1. Install Shopify’s free “Search & Discovery” app from the App Store if it is not installed.
2. In the app, open Filters → Add filter. Add Availability, Price, and the product options you use (Size, Color). Group similar values (e.g. “Navy” and “Dark blue”).
3. Open Online Store → Themes → Customize → Collections → Default collection. Select the “Product grid” section and enable “Enable filtering” and “Enable sorting” (names vary slightly in {{themeName}}).
4. Choose the filter layout: “Drawer” works best on mobile; make the “Filter” button obvious at the top of the grid.
5. Set a sensible default sort (Best selling) under Products → Collections → the collection → Sort.
6. Test on a phone: filter by one size and confirm the product count updates.

- _Free option:_ Shopify Search & Discovery (free) plus the theme’s built-in filter and sort settings.
- _App option:_ A search & filter app (category: search and discovery) adds color swatches in filters, instant results and merchandising rules for larger catalogs.
- _Measure:_ Collection → product page click-through rate and exits from collection pages (Shopify Analytics → Sessions by landing page / Behavior reports).

### `collection.price_visible` — Product cards show the price (and compare-at price when on sale)

_Why it matters:_ Shoppers filter by price in their head before clicking; hidden prices cost clicks, and a visible “was” price makes sale items sell.

**Fix:** Show the price on every product card in collections, and show the compare-at (original) price struck through when a product is discounted.

Steps:

1. Open Online Store → Themes → Customize → Collections → Default collection and select the “Product grid” section.
2. Enable the card settings “Show price” (and “Show vendor” if useful). In {{themeName}} these may be under Theme settings → Product cards.
3. Make sure sale items have a Compare-at price set: Products → the product → Pricing → “Compare-at price” higher than Price. Themes strike it through automatically.
4. Enable the “Sale” badge in Theme settings → Badges (or Product cards) so discounted items are flagged on the card.
5. On mobile preview, check the price font size is readable (at least 14px) and not truncated.

- _Free option:_ Theme card settings and Shopify’s compare-at price field — no app needed.
- _App option:_ Not needed. Discount apps (category: discounts) can automate compare-at pricing during sales.
- _Measure:_ Collection → product click-through rate, and conversion rate of products with compare-at prices during sales (Shopify Analytics → Sales by product).

### `collection.quick_add` — Collection cards offer quick add or quick view

_Why it matters:_ Letting shoppers add simple products straight from the grid removes a page load from the path to checkout, especially for repeat purchases.

**Fix:** Enable a “Quick add” (or “Quick view”) button on product cards in collections so single-variant products can be added without opening the product page.

Steps:

1. Open Online Store → Themes → Customize → Collections → Default collection and select the “Product grid” section.
2. Set “Quick add” to “Standard” (adds single-variant products directly, opens a modal for products with options) — in {{themeName}} this is a Product grid or Theme settings → Product cards option.
3. If your theme lacks quick add, enable “Quick view” instead, or consider a theme update (Themes → Theme library → Update available).
4. Enable the same setting for the “Featured collection” section on the homepage.
5. Check on mobile that the quick-add button is at least 44px tall and does not cover the product image.

- _Free option:_ Theme setting in current Shopify themes (Dawn 7+ and most paid themes).
- _App option:_ A quick view / quick add app (category: product discovery) if the theme has no built-in option.
- _Measure:_ Items per order and add-to-cart rate from collection pages (Shopify Analytics → Online store conversion).

### `collection.badges` — Product cards use badges (Sale, Best seller, New)

_Why it matters:_ Badges guide the eye in a grid of similar products and give hesitant shoppers a reason to pick one — “Best seller” is the safest choice.

**Fix:** Show badges on product cards for sale items, best sellers and new arrivals.

Steps:

1. Open Online Store → Themes → Customize → Theme settings → Badges (in {{themeName}}; some themes place this under Product cards). Enable Sale and Sold out badges and pick a corner position and color.
2. Set compare-at prices on discounted products so the Sale badge appears automatically.
3. For “Best seller” / “New” badges: tag the products (Products → select → Add tags → bestseller / new). If the theme supports custom badges from tags or metafields, enable it; otherwise use a badge app.
4. Limit badges to one per card and to a minority of products — if everything has a badge, nothing stands out.
5. Check mobile: badges must not cover the product itself in the image.

- _Free option:_ Theme badge settings and product tags.
- _App option:_ A product labels / badges app (category: merchandising) for custom badges by tag, inventory or date.
- _Measure:_ Click-through rate of badged vs. non-badged products on the same collection page (heatmap tool) and sales of the badged products.

## Cart & Checkout

| Id                              | Title                                                          | Page        | Devices | Method | Impact | Effort | Applies to | Tags                | Owner    | Hours | Uplift       |
| ------------------------------- | -------------------------------------------------------------- | ----------- | ------- | ------ | ------ | ------ | ---------- | ------------------- | -------- | ----- | ------------ |
| `pdp.express_payments`          | Dynamic checkout / express payment buttons on the product page | product     | mobile  | rule   | 4      | 1      | shopify    | quick_win_candidate | merchant | 0.5   | —            |
| `cart.type`                     | Adding to cart opens a cart drawer instead of leaving the page | cart_drawer | mobile  | rule   | 3      | 1      | *          | quick_win_candidate | merchant | 0.5   | —            |
| `cart.express_checkout`         | Express checkout buttons in the cart                           | cart        | mobile  | rule   | 3      | 1      | shopify    | quick_win_candidate | merchant | 0.5   | —            |
| `cart.totals_clarity`           | Cart states shipping and tax expectations before checkout      | cart        | mobile  | rule   | 3      | 1      | *          | quick_win_candidate | merchant | 0.5   | 1.4%–4.2% CR |
| `cart.discount_field_placement` | Discount code field does not pull shoppers away from checkout  | cart        | mobile  | rule   | 2      | 1      | *          | quick_win_candidate | merchant | 0.5   | —            |

### `pdp.express_payments` — Dynamic checkout / express payment buttons on the product page

_Why it matters:_ Shop Pay, Apple Pay and PayPal buttons let a ready buyer skip the cart and the address form; accelerated checkouts convert markedly better on mobile.

**Fix:** Enable dynamic checkout buttons (Shop Pay, Apple Pay, Google Pay, PayPal) under the Add to cart button on product pages.

Steps:

1. In Shopify admin go to Settings → Payments. Under Shopify Payments → Manage, enable the wallets you can offer (Shop Pay, Apple Pay, Google Pay). Activate PayPal Express under Additional payment methods if you use PayPal.
2. Open Online Store → Themes → Customize → Products → Default product → Product information section → Buy buttons block.
3. Tick “Show dynamic checkout buttons” (wording varies slightly in {{themeName}}).
4. Preview on mobile: a “Buy it now” or wallet button should appear directly below Add to cart.
5. Enable the same option in the Featured product section if you use it on the homepage.
6. Test one real order with Shop Pay or PayPal in test mode to confirm the flow.

- _Free option:_ Built into Shopify — Settings → Payments and the Buy buttons block; no cost beyond normal processing fees.
- _App option:_ Not needed.
- _Measure:_ Share of orders paid via accelerated checkouts (Analytics → Reports → Payments) and mobile checkout conversion rate.

### `cart.type` — Adding to cart opens a cart drawer instead of leaving the page

_Why it matters:_ A drawer confirms the add instantly and keeps shoppers on the product page to continue browsing; redirecting to the cart page breaks the flow and lowers items per order.

**Fix:** Set the cart behaviour so that Add to cart opens a slide-out drawer (with a clear “Checkout” and “Continue shopping” path) rather than navigating to the cart page.

Steps:

1. Open Online Store → Themes → Customize → Theme settings → Cart (in {{themeName}}).
2. Set “Cart type” to “Drawer”. (Options are usually Drawer / Page / Notification.)
3. Enable “Show vendor”/“Show cart note” only if needed; keep the drawer simple.
4. Add a cart drawer upsell block if the theme offers one (see the “In-cart upsell” finding).
5. Test on a phone: tap Add to cart, confirm the drawer opens, shows the item, subtotal and a Checkout button, and can be closed to continue shopping.

- _Free option:_ Theme settings → Cart → Cart type: Drawer (built into most current themes).
- _App option:_ A cart drawer app (category: cart drawer / upsell) if your theme has no drawer; most also add upsells and a free-shipping bar.
- _Measure:_ Items per order and cart → checkout rate (Shopify Analytics → Online store conversion funnel).

### `cart.express_checkout` — Express checkout buttons in the cart

_Why it matters:_ Shop Pay, PayPal and wallet buttons in the cart let returning shoppers pay in one tap; without them every mobile checkout starts with a form.

**Fix:** Show accelerated checkout buttons (Shop Pay, Apple Pay, Google Pay, PayPal) next to the regular Checkout button in the cart and cart drawer.

Steps:

1. Settings → Payments: under Shopify Payments → Manage, enable Shop Pay, Apple Pay and Google Pay; under Additional payment methods, activate PayPal Express if you use PayPal.
2. Open Online Store → Themes → Customize → Cart (page) and the Cart drawer section (or Theme settings → Cart in {{themeName}}).
3. Enable “Show dynamic checkout buttons” / “Enable additional checkout buttons”.
4. Keep the regular Checkout button as the primary button and the wallet buttons directly below it.
5. Test in a phone browser where a wallet is set up (Safari for Apple Pay) to confirm the buttons render.

- _Free option:_ Built into Shopify — payment settings plus the theme’s cart setting.
- _App option:_ Not needed.
- _Measure:_ Share of orders via accelerated checkouts and mobile checkout conversion rate (Shopify Analytics).

### `cart.totals_clarity` — Cart states shipping and tax expectations before checkout

_Why it matters:_ Unexpected costs at checkout are the top reason carts are abandoned; a one-line note about shipping and taxes next to the subtotal prevents the surprise.

**Fix:** Under the cart subtotal, state how shipping and taxes will be handled: e.g. “Free shipping over $75 · Taxes calculated at checkout” or “Shipping from $4.99 · VAT included”.

Steps:

1. Decide the exact sentence that is true for most of your customers (check Settings → Shipping and delivery and Settings → Taxes and duties).
2. Open Online Store → Themes → Customize → Cart. In {{themeName}} the Subtotal block has a “Taxes and shipping” text that reads “Taxes and shipping calculated at checkout” by default — edit it under Theme settings → Cart or in the Cart section to include your free-shipping threshold or flat rate.
3. Repeat for the Cart drawer section.
4. If you include tax in prices (Settings → Taxes and duties → “Include tax in prices”), make sure the note says “Tax included”.
5. Show the free-shipping progress bar as well (see the related finding) so the shipping expectation is visual.

- _Free option:_ Edit the theme’s cart text settings — no app needed.
- _App option:_ Not needed. A shipping calculator app (category: shipping) can show exact rates by postcode in the cart for complex shipping setups.
- _Measure:_ Cart → checkout and checkout completion rates (Shopify Analytics → Online store conversion funnel).
- _Revenue estimate basis:_ 1.4%–4.2% relative conversion-rate uplift — Baymard 2025: 12% of fixable abandonments cite "I couldn't see / calculate total order cost up-front". Range assumes the fix wins back 5–15% of those shoppers (70% abandonment baseline). ([source](https://baymard.com/lists/cart-abandonment-rate))

### `cart.discount_field_placement` — Discount code field does not pull shoppers away from checkout

_Why it matters:_ A big empty “Discount code” box in the cart sends shoppers off to hunt for coupons — and a share of them never comes back.

**Fix:** Keep the discount code entry collapsed (a small “Have a discount code?” link) or leave it to the checkout page, instead of an open input field above the Checkout button in the cart.

Steps:

1. Open Online Store → Themes → Customize → Cart and the Cart drawer section (or Theme settings → Cart in {{themeName}}).
2. If there is a “Show discount code field” setting, turn it off — Shopify checkout shows a discount field anyway.
3. If you must keep it in the cart, choose a collapsed style (“Have a discount code?” link that expands) and place it below the Checkout button.
4. Prefer automatic discounts (Discounts → Create discount → Automatic) for promotions so most shoppers never need a code.
5. If a discount field was added by an app, disable it in the app or its app embed (Theme settings → App embeds).

- _Free option:_ Theme cart settings and automatic discounts.
- _App option:_ Not needed.
- _Measure:_ Cart → checkout rate and exit rate from the cart page (Shopify Analytics → Online store conversion funnel; a heatmap tool for exits).

## AOV Levers

| Id                              | Title                                                  | Page    | Devices | Method | Impact | Effort | Applies to | Tags                     | Owner    | Hours | Uplift      |
| ------------------------------- | ------------------------------------------------------ | ------- | ------- | ------ | ------ | ------ | ---------- | ------------------------ | -------- | ----- | ----------- |
| `pdp.cross_sell`                | Product page recommends complementary products         | product | mobile  | rule   | 4      | 1      | *          | aov, quick_win_candidate | merchant | 0.5   | —           |
| `pdp.bundle_or_volume_discount` | Bundle or quantity-break offer on the product page     | product | mobile  | rule   | 4      | 2      | *          | aov                      | merchant | 1.5   | —           |
| `pdp.subscribe_and_save`        | Replenishable products offer subscribe & save          | product | mobile  | rule   | 3      | 2      | shopify    | aov                      | merchant | 1.5   | —           |
| `cart.free_shipping_bar`        | Cart shows progress toward the free-shipping threshold | cart    | mobile  | rule   | 4      | 1      | *          | aov, quick_win_candidate | merchant | 0.5   | —           |
| `cart.upsell`                   | Cart offers an in-cart upsell or cross-sell            | cart    | mobile  | rule   | 4      | 2      | *          | aov                      | merchant | 1.5   | —           |
| `aov.free_shipping_threshold`   | A free-shipping threshold exists and is communicated   | home    | mobile  | rule   | 4      | 1      | *          | aov, quick_win_candidate | merchant | 0.5   | 4.7%–14% CR |
| `aov.post_purchase_upsell`      | A post-purchase upsell offer is in place               | home    | mobile  | rule   | 3      | 2      | shopify    | aov                      | merchant | 1.5   | —           |
| `aov.gift_options`              | Gift wrap or gift note option is offered               | cart    | mobile  | rule   | 2      | 1      | *          | aov                      | merchant | 0.5   | —           |

### `pdp.cross_sell` — Product page recommends complementary products

_Why it matters:_ A “Pairs well with” or “Complete the look” module is the simplest way to raise average order value — shoppers buy the second item they would not have searched for.

**Fix:** Add a complementary-products section (“Pairs well with” / “Frequently bought together”) on product pages, ideally near the add-to-cart button and again below the description.

Steps:

1. Install Shopify’s free “Search & Discovery” app and open Product recommendations → Complementary products. For your top 20 products, pick 2–4 complementary items each.
2. Open Online Store → Themes → Customize → Products → Default product → Product information → Add block → “Complementary products” ({{themeName}} supports this block) and place it under Buy buttons.
3. Add the “Related products” section at the bottom of the product template (Add section → Related products) for broader recommendations.
4. Give the block a benefit title: “Complete the set” or “Pairs well with” — not “You may also like”.
5. Show price and a one-tap add button in the block if the theme offers it.
6. Check mobile: the block should show 2 items side by side, not a long vertical list.

- _Free option:_ Shopify Search & Discovery (free) + the theme’s Complementary products block.
- _App option:_ An upsell / cross-sell app (category: upsell and cross-sell) for “frequently bought together” bundles with a combined add-to-cart and automatic discount.
- _Measure:_ Average order value and items per order (Shopify Analytics), plus the attributed revenue reported by the recommendations app.

### `pdp.bundle_or_volume_discount` — Bundle or quantity-break offer on the product page

_Why it matters:_ “Buy 2, save 10%” and bundles turn a one-item order into a two-item order — the most direct lever on average order value for consumables and accessories.

**Fix:** Offer a bundle or a volume discount on product pages (e.g. 1 pack / 2 packs −10% / 3 packs −15%) with the savings shown inline.

Steps:

1. Pick products that are bought repeatedly or in sets (Analytics → Sales by product; look at reorders and multi-quantity line items).
2. Create the discount: Discounts → Create discount → “Amount off products” → “Buy X get Y” or “Volume discount” (Shopify Functions-based volume discounts are available via free apps such as Shopify Bundles for fixed bundles).
3. Install Shopify Bundles (free) for fixed bundles, or a volume-discount app for quantity breaks, and enable its app block: Online Store → Themes → Customize → Products → Default product → Add block → the app’s “Quantity breaks” block ({{themeName}}).
4. Place the block directly above the Buy buttons so the choice is made before tapping Add to cart.
5. Show the per-unit price and “Most popular” tag on the middle tier.
6. Keep discounts honest: compare-at prices must reflect real regular prices.

- _Free option:_ Shopify Bundles app (free) for fixed bundles and native “Buy X get Y” discounts shown via a text block.
- _App option:_ A bundles / volume discount app (category: bundles and quantity breaks) for a tiered selector on the product page.
- _Measure:_ Average order value, items per order and the share of orders with quantity > 1 (Shopify Analytics and the Discounts report).

### `pdp.subscribe_and_save` — Replenishable products offer subscribe & save

_Why it matters:_ For products people run out of, a subscribe-and-save option turns a one-off order into repeat revenue and gives shoppers a reason to buy today (a lower price).

**Fix:** Offer a “Subscribe & save” purchase option next to “One-time purchase” on products customers reorder, with the saving and delivery frequency shown.

Steps:

1. Confirm which products are reordered (Analytics → Reports → Customers over time, or a returning-customer report per product).
2. Install a subscription app that uses Shopify’s native selling plans (Settings → Apps and sales channels → Shopify App Store, category: subscriptions).
3. Create a plan: e.g. every 30 / 60 days, 10–15% off, cancel anytime.
4. Add the app’s purchase-options block to the product template (Online Store → Themes → Customize → Products → Default product → Add block), directly above the Buy buttons ({{themeName}}).
5. Show the subscription price, the saving, the delivery frequency and “Cancel or skip anytime” in the option label, with the one-time choice next to it, so nobody starts a subscription without seeing it.
6. Place a test order to confirm the plan appears in checkout and the customer portal works.

- _Free option:_ Several subscription apps have free plans; Shopify’s own Subscriptions app is free for basic plans.
- _App option:_ A subscription app (category: subscriptions) built on Shopify selling plans.
- _Measure:_ Share of orders that are subscriptions, returning-customer rate and customer lifetime value (Shopify Analytics and the app’s reports).

### `cart.free_shipping_bar` — Cart shows progress toward the free-shipping threshold

_Why it matters:_ “You’re $12 away from free shipping” is the single most effective nudge to add one more item; it pays for itself in average order value.

**Fix:** Show a progress bar in the cart (and cart drawer) that tells the shopper how much more to add to unlock free shipping — and celebrates when they reach it.

Steps:

1. Set a free-shipping rate: Settings → Shipping and delivery → your shipping profile → Add rate → “Free shipping” with a minimum order price. A threshold 15–30% above your current average order value is a good start ({{freeShippingThreshold|e.g. $75}}).
2. Open Online Store → Themes → Customize → Theme settings → Cart (in {{themeName}}). If there is a “Free shipping bar” / “Shipping progress” option, enable it and enter the same threshold.
3. If the theme lacks it, install a free-shipping bar app and enable its cart drawer and cart page blocks under Customize → Theme settings → App embeds.
4. Use the message pattern “You’re {amount} away from free shipping” and “🎉 You’ve unlocked free shipping!”.
5. Mention the threshold in the announcement bar too, so the cart message is not a surprise.
6. Make sure the bar uses the shopper’s currency if you sell in multiple markets.

- _Free option:_ Theme cart settings (many themes include a shipping progress bar) and a static announcement-bar message.
- _App option:_ A free shipping bar / cart upsell app (category: cart progress bar) with multi-tier goals (free shipping → free gift).
- _Measure:_ Average order value and the share of orders above the threshold (Shopify Analytics → Orders, filter by total), 2–4 weeks before vs after.

### `cart.upsell` — Cart offers an in-cart upsell or cross-sell

_Why it matters:_ The cart is where shoppers have already decided to buy; a relevant add-on (“Add socks for $9”) there is accepted far more often than anywhere else.

**Fix:** Add a small recommendations module in the cart drawer and cart page: 1–3 low-priced, complementary items with a one-tap “Add” button.

Steps:

1. Pick 3–6 “add-on” products under ~30% of your average order value (accessories, refills, care products).
2. Open Online Store → Themes → Customize → Theme settings → Cart (or the Cart drawer section in {{themeName}}). If there is a “Cart recommendations” / “Upsell products” setting, enable it and choose a collection of add-ons.
3. For the cart page: Customize → Cart → Add section → “Product recommendations” or “Featured collection” below the cart items.
4. If the theme has no option, install a cart upsell app and enable its cart drawer app block (Theme settings → App embeds), limiting it to 1–3 items.
5. Use a short title: “Complete your order” or “Add before checkout”.
6. Test on mobile: the Checkout button must stay visible without scrolling past the upsell.

- _Free option:_ Theme cart recommendations setting or a Featured collection section on the cart page.
- _App option:_ A cart upsell / cart drawer app (category: upsell and cross-sell) with rules (e.g. “if cart contains X, offer Y”).
- _Measure:_ Attributed upsell revenue from the app, items per order and AOV (Shopify Analytics).

### `aov.free_shipping_threshold` — A free-shipping threshold exists and is communicated

_Why it matters:_ A free-shipping threshold slightly above your typical order value is the most reliable way to lift average order value, and it only works if shoppers know about it.

**Fix:** Offer free shipping above a minimum order value (set ~15–30% above your current average order value) and state it in the announcement bar, on product pages and in the cart.

Steps:

1. Find your average order value: Analytics → Reports → “Average order value over time” (last 90 days). Set the threshold 15–30% above it, rounded to a clean number ({{freeShippingThreshold|e.g. $75}}).
2. Settings → Shipping and delivery → your shipping profile → each zone → Add rate → “Free shipping”, condition “Based on order price”, minimum = your threshold. Keep a paid rate below the threshold.
3. Open Online Store → Themes → Customize → Announcement bar ({{themeName}}) and write “Free shipping on orders over {{freeShippingThreshold|$75}}”.
4. Add the same line under the add-to-cart button on product pages (Icon with text block).
5. Enable a free-shipping progress bar in the cart (see the cart finding).
6. Review after 30 days: if most orders already exceed the threshold, raise it; if the share of orders just above it jumped, it is working.

- _Free option:_ Shipping rates in Shopify settings plus theme text blocks.
- _App option:_ A free-shipping bar app (category: cart progress bar) to show the dynamic “X away from free shipping” message.
- _Measure:_ Average order value and distribution of order totals around the threshold (Analytics → Orders), 4 weeks before vs after.
- _Revenue estimate basis:_ 4.7%–14% relative conversion-rate uplift — Baymard 2025: 40% of fixable abandonments cite "Extra costs too high (shipping, tax, fees)". Range assumes the fix wins back 5–15% of those shoppers (70% abandonment baseline). ([source](https://baymard.com/lists/cart-abandonment-rate))

### `aov.post_purchase_upsell` — A post-purchase upsell offer is in place

_Why it matters:_ A one-click offer shown after payment adds revenue with zero risk to the original conversion — the shopper has already paid.

**Fix:** Install a post-purchase upsell app and configure one or two offers shown between payment and the thank-you page, accepted with a single tap (no re-entering payment details).

Steps:

1. In the Shopify App Store, install a post-purchase upsell app (several offer free tiers). It must use Shopify’s official post-purchase checkout extension.
2. Settings → Checkout → Post-purchase page: select the app as the post-purchase provider.
3. In the app, create an offer: a complementary product or a “buy another at 20% off” for the item just purchased. Keep it to one product per screen, two screens max.
4. Write the offer copy as a thank-you plus a time-limited bonus (“Thanks! Add a second pair for 20% off — this offer only appears once”).
5. Place a test order in a test payment gateway to confirm the offer shows and the one-click add works.
6. Review acceptance rate monthly and rotate offers that fall below ~3%.

- _Free option:_ Shopify’s native post-purchase page supports apps only; without an app, use the thank-you page “Additional scripts/customizations” to show a discount code for the next order.
- _App option:_ A post-purchase upsell app (category: post-purchase upsell) using Shopify’s post-purchase extension.
- _Measure:_ Post-purchase offer acceptance rate and incremental revenue reported by the app; AOV in Shopify Analytics.

### `aov.gift_options` — Gift wrap or gift note option is offered

_Why it matters:_ For giftable products, a paid gift-wrap option and a free gift note raise order value and make the store the easy choice for gift buyers.

**Fix:** Offer a gift note (free) and a paid gift-wrap or gift-box option on the product page or in the cart.

Steps:

1. Create a “Gift wrapping” product (Products → Add product) with a price and a clear image; hide it from collections by setting its availability to Online Store only and excluding it from automated collections.
2. Open Online Store → Themes → Customize → Theme settings → Cart ({{themeName}}). Enable “Cart note” and rename the label to “Add a gift message”.
3. If the theme offers a gift wrapping setting (some do), select the gift-wrap product there; otherwise add a “Gift wrap this order (+$5)” checkbox via a product add-on / gift options app.
4. On product pages for giftable items, add a short line “Gift wrapping available at checkout” under the buy button (Icon with text block).
5. During peak gifting periods, mention gift options in the announcement bar.

- _Free option:_ Shopify cart note (free gift message) plus a gift-wrap product added by the customer.
- _App option:_ A gift options / product add-ons app (category: gift options) for a checkbox-style wrap upsell with per-item notes.
- _Measure:_ Attach rate of the gift-wrap product and AOV of orders with a gift note (Analytics → Sales by product; Orders filtered by note).

## Mobile UX

| Id                       | Title                                                                                | Page    | Devices | Method | Impact | Effort | Applies to | Tags                | Owner    | Hours | Uplift |
| ------------------------ | ------------------------------------------------------------------------------------ | ------- | ------- | ------ | ------ | ------ | ---------- | ------------------- | -------- | ----- | ------ |
| `landing.readability`    | Your page is easy to read on a phone                                                 | landing | mobile  | rule   | 3      | 2      | *          | —                   | merchant | 1.5   | —      |
| `global.accessibility`   | No serious accessibility problems (automated WCAG scan)                              | home    | mobile  | rule   | 3      | 3      | *          | trust_risk          | merchant | 4     | —      |
| `global.tap_targets`     | Primary buttons are easy to tap on mobile (≥ 44 px)                                  | product | mobile  | rule   | 3      | 2      | *          | —                   | merchant | 1.5   | —      |
| `global.popup_timing`    | Popups wait until the shopper is engaged (not in the first seconds)                  | home    | mobile  | rule   | 3      | 1      | *          | quick_win_candidate | merchant | 0.5   | —      |
| `global.popup_intrusive` | Mobile popups are easy to close and do not stack                                     | home    | mobile  | rule   | 3      | 1      | *          | trust_risk          | merchant | 0.5   | —      |
| `pdp.overlay_blocks_buy` | Nothing covers the Add to cart button on mobile (chat bubbles, cookie bars, widgets) | product | mobile  | rule   | 4      | 1      | *          | quick_win_candidate | merchant | 0.5   | —      |
| `pdp.sticky_atc`         | Sticky add-to-cart bar on mobile product pages                                       | product | mobile  | rule   | 4      | 1      | *          | quick_win_candidate | merchant | 0.5   | —      |

### `landing.readability` — Your page is easy to read on a phone

_Why it matters:_ Small text and long walls of text make mobile visitors skim and leave before they reach the products.

**Fix:** Use at least 16 px body text on mobile and break long paragraphs into short ones (2–4 sentences) with subheadings.

Steps:

1. Theme settings → Typography: set the body font size to at least 16 px ({{themeName}}).
2. Split paragraphs longer than about 4 sentences.
3. Add a subheading every few paragraphs so readers can scan.
4. Use bullet lists for benefits and features.

- _Free option:_ Typography settings and page formatting are built into Shopify.
- _App option:_ Not needed.
- _Measure:_ Scroll depth and time on page for this page (GA4 or Shopify Analytics).

### `global.accessibility` — No serious accessibility problems (automated WCAG scan)

_Why it matters:_ Low-contrast text, unlabelled buttons and images without descriptions make the store hard to use for many shoppers — including anyone on a phone in bright light — and create legal risk in markets with accessibility laws.

**Fix:** Fix the accessibility problems the automated scan found, starting with the serious ones (contrast, button and form labels, image descriptions).

Steps:

1. Work through the issues listed in the evidence, most affected elements first.
2. Contrast: darken light-grey text and buttons until they pass (aim for 4.5:1); in {{themeName}} adjust colours under Theme settings → Colors.
3. Buttons and links without names: add visible text or an accessible label (common on icon-only cart, search and menu buttons).
4. Images: add alt text in Shopify Admin → Products → media → Add alt text.
5. Form fields: give every input a visible label (newsletter, search, quantity).
6. Re-run the audit to confirm, and test once with a screen reader for the checkout path.

- _Free option:_ Fix contrast and alt text in theme settings and product media; no app needed. Browser extensions like axe DevTools show each issue.
- _App option:_ Avoid overlay widgets that claim instant compliance; fix the theme itself (a developer can do this in a few hours for most stores).
- _Measure:_ Number of serious and critical issues in the next audit (target zero).

### `global.tap_targets` — Primary buttons are easy to tap on mobile (≥ 44 px)

_Why it matters:_ Small buttons cause mis-taps and hesitation on phones, where most of your traffic is; the add-to-cart and checkout buttons must be thumb-sized.

**Fix:** Make every primary action — header icons, add-to-cart, variant options, cart quantity and checkout buttons — at least 44 × 44 px on mobile.

Steps:

1. Open Online Store → Themes → Customize and switch to the mobile preview.
2. Go to Theme settings → Buttons (in {{themeName}} this may be under “Buttons” or “Styles”) and increase button padding/height so buttons are at least 44 px tall.
3. Select the Header section and choose a layout with larger icons if available; avoid “compact” header styles on mobile.
4. For variant swatches: in the Product section’s variant picker settings choose “buttons/pills” rather than small swatches, or increase the swatch size setting.
5. In the Cart section, enable the larger quantity selector if the theme offers it.
6. Test on a real phone: every button should be tappable with a thumb without zooming.

- _Free option:_ Theme editor button and header settings; no code required in current themes.
- _App option:_ Not needed. If your theme does not expose these settings, a theme developer can adjust button sizes in a short CSS change on a duplicate theme.
- _Measure:_ Add-to-cart rate and cart-to-checkout rate on mobile in Shopify Analytics, compared with desktop; the gap should narrow.

### `global.popup_timing` — Popups wait until the shopper is engaged (not in the first seconds)

_Why it matters:_ A popup in the first seconds asks for an email before the shopper has seen a single product. Many close it — or the tab — and the first impression is an interruption instead of your offer.

**Fix:** Delay the email/discount popup until the shopper shows interest (e.g. after 15–30 seconds, 40% scroll, a second page view, or exit intent on desktop).

Steps:

1. Open your popup app’s display rules (Klaviyo / Privy / Omnisend / Shopify Forms → Behaviour).
2. Replace “show immediately” with “after 15 seconds” or “after scrolling 40%”, and “on exit intent” for desktop.
3. Suppress it on the cart and checkout pages and for returning subscribers.

- _Free option:_ Display rules are included in all common popup apps.
- _App option:_ An email capture app with behavioural triggers (category: email marketing).
- _Measure:_ Popup sign-up rate and homepage bounce rate, 2 weeks before vs after.

### `global.popup_intrusive` — Mobile popups are easy to close and do not stack

_Why it matters:_ A full-screen popup with a tiny close button, or several popups in a row, traps mobile shoppers. Google also treats intrusive mobile interstitials as a ranking negative.

**Fix:** Make mobile popups a bottom sheet or a smaller card with a large close button, and never show more than one at a time.

Steps:

1. In your popup app, switch the mobile layout to a bottom “slide-in” or “flyout” instead of full screen.
2. Make the close (×) target at least 44×44 px, with a visible “No thanks” text link.
3. Sequence popups: cookie notice first, marketing popup only after it is answered — never two at once.

- _Free option:_ Mobile layout and close-button settings in your popup app.
- _App option:_ An email capture app with separate mobile designs (category: email marketing).
- _Measure:_ Popup close rate vs sign-up rate, and mobile bounce rate on the landing page.

### `pdp.overlay_blocks_buy` — Nothing covers the Add to cart button on mobile (chat bubbles, cookie bars, widgets)

_Why it matters:_ When a chat bubble or banner sits on top of Add to cart, the tap opens the widget instead of adding the product — shoppers think the button is broken.

**Fix:** Move or hide the floating element on product pages so it never overlaps the Add to cart button.

Steps:

1. In the chat/widget app settings, set a mobile offset (e.g. 90px from the bottom) or move it to the left side.
2. Hide the widget on product pages on mobile if it cannot be moved.
3. Make the cookie banner a small bottom bar that closes on “Accept” and remembers the choice.

- _Free option:_ Position / visibility settings in the widget app.
- _App option:_ None needed.
- _Measure:_ Mobile add-to-cart rate on product pages, 2 weeks before vs after.

### `pdp.sticky_atc` — Sticky add-to-cart bar on mobile product pages

_Why it matters:_ Shoppers read reviews and descriptions far down the page; a sticky bar lets them buy the moment they decide instead of scrolling back up.

**Fix:** Add a sticky bar at the bottom of mobile product pages showing the product name, price and an Add to cart button once the main button scrolls out of view.

Steps:

1. Open Online Store → Themes → Customize → Products → Default product.
2. Select the Product information section and look for a “Sticky add to cart” / “Enable sticky product form” setting (available in many themes; check Theme settings → Product if not in the section).
3. If {{themeName}} has no such setting, install a sticky add-to-cart app from the Shopify App Store and enable its app embed under Customize → Theme settings → App embeds.
4. Configure the bar to show the product title, price and selected variant, and to appear only after the main button scrolls off-screen.
5. Keep the bar height under 72px and make sure it does not overlap a chat widget or cookie banner on mobile.
6. Test on a phone: scroll to the reviews and tap the sticky button; the product must be added with the selected variant.

- _Free option:_ Built-in sticky add-to-cart setting in many current themes.
- _App option:_ A sticky add-to-cart app (category: conversion / sticky bar) — most have a free tier.
- _Measure:_ Mobile add-to-cart rate on product pages (Shopify Analytics, filtered by device), 2 weeks before vs after.

## Measurement & testing

| Id                           | Title                                                                              | Page | Devices         | Method | Impact | Effort | Applies to | Tags                | Owner    | Hours | Uplift |
| ---------------------------- | ---------------------------------------------------------------------------------- | ---- | --------------- | ------ | ------ | ------ | ---------- | ------------------- | -------- | ----- | ------ |
| `global.analytics_ga4`       | Google Analytics 4 is installed and sending data                                   | home | mobile, desktop | rule   | 3      | 1      | *          | quick_win_candidate | merchant | 0.5   | —      |
| `global.behaviour_analytics` | Heatmaps and session recordings are running (Microsoft Clarity, Hotjar or similar) | home | mobile, desktop | rule   | 3      | 1      | *          | quick_win_candidate | merchant | 0.5   | —      |
| `global.ab_testing_ready`    | An A/B testing tool is in place to prove changes increase sales                    | home | mobile, desktop | rule   | 2      | 2      | *          | —                   | merchant | 1.5   | —      |

### `global.analytics_ga4` — Google Analytics 4 is installed and sending data

_Why it matters:_ Without GA4 you cannot see where visitors come from, which pages lose them or which campaigns sell — every growth decision becomes a guess.

**Fix:** Install GA4 through Shopify’s Google & YouTube channel (or Google Tag Manager) and confirm page views and purchases arrive.

Steps:

1. Shopify admin → Sales channels → Google & YouTube → connect your Google account and GA4 property.
2. Check Settings → Customer events: the Google pixel should be “Connected”.
3. In GA4 → Reports → Realtime, open the store in another tab and confirm your visit appears.
4. Mark “purchase” as a key event so revenue reports work.

- _Free option:_ GA4 and the Google & YouTube channel are free.
- _App option:_ A server-side tracking app (category: analytics) for more complete data.
- _Measure:_ GA4 Realtime shows your own visit within a minute; purchases appear in Monetisation reports.

### `global.behaviour_analytics` — Heatmaps and session recordings are running (Microsoft Clarity, Hotjar or similar)

_Why it matters:_ Heatmaps and recordings show what shoppers actually do — where they stop scrolling, what they tap that isn’t clickable, where they rage-click — which numbers alone cannot explain.

**Fix:** Install a heatmap and session-recording tool and review recordings of visitors who added to cart but did not buy.

Steps:

1. Create a free Microsoft Clarity project for the store domain.
2. Shopify admin → Settings → Customer events → Add custom pixel, or add the Clarity app from the Shopify App Store.
3. After 3–7 days, review mobile heatmaps for the homepage and best-selling product page, and filter recordings by “rage clicks” and “quick backs”.

- _Free option:_ Microsoft Clarity is free with no traffic limit.
- _App option:_ Hotjar, Lucky Orange or Mouseflow (category: heatmaps & recordings).
- _Measure:_ Recordings appear in the tool within an hour of installation.

### `global.ab_testing_ready` — An A/B testing tool is in place to prove changes increase sales

_Why it matters:_ Without a test, a sales change after a redesign could be seasonality or ads. An A/B test splits traffic so you know the change itself made the difference.

**Fix:** Set up a Shopify-compatible A/B testing tool and run the first test from this report’s test plan.

Steps:

1. Pick a tool that fits Shopify (theme tests, price or shipping tests).
2. Start with one high-traffic page (best-selling product page or homepage).
3. Run each test for at least two full weeks and until the planned sample size is reached.

- _Free option:_ Shopify theme duplicates with a before/after comparison (weaker than a true split test).
- _App option:_ An A/B testing app for Shopify (category: A/B testing).
- _Measure:_ Each test reports conversion rate and revenue per visitor for control vs variant.
