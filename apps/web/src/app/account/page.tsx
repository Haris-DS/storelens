import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AccountView } from '@/components/account/account-view';
import { loadAccountOverview } from '@/lib/account';
import { currentUser } from '@/lib/auth';

export const metadata: Metadata = { title: 'Account' };
export const dynamic = 'force-dynamic';

export default async function AccountPage() {
  const user = await currentUser();
  if (!user) redirect('/login?next=/account');
  const overview = await loadAccountOverview(user);
  return (
    <AccountView email={user.email} suspended={user.status === 'suspended'} overview={overview} />
  );
}
