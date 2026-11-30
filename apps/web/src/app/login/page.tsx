import { safeRedirectPath } from '@storelens/shared';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { Container } from '@storelens/ui';
import { LoginForm } from '@/components/login-form';
import { currentUser } from '@/lib/auth';
import { authConfigured } from '@/lib/supabase';

export const metadata: Metadata = { title: 'Sign in' };
export const dynamic = 'force-dynamic';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; error?: string }>;
}) {
  const { next, error } = await searchParams;
  const user = await currentUser();
  const safeNext = safeRedirectPath(next, '/dashboard');
  if (user) redirect(safeNext);
  return (
    <Container className="py-16">
      <div className="mx-auto max-w-sm">
        <h1 className="text-2xl font-semibold tracking-tight">Sign in to StoreLens</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          We’ll email you a link — no password to remember. Your audits and checklists are saved to
          your account.
        </p>
        <div className="mt-6">
          <LoginForm next={safeNext} configured={authConfigured()} initialError={error ?? null} />
        </div>
      </div>
    </Container>
  );
}
