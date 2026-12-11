'use client';

import { Loader2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import type { ComponentProps, ComponentType } from 'react';
import type { ChatPanel as EagerChatPanel } from './chat-panel';

type ChatPanelProps = ComponentProps<typeof EagerChatPanel>;

/**
 * ChatPanel, loaded on demand (issue #64). Its chat client (`ai`, `@ai-sdk/react` and the schema
 * library they bring: ~420 KB, ~110 KB gzipped) is needed only once someone opens an assistant.
 * A static import put it in the JavaScript of every page (the website assistant lives in the root
 * layout) and of every report page; both assistants now load it when their chat opens. Call
 * `preloadChatPanel` when the user points at or focuses the button that opens it.
 */
const loadChatPanel = (): Promise<ComponentType<ChatPanelProps>> =>
  import('./chat-panel').then(
    (m) => m.ChatPanel,
    // A chunk that fails to load (offline, a deploy in between) must not take the page down.
    () => ChatUnavailable,
  );

function ChatUnavailable() {
  return (
    <div className="flex h-full flex-1 items-center justify-center p-4 text-center text-sm text-muted-foreground">
      The assistant could not load. Reload the page to try again.
    </div>
  );
}

export const ChatPanel = dynamic(loadChatPanel, {
  ssr: false,
  loading: () => (
    <div className="flex h-full flex-1 items-center justify-center gap-2 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading assistant…
    </div>
  ),
});

export function preloadChatPanel(): void {
  void loadChatPanel();
}
