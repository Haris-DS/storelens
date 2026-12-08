'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport, type UIMessage } from 'ai';
import { ArrowUp, Bot, Loader2 } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { cn } from '@storelens/ui';
import { ChatContactForm } from './chat-contact-form';

/** Chat messages may carry a contact form (sent by the website assistant). */
type ChatMessage = UIMessage<unknown, { contactForm: { need: string } }>;

const BULLET = /^\s*([-*•]|\d+\.)\s+/;
const HEADING = /^\s*#{1,6}\s+/;

/** Inline formatting: **bold** and `code`. */
function inline(text: string) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, j) =>
    part.startsWith('**') && part.endsWith('**') ? (
      <strong key={j}>{part.slice(2, -2)}</strong>
    ) : part.startsWith('`') && part.endsWith('`') ? (
      <code key={j} className="rounded bg-background/60 px-1 text-[0.85em]">
        {part.slice(1, -1)}
      </code>
    ) : (
      <span key={j}>{part}</span>
    ),
  );
}

type Block =
  | { kind: 'heading'; text: string }
  | { kind: 'list'; items: string[] }
  | { kind: 'para'; lines: string[] };

/** Group lines into headings (#…), bullet lists and paragraphs. */
function toBlocks(text: string): Block[] {
  const out: Block[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trimEnd();
    const last = out[out.length - 1];
    if (!line.trim()) {
      out.push({ kind: 'para', lines: [] });
    } else if (HEADING.test(line)) {
      out.push({ kind: 'heading', text: line.replace(HEADING, '') });
    } else if (BULLET.test(line)) {
      if (last?.kind === 'list') last.items.push(line.replace(BULLET, ''));
      else out.push({ kind: 'list', items: [line.replace(BULLET, '')] });
    } else if (last?.kind === 'para') {
      last.lines.push(line);
    } else {
      out.push({ kind: 'para', lines: [line] });
    }
  }
  return out.filter((b) => b.kind !== 'para' || b.lines.length > 0);
}

/** Render assistant text: headings, bullet lists, paragraphs, **bold** and `code`. */
function RichText({ text }: { text: string }) {
  return (
    <div className="space-y-2">
      {toBlocks(text).map((b, i) =>
        b.kind === 'heading' ? (
          <p key={i} className="pt-1 font-semibold">
            {inline(b.text)}
          </p>
        ) : b.kind === 'list' ? (
          <ul key={i} className="list-disc space-y-1 pl-5">
            {b.items.map((item, j) => (
              <li key={j}>{inline(item)}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>
            {b.lines.map((l, j) => (
              <span key={j}>
                {j > 0 ? <br /> : null}
                {inline(l)}
              </span>
            ))}
          </p>
        ),
      )}
    </div>
  );
}

function MessageBody({ m }: { m: ChatMessage }) {
  return (
    <>
      {m.parts.map((p, i) => {
        if (p.type === 'text')
          return m.role === 'assistant' ? (
            <RichText key={i} text={p.text} />
          ) : (
            <p key={i}>{p.text}</p>
          );
        if (p.type === 'data-contactForm') return <ChatContactForm key={i} need={p.data.need} />;
        return null;
      })}
    </>
  );
}

/**
 * Chat UI shared by the website assistant and the report assistant. Streams from `api` with
 * extra `body` fields (e.g. auditId). Answers come from the AI and are labelled as such.
 * `contactAction` adds a button that opens the contact form without asking the AI.
 */
export function ChatPanel({
  api,
  body,
  intro,
  suggestions,
  contactAction,
  className,
}: {
  api: string;
  body?: Record<string, string>;
  intro: string;
  suggestions: string[];
  contactAction?: string;
  className?: string;
}) {
  const transport = useMemo(
    () => new DefaultChatTransport<ChatMessage>({ api, body }),
    [api, body],
  );
  const { messages, sendMessage, setMessages, status, error } = useChat<ChatMessage>({
    transport,
  });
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
  function openContactForm() {
    if (busy || messages.at(-1)?.parts.some((p) => p.type === 'data-contactForm')) return;
    setMessages([
      ...messages,
      {
        id: crypto.randomUUID(),
        role: 'assistant',
        parts: [
          { type: 'text', text: 'Leave your details and our CRO developer will get back to you.' },
          { type: 'data-contactForm', data: { need: '' } },
        ],
      },
    ]);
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
          className="max-h-32 min-h-10 flex-1 resize-none rounded-xl border border-input bg-background/60 px-3 py-2 text-base outline-none focus:border-primary pointer-fine:text-sm"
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
      <div className="flex items-center justify-between gap-2 px-3 pb-2 text-[10px] text-muted-foreground">
        <p>AI answers can be wrong — check important details in your report.</p>
        {contactAction ? (
          <button
            type="button"
            onClick={openContactForm}
            className="shrink-0 font-medium text-primary underline-offset-2 hover:underline"
          >
            {contactAction}
          </button>
        ) : null}
      </div>
    </div>
  );
}
