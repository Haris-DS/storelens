import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ReportView } from '@/components/report/report-view';
import { AutoPrint } from '@/components/report/auto-print';
import { loadCaptureInsights } from '@/lib/audience';
import { loadReport } from '@/lib/report';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = {
  title: 'Report (print)',
  robots: { index: false, follow: false },
};

/**
 * Print layout rendered by the worker's PDF job with Playwright `page.pdf()` (plan ADR table).
 * Everything expanded, light theme forced, no interactive chrome.
 */
export default async function PrintReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ download?: string }>;
}) {
  const { token } = await params;
  const { download } = await searchParams;
  const data = await loadReport({ shareToken: token });
  if (!data || data.audit.status !== 'done') notFound();
  const insights = await loadCaptureInsights(data.audit.id);
  const date = (data.audit.finishedAt ?? data.audit.createdAt).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  return (
    <div className="force-light mx-auto max-w-4xl px-8 py-10 text-[13px] leading-relaxed print:px-0 print:py-0">
      <style>{`
        @page { size: A4; margin: 14mm 12mm 16mm; }
        html { color-scheme: light; }
        html.dark { color-scheme: light; }
        article, section > div > article { break-inside: avoid; }
        h2 { break-after: avoid; }
        details > summary { list-style: none; }
        details > summary::-webkit-details-marker { display: none; }
        header.site, footer.site { display: none; }
      `}</style>
      <div className="mb-8 flex items-start justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-widest text-primary">
            StoreLens conversion audit
          </div>
          <div className="mt-1 text-sm text-muted-foreground">{date}</div>
        </div>
        <div className="min-w-0 text-right text-xs text-muted-foreground">
          <div>Shareable link</div>
          <div className="font-mono break-all">{`${process.env.NEXT_PUBLIC_APP_URL ?? ''}/r/${data.audit.shareToken ?? token}`}</div>
        </div>
      </div>
      {download === '1' ? <AutoPrint /> : null}
      <ReportView data={data} insights={insights} print />
      <footer className="mt-10 border-t border-border pt-4 text-xs text-muted-foreground">
        Findings are based on public pages captured at audit time on mobile (390×844) and desktop
        (1440×900). Checks we could not verify are listed as “not detectable” rather than guessed.
      </footer>
    </div>
  );
}
