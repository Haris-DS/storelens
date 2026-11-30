import { isStaff } from '@storelens/shared';
import type { Metadata } from 'next';
import { AppShell } from '@/components/app-shell';
import { PasswordForm } from '@/components/account/password-form';
import { loadWorkspace } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Security' };
export const dynamic = 'force-dynamic';

/** Change password; also the landing page of password-reset links (the link signs in first). */
export default async function AccountPasswordPage() {
  const ws = await loadWorkspace('/account/password');
  return (
    <AppShell
      active="security"
      name={ws.profile.name}
      email={ws.user.email}
      planLabel={ws.planLabel}
      isAdmin={isStaff(ws.user.role)}
      title="Security"
      description="Set a new password. Passwords are stored hashed by our auth provider, never by StoreLens."
    >
      <section className="glass max-w-xl rounded-2xl p-6">
        <PasswordForm autoFocus />
      </section>
    </AppShell>
  );
}
