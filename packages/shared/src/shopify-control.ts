/**
 * Shopify control centre helpers (pure): tracking-pixel ids + loader script, and CRO checks on
 * a store's settings for its target market.
 */

export interface PixelConfig {
  ga4?: string;
  meta?: string;
  tiktok?: string;
  clarity?: string;
}

export const PIXEL_FIELDS: Array<{
  key: keyof PixelConfig;
  label: string;
  placeholder: string;
  pattern: RegExp;
  help: string;
}> = [
  {
    key: 'ga4',
    label: 'Google Analytics 4 measurement ID',
    placeholder: 'G-XXXXXXXXXX',
    pattern: /^G-[A-Z0-9]{4,16}$/,
    help: 'GA4 → Admin → Data streams → your web stream.',
  },
  {
    key: 'meta',
    label: 'Meta (Facebook) Pixel ID',
    placeholder: '123456789012345',
    pattern: /^\d{8,20}$/,
    help: 'Meta Events Manager → Data sources → your pixel.',
  },
  {
    key: 'tiktok',
    label: 'TikTok Pixel ID',
    placeholder: 'CXXXXXXXXXXXXXXXXXXX',
    pattern: /^[A-Z0-9]{12,32}$/,
    help: 'TikTok Ads Manager → Assets → Events → Web events.',
  },
  {
    key: 'clarity',
    label: 'Microsoft Clarity project ID',
    placeholder: 'abcd1234ef',
    pattern: /^[a-z0-9]{6,20}$/,
    help: 'Clarity → Settings → Overview → Project ID (free heatmaps & recordings).',
  },
];

/** Keep only well-formed ids (so nothing but an id can ever reach the loader script). */
export function sanitizePixels(input: Partial<Record<keyof PixelConfig, unknown>>): {
  pixels: PixelConfig;
  errors: Partial<Record<keyof PixelConfig, string>>;
} {
  const pixels: PixelConfig = {};
  const errors: Partial<Record<keyof PixelConfig, string>> = {};
  for (const f of PIXEL_FIELDS) {
    const raw = input[f.key];
    if (raw == null || raw === '') continue;
    const v = String(raw).trim();
    const normalized = f.key === 'ga4' || f.key === 'tiktok' ? v.toUpperCase() : v;
    if (f.pattern.test(normalized)) pixels[f.key] = normalized;
    else errors[f.key] = `That doesn't look like a valid ${f.label}.`;
  }
  return { pixels, errors };
}

/**
 * Storefront loader injected through a Shopify ScriptTag. Ids are re-validated here; values are
 * JSON-encoded, so nothing user-controlled is ever concatenated into code unescaped.
 */
export function buildPixelLoader(config: PixelConfig): string {
  const { pixels } = sanitizePixels(config as Record<string, unknown>);
  const j = (v: string) => JSON.stringify(v);
  const parts: string[] = [];
  if (pixels.ga4)
    parts.push(
      `(function(){var id=${j(pixels.ga4)};var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtag/js?id='+encodeURIComponent(id);document.head.appendChild(s);window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=window.gtag||gtag;gtag('js',new Date());gtag('config',id);})();`,
    );
  if (pixels.meta)
    parts.push(
      `(function(){if(window.fbq)return;var n=window.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!window._fbq)window._fbq=n;n.push=n;n.loaded=true;n.version='2.0';n.queue=[];var s=document.createElement('script');s.async=true;s.src='https://connect.facebook.net/en_US/fbevents.js';document.head.appendChild(s);fbq('init',${j(pixels.meta)});fbq('track','PageView');})();`,
    );
  if (pixels.tiktok)
    parts.push(
      `(function(){var id=${j(pixels.tiktok)};var s=document.createElement('script');s.async=true;s.src='https://analytics.tiktok.com/i18n/pixel/events.js?sdkid='+encodeURIComponent(id)+'&lib=ttq';document.head.appendChild(s);window.ttq=window.ttq||[];window.ttq.push(['page']);})();`,
    );
  if (pixels.clarity)
    parts.push(
      `(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src='https://www.clarity.ms/tag/'+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y);})(window,document,'clarity','script',${j(pixels.clarity)});`,
    );
  return `/* StoreLens tracking loader */\n${parts.join('\n')}\n`;
}

// --- Settings CRO checks --------------------------------------------------------------------

export interface StoreSettingsInput {
  targetMarket: string | null;
  currency: string;
  presentmentCurrencies: string[];
  shipsToCountries: string[];
  taxesIncluded: boolean | null;
  wallets: string[] | null;
}

export interface SettingsFinding {
  severity: 'high' | 'medium' | 'low';
  title: string;
  detail: string;
}

const MARKET_CURRENCY: Record<string, string> = {
  US: 'USD',
  CA: 'CAD',
  GB: 'GBP',
  IE: 'EUR',
  DE: 'EUR',
  NL: 'EUR',
  BE: 'EUR',
  FR: 'EUR',
  ES: 'EUR',
  IT: 'EUR',
  SE: 'SEK',
  AU: 'AUD',
  NZ: 'NZD',
  AE: 'AED',
  SA: 'SAR',
  PK: 'PKR',
  IN: 'INR',
  SG: 'SGD',
  JP: 'JPY',
};
/** Markets where shoppers expect prices to include VAT/GST. */
const TAX_INCLUSIVE = new Set([
  'GB',
  'IE',
  'DE',
  'NL',
  'BE',
  'FR',
  'ES',
  'IT',
  'SE',
  'AU',
  'NZ',
  'AE',
  'SA',
  'SG',
  'JP',
  'IN',
  'PK',
]);

/** CRO problems visible in a store's settings, for the market it sells to. */
export function settingsFindings(s: StoreSettingsInput): SettingsFinding[] {
  const out: SettingsFinding[] = [];
  const m = s.targetMarket?.toUpperCase() ?? null;
  if (m && s.shipsToCountries.length && !s.shipsToCountries.includes(m))
    out.push({
      severity: 'high',
      title: `Your shipping zones don’t include ${m}`,
      detail:
        'Shoppers in your target market can’t complete checkout. Add the country to a shipping zone.',
    });
  if (m && TAX_INCLUSIVE.has(m) && s.taxesIncluded === false)
    out.push({
      severity: 'high',
      title: 'Prices are shown without VAT/GST',
      detail:
        'Shoppers in this market expect tax-inclusive prices; adding tax at checkout causes abandonment.',
    });
  const cur = m ? MARKET_CURRENCY[m] : undefined;
  if (cur && s.currency !== cur && !s.presentmentCurrencies.includes(cur))
    out.push({
      severity: 'medium',
      title: `Prices aren’t shown in ${cur}`,
      detail:
        'Local-currency prices build trust and remove mental conversion. Enable it in Shopify Markets.',
    });
  if (s.wallets) {
    const has = (w: string) => s.wallets?.includes(w);
    if (!has('SHOPIFY_PAY'))
      out.push({
        severity: 'high',
        title: 'Shop Pay is off',
        detail: 'Shop Pay is usually the highest-converting checkout option on Shopify.',
      });
    if (!has('APPLE_PAY'))
      out.push({
        severity: 'medium',
        title: 'Apple Pay is off',
        detail: 'Removes card typing for iPhone shoppers — most mobile traffic.',
      });
    if (!has('GOOGLE_PAY'))
      out.push({
        severity: 'low',
        title: 'Google Pay is off',
        detail: 'One-tap payment for Android shoppers.',
      });
  }
  if (s.shipsToCountries.length > 3 && s.presentmentCurrencies.length <= 1)
    out.push({
      severity: 'low',
      title: 'International visitors see one currency',
      detail:
        'You ship to several countries but show a single currency. Shopify Markets can localise prices.',
    });
  return out;
}
