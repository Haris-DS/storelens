'use client';

import { ChevronDown, FileDown, Printer, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@storelens/ui';
import {
  REPORT_DOCUMENT_PURPOSE,
  REPORT_DOCUMENT_TITLES,
  REPORT_DOCUMENTS,
  reportFileName,
  type ReportDocument,
} from '@storelens/shared';
import type { ReportData } from '@/lib/report';

type HostedState = 'idle' | 'queued' | 'ready' | 'failed';

function initialState(status: string | null): HostedState {
  if (status === 'ready') return 'ready';
  if (status === 'queued' || status === 'rendering') return 'queued';
  return 'idle';
}

/** The stored render of this document as the report data carries it (never another type's). */
function storedPdf(data: ReportData, document: ReportDocument) {
  return document === 'audit'
    ? { status: data.audit.pdfStatus, url: data.audit.pdfUrl }
    : data.audit.documents[document];
}

/**
 * "Download reports": the five documents of the report pack, each with its store-and-type file
 * name, the instant print version ("Save as PDF") and, for owners and admins, a hosted PDF of
 * that type. Uses the same rules as the full report's buttons: unlocked report, PDF export on
 * the owner's plan, renders requested by owners/admins only (the API enforces them too).
 */
export function ReportDownloads({ data }: { data: ReportData }) {
  const [open, setOpen] = useState(false);
  const token = data.audit.shareToken;
  if (data.gated || !token || !data.features.pdfExport) return null;
  const canManage = data.viewer === 'owner' || data.viewer === 'admin';
  return (
    <div className="w-full">
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-controls="report-downloads"
      >
        <FileDown className="h-4 w-4" /> Download reports
        <ChevronDown className={open ? 'h-4 w-4 rotate-180' : 'h-4 w-4'} />
      </Button>
      {open ? (
        <ul
          id="report-downloads"
          className="mt-3 divide-y divide-border rounded-lg border border-border"
        >
          {REPORT_DOCUMENTS.map((document) => (
            <DocumentRow
              key={document}
              data={data}
              token={token}
              document={document}
              canManage={canManage}
            />
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function DocumentRow({
  data,
  token,
  document,
  canManage,
}: {
  data: ReportData;
  token: string;
  document: ReportDocument;
  canManage: boolean;
}) {
  const stored = storedPdf(data, document);
  const [state, setState] = useState<HostedState>(initialState(stored.status));
  const [url, setUrl] = useState<string | null>(stored.status === 'ready' ? stored.url : null);
  const fileName = reportFileName({
    storeName: data.brand.name,
    domain: data.store.domain,
    document,
    date: new Date(data.audit.finishedAt ?? data.audit.createdAt),
  });
  const api = `/api/audits/${data.audit.id}/pdf?type=${document}`;
  const printHref = `/r/${token}/print${document === 'audit' ? '' : `/${document}`}?download=1`;

  async function request() {
    setState('queued');
    const res = await fetch(api, { method: 'POST' });
    if (!res.ok) {
      setState('failed');
      return;
    }
    // Poll this type only until its render is ready (the worker renders in the background).
    for (let i = 0; i < 40; i += 1) {
      const poll = await fetch(api, { cache: 'no-store' });
      if (poll.ok) {
        const json = (await poll.json()) as {
          type: string;
          status: string | null;
          url: string | null;
        };
        if (json.type === document && json.status === 'ready' && json.url) {
          setUrl(json.url);
          setState('ready');
          return;
        }
        if (json.status === 'failed') {
          setState('failed');
          return;
        }
      }
      await new Promise((r) => setTimeout(r, 3000));
    }
    setState('failed');
  }

  return (
    <li className="flex flex-wrap items-center gap-3 px-3 py-2.5" data-document={document}>
      <div className="min-w-0 grow basis-56">
        <p className="text-sm font-medium">{REPORT_DOCUMENT_TITLES[document]}</p>
        <p className="text-xs text-muted-foreground">{REPORT_DOCUMENT_PURPOSE[document]}</p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground" title={fileName}>
          {fileName}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <a
          href={printHref}
          target="_blank"
          rel="noopener"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-2.5 text-xs font-medium hover:bg-muted"
        >
          <Printer className="h-3.5 w-3.5" /> Save as PDF
        </a>
        {state === 'ready' && url ? (
          <a
            href={url}
            target="_blank"
            rel="noopener"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-2.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
          >
            <FileDown className="h-3.5 w-3.5" /> Download PDF
          </a>
        ) : canManage ? (
          <Button variant="outline" size="sm" onClick={request} disabled={state === 'queued'}>
            {state === 'queued' ? (
              <RefreshCw className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileDown className="h-3.5 w-3.5" />
            )}
            {state === 'queued'
              ? 'Preparing PDF…'
              : state === 'failed'
                ? 'PDF failed, retry'
                : 'Create PDF'}
          </Button>
        ) : null}
      </div>
    </li>
  );
}
