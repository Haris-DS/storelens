'use client';

import { Check, Copy, FileDown, RefreshCw } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button } from '@storelens/ui';
import type { ReportData } from '@/lib/report';
import { ReportDownloads } from './report-downloads';

/** Share link, PDF export and re-run controls (PRD §6). PDF/re-run require an unlocked report. */
export function ReportToolbar({ data }: { data: ReportData }) {
  const [copied, setCopied] = useState(false);
  const [pdfState, setPdfState] = useState<'idle' | 'queued' | 'ready' | 'failed'>(
    data.audit.pdfStatus === 'ready'
      ? 'ready'
      : data.audit.pdfStatus === 'queued' || data.audit.pdfStatus === 'rendering'
        ? 'queued'
        : 'idle',
  );
  const [pdfUrl, setPdfUrl] = useState<string | null>(data.audit.pdfUrl);
  const token = data.audit.shareToken;
  const shareUrl = !token
    ? null
    : typeof window !== 'undefined'
      ? `${window.location.origin}/r/${token}`
      : `/r/${token}`;
  const unlocked = !data.gated;
  const canManage = data.viewer === 'owner' || data.viewer === 'admin';

  async function copy() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      window.prompt('Copy this link', shareUrl);
    }
  }

  async function requestPdf() {
    setPdfState('queued');
    const res = await fetch(`/api/audits/${data.audit.id}/pdf`, { method: 'POST' });
    if (!res.ok) {
      setPdfState('failed');
      return;
    }
    // Poll until ready (worker renders in the background).
    for (let i = 0; i < 40; i += 1) {
      await new Promise((r) => setTimeout(r, 3000));
      const poll = await fetch(`/api/audits/${data.audit.id}/pdf`, { cache: 'no-store' });
      if (!poll.ok) continue;
      const json = (await poll.json()) as { status: string | null; url: string | null };
      if (json.status === 'ready' && json.url) {
        setPdfUrl(json.url);
        setPdfState('ready');
        return;
      }
      if (json.status === 'failed') {
        setPdfState('failed');
        return;
      }
    }
    setPdfState('failed');
  }

  return (
    <div className="mt-5 flex flex-wrap gap-2">
      {unlocked && shareUrl ? (
        <Button variant="outline" size="sm" onClick={copy}>
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          {copied ? 'Link copied' : 'Copy share link'}
        </Button>
      ) : null}
      {unlocked && token && data.features.pdfExport ? (
        // Instant PDF: opens the print layout and the browser's "Save as PDF" dialog. Works
        // even when the background worker (which renders hosted PDFs) is offline.
        <a
          href={`/r/${token}/print?download=1`}
          target="_blank"
          rel="noopener"
          className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90"
        >
          <FileDown className="h-4 w-4" /> Download PDF report
        </a>
      ) : null}
      {unlocked && pdfState === 'ready' && pdfUrl ? (
        <a
          href={pdfUrl}
          target="_blank"
          rel="noopener"
          className="inline-flex h-9 items-center gap-2 rounded-lg border border-border px-3 text-xs font-medium hover:bg-muted"
        >
          <FileDown className="h-4 w-4" /> Hosted PDF
        </a>
      ) : canManage ? (
        // Only owners/admins may request a render (the API enforces the same rule); share-link
        // viewers see the download once it exists.
        <Button variant="outline" size="sm" onClick={requestPdf} disabled={pdfState === 'queued'}>
          {pdfState === 'queued' ? (
            <RefreshCw className="h-4 w-4 animate-spin" />
          ) : (
            <FileDown className="h-4 w-4" />
          )}
          {pdfState === 'queued'
            ? 'Preparing PDF…'
            : pdfState === 'failed'
              ? 'PDF failed — retry'
              : 'Create hosted PDF'}
        </Button>
      ) : null}
      {canManage ? (
        <form
          action={`/api/audits`}
          method="post"
          className="contents"
          onSubmit={(e) => e.preventDefault()}
        >
          <RerunButton url={data.store.url} />
        </form>
      ) : null}
      <ReportDownloads data={data} />
    </div>
  );
}

function RerunButton({ url }: { url: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function rerun() {
    setBusy(true);
    const res = await fetch('/api/audits', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url, turnstileToken: 'authenticated', force: true }),
    });
    const data = (await res.json()) as { auditId?: string };
    if (res.ok && data.auditId) router.push(`/audits/${data.auditId}`);
    else setBusy(false);
  }
  return (
    <Button variant="ghost" size="sm" onClick={rerun} disabled={busy}>
      <RefreshCw className={busy ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} /> Re-run audit
    </Button>
  );
}
