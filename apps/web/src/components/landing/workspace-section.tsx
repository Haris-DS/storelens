import Link from 'next/link';
import { ArrowRight, CheckCircle2, FileDown, History, LayoutDashboard, Share2 } from 'lucide-react';
import { SectionHeading } from './section-heading';

const POINTS = [
  'Every audit you run, in one dashboard',
  'Plan usage and remaining audits at a glance',
  'Mark findings done as your team fixes them',
  'Share read-only links or download PDFs',
];

/**
 * "All in one workspace" (Intellio about-section pattern): a stylised dashboard preview built
 * from real UI primitives, plus what the signed-in workspace does today.
 */
export function WorkspaceSection() {
  return (
    <section className="relative overflow-hidden py-24">
      <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-14 px-4 sm:px-6 lg:grid-cols-[1.1fr_1fr]">
        <div className="relative order-2 lg:order-1">
          <div className="absolute -inset-6 -z-10 rounded-[40px] bg-primary/10 blur-3xl" />
          <div className="glass rim overflow-hidden rounded-[28px]" aria-hidden>
            <div className="flex">
              <div className="hidden w-44 shrink-0 border-r border-border/70 p-4 sm:block">
                <div className="mb-5 h-3 w-20 rounded bg-foreground/80" />
                {[LayoutDashboard, History, FileDown, Share2].map((I, i) => (
                  <div
                    key={i}
                    className={`mb-1.5 flex items-center gap-2 rounded-xl px-2.5 py-2 text-xs ${i === 0 ? 'bg-primary text-primary-foreground' : 'text-muted-foreground'}`}
                  >
                    <I className="h-3.5 w-3.5" />
                    <span className="h-2 w-16 rounded bg-current opacity-40" />
                  </div>
                ))}
              </div>
              <div className="flex-1 p-5">
                <div className="grid grid-cols-3 gap-3">
                  {[
                    ['Audits left', '18', '/ 25'],
                    ['Avg. score', '74', '/ 100'],
                    ['Open issues', '9', 'critical 2'],
                  ].map(([l, v, s]) => (
                    <div
                      key={l}
                      className="rounded-2xl border border-border/70 bg-background/50 p-3"
                    >
                      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        {l}
                      </div>
                      <div className="mt-1 text-2xl font-bold tracking-tight">
                        {v} <span className="text-xs font-normal text-muted-foreground">{s}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 rounded-2xl border border-border/70 bg-background/50 p-4">
                  <div className="flex items-end gap-2">
                    {[38, 52, 47, 61, 58, 70, 74].map((h, i) => (
                      <div
                        key={i}
                        className={`flex-1 rounded-t-md ${i === 6 ? 'bg-primary' : 'bg-primary/25'}`}
                        style={{ height: h * 1.4 }}
                      />
                    ))}
                  </div>
                  <div className="mt-2 text-[10px] text-muted-foreground">
                    Score across re-audits (illustrative)
                  </div>
                </div>
                <div className="mt-4 space-y-2">
                  {['harbor-and-pine.example', 'northwind-goods.example'].map((d, i) => (
                    <div
                      key={d}
                      className="flex items-center justify-between rounded-xl border border-border/70 px-3 py-2 text-xs"
                    >
                      <span>{d}</span>
                      <span className="rounded-full bg-primary/15 px-2 py-0.5 font-semibold text-primary">
                        {i === 0 ? '66' : '81'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
          <p className="mt-3 text-center text-xs text-muted-foreground">
            Illustrative preview of the signed-in dashboard.
          </p>
        </div>
        <div className="order-1 lg:order-2">
          <SectionHeading
            align="left"
            eyebrow="Your workspace"
            title={
              <>
                All your audits, <span className="text-glow">one calm dashboard</span>
              </>
            }
            lede="Create a free account to keep every report, track progress as fixes ship, and see exactly how many audits your plan has left."
          />
          <ul className="mt-6 space-y-3">
            {POINTS.map((p) => (
              <li key={p} className="flex items-center gap-3">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" aria-hidden />
                {p}
              </li>
            ))}
          </ul>
          <Link
            href="/login?mode=signup"
            className="btn-glow mt-8 inline-flex h-12 items-center gap-2 rounded-full px-6 text-sm font-semibold"
          >
            Create free account <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  );
}
