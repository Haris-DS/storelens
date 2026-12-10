import { isStaff } from '@storelens/shared';
import type { Metadata } from 'next';
import { AlertTriangle } from 'lucide-react';
import { AppShell } from '@/components/app-shell';
import { ProfileForm } from '@/components/account/profile-form';
import { loadWorkspace } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Profile' };
export const dynamic = 'force-dynamic';

export default async function AccountPage() {
  const ws = await loadWorkspace('/account');
  const p = ws.profile;
  return (
    <AppShell
      active="profile"
      name={p.name}
      email={ws.user.email}
      planLabel={ws.planLabel}
      isAdmin={isStaff(ws.user.role)}
      title="Profile"
      description="Your contact details and the store you audit most."
    >
      {ws.user.status === 'suspended' ? (
        <p className="mb-6 flex gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
          Your account is suspended, so new audits are disabled. Please contact support.
        </p>
      ) : null}
      <section className="glass max-w-3xl rounded-2xl p-6">
        <ProfileForm
          email={ws.user.email}
          storeUrlOptional={isStaff(ws.user.role)}
          initial={{
            firstName: p.firstName ?? '',
            lastName: p.lastName ?? '',
            phone: p.phone ?? '',
            storeUrl: p.storeUrl ?? '',
          }}
        />
      </section>
    </AppShell>
  );
}
