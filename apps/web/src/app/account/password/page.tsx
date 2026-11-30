import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { loadAccountOverview } from '@/lib/account';
import { currentUser } from '@/lib/auth';
import { AccountView } from '@/components/account/account-view';

export const metadata: Metadata = { title: 'Set a new password' };
export const dynamic = 'force-dynamic';

/** Landing page of password-reset links (the link signs the user in first). */
export default async function AccountPasswordPage() {
  const user = await currentUser();
  if (!user) redirect('/login?next=/account/password');
  const overview = await loadAccountOverview(user);
  return (
    <AccountView
      email={user.email}
      suspended={user.status === 'suspended'}
      overview={overview}
      focusPassword
    />
  );
}
