import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pino from 'pino';
import { BrowserHttpClient } from '../../src/browser/browser-http';
import { capturePage } from '../../src/browser/capture';
import { launchAuditBrowser, type AuditBrowser } from '../../src/browser/manager';
import { BlockedAddressError, DnsGuard } from '../../src/net/ssrf';
import { LocalStorage } from '../../src/services/storage';

/**
 * SSRF through the audit browser (WP2). A store page may redirect, frame or embed a URL that
 * redirects to a non-public host. Chromium follows redirects itself, and Playwright's route
 * filter only sees the first URL of a redirect chain, so every hop must be checked elsewhere:
 * the internal server below must never receive a request, and nothing from it may be stored.
 *
 * Both servers listen on 127.0.0.1. The guard allows only the store's hostname, standing in
 * for "public store, private target".
 */
class StoreOnlyGuard extends DnsGuard {
  override resolve(hostname: string): Promise<string[]> {
    return hostname.toLowerCase() === 'store.test'
      ? Promise.resolve(['127.0.0.1'])
      : Promise.reject(new BlockedAddressError(hostname, ['127.0.0.1']));
  }
}

const log = pino({ level: 'silent' });
let internalHits = 0;
let internal: Server;
let store: Server;
let storeOrigin: string;
let internalUrl: string;
let browser: AuditBrowser;
let dir: string;

function listen(server: Server): Promise<number> {
  return new Promise((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)),
  );
}

beforeAll(async () => {
  internal = createServer((_req, res) => {
    internalHits += 1;
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<h1>INTERNAL-ONLY</h1>');
  });
  internalUrl = `http://127.0.0.1:${await listen(internal)}/secret`;

  store = createServer((req, res) => {
    const html = (body: string) => {
      res.writeHead(200, { 'content-type': 'text/html' });
      res.end(`<!doctype html><html><body>${body}</body></html>`);
    };
    switch (req.url) {
      case '/':
        return html('<h1>Store home</h1>');
      case '/redirect':
      case '/redirect.json':
        res.writeHead(302, { location: internalUrl });
        return res.end();
      case '/frame':
        return html('<h1>Frame</h1><iframe src="/redirect" width="400" height="200"></iframe>');
      case '/image':
        return html('<h1>Image</h1><img src="/redirect" width="40" height="40">');
      default:
        res.writeHead(404);
        return res.end();
    }
  });
  storeOrigin = `http://store.test:${await listen(store)}`;

  dir = await mkdtemp(path.join(os.tmpdir(), 'storelens-ssrf-'));
  browser = await launchAuditBrowser({
    guard: new StoreOnlyGuard(),
    botToken: 'StoreLensBot/1.0 (+https://storelens.test/bot)',
    // Chromium can resolve the store itself, so this test also catches a request that
    // bypasses the proxy and goes straight to the network.
    pinnedHosts: [{ hostname: 'store.test', addresses: ['127.0.0.1'] }],
    log,
  });
});

afterAll(async () => {
  await browser?.close();
  await new Promise((r) => store?.close(r));
  await new Promise((r) => internal?.close(r));
  await rm(dir, { recursive: true, force: true });
});

describe('audit browser SSRF guard', () => {
  it('loads an allowed store page', async () => {
    const context = await browser.newContext('desktop');
    try {
      const page = await context.newPage();
      const response = await page.goto(`${storeOrigin}/`);
      expect(response?.status()).toBe(200);
      expect(await page.textContent('h1')).toBe('Store home');
    } finally {
      await context.close();
    }
  });

  it('never follows a redirect to a non-public host', async () => {
    const context = await browser.newContext('desktop');
    try {
      const page = await context.newPage();
      const outcome = await page.goto(`${storeOrigin}/redirect`).then(
        async () => (await page.content()).includes('INTERNAL-ONLY'),
        () => 'refused' as const,
      );
      expect(outcome).toBe('refused');
      expect(internalHits).toBe(0);
    } finally {
      await context.close();
    }
  });

  it('never loads a frame or image that redirects to a non-public host', async () => {
    const context = await browser.newContext('desktop');
    try {
      const page = await context.newPage();
      for (const pathname of ['/frame', '/image']) {
        await page.goto(`${storeOrigin}${pathname}`, { waitUntil: 'load' });
        await page.waitForTimeout(300);
      }
      expect(internalHits).toBe(0);
    } finally {
      await context.close();
    }
  });

  it('never follows a redirect from an in-page fetch to a non-public host', async () => {
    const context = await browser.newContext('desktop');
    const http = new BrowserHttpClient(context, log);
    try {
      const outcome = await http.fetch(`${storeOrigin}/redirect.json`).then(
        (result) => (result.body.includes('INTERNAL-ONLY') ? 'leaked' : 'not-leaked'),
        () => 'refused',
      );
      expect(outcome).not.toBe('leaked');
      expect(internalHits).toBe(0);
    } finally {
      await http.close();
      await context.close();
    }
  });

  it('stores no screenshot of a page that redirects to a non-public host', async () => {
    const context = await browser.newContext('desktop');
    const storage = new LocalStorage(dir, 'https://assets.test');
    const stored: string[] = [];
    const spy = Object.assign(Object.create(storage) as LocalStorage, {
      put: async (...args: Parameters<LocalStorage['put']>) => {
        stored.push(args[0]);
        return storage.put(...args);
      },
    });
    try {
      await expect(
        capturePage({
          context,
          url: `${storeOrigin}/redirect`,
          pageType: 'home',
          device: 'desktop',
          auditId: 'ssrf-test',
          storeHostname: 'store.test',
          storage: spy,
          log,
          deadline: Date.now() + 30_000,
        }),
      ).rejects.toThrow();
      expect(stored).toEqual([]);
      expect(internalHits).toBe(0);
    } finally {
      await context.close();
    }
  });
});
