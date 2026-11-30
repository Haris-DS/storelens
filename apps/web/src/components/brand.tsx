import Link from 'next/link';

/** StoreLens mark: a lens (ring) over a rising bar — "seeing what moves conversion". */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <rect width="32" height="32" rx="9" fill="var(--foreground)" />
      <circle cx="14" cy="14" r="7.2" fill="none" stroke="var(--background)" strokeWidth="2.6" />
      <path
        d="M19.4 19.4 24.5 24.5"
        stroke="var(--background)"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <path
        d="M10.6 16.2v-2.4M14 16.2v-4.6M17.4 16.2v-3.4"
        stroke="var(--primary)"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function Brand() {
  return (
    <Link
      href="/"
      className="flex items-center gap-2.5 font-semibold tracking-tight"
      aria-label="StoreLens home"
    >
      <BrandMark />
      <span className="text-[15px]">StoreLens</span>
    </Link>
  );
}
