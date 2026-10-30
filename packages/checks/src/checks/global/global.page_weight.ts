import { defineCheck, result } from '../../define-check.js';
import { INFRA_HOST_RE, PLATFORM_HOST_RE } from '../../lib/known-apps.js';

/** Thresholds (mobile). Transfer bytes are compressed over-the-wire sizes. */
const HEAVY_BYTES = 3 * 1024 * 1024; // 3 MB
const VERY_HEAVY_BYTES = 5 * 1024 * 1024; // 5 MB
const MANY_THIRD_PARTY_HOSTS = 12;
const TOO_MANY_THIRD_PARTY_HOSTS = 20;

export default defineCheck({
  id: 'global.page_weight',
  category: 'speed',
  pageType: 'home',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 3,
  defaultEffort: 2,
  version: 1,
  title: 'Pages are not bloated by heavy assets or too many app scripts',
  whyItMatters:
    'Every extra megabyte and every extra app script slows the page on mobile data connections, which directly lowers conversion rate.',
  fixGuide: {
    what: 'Cut page weight (aim for under 3 MB on mobile) and reduce the number of third-party scripts loaded on your key pages.',
    why: 'Each third-party app adds network requests and JavaScript that delays interactivity. Stores typically accumulate scripts from apps uninstalled long ago.',
    steps: [
      'In Shopify admin open Apps. Uninstall any app you do not actively use — this is the single biggest win.',
      'Go to Online Store → Themes → Customize → Theme settings → App embeds and switch off embeds for apps you keep but do not need on every page.',
      'Open Online Store → Preferences and review tracking pixels under “Customer events” (Settings → Customer events): remove pixels for channels you no longer run.',
      'In the theme editor, replace any homepage video background with a poster image, and keep slideshows to 1–3 slides.',
      'Resize product and hero images before upload (max 2048px on the long edge for product images, 1600px for banners).',
      'Re-run PageSpeed Insights; the “Reduce JavaScript execution time” and “Reduce the impact of third-party code” audits list what remains.',
    ],
    freeOption:
      'Uninstall unused apps, disable unused app embeds and pixels, compress images before upload.',
    appOption:
      'If you must keep many apps, a script-deferral / speed app (category: speed optimization) can delay non-essential scripts until after the page is interactive. Test on a theme copy first.',
    measure:
      'Total transfer size and third-party host count on the homepage and product page (PageSpeed Insights → “Avoid enormous network payloads” and “Third-party usage”).',
  },
  evaluate(ctx) {
    const pages = ['home', 'product'] as const;
    const views = pages.map((p) => ctx.page(p, 'mobile')).filter((v) => v !== undefined);
    if (views.length === 0) return result.notDetectable('No mobile page captures were available.');

    const evidence = [];
    let worstBytes = 0;
    let worstHosts = 0;
    for (const view of views) {
      const { resources } = view.capture;
      const thirdPartyHosts = resources.thirdPartyHosts.filter(
        (h) => !PLATFORM_HOST_RE.test(h) && !INFRA_HOST_RE.test(h),
      );
      const bytes = resources.transferBytes;
      const psiBytes =
        (view.pageType === 'home' ? ctx.psi?.home.mobile : ctx.psi?.product.mobile)?.lab
          .totalByteWeight ?? null;
      const effectiveBytes = Math.max(bytes, psiBytes ?? 0);
      worstBytes = Math.max(worstBytes, effectiveBytes);
      worstHosts = Math.max(worstHosts, thirdPartyHosts.length);

      evidence.push(
        view.evidenceMetric(
          {
            name: 'Transfer size (mobile)',
            value: Math.round(effectiveBytes / 1024),
            unit: 'KB',
            threshold: Math.round(HEAVY_BYTES / 1024),
            comparator: '<',
          },
          `${view.pageType === 'home' ? 'Homepage' : 'Product page'} transferred about ${formatMb(effectiveBytes)} on mobile.`,
          'network',
        ),
        view.evidenceMetric(
          {
            name: 'Third-party hosts',
            value: thirdPartyHosts.length,
            threshold: MANY_THIRD_PARTY_HOSTS,
            comparator: '<',
          },
          thirdPartyHosts.length
            ? `${thirdPartyHosts.length} third-party domains loaded on the ${view.pageType === 'home' ? 'homepage' : 'product page'}: ${thirdPartyHosts.slice(0, 8).join(', ')}${thirdPartyHosts.length > 8 ? '…' : ''}.`
            : `No third-party domains (beyond Shopify’s own) loaded on the ${view.pageType === 'home' ? 'homepage' : 'product page'}.`,
          'network',
        ),
      );
    }

    const summary = `Heaviest mobile page: ${formatMb(worstBytes)}; up to ${worstHosts} third-party domains.`;
    if (worstBytes >= VERY_HEAVY_BYTES || worstHosts >= TOO_MANY_THIRD_PARTY_HOSTS) {
      return result.fail(evidence, { summary, impact: 4 });
    }
    if (worstBytes >= HEAVY_BYTES || worstHosts >= MANY_THIRD_PARTY_HOSTS) {
      return result.warning(evidence, { summary });
    }
    return result.pass(evidence, { summary });
  },
});

function formatMb(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
