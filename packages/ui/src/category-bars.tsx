import {
  CHECK_CATEGORIES,
  CHECK_CATEGORY_LABELS,
  scoreBand,
  type CategoryScores,
  type CheckCategory,
} from '@storelens/shared';
import { cn } from './cn';
import { Progress, type Tone } from './primitives';

export interface CategoryBarsProps {
  scores: CategoryScores;
  className?: string;
  /** Called category id → anchor href (to jump to that section of the report). */
  hrefFor?(category: CheckCategory): string;
}

/** One bar per category with pass/fail counts (PRD §9: "category bars"). */
export function CategoryBars({ scores, className, hrefFor }: CategoryBarsProps) {
  return (
    <ul className={cn('space-y-3', className)}>
      {CHECK_CATEGORIES.map((cat) => {
        const s = scores[cat];
        const tone: Tone = s.score === null ? 'neutral' : (scoreBand(s.score).tone as Tone);
        const label = CHECK_CATEGORY_LABELS[cat];
        const inner = (
          <>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium">{label}</span>
              <span className="tabular-nums text-muted-foreground">
                {s.score === null ? 'n/a' : `${s.score}`}
                <span className="ml-2 text-xs">
                  {s.passed}✓ {s.failed + s.warning}✗{s.notDetectable ? ` ${s.notDetectable}?` : ''}
                </span>
              </span>
            </div>
            <Progress value={s.score ?? 0} tone={tone} className="mt-1.5" />
          </>
        );
        return (
          <li key={cat}>
            {hrefFor ? (
              <a href={hrefFor(cat)} className="block rounded-md p-1 -m-1 hover:bg-muted/60">
                {inner}
              </a>
            ) : (
              inner
            )}
          </li>
        );
      })}
    </ul>
  );
}
