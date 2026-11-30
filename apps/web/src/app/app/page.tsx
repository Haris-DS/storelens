import { notFound, redirect } from 'next/navigation';
import { currentUser } from '@/lib/auth';
import { DEMO_STORE_ID } from '@/lib/analytics';
import { db } from '@/lib/db';
import { isEnabled } from '@/lib/features';

export const dynamic = 'force-dynamic';

/** /app → the signed-in user's most recently audited store, else the public sample store. */
export default async function AppIndex() {
  if (!isEnabled('appShell')) notFound();
  const user = await currentUser().catch(() => null);
  if (user) {
    const latest = await db().audit.findFirst({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      select: { storeId: true },
    });
    if (latest) redirect(`/app/${latest.storeId}`);
  }
  redirect(`/app/${DEMO_STORE_ID}`);
}
