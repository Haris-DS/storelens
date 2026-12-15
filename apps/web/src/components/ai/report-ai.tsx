'use client';

import { Bot, Loader2, MessageSquare, Sparkles } from 'lucide-react';
import { useMemo, useState } from 'react';
import { cn } from '@storelens/ui';
import { ChatPanel, preloadChatPanel } from './lazy-chat-panel';

interface Brief {
  headline: string;
  summary: string;
  priorities: Array<{
    title: string;
    why: string;
    where: string;
    impact: 'high' | 'medium' | 'low';
  }>;
  marketNotes: string[];
  nextStep: string;
}

const IMPACT = {
  high: 'bg-destructive/15 text-destructive',
  medium: 'bg-warning/15 text-warning-foreground dark:text-warning',
  low: 'bg-muted text-muted-foreground',
};

/** AI CRO analyst brief + "ask about this report" assistant. */
export function ReportAi({ target }: { target: { auditId: string } | { shareToken: string } }) {
  const [brief, setBrief] = useState<Brief | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [chatOpen, setChatOpen] = useState(false);
  const body = useMemo<Record<string, string>>(
    (): Record<string, string> =>
      'auditId' in target ? { auditId: target.auditId } : { shareToken: target.shareToken },
    [target],
  );

  async function load() {
    setState('loading');
    const res = await fetch('/api/ai/brief', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }).catch(() => null);
    const d = (await res?.json().catch(() => ({}))) as { brief?: Brief } | undefined;
    if (res?.ok && d?.brief) {
      setBrief(d.brief);
      setState('idle');
    } else setState('error');
  }

  return (
    <section
      id="ai-analyst"
      className="glass rim scroll-mt-32 lg:scroll-mt-24 overflow-hidden rounded-3xl print:hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-5 py-4 sm:px-6">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-2xl bg-primary text-primary-foreground">
            <Sparkles className="h-5 w-5" aria-hidden />
          </span>
          <div>
            <h2 className="text-lg font-bold tracking-tight">AI CRO analyst</h2>
            <p className="text-xs text-muted-foreground">
              Reads this audit and your market, then tells you what to fix first. AI-generated.
            </p>
          </div>
        </div>
        <div className="flex gap-2">
          {!brief ? (
            <button
              type="button"
              onClick={load}
              disabled={state === 'loading'}
              className="btn-glow inline-flex h-10 items-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-60"
            >
              {state === 'loading' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Bot className="h-4 w-4" aria-hidden />
              )}
              {state === 'loading' ? 'Analysing…' : 'Get my CRO brief'}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setChatOpen((o) => !o)}
            onPointerEnter={preloadChatPanel}
            onFocus={preloadChatPanel}
            aria-expanded={chatOpen}
            className="btn-ghost inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium"
          >
            <MessageSquare className="h-4 w-4" aria-hidden /> Ask about this report
          </button>
        </div>
      </div>

      {state === 'error' ? (
        <p role="alert" className="px-6 py-4 text-sm text-destructive">
          The analyst is busy right now. Please try again in a minute.
        </p>
      ) : null}

      {brief ? (
        <div className="space-y-5 px-5 py-5 sm:px-6">
          <div>
            <h3 className="text-xl font-bold tracking-tight">{brief.headline}</h3>
            <p className="mt-2 text-sm text-muted-foreground">{brief.summary}</p>
          </div>
          <ol className="space-y-3">
            {brief.priorities.map((p, i) => (
              <li
                key={i}
                className="flex gap-3 rounded-2xl border border-border/70 bg-background/40 p-4"
              >
                <span className="font-heading text-2xl leading-none text-primary">{i + 1}</span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold">{p.title}</span>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize',
                        IMPACT[p.impact],
                      )}
                    >
                      {p.impact} impact
                    </span>
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{p.why}</p>
                  <p className="mt-1 text-xs text-muted-foreground">Where: {p.where}</p>
                </div>
              </li>
            ))}
          </ol>
          {brief.marketNotes.length ? (
            <div className="rounded-2xl border border-border/70 p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                For your market (market practice)
              </div>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                {brief.marketNotes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <div className="flex flex-col gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm">{brief.nextStep}</p>
            <a
              href="#get-help"
              className="btn-glow inline-flex h-10 shrink-0 items-center rounded-full px-5 text-sm font-semibold"
            >
              Get these fixed
            </a>
          </div>
        </div>
      ) : null}

      {chatOpen ? (
        <div className="h-[460px] border-t border-border/70">
          <ChatPanel
            api="/api/ai/chat/report"
            body={body}
            className="h-full"
            intro="Ask me anything about this audit — what to fix first, why an issue matters, or what shoppers in your market expect."
            suggestions={[
              'What should I fix first?',
              'Why is my mobile conversion low?',
              'What do shoppers in my market expect?',
            ]}
          />
        </div>
      ) : null}
    </section>
  );
}
