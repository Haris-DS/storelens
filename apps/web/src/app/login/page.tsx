import { safeRedirectPath } from '@storelens/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { BrandMark } from '@/components/brand';
import { LoginForm } from '@/components/login-form';
import { currentUser } from '@/lib/auth';
import { authConfigured } from '@/lib/supabase';

export const metadata: Metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string; mode?: string }>;
}) {
  const { next, error, mode } = await searchParams;
  const user = await currentUser();
  const safeNext = safeRedirectPath(next, '/dashboard');
  if (user) redirect(safeNext);
  return (
    <div className="relative overflow-hidden">
      <div
        className="pointer-events-none absolute inset-0 -z-10 bg-grid opacity-60 [mask-image:radial-gradient(60%_50%_at_50%_0%,black,transparent)]"
        aria-hidden
      />
      <div className="mx-auto w-full max-w-md px-4 py-16 sm:py-20">
        <div className="rounded-2xl border border-border bg-card p-6 shadow-elevated sm:p-8">
          <BrandMark size={36} />
          <h1 className="mt-5 text-2xl font-semibold tracking-tight">
            {mode === 'signup' ? 'Create your StoreLens account' : 'Welcome back'}
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Your audits, reports and plan live in your account.
          </p>
          <div className="mt-6">
            <LoginForm
              next={safeNext}
              configured={authConfigured()}
              initialError={error ?? null}
              initialMode={mode === 'signup' ? 'signup' : 'signin'}
            />
          </div>
        </div>
        <p className="mt-6 text-center text-xs text-muted-foreground">
          By continuing you agree to our{' '}
          <Link href="/terms" className="underline underline-offset-2">
            Terms
          </Link>{' '}
          and{' '}
          <Link href="/privacy" className="underline underline-offset-2">
            Privacy policy
          </Link>
          .
        </p>
      </div>
    </div>
  );
}
