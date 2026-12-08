import Link from 'next/link';
import { ArrowRight, CheckCircle2 } from 'lucide-react';
import { ServiceIcon } from '@/components/service-icon';
import { AVAILABLE_SERVICES, COMING_SOON_SERVICES } from '@/lib/services';
import { SectionHeading } from './section-heading';

/** What the platform does today vs what is being built next — clearly separated. */
export function RoadmapSection() {
  return (
    <section id="services" className="relative scroll-mt-16 py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <SectionHeading
          eyebrow="Services"
          title={
            <>
              Live today. <span className="text-glow">Growing every month.</span>
            </>
          }
          lede="Everything marked live works now. The roadmap is what we are building next — no feature is advertised before it ships."
        />
        <div className="mt-14 grid grid-cols-1 gap-6 lg:grid-cols-[1.15fr_1fr]">
          <div className="glass rim rounded-3xl p-6 sm:p-8">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 animate-pulse-dot rounded-full bg-success" aria-hidden />
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-success">
                Live now
              </span>
            </div>
            <ul className="mt-6 space-y-5">
              {AVAILABLE_SERVICES.map((s) => (
                <li key={s.title} className="flex gap-4">
                  <span className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                    <ServiceIcon name={s.icon} className="h-5 w-5" />
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-heading text-xl leading-none">{s.title}</h3>
                      <CheckCircle2 className="h-4 w-4 text-success" aria-label="Available" />
                    </div>
                    <p className="mt-1.5 text-sm text-muted-foreground">{s.body}</p>
                  </div>
                </li>
              ))}
            </ul>
            <Link
              href="/login?mode=signup"
              className="btn-glow mt-8 inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-semibold"
            >
              Create a free account <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
          </div>
          <div className="rounded-3xl border border-dashed border-border p-6 sm:p-8">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-gold" aria-hidden />
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-gold">
                On the roadmap
              </span>
            </div>
            <ol className="relative mt-6 space-y-5 border-l border-border pl-6">
              {COMING_SOON_SERVICES.map((s) => (
                <li key={s.title} className="relative">
                  <span
                    className="absolute -left-[33px] top-1 inline-flex h-4 w-4 items-center justify-center rounded-full border border-gold/60 bg-background"
                    aria-hidden
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-gold" />
                  </span>
                  <div className="flex items-center gap-2">
                    <ServiceIcon name={s.icon} className="h-4 w-4 text-gold" />
                    <h3 className="font-heading text-lg leading-none">{s.title}</h3>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </section>
  );
}
