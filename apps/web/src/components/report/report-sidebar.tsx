'use client';

import { useEffect, useState } from 'react';
import {
  BarChart3,
  CalendarDays,
  FileText,
  FlaskConical,
  Gauge,
  Globe2,
  Footprints,
  LayoutDashboard,
  LineChart,
  ListChecks,
  Lock,
  Radar,
  Rocket,
  Search,
  ShoppingCart,
  Users,
  Wallet,
} from 'lucide-react';
import { cn } from '@storelens/ui';

export type ReportSectionId =
  | 'overview'
  | 'your-page'
  | 'journey'
  | 'issues'
  | 'cro'
  | 'analytics'
  | 'pixels'
  | 'performance'
  | 'seo'
  | 'audience'
  | 'markets'
  | 'revenue'
  | 'roadmap'
  | 'growth-plan'
  | 'tests'
  | 'measurement'
  | 'upgrade'
  | 'unlock';

const ICONS: Record<ReportSectionId, typeof LayoutDashboard> = {
  overview: LayoutDashboard,
  'your-page': FileText,
  journey: Footprints,
  upgrade: Lock,
  unlock: Lock,
  issues: ListChecks,
  cro: ShoppingCart,
  analytics: BarChart3,
  pixels: Radar,
  performance: Gauge,
  seo: Search,
  audience: Users,
  markets: Globe2,
  revenue: Wallet,
  'growth-plan': Rocket,
  roadmap: CalendarDays,
  tests: FlaskConical,
  measurement: LineChart,
};

export interface SidebarSection {
  id: ReportSectionId;
  label: string;
  badge?: number;
}

/** Highlights the section currently in view. */
function useActiveSection(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(ids[0] ?? null);
  useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter((e): e is HTMLElement => !!e);
    if (els.length === 0) return;
    const obs = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: '-80px 0px -60% 0px', threshold: 0 },
    );
    els.forEach((e) => obs.observe(e));
    return () => obs.disconnect();
  }, [ids]);
  return active;
}

/**
 * Report navigation: a sticky vertical sidebar on large screens, a sticky horizontally
 * scrolling tab strip on smaller ones (every section stays one tap away on a phone).
 */
export function ReportSidebar({
  sections,
  footer,
}: {
  sections: SidebarSection[];
  footer?: React.ReactNode;
}) {
  const active = useActiveSection(sections.map((s) => s.id));
  const link = (s: SidebarSection, vertical: boolean) => {
    const Icon = ICONS[s.id];
    const on = active === s.id;
    return (
      <a
        key={s.id}
        href={`#${s.id}`}
        aria-current={on ? 'location' : undefined}
        className={cn(
          'flex shrink-0 items-center gap-2.5 rounded-lg text-sm transition-colors',
          vertical ? 'px-3 py-2' : 'px-3 py-1.5',
          on
            ? 'bg-muted font-medium text-foreground'
            : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
        )}
      >
        <Icon className={cn('h-4 w-4', on && 'text-primary')} aria-hidden />
        <span className="truncate">{s.label}</span>
        {s.badge ? (
          <span className="ml-auto rounded-md bg-destructive/15 px-1.5 text-[11px] font-semibold tabular-nums text-destructive">
            {s.badge}
          </span>
        ) : null}
      </a>
    );
  };
  return (
    <>
      <nav
        aria-label="Report sections"
        className="sticky top-16 z-20 -mx-4 overflow-x-auto border-b border-border bg-background/85 px-4 py-2 backdrop-blur lg:hidden print:hidden"
      >
        <div className="flex gap-1">{sections.map((s) => link(s, false))}</div>
      </nav>
      <aside className="hidden lg:block print:hidden">
        <nav
          aria-label="Report sections"
          className="sticky top-20 max-h-[calc(100dvh-6rem)] space-y-0.5 overflow-y-auto overscroll-contain"
        >
          <div className="mb-2 px-3 text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            Report
          </div>
          {sections.map((s) => link(s, true))}
          {footer ? <div className="mt-6 border-t border-border pt-4">{footer}</div> : null}
        </nav>
      </aside>
    </>
  );
}
