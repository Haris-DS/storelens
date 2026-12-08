'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { cn } from '@storelens/ui';

export interface TeaserIssue {
  id: string;
  title: string;
  severity: 'Critical' | 'High' | 'Medium';
  lens: string;
  why: string;
  observation: string | null;
  fix: string;
  impact: number;
  effort: number;
}

const TABS = ['Critical', 'High', 'Medium'] as const;

/**
 * Landing-page demo explorer: real issue cards from the sample audit, filterable by severity
 * and expandable to the why / evidence / fix — a taste of the full live demo.
 */
export function DemoTeaser({ issues }: { issues: TeaserIssue[] }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Critical');
  const [open, setOpen] = useState<string | null>(null);
  const shown = issues.filter((i) => i.severity === tab).slice(0, 4);
  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-elevated">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-3 py-3 sm:px-4">
        <div role="tablist" aria-label="Severity" className="flex gap-1">
          {TABS.map((t) => (
            <button
              key={t}
              type="button"
              role="tab"
              aria-selected={tab === t}
              onClick={() => {
                setTab(t);
                setOpen(null);
              }}
              className={cn(
                'rounded-lg px-2.5 py-1.5 text-sm transition-colors sm:px-3',
                tab === t
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:bg-muted',
              )}
            >
              {t}
              <span className="ml-1.5 tabular-nums opacity-70">
                {issues.filter((i) => i.severity === t).length}
              </span>
            </button>
          ))}
        </div>
        <span className="text-xs text-muted-foreground">Sample store · illustrative</span>
      </div>
      <ul className="divide-y divide-border">
        {shown.map((i) => {
          const isOpen = open === i.id;
          return (
            <li key={i.id}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setOpen(isOpen ? null : i.id)}
                className="flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-muted/50"
              >
                <span
                  className={cn(
                    'mt-1.5 h-2 w-2 shrink-0 rounded-full',
                    i.severity === 'Critical'
                      ? 'bg-destructive'
                      : i.severity === 'High'
                        ? 'bg-warning'
                        : 'bg-primary',
                  )}
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{i.title}</span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    {i.lens} · impact {i.impact}/5 · effort {i.effort}/5
                  </span>
                </span>
                <ChevronDown
                  className={cn(
                    'mt-1 h-4 w-4 shrink-0 text-muted-foreground transition-transform',
                    isOpen && 'rotate-180',
                  )}
                  aria-hidden
                />
              </button>
              {isOpen ? (
                <div className="animate-fade-up space-y-2 px-4 pb-4 pl-9 text-sm">
                  {i.observation ? (
                    <p>
                      <span className="font-medium">Observed: </span>
                      <span className="text-muted-foreground">{i.observation}</span>
                    </p>
                  ) : null}
                  <p>
                    <span className="font-medium">Why it matters: </span>
                    <span className="text-muted-foreground">{i.why}</span>
                  </p>
                  <p>
                    <span className="font-medium">What to change: </span>
                    <span className="text-muted-foreground">{i.fix}</span>
                  </p>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <div className="border-t border-border bg-surface-2 px-4 py-3">
        <Link
          href="/demo"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
        >
          Open the full interactive demo <ArrowRight className="h-4 w-4" aria-hidden />
        </Link>
      </div>
    </div>
  );
}
