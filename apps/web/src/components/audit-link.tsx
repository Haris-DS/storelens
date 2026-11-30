'use client';

import Link from 'next/link';
import type { MouseEvent, ReactNode } from 'react';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * Glide the page to `targetY` with an ease-in-out curve (duration scales with distance,
 * 500–900 ms), instead of the browser's abrupt jump. Instant when the visitor prefers reduced
 * motion. Resolves when the scroll finishes.
 */
export function glideTo(targetY: number): Promise<void> {
  const startY = window.scrollY;
  const distance = targetY - startY;
  if (reducedMotion() || Math.abs(distance) < 4) {
    window.scrollTo({ top: targetY, behavior: 'instant' });
    return Promise.resolve();
  }
  const duration = Math.min(900, Math.max(500, Math.abs(distance) * 0.35));
  return new Promise((resolve) => {
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // 'instant' per frame: the page-wide CSS smooth scrolling must not fight the animation.
      window.scrollTo({ top: startY + distance * easeInOutCubic(t), behavior: 'instant' });
      if (t < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

/** Glide to the audit form (centred) and put the cursor in the store URL field. */
export function focusAuditForm(): boolean {
  const form = document.getElementById('audit');
  if (!form) return false;
  const rect = form.getBoundingClientRect();
  const target = Math.max(0, window.scrollY + rect.top - (window.innerHeight - rect.height) / 2);
  void glideTo(target).then(() =>
    document.getElementById('store-url')?.focus({ preventScroll: true }),
  );
  window.history.replaceState(null, '', '#audit');
  return true;
}

/**
 * "Run free audit" link: on the home page it glides to the audit form and focuses the URL
 * field; elsewhere it navigates to the home page form (/#audit).
 */
export function AuditLink({
  className,
  children,
  onNavigate,
}: {
  className?: string;
  children: ReactNode;
  onNavigate?: () => void;
}) {
  function onClick(e: MouseEvent<HTMLAnchorElement>) {
    onNavigate?.();
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    if (focusAuditForm()) e.preventDefault();
  }
  return (
    <Link href="/#audit" onClick={onClick} className={className}>
      {children}
    </Link>
  );
}
