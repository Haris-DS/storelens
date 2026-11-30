import 'server-only';
import { createUIMessageStream, createUIMessageStreamResponse } from 'ai';

/** Send a finished assistant answer to `useChat` in the UI-message stream format. */
export function chatTextResponse(text: string): Response {
  const stream = createUIMessageStream({
    execute: ({ writer }) => {
      const id = crypto.randomUUID();
      writer.write({ type: 'text-start', id });
      writer.write({ type: 'text-delta', id, delta: text });
      writer.write({ type: 'text-end', id });
    },
  });
  return createUIMessageStreamResponse({ stream });
}
