'use client';

import * as Sentry from '@sentry/nextjs';
import Link from 'next/link';
import { useEffect } from 'react';
import { Button, Container } from '@storelens/ui';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);
  return (
    <Container className="py-24 text-center">
      <p className="text-xs font-semibold uppercase tracking-widest text-destructive">
        Something went wrong
      </p>
      <h1 className="mt-2 text-2xl font-semibold tracking-tight">We hit an unexpected error</h1>
      <p className="mt-3 text-muted-foreground">
        Our team has been notified. You can try again or go back to the homepage.
      </p>
      {error.digest ? (
        <p className="mt-2 font-mono text-xs text-muted-foreground">Reference: {error.digest}</p>
      ) : null}
      <div className="mt-6 flex justify-center gap-2">
        <Button onClick={reset}>Try again</Button>
        <Link
          href="/"
          className="inline-flex h-11 items-center rounded-lg border border-border px-5 text-sm font-medium hover:bg-muted"
        >
          Home
        </Link>
      </div>
    </Container>
  );
}
