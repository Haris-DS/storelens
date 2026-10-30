import { scoreBand } from '@storelens/shared';
import { cn } from './cn';

const toneStroke: Record<string, string> = {
  good: 'stroke-success',
  warn: 'stroke-warning',
  bad: 'stroke-destructive',
};

export interface ScoreRingProps {
  /** 0–100, or null when nothing was scorable. */
  score: number | null;
  size?: number;
  strokeWidth?: number;
  label?: string;
  className?: string;
}

/** Circular score indicator (PRD §9: "score ring"). Pure SVG, no client JS. */
export function ScoreRing({
  score,
  size = 160,
  strokeWidth = 12,
  label = 'Overall score',
  className,
}: ScoreRingProps) {
  const r = (size - strokeWidth) / 2;
  const c = 2 * Math.PI * r;
  const pct = score === null ? 0 : Math.max(0, Math.min(100, score));
  const dash = (pct / 100) * c;
  const band = score === null ? null : scoreBand(score);
  return (
    <figure
      className={cn('inline-flex flex-col items-center gap-2', className)}
      aria-label={`${label}: ${score === null ? 'not available' : `${score} out of 100, ${band?.label}`}`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          strokeWidth={strokeWidth}
          className="stroke-muted"
        />
        {score !== null ? (
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${dash} ${c - dash}`}
            transform={`rotate(-90 ${size / 2} ${size / 2})`}
            className={cn(
              'transition-[stroke-dasharray] duration-700',
              toneStroke[band?.tone ?? 'warn'],
            )}
          />
        ) : null}
        <text
          x="50%"
          y="50%"
          dominantBaseline="central"
          textAnchor="middle"
          className="fill-foreground font-semibold"
          style={{ fontSize: size * 0.28 }}
        >
          {score === null ? '—' : score}
        </text>
      </svg>
      <figcaption className="text-center">
        <div className="text-sm font-medium">{label}</div>
        {band ? (
          <div className="text-xs text-muted-foreground">{band.label}</div>
        ) : (
          <div className="text-xs text-muted-foreground">Not enough data</div>
        )}
      </figcaption>
    </figure>
  );
}
