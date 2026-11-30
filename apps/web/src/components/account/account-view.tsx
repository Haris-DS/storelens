import Link from 'next/link';
import { AlertTriangle } from 'lucide-react';
import type { loadAccountOverview } from '@/lib/account';
import { PasswordForm } from './password-form';
import { PlanSummary } from './plan-summary';

export function AccountView({
  email,
  suspended,
  overview,
  focusPassword = false,
}: {
  email: string;
  suspended: boolean;
  overview: Awaited<ReturnType<typeof loadAccountOverview>>;
  focusPassword?: boolean;
}) {
  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-10 sm:px-6">
      <h1 className="text-2xl font-semibold tracking-tight">Account</h1>
      <p className="mt-1 text-sm text-muted-foreground">{email}</p>
      {suspended ? (
        <div className="mt-5 flex gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" aria-hidden />
          Your account is suspended, so new audits are disabled. Please contact support.
        </div>
      ) : null}
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.3fr_1fr]">
        <section aria-labelledby="plan-title" className="space-y-3">
          <h2 id="plan-title" className="text-sm font-semibold">
            Plan & usage
          </h2>
          {overview ? (
            <PlanSummary
              ent={overview.ent}
              usage={overview.usage}
              pendingRequest={overview.pendingRequest}
            />
          ) : null}
          <p className="text-xs text-muted-foreground">
            Online payments are not live yet. Choose a plan on the{' '}
            <Link href="/pricing" className="underline underline-offset-2">
              pricing page
            </Link>{' '}
            to request it — we confirm and activate it for you.
          </p>
        </section>
        <section
          id="password"
          aria-labelledby="password-title"
          className="rounded-2xl border border-border bg-card p-5 shadow-elevated"
        >
          <h2 id="password-title" className="text-sm font-semibold">
            {focusPassword ? 'Set a new password' : 'Password'}
          </h2>
          <div className="mt-4">
            <PasswordForm autoFocus={focusPassword} />
          </div>
        </section>
      </div>
    </div>
  );
}
