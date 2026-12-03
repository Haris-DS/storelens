import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';

export interface CreatePrismaClientOptions {
  connectionString: string;
  /** Max pool size. Serverless (web) should stay small; the worker can use more. */
  maxConnections?: number;
  /** Close idle connections after this long (serverless should release them quickly). */
  idleTimeoutMillis?: number;
  /** Log slow/all queries in development. */
  log?: Array<'query' | 'info' | 'warn' | 'error'>;
}

/**
 * Create a Prisma client backed by the `pg` driver adapter (Prisma 7 requires an adapter).
 * Pool defaults mirror Prisma 6 behavior (5s connection timeout) per the v7 upgrade guide.
 */
export function createPrismaClient(options: CreatePrismaClientOptions): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: options.connectionString,
    max: options.maxConnections ?? 5,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: options.idleTimeoutMillis ?? 30_000,
  });
  return new PrismaClient({ adapter, log: options.log ?? ['warn', 'error'] });
}

type GlobalWithPrisma = typeof globalThis & { __storelensPrisma?: PrismaClient };

/**
 * Process-wide singleton. Reads `DATABASE_URL` lazily so importing this module has no side
 * effects (important for Next.js builds and tests). Cached on `globalThis` so Next.js dev
 * hot-reloads do not leak connections.
 */
export function getPrisma(): PrismaClient {
  const g = globalThis as GlobalWithPrisma;
  if (g.__storelensPrisma) return g.__storelensPrisma;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set');
  }
  const maxConnections = Number.parseInt(process.env.DATABASE_POOL_MAX ?? '', 10);
  const idleMs = Number.parseInt(process.env.DATABASE_IDLE_MS ?? '', 10);
  const client = createPrismaClient({
    connectionString,
    maxConnections:
      Number.isFinite(maxConnections) && maxConnections > 0 ? maxConnections : undefined,
    idleTimeoutMillis: Number.isFinite(idleMs) && idleMs > 0 ? idleMs : undefined,
    log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
  g.__storelensPrisma = client;
  return client;
}

/** Disconnect the singleton (worker shutdown, tests). */
export async function disconnectPrisma(): Promise<void> {
  const g = globalThis as GlobalWithPrisma;
  if (g.__storelensPrisma) {
    await g.__storelensPrisma.$disconnect();
    delete g.__storelensPrisma;
  }
}
