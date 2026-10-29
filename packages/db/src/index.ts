export { createPrismaClient, disconnectPrisma, getPrisma } from './client.js';
export type { CreatePrismaClientOptions } from './client.js';
export { parseJsonColumn, parseJsonColumnOr, toJsonValue } from './json.js';
export { syncCheckDefinitions } from './sync-checks.js';
export type { SyncChecksResult } from './sync-checks.js';

// Re-export the generated client types and enums so consumers never import from
// the generated directory directly.
export { Prisma, PrismaClient } from '../generated/prisma/client.js';
export * from '../generated/prisma/enums.js';
export type * from '../generated/prisma/models.js';
