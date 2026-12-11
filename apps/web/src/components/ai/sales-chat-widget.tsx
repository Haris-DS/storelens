'use client';

import { MessageCircle, X } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { ChatPanel, preloadChatPanel } from './lazy-chat-panel';

const HIDDEN = [/^\/admin/, /^\/audits\//, /^\/r\//, /^\/account/, /^\/dashboard/, /^\/app/];

/** Floating website assistant (marketing pages only; reports have their own assistant). */
export function SalesChatWidget() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  if (HIDDEN.some((re) => re.test(pathname))) return null;
  return (
    <div className="fixed bottom-5 right-5 z-40 print:hidden">
      {open ? (
        <div
          role="dialog"
          aria-label="StoreLens assistant"
          className="glass rim mb-3 flex h-[min(560px,75dvh,calc(100dvh-10.5rem))] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden rounded-3xl short:mb-0 short:h-[calc(100dvh-6rem)]"
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <div>
              <div className="text-sm font-semibold">StoreLens assistant</div>
              <div className="text-xs text-muted-foreground">
                AI · answers about audits, CRO and plans
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close assistant"
              className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="h-4 w-4" aria-hidden />
            </button>
          </div>
          <ChatPanel
            api="/api/ai/chat/sales"
            className="flex-1"
            intro="Hi! I can explain what StoreLens checks, which plan fits your store, or connect you with our Shopify CRO developer. What are you selling, and where?"
            contactAction="Contact the CRO team"
            suggestions={[
              'What does the audit check?',
              'Which plan should I choose?',
              'Can you fix my store for me?',
            ]}
          />
        </div>
      ) : null}
      {/* On short screens the open panel has its own close button and needs the launcher's room. */}
      <div className={open ? 'flex justify-end short:hidden' : 'flex justify-end'}>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          onPointerEnter={preloadChatPanel}
          onFocus={preloadChatPanel}
          aria-expanded={open}
          aria-label={open ? 'Close assistant' : 'Chat with the StoreLens assistant'}
          className="btn-glow inline-flex h-14 w-14 items-center justify-center rounded-full shadow-xl"
        >
          {open ? (
            <X className="h-5 w-5" aria-hidden />
          ) : (
            <MessageCircle className="h-6 w-6" aria-hidden />
          )}
        </button>
      </div>
    </div>
  );
}
