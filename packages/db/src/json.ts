import type { z } from 'zod';
import type { Prisma } from '../generated/prisma/client.js';

/**
 * Parse a Json column with a zod schema. Json columns are untyped at the database layer,
 * so every read goes through the schema that wrote it (type safety at the boundary).
 * Throws with the column name when the stored value no longer matches the schema.
 */
export function parseJsonColumn<T extends z.ZodType>(
  schema: T,
  value: unknown,
  column: string,
): z.infer<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw new Error(`Invalid JSON in column "${column}": ${result.error.message}`);
  }
  return result.data;
}

/** Like parseJsonColumn but returns `fallback` instead of throwing (for optional/legacy data). */
export function parseJsonColumnOr<T extends z.ZodType, F>(
  schema: T,
  value: unknown,
  fallback: F,
): z.infer<T> | F {
  const result = schema.safeParse(value);
  return result.success ? result.data : fallback;
}

/**
 * Convert a value to Prisma's `InputJsonValue`. Round-tripping through JSON strips
 * `undefined` members and non-JSON values (Dates become ISO strings).
 * Top-level `null` is rejected: use `Prisma.DbNull` / `Prisma.JsonNull` explicitly instead.
 */
export function toJsonValue(value: unknown): Prisma.InputJsonValue {
  const plain: unknown = JSON.parse(JSON.stringify(value));
  if (plain === null || plain === undefined) {
    throw new TypeError('toJsonValue: top-level null/undefined is not a valid Json column value');
  }
  return plain as Prisma.InputJsonValue;
}
