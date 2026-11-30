/**
 * Decorative chart lines behind the hero: a rising conversion trend, a comparison line and
 * data points, drawn in once on load. Purely visual (aria-hidden), faded at the edges.
 */
export function HeroLines() {
  const main =
    'M0 300 C 120 290, 180 250, 260 262 S 400 210, 480 200 S 640 150, 720 160 S 880 92, 960 80 S 1120 60, 1200 40';
  const compare =
    'M0 320 C 140 316, 220 300, 300 304 S 460 280, 560 276 S 720 250, 820 252 S 1000 226, 1200 214';
  const points: Array<[number, number]> = [
    [260, 262],
    [480, 200],
    [720, 160],
    [960, 80],
  ];
  return (
    <svg
      aria-hidden
      className="pointer-events-none absolute inset-x-0 bottom-0 -z-10 h-[420px] w-full [mask-image:linear-gradient(to_right,transparent,black_20%,black_80%,transparent)]"
      viewBox="0 0 1200 360"
      preserveAspectRatio="none"
      fill="none"
    >
      <defs>
        <linearGradient id="hero-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--primary)" stopOpacity="0.16" />
          <stop offset="100%" stopColor="var(--primary)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[90, 170, 250, 330].map((y) => (
        <line key={y} x1="0" x2="1200" y1={y} y2={y} stroke="var(--border)" strokeDasharray="2 6" />
      ))}
      <path d={`${main} L1200 360 L0 360 Z`} fill="url(#hero-area)" />
      <path
        d={compare}
        stroke="var(--muted-foreground)"
        strokeOpacity="0.35"
        strokeWidth="1.5"
        strokeDasharray="6 6"
      />
      <path
        d={main}
        stroke="var(--primary)"
        strokeOpacity="0.7"
        strokeWidth="2"
        pathLength={1}
        className="[stroke-dasharray:1] [stroke-dashoffset:1] motion-safe:animate-[draw_2.4s_cubic-bezier(0.2,0.7,0.2,1)_0.3s_forwards] motion-reduce:[stroke-dashoffset:0]"
      />
      {points.map(([x, y], i) => (
        <circle
          key={x}
          cx={x}
          cy={y}
          r="4"
          fill="var(--background)"
          stroke="var(--primary)"
          strokeWidth="2"
          className="opacity-0 motion-safe:animate-[fade-up_0.4s_ease-out_forwards] motion-reduce:opacity-100"
          style={{ animationDelay: `${0.9 + i * 0.35}s` }}
        />
      ))}
    </svg>
  );
}
