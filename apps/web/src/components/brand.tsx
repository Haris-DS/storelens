import Link from 'next/link';

/**
 * StoreLens "Insight Lens" mark from the brand kit (lens ring + handle + three rising bars).
 * Drawn inline so it follows the theme: ring in the foreground colour, bars in the brand accent
 * (Signal Lime on dark, Lime Deep on light) — exactly the kit's color-on-dark / on-light files.
 */
export function BrandMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" aria-hidden className="shrink-0">
      <g transform="translate(10 10) scale(1.8018) translate(-4.75 -4.75)">
        <circle cx="28" cy="28" r="21" fill="none" stroke="var(--foreground)" strokeWidth="4.5" />
        <line
          x1="44"
          y1="44"
          x2="57"
          y2="57"
          stroke="var(--foreground)"
          strokeWidth="6.5"
          strokeLinecap="round"
        />
        <rect x="17" y="30" width="5.5" height="9" rx="1.5" fill="var(--primary)" />
        <rect x="25.25" y="24" width="5.5" height="15" rx="1.5" fill="var(--primary)" />
        <rect x="33.5" y="17" width="5.5" height="22" rx="1.5" fill="var(--primary)" />
      </g>
    </svg>
  );
}

/** Horizontal logo: mark + "StoreLens" wordmark (Inter Bold, "Lens" in the brand accent). */
export function Brand({ size = 30 }: { size?: number }) {
  return (
    <Link href="/" className="flex items-center gap-2" aria-label="StoreLens home">
      <BrandMark size={size} />
      <span className="text-lg font-bold leading-none tracking-[-0.03em] min-[360px]:text-[20px]">
        Store<span className="text-primary">Lens</span>
      </span>
    </Link>
  );
}
