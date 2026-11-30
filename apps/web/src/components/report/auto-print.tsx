'use client';

import { useEffect } from 'react';

/**
 * Opens the browser print dialog ("Save as PDF") once the print layout has rendered.
 * Used by `/r/[token]/print?download=1`.
 */
export function AutoPrint() {
  useEffect(() => {
    // Let charts/images settle before printing.
    const t = window.setTimeout(() => window.print(), 600);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <p className="mb-6 rounded-lg border border-border bg-muted/40 px-4 py-2 text-xs text-muted-foreground print:hidden">
      Your browser’s print dialog will open — choose “Save as PDF” as the destination.{' '}
      <button
        type="button"
        className="font-medium text-primary underline"
        onClick={() => window.print()}
      >
        Open it again
      </button>
    </p>
  );
}
