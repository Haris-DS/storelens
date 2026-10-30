/**
 * Local development services without Docker.
 *
 * Starts, in one process:
 *   - PostgreSQL 16 (embedded binary from `embedded-postgres`) on PG_PORT      (default 5432)
 *   - Redis 7 (`redis-memory-server`, compiled once and cached) on REDIS_PORT   (default 6379)
 *   - a static file server over STORAGE_LOCAL_DIR on STORAGE_PORT              (default 4011)
 *     so screenshots/evidence crops written by the worker's `STORAGE_DRIVER=local`
 *     are reachable at STORAGE_PUBLIC_URL.
 *
 * Data lives under `.dev-services/` (gitignored) and persists across runs. Docker Compose
 * (`docker compose up -d`) remains the primary path; this is the fallback for machines that
 * cannot run Docker. Development only — never used by tests or production.
 *
 *   pnpm dev:services
 */
import { existsSync, mkdirSync, createReadStream, statSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { config as loadEnv } from 'dotenv';
import EmbeddedPostgres from 'embedded-postgres';

const ROOT = path.resolve(import.meta.dirname, '..');
loadEnv({ path: path.join(ROOT, '.env'), quiet: true });

const DATA_DIR = path.join(ROOT, '.dev-services');
const PG_PORT = Number(process.env.DEV_PG_PORT ?? 5432);
const REDIS_PORT = Number(process.env.DEV_REDIS_PORT ?? 6379);
const STORAGE_PORT = Number(process.env.DEV_STORAGE_PORT ?? 4011);
const DB_NAME = process.env.DEV_PG_DATABASE ?? 'storelens';
const STORAGE_DIR = path.resolve(ROOT, process.env.STORAGE_LOCAL_DIR ?? '.storage');
const REDIS_VERSION = process.env.DEV_REDIS_VERSION ?? '7.4.2';

// redis-memory-server reads its configuration from env at import time.
process.env.REDISMS_DOWNLOAD_DIR ??= path.join(DATA_DIR, 'redis');
process.env.REDISMS_VERSION ??= REDIS_VERSION;
process.env.REDISMS_DISABLE_POSTINSTALL = '1';

const log = (msg: string) => console.log(`[dev-services] ${msg}`);

async function portInUse(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const server = http.createServer();
    server.once('error', () => resolve(true));
    server.listen(port, '127.0.0.1', () => server.close(() => resolve(false)));
  });
}

async function startPostgres(): Promise<EmbeddedPostgres> {
  const databaseDir = path.join(DATA_DIR, 'postgres');
  mkdirSync(databaseDir, { recursive: true });
  const pg = new EmbeddedPostgres({
    databaseDir,
    port: PG_PORT,
    user: 'postgres',
    password: 'postgres',
    persistent: true,
    onLog: () => undefined,
    onError: (e) => {
      const text = String(e);
      // postgres writes routine notices to stderr; only surface real problems.
      if (/FATAL|PANIC|could not|error/i.test(text)) console.error(`[postgres] ${text.trim()}`);
    },
  });
  if (!existsSync(path.join(databaseDir, 'PG_VERSION'))) {
    log('initialising PostgreSQL cluster (first run)…');
    await pg.initialise();
  }
  await pg.start();
  const client = pg.getPgClient('postgres');
  await client.connect();
  try {
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [DB_NAME]);
    if (exists.rowCount === 0) {
      await client.query(`CREATE DATABASE "${DB_NAME}"`);
      log(`created database ${DB_NAME}`);
    }
  } finally {
    await client.end();
  }
  return pg;
}

async function startRedis() {
  const { RedisMemoryServer } = await import('redis-memory-server');
  const { default: IORedis } = await import('ioredis');
  mkdirSync(process.env.REDISMS_DOWNLOAD_DIR ?? path.join(DATA_DIR, 'redis'), { recursive: true });
  log(`starting Redis ${REDIS_VERSION} (first run downloads and compiles it, ~1 min)…`);
  // `create()` only constructs; the instance must be started explicitly.
  const redis = new RedisMemoryServer({
    instance: {
      port: REDIS_PORT,
      ip: '127.0.0.1',
      args: ['--maxmemory-policy', 'noeviction', '--save', ''],
    },
    binary: { version: REDIS_VERSION },
  });
  await redis.start();
  const info = redis.getInstanceInfo();
  if (!info) throw new Error('Redis did not start');
  // Prove it answers before declaring readiness.
  const client = new IORedis({
    host: '127.0.0.1',
    port: info.port,
    lazyConnect: true,
    maxRetriesPerRequest: 1,
  });
  try {
    await client.connect();
    const pong = await client.ping();
    if (pong !== 'PONG') throw new Error(`unexpected PING reply: ${pong}`);
  } finally {
    client.disconnect();
  }
  return redis;
}

function startStorageServer(): http.Server {
  mkdirSync(STORAGE_DIR, { recursive: true });
  const types: Record<string, string> = {
    '.webp': 'image/webp',
    '.png': 'image/png',
    '.json': 'application/json',
    '.pdf': 'application/pdf',
  };
  const server = http.createServer((req, res) => {
    const file = path.join(
      STORAGE_DIR,
      decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname),
    );
    if (!file.startsWith(STORAGE_DIR) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, {
      'content-type': types[path.extname(file)] ?? 'application/octet-stream',
      'cache-control': 'public, max-age=3600',
    });
    createReadStream(file).pipe(res);
  });
  server.listen(STORAGE_PORT, '127.0.0.1');
  return server;
}

async function main() {
  for (const [name, port] of [
    ['PostgreSQL', PG_PORT],
    ['Redis', REDIS_PORT],
    ['storage', STORAGE_PORT],
  ] as const) {
    if (await portInUse(port)) {
      console.error(
        `[dev-services] port ${port} (${name}) is already in use. Is another instance (or Docker) running?`,
      );
      process.exit(1);
    }
  }

  const pg = await startPostgres();
  log(`PostgreSQL ready  → postgresql://postgres:postgres@localhost:${PG_PORT}/${DB_NAME}`);
  const redis = await startRedis();
  log(`Redis ready       → redis://localhost:${REDIS_PORT}`);
  const storage = startStorageServer();
  log(`storage server    → http://127.0.0.1:${STORAGE_PORT} (serving ${STORAGE_DIR})`);
  log('ready. Press Ctrl+C to stop.');

  let stopping = false;
  const shutdown = async (signal: string) => {
    if (stopping) return;
    stopping = true;
    log(`${signal} received, stopping…`);
    storage.close();
    await redis.stop().catch(() => undefined);
    await pg.stop().catch(() => undefined);
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((error: unknown) => {
  console.error('[dev-services] failed to start:', error);
  process.exit(1);
});
