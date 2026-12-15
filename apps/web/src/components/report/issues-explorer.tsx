'use client';

import { Wrench } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { flushSync } from 'react-dom';
import type { LensKey } from '@storelens/analytics';
import { findingBasis } from '@storelens/shared';
import { FindingCard, cn } from '@storelens/ui';
import { proofPlanFor } from '@/lib/strategy';
import { inPageTarget } from '@/lib/report-navigation';
import { issueAnchor, SEVERITY_META, type IssueItem, type Severity } from '@/lib/report-model';
import { FindingActions } from './finding-actions';

type Tab = 'all' | Severity | 'technical' | 'passed' | 'unverified';

const LENS_LABEL: Record<LensKey, string> = {
  cro: 'CRO',
  ux: 'UX',
  performance: 'Performance',
  analytics: 'Analytics',
  seo: 'SEO',
};

const SEVERITY_DOT: Record<Severity, string> = {
  critical: 'bg-destructive',
  high: 'bg-warning',
  medium: 'bg-primary',
  low: 'bg-muted-foreground',
};

/** The tab that lists an item when no lens is chosen. */
function tabOf(item: IssueItem): Tab {
  if (item.severity !== null) return item.technical ? 'technical' : 'all';
  return item.finding.status === 'pass' ? 'passed' : 'unverified';
}

/**
 * Interactive issue list: filter by severity (Critical → Low, plus passed and unverifiable
 * checks) and by lens. Each issue expands into evidence, why it matters, the fix and effort.
 * In print mode every issue is listed, grouped by severity, fully expanded.
 */
export function IssuesExplorer({
  items,
  canTrack,
  print = false,
  defaultOpenFirst = false,
  fixesHidden = false,
}: {
  items: IssueItem[];
  canTrack: boolean;
  print?: boolean;
  defaultOpenFirst?: boolean;
  /** Replace fix steps with the "get this fixed" call to action. */
  fixesHidden?: boolean;
}) {
  const [tab, setTab] = useState<Tab>('all');
  const [lens, setLens] = useState<LensKey | 'all'>('all');

  // Links elsewhere in the report ("Fix", roadmap items) can point to a card that the current
  // filters hide. Show it before the browser follows the link, which otherwise does nothing.
  useEffect(() => {
    if (print) return;
    const reveal = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
      const id = inPageTarget(link?.getAttribute('href') ?? null);
      if (!id || document.getElementById(id)) return;
      const item = items.find((i) => issueAnchor(i.finding.checkId) === id);
      if (!item) return;
      flushSync(() => {
        setLens('all');
        setTab(tabOf(item));
      });
    };
    document.addEventListener('click', reveal, true);
    return () => document.removeEventListener('click', reveal, true);
  }, [items, print]);

  const counts = useMemo(() => {
    const all = items.filter((i) => i.severity);
    const issues = all.filter((i) => !i.technical);
    return {
      all: issues.length,
      technical: all.filter((i) => i.technical).length,
      critical: issues.filter((i) => i.severity === 'critical').length,
      high: issues.filter((i) => i.severity === 'high').length,
      medium: issues.filter((i) => i.severity === 'medium').length,
      low: issues.filter((i) => i.severity === 'low').length,
      passed: items.filter((i) => i.finding.status === 'pass').length,
      unverified: items.filter((i) => i.finding.status === 'not_detectable').length,
    } satisfies Record<Tab, number>;
  }, [items]);

  const lenses = useMemo(
    () => [...new Set(items.map((i) => i.lens))].sort((a, b) => a.localeCompare(b)),
    [items],
  );

  const visible = items.filter((i) => {
    if (lens !== 'all' && i.lens !== lens) return false;
    if (print) return i.severity !== null;
    if (tab === 'technical') return i.severity !== null && i.technical;
    if (i.severity !== null && i.technical && tab !== 'passed' && tab !== 'unverified')
      return false;
    if (tab === 'all') return i.severity !== null;
    if (tab === 'passed') return i.finding.status === 'pass';
    if (tab === 'unverified') return i.finding.status === 'not_detectable';
    return i.severity === tab;
  });

  const tabs: Array<{ key: Tab; label: string }> = [
    { key: 'all', label: 'Sales opportunities' },
    { key: 'critical', label: 'Critical' },
    { key: 'high', label: 'High' },
    { key: 'medium', label: 'Medium' },
    { key: 'low', label: 'Low' },
    { key: 'technical', label: 'Technical health' },
    { key: 'passed', label: 'Passed' },
    { key: 'unverified', label: 'Not verifiable' },
  ];

  return (
    <div>
      {!print ? (
        <div className="mb-4 space-y-3">
          <div
            role="tablist"
            aria-label="Filter by severity"
            className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1"
          >
            {tabs.map((t) =>
              counts[t.key] > 0 || t.key === 'all' ? (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.key}
                  onClick={() => setTab(t.key)}
                  className={cn(
                    'inline-flex shrink-0 items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors',
                    tab === t.key
                      ? 'border-foreground/20 bg-foreground text-background'
                      : 'border-border bg-card text-muted-foreground hover:text-foreground',
                  )}
                >
                  {t.key in SEVERITY_DOT ? (
                    <span
                      aria-hidden
                      className={cn('h-1.5 w-1.5 rounded-full', SEVERITY_DOT[t.key as Severity])}
                    />
                  ) : null}
                  {t.label}
                  <span className="tabular-nums opacity-70">{counts[t.key]}</span>
                </button>
              ) : null,
            )}
          </div>
          {lenses.length > 1 ? (
            <div
              className="flex flex-wrap items-center gap-1.5 text-xs"
              aria-label="Filter by lens"
            >
              <span className="mr-1 text-muted-foreground">Lens</span>
              {(['all', ...lenses] as const).map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={lens === l}
                  onClick={() => setLens(l)}
                  className={cn(
                    'rounded-md px-2 py-1 transition-colors',
                    lens === l
                      ? 'bg-primary/15 text-primary'
                      : 'text-muted-foreground hover:bg-muted',
                  )}
                >
                  {l === 'all' ? 'All' : LENS_LABEL[l]}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          Nothing in this view.
        </p>
      ) : (
        <ul className="space-y-3">
          {visible.map((i, idx) => (
            <li
              key={i.finding.id}
              className="animate-fade-up"
              style={{ animationDelay: `${Math.min(idx, 8) * 30}ms` }}
            >
              {i.severity ? (
                <div className="mb-1.5 flex items-center gap-2 text-xs text-muted-foreground">
                  <span
                    aria-hidden
                    className={cn('h-1.5 w-1.5 rounded-full', SEVERITY_DOT[i.severity])}
                  />
                  <span className="font-medium text-foreground">
                    {SEVERITY_META[i.severity].label}
                  </span>
                  <span>·</span>
                  <span>{LENS_LABEL[i.lens]}</span>
                  {i.quickWin ? (
                    <>
                      <span>·</span>
                      <span className="text-primary">Quick win</span>
                    </>
                  ) : null}
                  <span>·</span>
                  {findingBasis(i.finding.confidence) === 'observed' ? (
                    <span title="Seen directly on your store when we captured it.">Observed</span>
                  ) : (
                    <span title="Inferred from indirect signals (for example, no app script found). Please verify on your store.">
                      Likely — please verify
                    </span>
                  )}
                </div>
              ) : null}
              <FindingCard
                id={issueAnchor(i.finding.checkId)}
                finding={i.finding}
                print={print}
                defaultOpen={defaultOpenFirst && idx === 0}
                salesCase={i.technical ? undefined : { proveIt: proofPlanFor(i.finding.category) }}
                fixCta={
                  fixesHidden ? (
                    print ? (
                      <span className="text-xs text-muted-foreground">
                        Want it fixed? Contact the StoreLens CRO team.
                      </span>
                    ) : (
                      <a
                        href="#get-help"
                        className="btn-glow inline-flex h-9 items-center gap-1.5 rounded-full px-4 text-xs font-semibold"
                      >
                        <Wrench className="h-3.5 w-3.5" aria-hidden /> Get this fixed for you
                      </a>
                    )
                  ) : undefined
                }
                actions={
                  canTrack && !print ? (
                    <FindingActions findingId={i.finding.id} state={i.finding.progress} />
                  ) : undefined
                }
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
