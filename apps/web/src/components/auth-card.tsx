'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowRight, Loader2, LogOut } from 'lucide-react';
import { safeRedirectPath } from '@storelens/shared';
import { BrandMark } from './brand';
import { LoginForm, type AuthMode } from './login-form';

type Me = { email: string; role: 'user' | 'admin' | 'superadmin' } | null;

const COPY: Record<AuthMode, { title: [string, string]; lede: string }> = {
  signin: { title: ['Welcome', 'back'], lede: 'Sign in to see your audits, reports and plan.' },
  signup: {
    title: ['Create your', 'account'],
    lede: 'Start with a free trial. No card needed to sign up.',
  },
  forgot: { title: ['Reset your', 'password'], lede: 'We’ll email you a secure reset link.' },
  link: { title: ['Sign in with a', 'link'], lede: 'We’ll email you a one-time sign-in link.' },
};

/**
 * Client-side auth card so /login is a static page that opens instantly. Reads mode / next /
 * error from the URL, switches mode without a navigation, and checks the session in the
 * browser: signed-in users sent here with ?next= are forwarded; otherwise they see a notice.
 */
export function AuthCard({ configured }: { configured: boolean }) {
  const params = useSearchParams();
  const router = useRouter();
  const nextParam = params.get('next');
  const next = safeRedirectPath(nextParam, '/dashboard');
  const [mode, setMode] = useState<AuthMode>(params.get('mode') === 'signup' ? 'signup' : 'signin');
  const [me, setMe] = useState<Me | undefined>(undefined);

  // Follow header links (/login ↔ /login?mode=signup) while already on this page.
  const urlMode = params.get('mode');
  const [lastUrlMode, setLastUrlMode] = useState(urlMode);
  if (urlMode !== lastUrlMode) {
    setLastUrlMode(urlMode);
    setMode(urlMode === 'signup' ? 'signup' : 'signin');
  }

  useEffect(() => {
    let alive = true;
    fetch('/api/auth/me', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { user: null }))
      .then((d: { user: Me }) => {
        if (!alive) return;
        if (d.user && nextParam) router.replace(next);
        else setMe(d.user);
      })
      .catch(() => alive && setMe(null));
    return () => {
      alive = false;
    };
  }, [nextParam, next, router]);

  function changeMode(m: AuthMode) {
    setMode(m);
    const url = new URL(window.location.href);
    if (m === 'signup') url.searchParams.set('mode', 'signup');
    else url.searchParams.delete('mode');
    setLastUrlMode(url.searchParams.get('mode'));
    window.history.replaceState(null, '', url);
  }

  const c = COPY[mode];
  return (
    <div className="glass rim rounded-3xl p-6 sm:p-8">
      <BrandMark size={40} />
      <h1 className="font-heading mt-5 text-4xl leading-none">
        {c.title[0]} <span className="text-glow">{c.title[1]}</span>
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">{c.lede}</p>

      {me === undefined ? (
        <div className="mt-8 flex justify-center py-10 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" aria-label="Loading" />
        </div>
      ) : me ? (
        <div className="mt-6 rounded-2xl border border-primary/30 bg-primary/10 p-4 text-sm">
          <p>
            You’re already signed in as <strong>{me.email}</strong>.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Link
              href={me.role !== 'user' ? '/admin' : '/dashboard'}
              className="btn-glow inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm font-semibold"
            >
              {me.role !== 'user' ? 'Open admin' : 'Go to my dashboard'}{' '}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden />
            </Link>
            <form action="/auth/signout" method="post">
              <button
                type="submit"
                className="btn-ghost inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-sm"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden /> Sign out
              </button>
            </form>
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            To use a different account, sign out first.
          </p>
        </div>
      ) : (
        <div className="mt-6">
          <LoginForm
            next={next}
            configured={configured}
            initialError={params.get('error')}
            mode={mode}
            onModeChange={changeMode}
          />
        </div>
      )}
    </div>
  );
}
