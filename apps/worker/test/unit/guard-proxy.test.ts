import { createServer, request, type IncomingMessage, type Server } from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pino from 'pino';
import { startGuardProxy, type GuardProxy } from '../../src/browser/guard-proxy';
import { BlockedAddressError, DnsGuard } from '../../src/net/ssrf';

/**
 * The guard allows two made-up names (".invalid" never resolves through real DNS) and maps
 * them to 127.0.0.1; everything else, including IP literals, is refused. A request that
 * succeeds therefore proves the proxy connected to the vetted address, not to a fresh lookup.
 */
class NamedGuard extends DnsGuard {
  override async resolve(hostname: string): Promise<string[]> {
    const host = hostname.toLowerCase();
    // Slow answers, so a test can drop its connection while the host is being checked.
    if (host.startsWith('slow')) await new Promise((r) => setTimeout(r, 300));
    if (['shop.invalid', 'tls.invalid', 'slow.invalid'].includes(host)) return ['127.0.0.1'];
    throw new BlockedAddressError(hostname, ['127.0.0.1']);
  }
}

const log = pino({ level: 'silent' });
let proxy: GuardProxy;
let proxyPort: number;
let origin: Server;
let originPort: number;
let echo: net.Server;
let echoPort: number;
let raw: net.Server;
let rawPort: number;
const seen: Array<{ url: string | undefined; headers: IncomingMessage['headers'] }> = [];

const listen = (server: Server | net.Server) =>
  new Promise<number>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)),
  );

beforeAll(async () => {
  origin = createServer((req, res) => {
    seen.push({ url: req.url, headers: req.headers });
    res.writeHead(201, { 'content-type': 'text/plain', 'x-origin': 'yes', connection: 'close' });
    res.end('hello from origin');
  });
  originPort = await listen(origin);
  echo = net.createServer((socket) => socket.pipe(socket));
  echoPort = await listen(echo);
  // A store that writes its own status line, including ones Node's HTTP server never writes.
  raw = net.createServer((socket) => {
    let request = '';
    socket.on('data', (chunk: Buffer) => {
      request += chunk.toString('latin1');
      if (!request.includes('\r\n\r\n')) return;
      const path = request.split(' ')[1] ?? '';
      const statusLine = path.startsWith('/control')
        ? 'HTTP/1.1 200 O\x01K'
        : path.startsWith('/low')
          ? 'HTTP/1.1 099 Early'
          : 'HTTP/1.1 200 OK';
      socket.end(`${statusLine}\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok`, 'latin1');
    });
    socket.on('error', () => socket.destroy());
  });
  rawPort = await listen(raw);
  proxy = await startGuardProxy(new NamedGuard(), log);
  proxyPort = Number(new URL(proxy.server).port);
});

afterAll(async () => {
  await proxy?.close();
  await new Promise((r) => origin?.close(r));
  await new Promise((r) => echo?.close(r));
  await new Promise((r) => raw?.close(r));
});

/** A plain-HTTP request in absolute form, the way a browser sends it to a proxy. */
function viaProxy(
  url: string,
): Promise<{ status: number; headers: IncomingMessage['headers']; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request(
      {
        host: '127.0.0.1',
        port: proxyPort,
        path: url,
        headers: { host: new URL(url).host, 'proxy-connection': 'keep-alive', 'x-test': '1' },
      },
      (res) => {
        let body = '';
        res.on('data', (chunk: Buffer) => (body += chunk.toString()));
        res.on('end', () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
      },
    );
    req.on('error', reject);
    req.end();
  });
}

/** Opens a CONNECT tunnel and returns the proxy's status line plus the socket. */
function connect(authority: string): Promise<{ status: string; socket: net.Socket }> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(proxyPort, '127.0.0.1', () => {
      socket.write(`CONNECT ${authority} HTTP/1.1\r\nHost: ${authority}\r\n\r\n`);
    });
    let buffer = '';
    const onData = (chunk: Buffer) => {
      buffer += chunk.toString('latin1');
      const end = buffer.indexOf('\r\n\r\n');
      if (end === -1) return;
      socket.off('data', onData);
      resolve({ status: buffer.slice(0, buffer.indexOf('\r\n')), socket });
    };
    socket.on('data', onData);
    socket.on('error', reject);
  });
}

describe('guard proxy', () => {
  it('forwards plain HTTP to the vetted address without hop-by-hop headers', async () => {
    const res = await viaProxy(`http://shop.invalid:${originPort}/page?x=1`);
    expect(res.status).toBe(201);
    expect(res.body).toBe('hello from origin');
    expect(res.headers['x-origin']).toBe('yes');
    const last = seen.at(-1);
    expect(last?.url).toBe('/page?x=1');
    expect(last?.headers.host).toBe(`shop.invalid:${originPort}`);
    expect(last?.headers['x-test']).toBe('1');
    expect(last?.headers['proxy-connection']).toBeUndefined();
  });

  it('closes the connection for a refused host and never contacts it', async () => {
    const before = seen.length;
    const refused = proxy.refusedCount;
    await expect(viaProxy(`http://127.0.0.1:${originPort}/secret`)).rejects.toThrow();
    expect(seen.length).toBe(before);
    expect(proxy.refusedCount).toBe(refused + 1);
  });

  it('tunnels CONNECT to the vetted address', async () => {
    const { status, socket } = await connect(`tls.invalid:${echoPort}`);
    try {
      expect(status).toBe('HTTP/1.1 200 Connection Established');
      const reply = new Promise<string>((resolve) =>
        socket.once('data', (chunk: Buffer) => resolve(chunk.toString())),
      );
      socket.write('ping');
      expect(await reply).toBe('ping');
    } finally {
      socket.destroy();
    }
  });

  it('answers 403 to CONNECT for a refused host or a malformed target', async () => {
    for (const authority of [`127.0.0.1:${echoPort}`, `[::1]:${echoPort}`, 'no-port.invalid']) {
      const { status, socket } = await connect(authority);
      socket.destroy();
      expect(status).toBe('HTTP/1.1 403 Forbidden');
    }
  });

  it('rejects requests that are not absolute http URLs', async () => {
    const res = await new Promise<number>((resolve, reject) => {
      const req = request({ host: '127.0.0.1', port: proxyPort, path: '/relative' }, (r) => {
        r.resume();
        resolve(r.statusCode ?? 0);
      });
      req.on('error', reject);
      req.end();
    });
    expect(res).toBe(400);
  });
  // Each test below then checks that the proxy still serves requests: a handler that threw
  // would have ended the test run (and, in production, the worker) instead.
  it('drops the reason phrase of a status line it would not write back', async () => {
    const res = await viaProxy(`http://shop.invalid:${rawPort}/control`);
    expect([200, 502]).toContain(res.status);
    if (res.status === 200) expect(res.body).toBe('ok');
    expect((await viaProxy(`http://shop.invalid:${originPort}/after`)).status).toBe(201);
  });

  it('answers 502 to a status code it cannot forward', async () => {
    const res = await viaProxy(`http://shop.invalid:${rawPort}/low`);
    expect(res.status).toBe(502);
    expect((await viaProxy(`http://shop.invalid:${originPort}/after`)).status).toBe(201);
  });

  it('still forwards an ordinary response from the same store', async () => {
    const res = await viaProxy(`http://shop.invalid:${rawPort}/plain`);
    expect(res.status).toBe(200);
    expect(res.body).toBe('ok');
  });

  it('keeps working when the browser drops a tunnel while the host is checked', async () => {
    for (const host of ['slow.invalid', 'slow-refused.invalid']) {
      const socket = net.connect(proxyPort, '127.0.0.1');
      socket.on('error', () => {});
      await new Promise<void>((resolve) => socket.once('connect', () => resolve()));
      socket.write(`CONNECT ${host}:${echoPort} HTTP/1.1\r\nHost: ${host}:${echoPort}\r\n\r\n`);
      await new Promise((r) => setTimeout(r, 50));
      socket.resetAndDestroy();
      // Let the slow check finish after the connection is gone.
      await new Promise((r) => setTimeout(r, 400));
    }
    const { status, socket } = await connect(`tls.invalid:${echoPort}`);
    socket.destroy();
    expect(status).toBe('HTTP/1.1 200 Connection Established');
    expect((await viaProxy(`http://shop.invalid:${originPort}/after`)).status).toBe(201);
  });
});
