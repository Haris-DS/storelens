import Link from 'next/link';
import { Lock } from 'lucide-react';
import { FEATURE_LABELS, type FeatureKey } from '@storelens/shared';

/**
 * Placeholder for a report section the owner's plan does not include. Keeps the section anchor
 * (so navigation still works) and says plainly what upgrading adds — no blurred fake data.
 */
export function PlanLocked({
  id,
  feature,
  title,
  description,
}: {
  id: string;
  feature: FeatureKey;
  title: string;
  description: string;
}) {
  return (
    <section id={id} className="scroll-mt-32 lg:scroll-mt-24">
      <div className="flex flex-col gap-4 rounded-2xl border border-dashed border-border bg-surface-2 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground">
            <Lock className="h-4 w-4" aria-hidden />
          </span>
          <div>
            <div className="text-[11px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
              {FEATURE_LABELS[feature]}
            </div>
            <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">{description}</p>
          </div>
        </div>
        <Link
          href="/pricing"
          className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
        >
          See plans
        </Link>
      </div>
    </section>
  );
}
