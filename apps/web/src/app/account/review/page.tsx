import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Clock, LogOut, XCircle } from 'lucide-react';
import { inactiveAccountMessage, isStaff } from '@storelens/shared';
import { currentUser } from '@/lib/auth';

export const metadata: Metadata = { title: 'Account review' };
export const dynamic = 'force-dynamic';

/** Shown to signed-in accounts waiting for approval (pending) or declined (rejected). */
export default async function AccountReviewPage() {
  const user = await currentUser();
  if (!user) redirect('/login?next=/dashboard');
  if ((user.status !== 'pending' && user.status !== 'rejected') || isStaff(user.role))
    redirect('/dashboard');
  const pending = user.status === 'pending';
  const Icon = pending ? Clock : XCircle;
  return (
    <div className="mx-auto w-full max-w-lg px-4 py-16 sm:py-24">
      <div className="glass rim rounded-3xl p-6 text-center sm:p-8">
        <Icon
          className={`mx-auto h-10 w-10 ${pending ? 'text-primary' : 'text-destructive'}`}
          aria-hidden
        />
        <h1 className="mt-4 text-2xl font-semibold">
          {pending ? 'Thanks for signing up!' : 'Account not available'}
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">{inactiveAccountMessage(user.status)}</p>
        {pending ? (
          <p className="mt-2 text-xs text-muted-foreground">
            Signed in as {user.email}. Approval usually takes less than a day.
          </p>
        ) : null}
        <form action="/auth/signout" method="post" className="mt-6">
          <button
            type="submit"
            className="btn-ghost inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm"
          >
            <LogOut className="h-4 w-4" aria-hidden /> Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
