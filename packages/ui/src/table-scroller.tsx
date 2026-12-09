'use client';

import { ArrowRight } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from './cn';

/**
 * Horizontal scroller for a wide table. Only while the table is wider than its space (phones):
 * - the edge that hides columns fades (`.scroll-hint-x` in the web app's globals.css);
 * - a short line under it says the table scrolls sideways;
 * - it is a labelled, focusable region, so keyboard users can scroll it with the arrow keys.
 * When everything fits, it is a plain wrapper and nothing extra shows.
 */
export function TableScroller({
  label,
  children,
  className,
  hintClassName,
  pinnedFirstColumn = false,
}: {
  /** Accessible name of the scrollable region, e.g. "Top products table". */
  label: string;
  children: ReactNode;
  className?: string;
  hintClassName?: string;
  /** The first column is sticky: fade only the trailing edge so it stays readable. */
  pinnedFirstColumn?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const check = () => setOverflows(el.scrollWidth > el.clientWidth + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    for (const child of Array.from(el.children)) observer.observe(child);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <div
        ref={ref}
        className={cn(
          'scroll-hint-x focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
          pinnedFirstColumn && 'scroll-hint-x-pinned',
          className,
        )}
        {...(overflows ? { role: 'region', 'aria-label': label, tabIndex: 0 } : {})}
      >
        {children}
      </div>
      {overflows ? (
        <p
          aria-hidden
          className={cn(
            'mt-2 flex items-center gap-1 text-xs text-muted-foreground',
            hintClassName,
          )}
        >
          Scroll sideways to see every column
          <ArrowRight className="h-3 w-3" />
        </p>
      ) : null}
    </>
  );
}
