'use client';

import { useEffect, useState } from 'react';
import { inPageTarget, sectionAtLine } from '@/lib/report-navigation';

/** Sections stop 96–128px from the top of the screen (their scroll margin), above this line. */
const MIN_LINE_PX = 160;
/** Sub-pixel rounding when comparing scroll positions. */
const TOLERANCE_PX = 2;

/**
 * Keeps the report menu and the page in step; returns the section to highlight.
 *
 * A link within the report (menu items, "Fix", roadmap items) holds its target in place until the
 * reader scrolls. Evidence pictures load late and have no size until then, so without this they
 * push the target thousands of pixels away after the page has already jumped to it.
 */
export function useReportNavigation(ids: readonly string[]): string | null {
  const [active, setActive] = useState<string | null>(ids[0] ?? null);
  const key = ids.join(' ');

  useEffect(() => {
    const sectionIds = key.split(' ');
    /** The link target being held, and where the page was left (null until it has jumped). */
    let held: { id: string; y: number | null } | null = null;
    let frame = 0;

    const highlight = () => {
      if (held && sectionIds.includes(held.id)) {
        setActive(held.id);
        return;
      }
      const tops = sectionIds.flatMap((id) => {
        const el = document.getElementById(id);
        return el ? [{ id, top: el.getBoundingClientRect().top }] : [];
      });
      setActive(sectionAtLine(tops, Math.max(MIN_LINE_PX, window.innerHeight / 4)));
    };

    const align = () => {
      if (!held) return;
      document.getElementById(held.id)?.scrollIntoView({ block: 'start', behavior: 'instant' });
      held.y = window.scrollY;
    };

    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest('a[href^="#"]') : null;
      const id = inPageTarget(link?.getAttribute('href') ?? null);
      if (!id || !document.getElementById(id)) return;
      held = { id, y: null };
      highlight();
      // The browser jumps first (it also updates the address and the Back button).
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        align();
        highlight();
      });
    };

    const onScroll = () => {
      // The page is no longer where the link left it: the reader scrolled.
      if (held?.y != null && Math.abs(window.scrollY - held.y) > TOLERANCE_PX) held = null;
      highlight();
    };

    // A picture loaded, a card opened or the window changed size.
    const resized = new ResizeObserver(() => {
      if (held?.y != null) align();
      highlight();
    });

    resized.observe(document.body);
    document.addEventListener('click', onClick);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      resized.disconnect();
      document.removeEventListener('click', onClick);
      window.removeEventListener('scroll', onScroll);
    };
  }, [key]);

  return active;
}
