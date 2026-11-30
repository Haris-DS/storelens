import type { ReactNode } from 'react';
import { cn } from '@storelens/ui';

/** Eyebrow pill + condensed display heading + optional lede, used by every landing section. */
export function SectionHeading({
  eyebrow,
  title,
  lede,
  align = 'center',
  as: As = 'h2',
  className,
}: {
  eyebrow: string;
  title: ReactNode;
  lede?: ReactNode;
  align?: 'center' | 'left';
  as?: 'h1' | 'h2';
  className?: string;
}) {
  return (
    <div
      className={cn(
        'max-w-3xl',
        align === 'center' ? 'mx-auto text-center' : 'text-left',
        className,
      )}
    >
      <span className="eyebrow">{eyebrow}</span>
      <As
        className={cn(
          'font-heading mt-4 text-balance leading-[1.02]',
          As === 'h1' ? 'text-5xl sm:text-6xl' : 'text-4xl sm:text-5xl',
        )}
      >
        {title}
      </As>
      {lede ? (
        <p className="mt-4 text-pretty text-base text-muted-foreground sm:text-lg">{lede}</p>
      ) : null}
    </div>
  );
}
