'use client';

import {
  AlertTriangle,
  ArrowRight,
  Check,
  Circle,
  Loader2,
  Lock,
  Mail,
  Minus,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AuditStatusView, StepStatus } from '@storelens/shared';
import { Badge, cn } from '@storelens/ui';

const POLL_MS = 2_000;
/** A delayed audit can wait a long time for a worker: poll gently (ADR-016). */
const DELAYED_POLL_MS = 30_000;
const ACTIVE = new Set(['queued', 'crawling', 'analyzing', 'scoring']);

/** What each real pipeline step does, in plain words (shown while it runs). */
const STEP_DETAIL: Record<string, string> = {
  validate_url: 'Normalizing the address and confirming it is a public website.',
  detect_platform: 'Reading the storefront to identify the platform, theme and installed apps.',
  discover_pages: 'Finding a collection, a representative product and the cart.',
  capture:
    'A real browser loads each page on a 390px phone and a desktop screen, recording layout and network.',
  performance: 'Fetching Core Web Vitals from Google PageSpeed Insights.',
  run_checks: 'Running conversion, trust, UX and order-value checks against what was captured.',
  llm_checks: 'Reviewing above-the-fold messaging and product copy.',
  score: 'Weighting every result by impact, confidence and effort.',
  fix_guides: 'Writing step-by-step fixes for your platform.',
  persist: 'Saving the evidence and assembling your report.',
};

function StepIcon({ status }: { status: StepStatus }) {
  switch (status) {
    case 'done':
      return <Check className="h-3.5 w-3.5 text-success" aria-label="done" />;
    case 'running':
      return <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-label="running" />;
    case 'failed':
      return <X className="h-3.5 w-3.5 text-destructive" aria-label="failed" />;
    case 'skipped':
      return <Minus className="h-3.5 w-3.5 text-muted-foreground" aria-label="skipped" />;
    default:
      return (
        <Circle
          className="h-2 w-2 fill-muted-foreground/30 text-transparent"
          aria-label="pending"
        />
      );
  }
}

interface LogLine {
  at: number;
  text: string;
  tone: 'info' | 'good' | 'bad';
}

/** New activity-log lines for steps whose state or message changed since last seen. */
function diffSteps(
  steps: AuditStatusView['steps'],
  seen: Map<string, string>,
  at: number,
): LogLine[] {
  const lines: LogLine[] = [];
  for (const s of steps) {
    const sig = `${s.status}|${s.message ?? ''}`;
    if (seen.get(s.key) === sig || s.status === 'pending') continue;
    seen.set(s.key, sig);
    const text =
      s.status === 'running'
        ? `${s.label}…`
        : s.status === 'done'
          ? `${s.label}${s.message ? ` — ${s.message}` : ''}`
          : s.status === 'skipped'
            ? `Skipped: ${s.label}${s.message ? ` (${s.message})` : ''}`
            : `Failed: ${s.label}${s.message ? ` — ${s.message}` : ''}`;
    lines.push({
      at,
      text,
      tone: s.status === 'failed' ? 'bad' : s.status === 'done' ? 'good' : 'info',
    });
  }
  return lines;
}

/**
 * Live audit (ADR-004): polls the real pipeline every 2s, narrates each step as it runs, keeps
 * an activity log of what actually happened, and opens the report when done. Nothing here is
 * simulated — every line comes from the worker's step updates.
 */
export function AuditProgress({ initial }: { initial: AuditStatusView }) {
  const router = useRouter();
  const [status, setStatus] = useState(initial);
  const [pollError, setPollError] = useState(false);
  // Signature of each step's last logged state; a stable mutable object (only touched in the
  // initializer below and in the polling callback, never during render).
  const [seen] = useState(() => new Map<string, string>());
  const [log, setLog] = useState<LogLine[]>(() =>
    diffSteps(initial.steps, seen, new Date(initial.createdAt).getTime()),
  );
  const [elapsed, setElapsed] = useState(0);
  const startedAt = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = ACTIVE.has(status.status);
  // Still in line longer than usual (or its worker restarted): it keeps its place, nothing failed.
  const delayed = running && status.delayed === true;

  // Poll the status endpoint until the audit finishes.
  useEffect(() => {
    if (!ACTIVE.has(status.status)) return;
    let cancelled = false;
    let wait = delayed ? DELAYED_POLL_MS : POLL_MS;
    const tick = async () => {
      try {
        const res = await fetch(`/api/audits/${status.id}`, { cache: 'no-store' });
        if (res.ok) {
          const next = (await res.json()) as AuditStatusView;
          if (!cancelled) {
            const lines = diffSteps(next.steps, seen, Date.now());
            if (lines.length) setLog((l) => [...l, ...lines].slice(-40));
            setStatus(next);
            setPollError(false);
            wait = next.delayed ? DELAYED_POLL_MS : POLL_MS;
            if (next.status === 'done') router.replace(`/audits/${next.id}/report`);
          }
        } else if (!cancelled) setPollError(true);
      } catch {
        if (!cancelled) setPollError(true);
      }
      if (!cancelled) timer.current = setTimeout(tick, wait);
    };
    timer.current = setTimeout(tick, wait);
    return () => {
      cancelled = true;
      if (timer.current) clearTimeout(timer.current);
    };
  }, [status.id, status.status, delayed, router, seen]);

  // Elapsed timer while running.
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      startedAt.current ??= Date.now() - 1000;
      setElapsed(Math.round((Date.now() - startedAt.current) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [running]);

  const current =
    status.steps.find((s) => s.status === 'running') ??
    status.steps.find((s) => s.status === 'pending');
  const doneCount = status.steps.filter(
    (s) => s.status === 'done' || s.status === 'skipped',
  ).length;
  const failed = status.status === 'failed';

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            {running ? (
              <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-primary" aria-hidden />
            ) : null}
            {failed ? 'Audit stopped' : status.status === 'done' ? 'Audit complete' : 'Live audit'}
          </p>
          <h1 className="mt-1 break-all text-2xl font-semibold tracking-tight sm:text-3xl">
            {status.store.domain}
          </h1>
          {status.entryUrl ? (
            <p className="mt-1 break-all text-sm text-muted-foreground">
              Auditing your page first:{' '}
              <span className="font-medium text-foreground">
                {(() => {
                  try {
                    return decodeURI(new URL(status.entryUrl).pathname);
                  } catch {
                    return status.entryUrl;
                  }
                })()}
              </span>
              , then the whole store
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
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
        <div className="text-right text-sm text-muted-foreground">
          <div className="text-3xl font-semibold tabular-nums text-foreground">
            {status.progress}%
          </div>
          {running ? <div className="tabular-nums">{elapsed}s elapsed · usually ~2 min</div> : null}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        {/* Scanner */}
        <div className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-elevated">
          <div className="flex items-center gap-3 border-b border-border bg-surface-2 px-4 py-2.5">
            <div className="flex gap-1.5" aria-hidden>
              <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" />
              <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" />
              <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" />
            </div>
            <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground">
              <Lock className="h-3 w-3 shrink-0" aria-hidden />
              <span className="truncate" title={status.entryUrl ?? status.store.url}>
                {status.entryUrl ?? status.store.url}
              </span>
            </div>
          </div>
          <div className="relative p-5">
            <div
              role="progressbar"
              aria-label="Audit progress"
              aria-valuenow={status.progress}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-1.5 overflow-hidden rounded-full bg-muted"
            >
              <div
                className={cn(
                  'h-full rounded-full transition-[width] duration-700',
                  failed ? 'bg-destructive' : 'bg-primary',
                )}
                style={{ width: `${status.progress}%` }}
              />
            </div>

            <div className="relative mt-5 overflow-hidden rounded-xl border border-dashed border-border bg-surface-2 p-5">
              {running ? (
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 h-12 animate-scan bg-gradient-to-b from-transparent via-primary/15 to-transparent"
                  aria-hidden
                />
              ) : null}
              <div className="relative">
                <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                  {delayed
                    ? 'In line'
                    : running
                      ? `Step ${Math.min(doneCount + 1, status.steps.length)} of ${status.steps.length}`
                      : failed
                        ? 'Stopped'
                        : 'Finished'}
                </div>
                <div className="mt-1.5 text-lg font-semibold" aria-live="polite">
                  {failed
                    ? 'We could not finish this audit'
                    : delayed
                      ? 'Still in line'
                      : running
                        ? (current?.label ?? 'Starting…')
                        : 'Your report is ready'}
                </div>
                <p className="mt-1 text-sm text-muted-foreground">
                  {failed
                    ? (status.errorMessage ?? 'Something went wrong on our side.')
                    : delayed
                      ? 'Our audit service is busier than usual or restarting, so this is taking longer. Your audit keeps its place and starts automatically — you can leave this page and come back with the same link.'
                      : running
                        ? (current?.message ??
                          (current ? STEP_DETAIL[current.key] : 'Waiting for a free audit worker…'))
                        : 'Opening the report…'}
                </p>
              </div>
            </div>

            <div className="mt-5">
              <div className="mb-2 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
                Activity
              </div>
              <ol
                className="max-h-56 space-y-1.5 overflow-y-auto font-mono text-[12px] leading-relaxed"
                aria-live="polite"
              >
                {log.length === 0 ? (
                  <li className="text-muted-foreground">Waiting for the first step…</li>
                ) : (
                  log.map((l, i) => (
                    <li key={i} className="animate-fade-up flex gap-2">
                      <span className="shrink-0 tabular-nums text-muted-foreground/70">
                        {new Date(l.at).toLocaleTimeString('en-US', { hour12: false })}
                      </span>
                      <span
                        className={cn(
                          '[overflow-wrap:anywhere]',
                          l.tone === 'good' && 'text-foreground',
                          l.tone === 'bad' && 'text-destructive',
                          l.tone === 'info' && 'text-muted-foreground',
                        )}
                      >
                        {l.text}
                      </span>
                    </li>
                  ))
                )}
              </ol>
            </div>
          </div>
        </div>

        {/* Pipeline */}
        <div className="min-w-0 rounded-2xl border border-border bg-card p-5 shadow-elevated">
          <div className="mb-3 text-sm font-semibold">Audit pipeline</div>
          <ol className="space-y-1">
            {status.steps.map((step) => (
              <li
                key={step.key}
                className={cn(
                  'flex items-start gap-3 rounded-lg px-2 py-2 text-sm transition-colors',
                  step.status === 'running' && 'bg-primary/10',
                )}
              >
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
                  <StepIcon status={step.status} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className={cn(step.status === 'pending' && 'text-muted-foreground')}>
                    {step.label}
                  </div>
                  {step.status === 'running' ? (
                    <div className="mt-0.5 text-xs text-muted-foreground">
                      {STEP_DETAIL[step.key]}
                    </div>
                  ) : step.message ? (
                    <div className="mt-0.5 truncate text-xs text-muted-foreground">
                      {step.message}
                    </div>
                  ) : null}
                </div>
              </li>
            ))}
          </ol>
          {pollError ? (
            <p className="mt-3 text-xs text-warning-foreground">
              Connection hiccup — still trying.
            </p>
          ) : null}
        </div>
      </div>

      {failed ? (
        <div className="mt-4 flex gap-3 rounded-2xl border border-destructive/40 bg-destructive/5 p-5">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-destructive" aria-hidden />
          <div>
            <p className="font-medium">We could not finish this audit</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {status.errorMessage ?? 'Something went wrong on our side.'}
            </p>
            <button
              type="button"
              onClick={() => router.push('/')}
              className="mt-3 inline-flex h-9 items-center rounded-lg border border-border px-3 text-sm hover:bg-muted"
            >
              Try another URL
            </button>
          </div>
        </div>
      ) : null}

      {status.status === 'done' ? (
        <button
          type="button"
          onClick={() => router.push(`/audits/${status.id}/report`)}
          className="mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground"
        >
          Open the report <ArrowRight className="h-4 w-4" aria-hidden />
        </button>
      ) : null}

      {running ? <NotifyForm auditId={status.id} /> : null}

      <p className="mt-6 text-center text-xs text-muted-foreground">
        You can leave this page — the link stays valid.{' '}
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
      <p className="mt-4 text-sm text-success-foreground dark:text-success">
        We’ll email you when the report is ready.
      </p>
    );
  return (
    <form onSubmit={submit} className="mt-4 flex max-w-xl flex-col gap-2 sm:flex-row">
      <label htmlFor="notify-email" className="sr-only">
        Email me when it’s ready
      </label>
      <div className="flex flex-1 items-center gap-2 rounded-xl border border-border bg-card px-3">
        <Mail className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          id="notify-email"
          type="email"
          required
          placeholder="Email me when it’s ready (optional)"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="h-10 w-full bg-transparent text-sm outline-none"
        />
      </div>
      <button
        type="submit"
        disabled={state === 'saving' || !email}
        className="h-10 rounded-xl border border-border px-4 text-sm hover:bg-muted disabled:opacity-60"
      >
        Notify me
      </button>
      {state === 'error' ? (
        <p className="text-sm text-destructive">Could not save that email.</p>
      ) : null}
    </form>
  );
}
