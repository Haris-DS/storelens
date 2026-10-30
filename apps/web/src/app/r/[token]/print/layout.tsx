import type { ReactNode } from 'react';

/** Strips the site header/footer for the print layout (the root layout still provides <html>). */
export default function PrintLayout({ children }: { children: ReactNode }) {
  return (
    <div className="print-root bg-white text-neutral-900 [&_header.site-header]:hidden">
      {children}
    </div>
  );
}
