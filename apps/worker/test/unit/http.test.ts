import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HttpError, RequestThrottle, SafeHttpClient } from '../../src/net/http.js';
import { DnsGuard } from '../../src/net/ssrf.js';

/**
 * A local HTTP server plays the "store". The DnsGuard is given a lookup that maps any
 * hostname to 127.0.0.1 with allowPrivate=true (test-only) so we can exercise the client
 * end-to-end without network, including the undici custom-lookup pinning path.
 */
let server: http.Server;
let port: number;

beforeAll(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/redirect') {
      res.writeHead(302, { location: '/final' });
      res.end();
      return;
    }
    if (url.pathname === '/loop') {
      res.writeHead(302, { location: '/loop' });
      res.end();
      return;
    }
    if (url.pathname === '/slow') {
      setTimeout(() => {
        res.writeHead(200);
        res.end('late');
      }, 2_000);
      return;
    }
    if (url.pathname === '/big') {
      res.writeHead(200, { 'content-type': 'text/plain' });
      res.end('x'.repeat(50_000));
      return;
    }
    if (url.pathname === '/to-private') {
      res.writeHead(302, { location: 'http://private.example/' });
      res.end();
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html', 'x-test': 'yes' });
    res.end(`<html>ua=${req.headers['user-agent']}</html>`);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  port = (server.address() as AddressInfo).port;
});

afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
});

function client(guard?: DnsGuard) {
  const g =
    guard ??
    new DnsGuard({
      allowPrivate: true,
      lookup: async (host) => (host === 'private.example' ? ['10.0.0.1'] : ['127.0.0.1']),
    });
  return new SafeHttpClient(g, 'StoreLensBot/test');
}

describe('SafeHttpClient', () => {
  it('fetches with the crawler user agent and returns headers/body', async () => {
    const c = client();
    const r = await c.fetch(`http://store.example:${port}/`);
    expect(r.status).toBe(200);
    expect(r.body).toContain('ua=StoreLensBot/test');
    expect(r.headers['x-test']).toBe('yes');
    expect(r.contentType).toContain('text/html');
    await c.close();
  });
  it('follows redirects and records hops', async () => {
    const c = client();
    const r = await c.fetch(`http://store.example:${port}/redirect`);
    expect(r.finalUrl).toBe(`http://store.example:${port}/final`);
    expect(r.redirects).toHaveLength(1);
    await c.close();
  });
  it('stops after max redirects', async () => {
    const c = client();
    await expect(
      c.fetch(`http://store.example:${port}/loop`, { maxRedirects: 3 }),
    ).rejects.toMatchObject({ code: 'TOO_MANY_REDIRECTS' });
    await c.close();
  });
  it('times out', async () => {
    const c = client();
    await expect(
      c.fetch(`http://store.example:${port}/slow`, { timeoutMs: 300 }),
    ).rejects.toMatchObject({ code: 'TIMEOUT' });
    await c.close();
  });
  it('truncates large bodies', async () => {
    const c = client();
    const r = await c.fetch(`http://store.example:${port}/big`, { maxBodyBytes: 10_000 });
    expect(r.truncated).toBe(true);
    expect(r.body.length).toBeLessThanOrEqual(10_000);
    await c.close();
  });
  it('refuses redirects to private hosts and non-http schemes', async () => {
    const guard = new DnsGuard({
      lookup: async (host) => (host === 'private.example' ? ['10.0.0.1'] : ['127.0.0.1']),
      // store.example → 127.0.0.1 would be blocked too without allowPrivate, so use a guard that
      // only allows the test host explicitly.
    });
    const allowTest = new DnsGuard({
      lookup: async (host) => (host === 'private.example' ? ['10.0.0.1'] : ['127.0.0.1']),
      allowPrivate: true,
    });
    // With allowPrivate the redirect would succeed only if private.example resolved; our client
    // still refuses it because the guard check applies to every hop.
    const c = client(allowTest);
    await expect(c.fetch(`http://store.example:${port}/to-private`)).rejects.toBeInstanceOf(
      HttpError,
    );
    await c.close();
    const strict = new SafeHttpClient(guard, 'ua');
    await expect(strict.fetch(`http://store.example:${port}/`)).rejects.toMatchObject({
      code: 'BLOCKED',
    });
    await expect(strict.fetch('ftp://store.example/')).rejects.toMatchObject({
      code: 'BAD_SCHEME',
    });
    await strict.close();
  });
});

describe('RequestThrottle', () => {
  it('spaces requests by the minimum interval', async () => {
    const t = new RequestThrottle(60);
    const start = Date.now();
    await t.wait();
    await t.wait();
    await t.wait();
    expect(Date.now() - start).toBeGreaterThanOrEqual(110);
  });
});
