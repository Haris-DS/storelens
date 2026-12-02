import 'server-only';
import type { CatalogCollection, CatalogProduct, CatalogSummary } from '@storelens/shared';

/** Scans kept per store per user (older ones are removed when a new scan is saved). */
export const SCANS_KEPT_PER_STORE = 10;
/** Different stores a user can track. */
export const MAX_TRACKED_STORES = 25;

// These columns are only ever written by POST /api/scans from typed values.
export const productsOf = (v: unknown): CatalogProduct[] =>
  Array.isArray(v) ? (v as CatalogProduct[]) : [];
export const collectionsOf = (v: unknown): CatalogCollection[] =>
  Array.isArray(v) ? (v as CatalogCollection[]) : [];
export const summaryOf = (v: unknown): CatalogSummary | null =>
  v && typeof v === 'object' && 'productCount' in v ? (v as CatalogSummary) : null;
