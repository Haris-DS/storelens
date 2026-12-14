import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import pino from 'pino';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { launchAuditBrowser, type AuditBrowser } from '../../src/browser/manager';
import { SVG_LOGO_PNG, svgLogoToPng } from '../../src/browser/svg-logo';
import { DnsGuard } from '../../src/net/ssrf';

const log = pino({ level: 'silent' });
const guard = new DnsGuard({ allowPrivate: true, lookup: async () => ['127.0.0.1'] });

let browser: AuditBrowser;
/** A local server that records every request an SVG might try to make. */
let tracker: Server;
let trackerOrigin: string;
const trackerHits: string[] = [];

beforeAll(async () => {
  browser = await launchAuditBrowser({
    guard,
    botToken: 'StoreLensBot/1.0 (+https://storelens.test/bot)',
    pinnedHosts: [],
    log,
  });
  tracker = createServer((req, res) => {
    trackerHits.push(req.url ?? '');
    res.end();
  });
  await new Promise<void>((resolve) => tracker.listen(0, '127.0.0.1', resolve));
  trackerOrigin = `http://127.0.0.1:${(tracker.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await browser?.close();
  await new Promise((resolve) => tracker?.close(resolve));
});

const svg = (body: string, attrs = 'viewBox="0 0 400 100"') =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`);

/** Width and height from a PNG's IHDR chunk. */
function pngSize(png: Buffer) {
  expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

/** RGBA of one pixel of a PNG, read back through the browser's own decoder. */
async function pixel(png: Buffer, x: number, y: number): Promise<number[]> {
  const page = await browser.browser.newPage();
  try {
    return await page.evaluate(
      async ({ src, x, y }) => {
        const img = new Image();
        img.src = src;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(img, 0, 0);
        return [...ctx.getImageData(x, y, 1, 1).data];
      },
      { src: `data:image/png;base64,${png.toString('base64')}`, x, y },
    );
  } finally {
    await page.close();
  }
}

describe('SVG logo to PNG', () => {
  it('fits a wide logo to the cover width, keeps its ratio and a transparent background', async () => {
    // 4:1 logo, red on its left half only.
    const png = await svgLogoToPng(
      browser.browser,
      svg('<rect x="0" y="0" width="200" height="100" fill="#ff0000"/>'),
    );
    expect(png).not.toBeNull();
    const size = pngSize(png!);
    expect(size).toEqual({ width: SVG_LOGO_PNG.maxWidth, height: SVG_LOGO_PNG.maxWidth / 4 });
    expect(await pixel(png!, size.width * 0.25, size.height / 2)).toEqual([255, 0, 0, 255]);
    expect((await pixel(png!, size.width * 0.75, size.height / 2))[3]).toBe(0);
  });

  it('draws a small fixed-size logo up to the cover height', async () => {
    const png = await svgLogoToPng(
      browser.browser,
      svg('<circle cx="8" cy="8" r="8" fill="#0000ff"/>', 'width="16" height="16"'),
    );
    expect(pngSize(png!)).toEqual({ width: SVG_LOGO_PNG.height, height: SVG_LOGO_PNG.height });
    const mid = SVG_LOGO_PNG.height / 2;
    expect(await pixel(png!, mid, mid)).toEqual([0, 0, 255, 255]);
  });

  it("never runs the SVG's scripts or loads its external files", async () => {
    trackerHits.length = 0;
    const png = await svgLogoToPng(
      browser.browser,
      svg(
        `<style>@import url("${trackerOrigin}/style.css");</style>` +
          `<script>fetch("${trackerOrigin}/script")</script>` +
          `<image href="${trackerOrigin}/image.png" width="100" height="100"/>` +
          '<rect x="0" y="0" width="400" height="100" fill="#00ff00"/>',
      ),
    );
    expect(png).not.toBeNull();
    // Give any stray request time to arrive before checking.
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(trackerHits).toEqual([]);
  });

  it('returns null for bytes that are not an SVG', async () => {
    expect(
      await svgLogoToPng(browser.browser, Buffer.from('<html><body>not a logo</body></html>')),
    ).toBeNull();
    expect(await svgLogoToPng(browser.browser, Buffer.from([0x00, 0x01, 0x02]))).toBeNull();
  });
});
