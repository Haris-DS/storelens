import Link from 'next/link';
import { ArrowRight, Lock } from 'lucide-react';

const LOCKED = [
  'Every issue, with evidence and what to change',
  'Analytics & SEO scores and intelligence',
  'CRO and performance deep dives',
  'Audience demographics & country playbooks',
  'Revenue opportunity estimates',
  '14-day roadmap, A/B test ideas and measurement plan',
  'PDF export and more audits per month',
];

/**
 * Free-tier report wall: says exactly what is hidden and how many issues, and sends the owner to
 * the plans (or, for share-link viewers, explains the report is limited). No blurred fake data.
 */
export function UpgradeWall({ hiddenCount, isOwner }: { hiddenCount: number; isOwner: boolean }) {
  return (
    <section
      id="upgrade"
      className="glass rim relative scroll-mt-32 lg:scroll-mt-24 overflow-hidden rounded-3xl p-6 sm:p-8"
    >
      <div
        className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-primary/20 blur-3xl"
        aria-hidden
      />
      <div className="relative">
        <span className="eyebrow">
          <Lock className="h-3 w-3" aria-hidden /> Full report
        </span>
        <h2 className="mt-4 text-2xl font-bold tracking-tight sm:text-3xl">
          {hiddenCount > 0
            ? `${hiddenCount} more issue${hiddenCount === 1 ? '' : 's'} and the full analysis are waiting`
            : 'Unlock the full analysis'}
        </h2>
        <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
          {isOwner
            ? 'Your free audit shows the overall score, three lens scores and your top issues. Subscribe to see everything StoreLens found on this store.'
            : 'This is a free-plan report: it shows the overall score, three lens scores and the top issues.'}
        </p>
        <ul className="mt-5 grid gap-2 text-sm sm:grid-cols-2">
          {LOCKED.map((t) => (
            <li key={t} className="flex items-center gap-2.5">
              <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                <Lock className="h-3 w-3" aria-hidden />
              </span>
              {t}
            </li>
          ))}
        </ul>
        {isOwner ? (
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/pricing"
              className="btn-glow inline-flex h-11 items-center gap-2 rounded-full px-6 text-sm font-semibold"
            >
              Subscribe to see the full report <ArrowRight className="h-4 w-4" aria-hidden />
            </Link>
            <Link
              href="/account/billing"
              className="btn-ghost inline-flex h-11 items-center rounded-full px-5 text-sm font-medium"
            >
              My plan
            </Link>
          </div>
        ) : null}
      </div>
    </section>
  );
}
