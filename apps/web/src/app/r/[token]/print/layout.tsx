import type { ReactNode } from 'react';
import '@/components/report/print/print-report.css';

/** Print layout: the report's own A4 stylesheet; the site header and footer are hidden by it. */
export default function PrintLayout({ children }: { children: ReactNode }) {
  return <div className="print-root">{children}</div>;
}
