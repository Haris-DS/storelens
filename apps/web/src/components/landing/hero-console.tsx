'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Check, Loader2, Lock } from 'lucide-react';
import { ScoreBar, ScoreDial, cn } from '@storelens/ui';

/**
 * Hero visual: an audit running on the (fictional) demo store, then revealing its scores.
 * The numbers are the demo store's, passed in from the server, and the panel is labelled
 * "Sample store". Loops; with reduced motion it shows the finished state.
 */

const STAGES = [
  'Connecting to the store',
  'Scanning page structure',
  'Capturing mobile and desktop',
  'Measuring Core Web Vitals',
  'Checking trust signals',
  'Detecting friction points',
  'Prioritizing recommendations',
];

export interface HeroConsoleData {
  domain: string;
  overall: number | null;
  lenses: Array<{ short: string; score: number | null }>;
  issues: Array<{ title: string; severity: 'Critical' | 'High' }>;
}

const REDUCED = '(prefers-reduced-motion: reduce)';

/** Reduced-motion preference as an external store (no setState-in-effect, SSR-safe). */
function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const m = window.matchMedia(REDUCED);
      m.addEventListener('change', cb);
      return () => m.removeEventListener('change', cb);
    },
    () => window.matchMedia(REDUCED).matches,
    () => false,
  );
}

export function HeroConsole({ data }: { data: HeroConsoleData }) {
  const reduced = useReducedMotion();
  const [stepState, setStep] = useState(0);
  const [cycle, setCycle] = useState(0);
  // With reduced motion the console simply shows the finished audit.
  const step = reduced ? STAGES.length : stepState;
  const done = step >= STAGES.length;

  useEffect(() => {
    if (reduced) return;
    const delay = done ? 6500 : 650;
    const t = window.setTimeout(() => {
      if (done) {
        setStep(0);
        setCycle((c) => c + 1);
      } else setStep((s) => s + 1);
    }, delay);
    return () => window.clearTimeout(t);
  }, [step, done, reduced]);

  const pct = Math.round((Math.min(step, STAGES.length) / STAGES.length) * 100);

  return (
    <div className="relative">
      <div
        className="pointer-events-none absolute -inset-10 -z-10 rounded-[40px] blur-3xl"
        style={{ background: 'radial-gradient(50% 50% at 60% 40%, var(--glow), transparent)' }}
        aria-hidden
      />
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-elevated">
        {/* browser chrome */}
        <div className="flex items-center gap-3 border-b border-border bg-surface-2 px-4 py-2.5">
          <div className="flex gap-1.5" aria-hidden>
            <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" />
            <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" />
            <span className="h-2.5 w-2.5 rounded-full bg-muted-foreground/30" />
          </div>
          <div className="flex min-w-0 flex-1 items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1 text-xs text-muted-foreground">
            <Lock className="h-3 w-3 shrink-0" aria-hidden />
            <span className="truncate">{data.domain}</span>
          </div>
          <span className="hidden rounded-md bg-warning/15 px-2 py-0.5 text-[10px] font-medium text-warning-foreground sm:inline dark:text-warning">
            Sample store
          </span>
        </div>

        <div className="grid min-h-[340px] gap-0 sm:grid-cols-[1fr_1.1fr]">
          {/* stages */}
          <div className="relative border-b border-border p-4 sm:border-b-0 sm:border-r">
            <div className="mb-3 flex items-center justify-between text-xs">
              <span className="font-medium">{done ? 'Audit complete' : 'Auditing…'}</span>
              <span className="tabular-nums text-muted-foreground">{pct}%</span>
            </div>
            <div className="mb-4 h-1 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-[width] duration-500"
                style={{ width: `${pct}%` }}
              />
            </div>
            <ol className="space-y-2.5" aria-live="polite">
              {STAGES.map((s, i) => {
                const state = i < step ? 'done' : i === step ? 'run' : 'todo';
                return (
                  <li
                    key={`${cycle}-${s}`}
                    className={cn(
                      'flex items-center gap-2.5 text-[13px]',
                      state === 'todo' && 'text-muted-foreground/60',
                    )}
                  >
                    <span className="flex h-4 w-4 items-center justify-center">
                      {state === 'done' ? (
                        <Check className="h-3.5 w-3.5 text-success" aria-hidden />
                      ) : state === 'run' ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-primary" aria-hidden />
                      ) : (
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-muted-foreground/40"
                          aria-hidden
                        />
                      )}
                    </span>
                    {s}
                  </li>
                );
              })}
            </ol>
          </div>

          {/* results */}
          <div className="relative p-4">
            {!done ? (
              <div
                className="relative h-full min-h-[220px] overflow-hidden rounded-xl border border-dashed border-border"
                aria-hidden
              >
                <div className="absolute inset-x-0 top-0 h-10 animate-scan bg-gradient-to-b from-transparent via-primary/20 to-transparent" />
                <div className="space-y-2 p-4">
                  {[70, 45, 90, 60, 80, 35].map((w, i) => (
                    <div key={i} className="h-2.5 rounded bg-muted" style={{ width: `${w}%` }} />
                  ))}
                  <div className="mt-4 grid grid-cols-3 gap-2">
                    {[0, 1, 2].map((i) => (
                      <div key={i} className="aspect-square rounded-lg bg-muted" />
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div key={cycle} className="animate-fade-up space-y-4">
                <div className="flex items-center gap-4">
                  <ScoreDial
                    score={data.overall}
                    size={104}
                    stroke={9}
                    label="Sample overall score"
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    {data.lenses.map((l) => (
                      <div key={l.short} className="flex items-center gap-2 text-[11px]">
                        <span className="w-[72px] shrink-0 text-muted-foreground">{l.short}</span>
                        <ScoreBar score={l.score} />
                        <span className="w-6 text-right tabular-nums">{l.score ?? '—'}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <ul className="space-y-2">
                  {data.issues.map((i) => (
                    <li
                      key={i.title}
                      className="flex items-start gap-2 rounded-lg border border-border bg-surface-2 p-2.5 text-[12.5px]"
                    >
                      <span
                        className={cn(
                          'mt-0.5 shrink-0 rounded px-1.5 py-px text-[10px] font-semibold',
                          i.severity === 'Critical'
                            ? 'bg-destructive/15 text-destructive'
                            : 'bg-warning/20 text-warning-foreground dark:text-warning',
                        )}
                      >
                        {i.severity}
                      </span>
                      <span className="leading-snug">{i.title}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
