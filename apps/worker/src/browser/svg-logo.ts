import type { Browser } from 'playwright';

/**
 * Size of the PNG drawn from an SVG logo. Report covers fit the logo in a 64 mm x 20 mm box
 * (`.pr-pack-logo` in the web's print-report.css); 768 x 240 px fills that box at about 300 dpi.
 */
export const SVG_LOGO_PNG = { maxWidth: 768, height: 240 } as const;

/** Longest a single conversion may take before the cover falls back to the store's name. */
const CONVERT_TIMEOUT_MS = 8_000;

/**
 * Draws an SVG logo as a PNG with a transparent background, or returns null when the bytes are
 * not a drawable SVG. Our storage bucket refuses `image/svg+xml`, so without this a store whose
 * logo is an SVG always got a name-only cover; a PNG copy also keeps the store's SVG markup out
 * of our files.
 *
 * The logo is scaled (it is vector art) to the cover's full height, or to the cover's full width
 * when it is wider than the cover box, keeping its own aspect ratio.
 *
 * Safety: the SVG is only ever drawn as an `<img>` from a data URI. Browsers never run scripts
 * or load external files (fonts, images, stylesheets) for an SVG used as an image. The page is
 * also a fresh context of its own: offline, with every request other than `data:` aborted, and
 * closed after the one conversion.
 */
export async function svgLogoToPng(browser: Browser, svg: Buffer): Promise<Buffer | null> {
  const context = await browser.newContext({
    viewport: { width: SVG_LOGO_PNG.maxWidth + 64, height: SVG_LOGO_PNG.height + 64 },
    deviceScaleFactor: 1,
    offline: true,
    acceptDownloads: false,
    serviceWorkers: 'block',
  });
  try {
    context.setDefaultTimeout(CONVERT_TIMEOUT_MS);
    await context.route('**/*', (route) =>
      route.request().url().startsWith('data:') ? route.continue() : route.abort('blockedbyclient'),
    );
    const page = await context.newPage();
    await page.setContent(
      '<!doctype html><html><head><style>' +
        'html,body{margin:0;background:transparent}' +
        `img{display:block;width:auto;height:${SVG_LOGO_PNG.height}px}` +
        '</style></head><body><img alt=""></body></html>',
    );
    const drawn = await page.evaluate(
      async ({ src, maxWidth, timeoutMs }) => {
        const img = document.querySelector('img');
        if (!img) return false;
        img.src = src;
        try {
          await Promise.race([
            img.decode(),
            new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), timeoutMs)),
          ]);
        } catch {
          return false; // not a drawable SVG
        }
        // A logo wider than the cover box is fitted to the box's width instead of its height.
        if (img.getBoundingClientRect().width > maxWidth) {
          img.style.width = `${maxWidth}px`;
          img.style.height = 'auto';
        }
        const box = img.getBoundingClientRect();
        return box.width >= 1 && box.height >= 1;
      },
      {
        src: `data:image/svg+xml;base64,${svg.toString('base64')}`,
        maxWidth: SVG_LOGO_PNG.maxWidth,
        timeoutMs: CONVERT_TIMEOUT_MS,
      },
    );
    if (!drawn) return null;
    return await page
      .locator('img')
      .screenshot({ type: 'png', omitBackground: true, animations: 'disabled' });
  } catch {
    return null;
  } finally {
    await context.close().catch(() => undefined);
  }
}
