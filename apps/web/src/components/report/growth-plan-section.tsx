import { ArrowRight, CalendarClock, CheckCircle2, Rocket, Timer, Zap } from 'lucide-react';
import type { DeveloperProfile } from '@/lib/developer';
import { hoursLabel, type GrowthPlan, type PlanPhase } from '@/lib/growth-plan';
import { issueAnchor } from '@/lib/report-model';
import { DashboardSection, Panel } from './dashboard-sections';

const PHASE_ICON: Record<PlanPhase['key'], typeof Zap> = {
  'quick-wins': Zap,
  conversion: Rocket,
  growth: CalendarClock,
};

/**
 * "Your growth plan": the audit's fixes in three phases with rough hours and how each is
 * measured, ending in a call to hire the developer. Estimates, not a quote; no promised uplift.
 */
export function GrowthPlanSection({
  plan,
  developer,
  print = false,
}: {
  plan: GrowthPlan;
  developer: DeveloperProfile;
  print?: boolean;
}) {
  if (plan.phases.length === 0) return null;
  const who = developer.name ?? 'our Shopify CRO developer';
  const hireHref = developer.bookingUrl ?? '#get-help';

  return (
    <DashboardSection
      id="growth-plan"
      icon={<Rocket className="h-4 w-4" aria-hidden />}
      eyebrow="Your growth plan"
      title={`${plan.itemCount} fixes in ${plan.phases.length} phases · about ${hoursLabel(plan.hours)} of work`}
      subtitle="The issues from this audit, ordered so the fastest, highest-impact fixes come first. Hours are planning estimates from each fix's effort, not a quote, and every phase is measured in your own store data — we don't promise a specific sales increase."
    >
      <div className="grid gap-4 lg:grid-cols-3">
        {plan.phases.map((phase, i) => {
          const Icon = PHASE_ICON[phase.key];
          return (
            <Panel key={phase.key} className="flex flex-col p-5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 text-sm font-semibold">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary/15 text-primary">
                    <Icon className="h-3.5 w-3.5" aria-hidden />
                  </span>
                  Phase {i + 1} · {phase.title}
                </span>
                <span className="text-xs text-muted-foreground">{phase.timeframe}</span>
              </div>
              <p className="mt-2 text-sm text-muted-foreground">{phase.goal}</p>
              <ul className="mt-3 flex-1 space-y-2">
                {phase.items.map((item) => (
                  <li key={item.title} className="flex gap-2 text-sm">
                    <CheckCircle2
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary"
                      aria-hidden
                    />
                    <span className="min-w-0">
                      {item.checkId && !print ? (
                        <a href={`#${issueAnchor(item.checkId)}`} className="hover:underline">
                          {item.title}
                        </a>
                      ) : (
                        item.title
                      )}
                      <span className="block text-xs text-muted-foreground">
                        {item.note} · {hoursLabel(item.hours)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 space-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
                <p className="flex items-center gap-1.5">
                  <Timer className="h-3.5 w-3.5" aria-hidden /> About {hoursLabel(phase.hours)}
                </p>
                <p>
                  <span className="font-medium text-foreground">Measure: </span>
                  {phase.measure}
                </p>
              </div>
            </Panel>
          );
        })}
      </div>

      {!print ? (
        <Panel className="mt-4 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            {developer.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element -- external, admin-configured
              <img
                src={developer.photoUrl}
                alt={developer.name ?? 'Developer'}
                width={48}
                height={48}
                className="h-12 w-12 rounded-full object-cover"
              />
            ) : null}
            <div>
              <div className="font-semibold">Have {who} implement this plan</div>
              <p className="text-sm text-muted-foreground">
                {developer.title} · built into your theme without app bloat, with before/after
                results from your store.
              </p>
            </div>
          </div>
          <a
            href={hireHref}
            {...(developer.bookingUrl ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
            className="btn-glow inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold"
          >
            {developer.name ? `Hire ${developer.name.split(' ')[0]}` : 'Get a quote'}
            <ArrowRight className="h-4 w-4" aria-hidden />
          </a>
        </Panel>
      ) : null}
    </DashboardSection>
  );
}
