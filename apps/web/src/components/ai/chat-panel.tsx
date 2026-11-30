'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { ArrowUp, Bot, CheckCircle2, Loader2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { cn } from '@storelens/ui';

/** Render assistant text with light formatting (paragraphs, bullet lines, **bold**). */
function RichText({ text }: { text: string }) {
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="space-y-2">
      {blocks.map((b, i) => {
        const lines = b.split('\n');
        const bullet = lines.every((l) => /^\s*([-*•]|\d+\.)\s+/.test(l));
        const fmt = (l: string) =>
          l
            .split(/(\*\*[^*]+\*\*)/g)
            .map((part, j) =>
              part.startsWith('**') && part.endsWith('**') ? (
                <strong key={j}>{part.slice(2, -2)}</strong>
              ) : (
                <span key={j}>{part}</span>
              ),
            );
        return bullet ? (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {lines.map((l, j) => (
              <li key={j}>{fmt(l.replace(/^\s*([-*•]|\d+\.)\s+/, ''))}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>{fmt(b)}</p>
        );
      })}
    </div>
  );
}

function MessageBody({ m }: { m: UIMessage }) {
  return (
    <>
      {m.parts.map((p, i) => {
        if (p.type === 'text')
          return m.role === 'assistant' ? (
            <RichText key={i} text={p.text} />
          ) : (
            <p key={i}>{p.text}</p>
          );
        if (p.type.startsWith('tool-') && 'state' in p && p.state === 'output-available')
          return (
            <p key={i} className="flex items-center gap-1.5 text-xs text-primary">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Details sent to the CRO team
            </p>
          );
        return null;
      })}
    </>
  );
}

/**
 * Chat UI shared by the website assistant and the report assistant. Streams from `api` with
 * extra `body` fields (e.g. auditId). Answers come from the AI and are labelled as such.
 */
export function ChatPanel({
  api,
  body,
  intro,
  suggestions,
  className,
}: {
  api: string;
  body?: Record<string, string>;
  intro: string;
  suggestions: string[];
  className?: string;
}) {
  const transport = useMemo(() => new DefaultChatTransport({ api, body }), [api, body]);
  const { messages, sendMessage, status, error } = useChat({ transport });
  const [input, setInput] = useState('');
  const busy = status === 'submitted' || status === 'streaming';

  function send(text: string) {
    const t = text.trim();
    if (!t || busy) return;
    void sendMessage({ text: t.slice(0, 1000) });
    setInput('');
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    send(input);
  }

  return (
    <div className={cn('flex min-h-0 flex-col', className)}>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-sm" aria-live="polite">
        <div className="flex gap-2.5">
          <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Bot className="h-4 w-4" aria-hidden />
          </span>
          <div className="rounded-2xl rounded-tl-sm bg-muted px-3.5 py-2.5">{intro}</div>
        </div>
        {messages.length === 0 ? (
          <div className="flex flex-wrap gap-2 pl-9">
            {suggestions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => send(s)}
                className="btn-ghost rounded-full px-3 py-1.5 text-xs"
              >
                {s}
              </button>
            ))}
          </div>
        ) : null}
        {messages.map((m) =>
          m.role === 'user' ? (
            <div key={m.id} className="flex justify-end">
              <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-primary px-3.5 py-2.5 text-primary-foreground">
                <MessageBody m={m} />
              </div>
            </div>
          ) : (
            <div key={m.id} className="flex gap-2.5">
              <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <Bot className="h-4 w-4" aria-hidden />
              </span>
              <div className="max-w-[85%] rounded-2xl rounded-tl-sm bg-muted px-3.5 py-2.5">
                <MessageBody m={m} />
              </div>
            </div>
          ),
        )}
        {status === 'submitted' ? (
          <div className="flex items-center gap-2 pl-9 text-xs text-muted-foreground">
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Thinking…
          </div>
        ) : null}
        {error ? (
          <p role="alert" className="pl-9 text-xs text-destructive">
            The assistant is unavailable right now. Please try again in a minute.
          </p>
        ) : null}
      </div>
      <form onSubmit={submit} className="flex items-end gap-2 border-t border-border p-3">
        <label htmlFor={`chat-${api}`} className="sr-only">
          Message
        </label>
        <textarea
          id={`chat-${api}`}
          rows={1}
          value={input}
          maxLength={1000}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send(input);
            }
          }}
          placeholder="Ask a question…"
          className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-input bg-background/60 px-3 py-2 text-sm outline-none focus:border-primary"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          aria-label="Send"
          className="btn-glow inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full disabled:opacity-50"
        >
          {busy ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <ArrowUp className="h-4 w-4" aria-hidden />
          )}
        </button>
      </form>
      <p className="px-3 pb-2 text-[10px] text-muted-foreground">
        AI answers can be wrong — check important details in your report.
      </p>
    </div>
  );
}
