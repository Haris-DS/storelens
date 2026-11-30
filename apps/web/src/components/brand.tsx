import Link from 'next/link';
import { useId } from 'react';

/** StoreLens mark: a lens (ring) over rising bars on an indigo tile — "seeing what moves conversion". */
export function BrandMark({ size = 30 }: { size?: number }) {
  const id = useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <defs>
        <linearGradient id={`${id}-g`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="oklch(0.72 0.17 285)" />
          <stop offset="1" stopColor="oklch(0.5 0.24 277)" />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx="9" fill={`url(#${id}-g)`} />
      <circle cx="14" cy="14" r="7.2" fill="none" stroke="white" strokeWidth="2.6" />
      <path d="M19.4 19.4 24.5 24.5" stroke="white" strokeWidth="2.6" strokeLinecap="round" />
      <path
        d="M10.6 16.2v-2.4M14 16.2v-4.6M17.4 16.2v-3.4"
        stroke="oklch(0.85 0.15 70)"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Brand() {
  return (
    <Link href="/" className="flex items-center gap-2.5" aria-label="StoreLens home">
      <BrandMark />
      <span className="font-heading text-[21px] leading-none">StoreLens</span>
    </Link>
  );
}
