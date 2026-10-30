import { chromium, type Browser } from 'playwright';

let browserPromise: Promise<Browser> | undefined;

/** Lazily launched shared Chromium for fixture rendering (closed by `closeBrowser`). */
export function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = chromium.launch({ headless: true });
  }
  return browserPromise;
}

export async function closeBrowser(): Promise<void> {
  if (!browserPromise) return;
  const p = browserPromise;
  browserPromise = undefined;
  const browser = await p.catch(() => undefined);
  await browser?.close();
}
