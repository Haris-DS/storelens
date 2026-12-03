import 'server-only';
import { db } from './db';
import { env } from './env';
import { enqueueAuditAssetCleanup } from './queue';

/**
 * Permanently delete audits (and their multi-market child audits). Pages, findings, LLM calls
 * and product rows cascade; leads and experiments keep their rows without the audit link.
 * Stored files are removed by the worker afterwards.
 */
export async function deleteAudits(ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  const prisma = db();
  const children = await prisma.audit.findMany({
    where: { parentAuditId: { in: ids } },
    select: { id: true },
  });
  const all = [...new Set([...ids, ...children.map((c) => c.id)])];
  const { count } = await prisma.audit.deleteMany({ where: { id: { in: all } } });
  // Stores left without audits and not owned by an organization are not needed.
  await prisma.store.deleteMany({ where: { orgId: null, audits: { none: {} } } });
  await enqueueAuditAssetCleanup(all).catch((error: unknown) =>
    console.error('[admin] audit file cleanup could not be queued', error),
  );
  return count;
}

/** Remove the sign-in account in Supabase Auth (needs SUPABASE_SERVICE_ROLE_KEY). */
async function deleteAuthUser(id: string): Promise<boolean> {
  const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = env();
  if (!url || !key) return false;
  const res = await fetch(`${url}/auth/v1/admin/users/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { apikey: key, authorization: `Bearer ${key}` },
    signal: AbortSignal.timeout(10_000),
    cache: 'no-store',
  }).catch(() => null);
  return Boolean(res && (res.ok || res.status === 404));
}

/**
 * Permanently delete a user: their audits/reports, then the account row (workspace,
 * subscription, plan requests, store connections and scans cascade; payment records are kept
 * for accounting without the user link), then their sign-in in Supabase Auth.
 */
export async function deleteUser(id: string): Promise<{ audits: number; signInRemoved: boolean }> {
  const prisma = db();
  const audits = await prisma.audit.findMany({ where: { userId: id }, select: { id: true } });
  const deleted = await deleteAudits(audits.map((a) => a.id));
  await prisma.user.delete({ where: { id } });
  const signInRemoved = await deleteAuthUser(id);
  return { audits: deleted, signInRemoved };
}
