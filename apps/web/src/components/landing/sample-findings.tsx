import Link from 'next/link';
import { Quote } from 'lucide-react';
import { SectionHeading } from './section-heading';

export interface SampleFinding {
  id: string;
  title: string;
  severity: string;
  lens: string;
  why: string;
  fix: string;
}

const TONE: Record<string, string> = {
  Critical: 'bg-destructive/15 text-destructive',
  High: 'bg-warning/15 text-warning-foreground dark:text-warning',
  Medium: 'bg-primary/15 text-primary',
};

/**
 * Testimonial-style slider, honestly sourced: real findings from the sample (demo) report,
 * not invented customer quotes. Horizontal scroll-snap, no JS.
 */
export function SampleFindings({ items }: { items: SampleFinding[] }) {
  return (
    <section className="relative overflow-hidden py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <SectionHeading
          eyebrow="What a report tells you"
          title={
            <>
              Straight answers, <span className="text-glow">not generic tips</span>
            </>
          }
          lede="Real findings from our sample store report. Each one says what’s wrong, why it costs sales and what to change."
        />
      </div>
      <div
        className="mt-12 flex snap-x snap-mandatory gap-5 overflow-x-auto px-4 pb-6 [scrollbar-width:thin] sm:px-[max(1.5rem,calc((100vw-80rem)/2+1.5rem))]"
        tabIndex={0}
        aria-label="Sample findings"
      >
        {items.map((f) => (
          <article
            key={f.id}
            className="glass relative w-[300px] shrink-0 snap-start rounded-3xl p-6 sm:w-[360px]"
          >
            <Quote className="h-8 w-8 text-primary" aria-hidden />
            <h3 className="mt-4 text-lg font-semibold leading-snug tracking-tight">{f.title}</h3>
            <p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{f.why}</p>
            <p className="mt-3 line-clamp-3 text-sm">
              <span className="font-semibold text-primary">What to change: </span>
              {f.fix}
            </p>
            <div className="mt-5 flex items-center gap-2 border-t border-border/70 pt-4 text-xs">
              <span className={`rounded-full px-2 py-0.5 font-semibold ${TONE[f.severity] ?? ''}`}>
                {f.severity}
              </span>
              <span className="rounded-full border border-border px-2 py-0.5 text-muted-foreground">
                {f.lens}
              </span>
              <span className="ml-auto text-muted-foreground">Sample store</span>
            </div>
          </article>
        ))}
        <Link
          href="/demo"
          className="glass flex w-[220px] shrink-0 snap-start flex-col items-center justify-center rounded-3xl p-6 text-center text-sm font-semibold hover:border-primary"
        >
          See the full sample report →
        </Link>
      </div>
    </section>
  );
}
