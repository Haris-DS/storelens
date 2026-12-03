import 'server-only';
import { redirect } from 'next/navigation';
import { isStaff } from '@storelens/shared';
import { loadAccountOverview, type AccountOverview } from './account';
import { currentUser, type CurrentUser } from './auth';
import { db } from './db';

export interface WorkspaceContext {
  user: CurrentUser;
  profile: {
    name: string | null;
    firstName: string | null;
    lastName: string | null;
    phone: string | null;
    storeUrl: string | null;
    stripeCustomerId: string | null;
  };
  overview: AccountOverview | null;
  planLabel: string;
}

/** Signed-in user + profile + plan for workspace pages (redirects to sign-in otherwise). */
export async function loadWorkspace(nextPath: string): Promise<WorkspaceContext> {
  const user = await currentUser();
  if (!user) redirect(`/login?next=${encodeURIComponent(nextPath)}`);
  // Accounts waiting for approval (or declined) see why instead of the workspace. Suspended
  // accounts keep read-only access with a banner, as before.
  if ((user.status === 'pending' || user.status === 'rejected') && !isStaff(user.role))
    redirect('/account/review');
  const [row, overview] = await Promise.all([
    db().user.findUnique({
      where: { id: user.id },
      select: {
        name: true,
        firstName: true,
        lastName: true,
        phone: true,
        storeUrl: true,
        stripeCustomerId: true,
      },
    }),
    loadAccountOverview(user),
  ]);
  const ent = overview?.ent;
  const planLabel =
    user.role === 'superadmin'
      ? 'Super admin'
      : user.role === 'admin'
        ? 'Administrator'
        : !ent || ent.source === 'free'
          ? 'Free plan'
          : ent.status === 'trialing'
            ? `${ent.planName} · trial`
            : `${ent.planName} plan`;
  const name = [row?.firstName, row?.lastName].filter(Boolean).join(' ') || row?.name || null;
  return {
    user,
    profile: {
      name,
      firstName: row?.firstName ?? null,
      lastName: row?.lastName ?? null,
      phone: row?.phone ?? null,
      storeUrl: row?.storeUrl ?? null,
      stripeCustomerId: row?.stripeCustomerId ?? null,
    },
    overview,
    planLabel,
  };
}
