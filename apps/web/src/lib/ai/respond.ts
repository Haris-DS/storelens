import 'server-only';
import { createUIMessageStream, createUIMessageStreamResponse } from 'ai';

/** Data for the contact form the website assistant shows inside the chat. */
export interface ContactFormData {
  /** What the visitor wants help with, as the assistant summarised it (editable in the form). */
  need: string;
}

/**
 * Send a finished assistant answer to `useChat` in the UI-message stream format. With
 * `contactForm`, the chat also shows a contact form: visitors type their details into that
 * form, which posts straight to /api/leads, so the AI provider never sees them.
 */
export function chatTextResponse(
  text: string,
  extras: { contactForm?: ContactFormData } = {},
): Response {
  const stream = createUIMessageStream({
    execute: ({ writer }) => {
      const id = crypto.randomUUID();
      writer.write({ type: 'text-start', id });
      writer.write({ type: 'text-delta', id, delta: text });
      writer.write({ type: 'text-end', id });
      if (extras.contactForm)
        writer.write({
          type: 'data-contactForm',
          id: crypto.randomUUID(),
          data: extras.contactForm,
        });
    },
  });
  return createUIMessageStreamResponse({ stream });
}

const MAX_MESSAGE_CHARS = 2_000;
const MAX_TOTAL_CHARS = 12_000;

/**
 * Keep only user/assistant text from client-supplied chat history and cap its size, so a
 * request can't smuggle tool results or megabytes of text into the model (cost / quota abuse).
 */
export function sanitizeChatMessages(raw: unknown[]): Array<{
  id: string;
  role: 'user' | 'assistant';
  parts: Array<{ type: 'text'; text: string }>;
}> {
  const out: Array<{
    id: string;
    role: 'user' | 'assistant';
    parts: Array<{ type: 'text'; text: string }>;
  }> = [];
  let total = 0;
  for (const m of raw.slice(-12)) {
    if (!m || typeof m !== 'object') continue;
    const msg = m as { id?: unknown; role?: unknown; parts?: unknown };
    if (msg.role !== 'user' && msg.role !== 'assistant') continue;
    const text = (Array.isArray(msg.parts) ? msg.parts : [])
      .filter(
        (p): p is { type: 'text'; text: string } =>
          !!p &&
          typeof p === 'object' &&
          (p as { type?: unknown }).type === 'text' &&
          typeof (p as { text?: unknown }).text === 'string',
      )
      .map((p) => p.text)
      .join('\n')
      .slice(0, MAX_MESSAGE_CHARS);
    if (!text.trim()) continue;
    total += text.length;
    if (total > MAX_TOTAL_CHARS) break;
    out.push({
      id: typeof msg.id === 'string' ? msg.id.slice(0, 64) : crypto.randomUUID(),
      role: msg.role,
      parts: [{ type: 'text', text }],
    });
  }
  return out;
}
