import { Sparkle } from 'lucide-react';

/** Slanted band of scrolling words between sections (decorative; duplicated for a seamless loop). */
export function Marquee({ words }: { words: string[] }) {
  const row = [...words, ...words];
  return (
    <div className="relative -my-6 overflow-hidden py-10" aria-hidden>
      <div className="-rotate-2 border-y border-primary/30 bg-primary py-4 shadow-[0_20px_60px_-20px_var(--beam)]">
        <div className="flex w-max animate-marquee items-center gap-10 pr-10">
          {row.map((w, i) => (
            <span
              key={i}
              className="font-heading flex items-center gap-10 text-3xl uppercase tracking-tight text-primary-foreground sm:text-4xl"
            >
              {w}
              <Sparkle className="h-6 w-6 fill-current text-primary-foreground" />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
