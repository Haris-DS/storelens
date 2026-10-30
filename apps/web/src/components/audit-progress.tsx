'use client';

import { AlertTriangle, Check, Circle, Loader2, Minus, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AuditStatusView, StepStatus } from '@storelens/shared';
import { Badge, Button, Card, CardContent, Input, Progress } from '@storelens/ui';

const POLL_MS = 2_000;
const ACTIVE = new Set(['queued', 'crawling', 'analyzing', 'scoring']);

function StepIcon({ status }: { status: StepStatus }) {
  switch (status) {
    case 'done':
      return <Check className="h-4 w-4 text-success" aria-label="done" />;
    case 'running':
      return <Loader2 className="h-4 w-4 animate-spin text-primary" aria-label="running" />;
    case 'failed':
      return <X className="h-4 w-4 text-destructive" aria-label="failed" />;
    case 'skipped':
      return <Minus className="h-4 w-4 text-muted-foreground" aria-label="skipped" />;
    default:
      return <Circle className="h-4 w-4 text-muted-foreground/50" aria-label="pending" />;
  }
}

/** Live progress (ADR-004): polls the status endpoint every 2s and redirects when done. */
export function AuditProgress({ initial }: { initial: AuditStatusView }) {
  const router = useRouter();
  const [status, setStatus] = useState(initial);
  const [pollError, setPollError] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!ACTIVE.has(status.status)) return;
    let cancelled = false;
    const tick = async () => {
      try {
        const res = await fetch(`/api/audits/${status.id}`, { cache: 'no-store' });
        if (res.ok) {
          const next = (await res.json()) as AuditStatusView;
          if (!cancelled) {
            setStatus(next);
            setPollError(false);
            if (next.status === 'done') router.replace(`/audits/${next.id}/report`);
          }
        } else if (!cancelled) setPollError(true);
      } catch {
        if (!cancelled) setPollError(true);
      }
      if (!cancelled) timer.current = setTimeout(tick, POLL_MS);
    };
    timer.current = setTimeout(tick, POLL_MS);
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [status.id, status.status, router]);

  const running = ACTIVE.has(status.status);

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-primary">
          {status.status === 'failed'
            ? 'Audit stopped'
            : status.status === 'done'
              ? 'Audit complete'
              : 'Auditing'}
        </p>
        <h1 className="mt-1 break-all text-2xl font-semibold tracking-tight sm:text-3xl">
          {status.store.domain}
        </h1>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          {status.store.platform !== 'unknown' ? (
            <Badge tone={status.store.platform === 'shopify' ? 'info' : 'neutral'}>
              {status.store.platform === 'shopify'
                ? 'Shopify'
                : `${status.store.platform} · limited audit`}
            </Badge>
          ) : null}
          {status.store.themeName ? (
            <Badge tone="neutral">Theme: {status.store.themeName}</Badge>
          ) : null}
        </div>
      </div>

      <Card>
        <CardContent className="p-5">
          <div className="mb-4 flex items-center justify-between text-sm">
            <span className="font-medium">
              {running ? 'In progress' : status.status === 'done' ? 'Done' : 'Stopped'}
            </span>
            <span className="tabular-nums text-muted-foreground">{status.progress}%</span>
          </div>
          <Progress
            value={status.progress}
            tone={status.status === 'failed' ? 'bad' : status.status === 'done' ? 'good' : 'info'}
          />
          <ol className="mt-5 space-y-2.5">
            {status.steps.map((step) => (
              <li key={step.key} className="flex items-start gap-3 text-sm">
                <span className="mt-0.5 shrink-0">
                  <StepIcon status={step.status} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className={step.status === 'pending' ? 'text-muted-foreground' : ''}>
                    {step.label}
                  </div>
                  {step.message ? (
                    <div className="truncate text-xs text-muted-foreground">{step.message}</div>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
          {pollError ? (
            <p className="mt-4 text-xs text-warning-foreground">
              Connection hiccup — still trying.
            </p>
          ) : null}
        </CardContent>
      </Card>

      {status.status === 'failed' ? (
        <Card className="mt-4 border-destructive/40">
          <CardContent className="flex gap-3 p-5">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <div>
              <p className="font-medium">We could not finish this audit</p>
              <p className="mt-1 text-sm text-muted-foreground">
                {status.errorMessage ?? 'Something went wrong on our side.'}
              </p>
              <div className="mt-3 flex gap-2">
                <Button onClick={() => router.push('/')} variant="outline" size="sm">
                  Try another URL
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {status.status === 'done' ? (
        <div className="mt-4">
          <Button onClick={() => router.push(`/audits/${status.id}/report`)}>
            Open the report
          </Button>
        </div>
      ) : null}

      {running ? <NotifyForm auditId={status.id} /> : null}

      <p className="mt-6 text-center text-xs text-muted-foreground">
        Takes about 2 minutes. You can leave this page — the link stays valid.{' '}
        <Link href="/bot" className="underline underline-offset-2">
          What we crawl
        </Link>
      </p>
    </div>
  );
}

function NotifyForm({ auditId }: { auditId: string }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  async function submit(e: FormEvent) {
    e.preventDefault();
    setState('saving');
    const res = await fetch(`/api/audits/${auditId}/notify`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    setState(res.ok ? 'saved' : 'error');
  }
  if (state === 'saved')
    return (
      <p className="mt-4 text-sm text-success-foreground">
        We’ll email you when the report is ready.
      </p>
    );
  return (
    <form onSubmit={submit} className="mt-4 flex flex-col gap-2 sm:flex-row">
      <label htmlFor="notify-email" className="sr-only">
        Email me when it’s ready
      </label>
      <Input
        id="notify-email"
        type="email"
        required
        placeholder="Email me when it’s ready (optional)"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Button type="submit" variant="outline" disabled={state === 'saving' || !email}>
        Notify me
      </Button>
      {state === 'error' ? (
        <p className="text-sm text-destructive">Could not save that email.</p>
      ) : null}
    </form>
  );
}
