import type { Metadata } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { CheckCircle2 } from 'lucide-react';
import { AuthCard } from '@/components/auth-card';
import { ServiceIcon } from '@/components/service-icon';
import { AVAILABLE_SERVICES, COMING_SOON_SERVICES } from '@/lib/services';

export const metadata: Metadata = { title: 'Sign in or create an account' };

/**
 * Static page (opens instantly): the auth card reads ?mode / ?next / ?error and the session in
 * the browser. Sign-in state never depends on a server render here.
 */
export default function LoginPage() {
  const configured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
  return (
    <div className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-aurora" aria-hidden />
      <div
        className="pointer-events-none absolute inset-0 -z-10 bg-dots opacity-40 [mask-image:radial-gradient(60%_50%_at_50%_10%,black,transparent)]"
        aria-hidden
      />
      <div className="mx-auto grid w-full max-w-6xl items-start gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1fr_1.05fr] lg:gap-14">
        {/* Form */}
        <div className="mx-auto w-full max-w-md lg:mx-0">
          <Suspense fallback={<div className="glass rim h-[520px] rounded-3xl" />}>
            <AuthCard configured={configured} />
          </Suspense>
          <p className="mt-5 text-center text-xs text-muted-foreground">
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

        {/* What the account includes */}
        <aside className="space-y-8">
          <div>
            <span className="eyebrow">Your account</span>
            <h2 className="font-heading mt-4 text-3xl leading-tight sm:text-4xl">
              Everything you need to <span className="text-glow">fix what costs you sales</span>
            </h2>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {AVAILABLE_SERVICES.map((s) => (
              <li key={s.title} className="glass rounded-2xl p-4">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-primary/15 text-primary">
                    <ServiceIcon name={s.icon} className="h-4 w-4" />
                  </span>
                  <span className="font-heading text-lg leading-none">{s.title}</span>
                  <CheckCircle2 className="ml-auto h-4 w-4 text-success" aria-label="Available" />
                </div>
                <p className="mt-2 text-sm text-muted-foreground">{s.body}</p>
              </li>
            ))}
          </ul>
          <div>
            <div className="flex items-center gap-3">
              <h3 className="font-heading text-xl">Coming next</h3>
              <span className="h-px flex-1 bg-border" aria-hidden />
            </div>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {COMING_SOON_SERVICES.map((s) => (
                <li
                  key={s.title}
                  className="flex items-start gap-2.5 rounded-xl border border-dashed border-border p-3"
                >
                  <ServiceIcon name={s.icon} className="mt-0.5 h-4 w-4 shrink-0 text-gold" />
                  <div>
                    <div className="text-sm font-medium">
                      {s.title}{' '}
                      <span className="ml-1 rounded-full bg-gold/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-gold">
                        Soon
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">{s.body}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}
