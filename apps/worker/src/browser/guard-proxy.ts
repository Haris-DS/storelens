import http from 'node:http';
import net from 'node:net';
import type { Duplex } from 'node:stream';
import type { Logger } from 'pino';
import type { DnsGuard } from '../net/ssrf';

/**
 * A local forward proxy that carries every connection of the audit browser (SSRF, PRD §8).
 *
 * The context's route filter sees only the first URL of a redirect chain (Playwright's
 * `route` handlers are not called for redirect hops), and Chromium resolves hostnames on its
 * own, so a redirect, frame, image or in-page fetch could reach a private address, and a host
 * that resolved to a public address for the DnsGuard could resolve to a private one for
 * Chromium (DNS rebinding). Through this proxy, every request, including every redirect hop,
 * is resolved by the DnsGuard and sent to an address the guard vetted. A refused target is
 * never contacted: HTTPS tunnels get a 403, plain HTTP requests have their connection closed,
 * and either way the browser sees a network error instead of a page.
 */
export interface GuardProxy {
  /** For Chromium's `--proxy-server`. */
  readonly server: string;
  /** Requests and tunnels refused so far. */
  readonly refusedCount: number;
  close(): Promise<void>;
}

/** Headers that describe one connection and must not be forwarded (RFC 9110 §7.6.1). */
const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-connection',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

function forwardable(rawHeaders: string[]): string[] {
  const out: string[] = [];
  for (let i = 0; i + 1 < rawHeaders.length; i += 2) {
    const name = rawHeaders[i] ?? '';
    if (!HOP_BY_HOP.has(name.toLowerCase())) out.push(name, rawHeaders[i + 1] ?? '');
  }
  return out;
}

/**
 * A lookup function that only ever answers with the vetted addresses, so a connection can
 * never reach an address the guard did not check (no second DNS query to rebind).
 */
function pinnedLookup(addresses: string[]): net.LookupFunction {
  const entries = addresses.map((address) => ({ address, family: net.isIPv6(address) ? 6 : 4 }));
  return ((_hostname: string, options: unknown, callback: unknown) => {
    const cb = (typeof options === 'function' ? options : callback) as (
      error: NodeJS.ErrnoException | null,
      address?: string | Array<{ address: string; family: number }>,
      family?: number,
    ) => void;
    const opts = (typeof options === 'object' && options !== null ? options : {}) as {
      all?: boolean;
      family?: number | string;
    };
    const family = opts.family === 'IPv4' ? 4 : opts.family === 'IPv6' ? 6 : opts.family;
    const usable =
      family === 4 || family === 6 ? entries.filter((e) => e.family === family) : entries;
    const first = usable[0];
    if (!first) {
      cb(Object.assign(new Error('No vetted address for this family'), { code: 'ENOTFOUND' }));
      return;
    }
    if (opts.all) cb(null, usable);
    else cb(null, first.address, first.family);
  }) as net.LookupFunction;
}

/** `host:port` from a CONNECT request (IPv6 hosts are bracketed). */
function parseAuthority(authority: string): { hostname: string; port: number } | null {
  const match = /^(\[[^\]]+\]|[^:[\]]+):(\d{1,5})$/.exec(authority);
  if (!match) return null;
  const port = Number(match[2]);
  if (port < 1 || port > 65_535) return null;
  return { hostname: (match[1] ?? '').replace(/^\[|\]$/g, ''), port };
}

export async function startGuardProxy(guard: DnsGuard, log: Logger): Promise<GuardProxy> {
  const sockets = new Set<net.Socket>();
  let refusedCount = 0;
  const track = (socket: net.Socket) => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  };

  /** The guard's vetted addresses for a host, or null when the host is refused. */
  const vet = async (hostname: string): Promise<string[] | null> => {
    try {
      const addresses = await guard.resolve(hostname.replace(/^\[|\]$/g, ''));
      return addresses.length > 0 ? addresses : null;
    } catch {
      refusedCount += 1;
      log.debug({ host: hostname }, 'proxy refused a non-public host');
      return null;
    }
  };

  const server = http.createServer((req, res) => {
    (async () => {
      let target: URL;
      try {
        target = new URL(req.url ?? '');
      } catch {
        res.writeHead(400).end();
        return;
      }
      // HTTPS arrives as CONNECT; only absolute-form plain-HTTP requests come here.
      if (target.protocol !== 'http:') {
        res.writeHead(400).end();
        return;
      }
      const addresses = await vet(target.hostname);
      if (!addresses) {
        req.socket.destroy();
        return;
      }
      // The browser closed the connection during the check: don't contact the store.
      if (req.socket.destroyed) return;
      const upstream = http.request({
        host: target.hostname.replace(/^\[|\]$/g, ''),
        port: target.port ? Number(target.port) : 80,
        method: req.method,
        path: `${target.pathname}${target.search}`,
        headers: forwardable(req.rawHeaders),
        setHost: false,
        lookup: pinnedLookup(addresses),
        agent: false,
      });
      upstream.on('socket', track);
      upstream.on('response', (response) => {
        // The store's reason phrase is not forwarded (Node writes the standard one for the
        // code), and a response Node refuses to write back, such as a status code outside
        // 100-999, becomes a 502. An error thrown here would reach no handler.
        try {
          res.writeHead(response.statusCode ?? 502, forwardable(response.rawHeaders));
        } catch {
          response.destroy();
          upstream.destroy();
          if (res.headersSent) res.destroy();
          else res.writeHead(502, 'Bad Gateway').end();
          return;
        }
        response.pipe(res);
      });
      upstream.on('error', () => {
        if (res.headersSent) res.destroy();
        else res.writeHead(502).end();
      });
      res.on('close', () => upstream.destroy());
      req.pipe(upstream);
    })().catch((error: unknown) => {
      // One broken request must never stop the worker: drop this connection only.
      log.debug(
        { err: error instanceof Error ? error.message : String(error) },
        'proxy request failed',
      );
      req.socket.destroy();
    });
  });

  server.on('connection', track);

  server.on('connect', (req: http.IncomingMessage, client: Duplex, head: Buffer) => {
    // Node's server stops handling errors on this socket before it emits 'connect', so listen
    // now, not after the DNS check: a browser that drops the connection during the check would
    // otherwise raise an error nothing handles.
    let upstream: net.Socket | undefined;
    client.on('error', () => upstream?.destroy());
    client.on('close', () => upstream?.destroy());
    (async () => {
      const target = parseAuthority(req.url ?? '');
      const addresses = target ? await vet(target.hostname) : null;
      if (client.destroyed) return;
      if (!target || !addresses) {
        client.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
        return;
      }
      let connected = false;
      const tunnel = net.connect({
        host: target.hostname,
        port: target.port,
        lookup: pinnedLookup(addresses),
      });
      upstream = tunnel;
      track(tunnel);
      tunnel.once('connect', () => {
        connected = true;
        client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        if (head.length > 0) tunnel.write(head);
        tunnel.pipe(client);
        client.pipe(tunnel);
      });
      tunnel.on('error', () => {
        if (connected) client.destroy();
        else
          client.end('HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\nConnection: close\r\n\r\n');
      });
    })().catch((error: unknown) => {
      log.debug(
        { err: error instanceof Error ? error.message : String(error) },
        'proxy tunnel failed',
      );
      upstream?.destroy();
      client.destroy();
    });
  });

  // WebSockets are blocked by the context's route filter; refuse any upgrade that gets here.
  server.on('upgrade', (_req: http.IncomingMessage, socket: Duplex) => socket.destroy());
  server.on('clientError', (_error: Error, socket: Duplex) => socket.destroy());

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });
  const { port } = server.address() as net.AddressInfo;

  return {
    server: `http://127.0.0.1:${port}`,
    get refusedCount() {
      return refusedCount;
    },
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}
