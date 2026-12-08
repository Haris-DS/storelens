'use client';

import { Menu } from 'lucide-react';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';

/**
 * Header menu below `xl`: a native <details> disclosure (works without JavaScript) that also
 * closes after a link is followed, after any route change, on Escape and on a press outside it.
 * The header persists across client-side navigations, so an open <details> would otherwise stay
 * open on the next page.
 */
export function MobileMenu({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const pathname = usePathname();

  useEffect(() => {
    if (ref.current) ref.current.open = false;
  }, [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = ref.current;
      if (e.key !== 'Escape' || !el?.open) return;
      el.open = false;
      el.querySelector('summary')?.focus();
    };
    const onPointer = (e: PointerEvent) => {
      const el = ref.current;
      if (el?.open && !el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, []);

  // Same-page links (/#features) change no route, so close on the click itself.
  const closeOnLink = (e: MouseEvent<HTMLElement>) => {
    if ((e.target as Element).closest('a') && ref.current) ref.current.open = false;
  };

  return (
    <details ref={ref} className="group relative xl:hidden">
      <summary
        className="flex h-10 w-10 cursor-pointer list-none items-center justify-center rounded-full text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden"
        aria-label="Menu"
      >
        <Menu className="h-5 w-5" aria-hidden />
      </summary>
      <nav
        aria-label="Mobile"
        onClick={closeOnLink}
        className="surface-menu absolute right-0 top-12 z-40 flex max-h-[calc(100dvh-4.5rem)] w-60 flex-col overflow-y-auto overscroll-contain rounded-2xl p-1.5"
      >
        {children}
      </nav>
    </details>
  );
}
