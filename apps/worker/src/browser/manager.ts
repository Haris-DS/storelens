import { chromium, type Browser, type BrowserContext, type Request } from 'playwright';
import { VIEWPORTS, type Device } from '@storelens/shared';
import type { Logger } from 'pino';
import type { DnsGuard } from '../net/ssrf';
import { browserLaunchOptions } from './launch-options';

const MOBILE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const DESKTOP_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

/** Resource types we never need for an audit (saves bandwidth; posters still render). */
const BLOCKED_RESOURCE_TYPES = new Set(['media', 'websocket', 'eventsource']);

export interface AuditBrowserOptions {
  guard: DnsGuard;
  /** Appended to the device UA so stores can identify and allow/deny us (PRD §8). */
  botToken: string;
  /** Hosts already resolved by the DnsGuard are pinned via --host-resolver-rules. */
  pinnedHosts: Array<{ hostname: string; addresses: string[] }>;
  log: Logger;
  /** Called for every request so the capture can account for resources. */
  onRequest?(request: Request): void;
  /** Chromium's own sandbox (default on; see BROWSER_SANDBOX). */
  sandbox?: boolean;
}

export interface AuditBrowser {
  browser: Browser;
  newContext(device: Device): Promise<BrowserContext>;
  close(): Promise<void>;
  userAgentFor(device: Device): string;
}

/**
 * One Chromium per audit (ADR-007/§8): sandboxed contexts, no persisted storage, DNS pinning
 * for the store host, and a route filter that refuses private/unknown hosts and non-http(s)
 * schemes for every sub-request (SSRF protection inside the browser).
 */
export async function launchAuditBrowser(options: AuditBrowserOptions): Promise<AuditBrowser> {
  const rules = options.pinnedHosts
    .filter((h) => h.addresses.length > 0)
    .map((h) => `MAP ${h.hostname} ${h.addresses[0]}`)
    .join(', ');
  const args = ['--disable-dev-shm-usage', '--disable-background-networking', '--no-first-run'];
  if (rules) args.push(`--host-resolver-rules=${rules}`);

  const browser = await chromium.launch(browserLaunchOptions({ sandbox: options.sandbox, args }));

  const userAgentFor = (device: Device) =>
    `${device === 'mobile' ? MOBILE_UA : DESKTOP_UA} ${options.botToken}`.trim();

  const newContext = async (device: Device): Promise<BrowserContext> => {
    const vp = VIEWPORTS[device];
    const context = await browser.newContext({
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: vp.deviceScaleFactor,
      isMobile: vp.isMobile,
      hasTouch: vp.hasTouch,
      userAgent: userAgentFor(device),
      locale: 'en-US',
      timezoneId: 'UTC',
      javaScriptEnabled: true,
      acceptDownloads: false,
      serviceWorkers: 'block',
      ignoreHTTPSErrors: false,
      extraHTTPHeaders: { 'accept-language': 'en-US,en;q=0.9' },
    });
    context.setDefaultTimeout(20_000);
    context.setDefaultNavigationTimeout(30_000);

    await context.route('**/*', async (route) => {
      const request = route.request();
      const url = request.url();
      let parsed: URL;
      try {
        parsed = new URL(url);
      } catch {
        await route.abort('blockedbyclient');
        return;
      }
      if (
        parsed.protocol === 'data:' ||
        parsed.protocol === 'blob:' ||
        parsed.protocol === 'about:'
      ) {
        await route.continue();
        return;
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        await route.abort('blockedbyclient');
        return;
      }
      if (BLOCKED_RESOURCE_TYPES.has(request.resourceType())) {
        await route.abort('blockedbyclient');
        return;
      }
      if (!(await options.guard.isAllowed(parsed.hostname))) {
        options.log.debug({ url }, 'blocked request to non-public host');
        await route.abort('blockedbyclient');
        return;
      }
      options.onRequest?.(request);
      await route.continue();
    });

    return context;
  };

  return {
    browser,
    newContext,
    userAgentFor,
    async close() {
      await browser.close().catch(() => undefined);
    },
  };
}
