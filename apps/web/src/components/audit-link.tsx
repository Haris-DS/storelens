'use client';

import Link from 'next/link';
import type { MouseEvent, ReactNode } from 'react';

/** Smoothly bring the audit form into view and put the cursor in the store URL field. */
export function focusAuditForm(): boolean {
  const form = document.getElementById('audit');
  if (!form) return false;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  form.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
  window.setTimeout(
    () => document.getElementById('store-url')?.focus({ preventScroll: true }),
    reduced ? 0 : 450,
  );
  window.history.replaceState(null, '', '#audit');
  return true;
}

/**
 * "Run free audit" link: on the home page it scrolls to the audit form and focuses the URL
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
