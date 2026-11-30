/**
 * Decorative night-sky backdrop: diagonal light beams, an indigo aurora and twinkling stars.
 * Star positions come from a fixed seed so server and client render the same markup.
 * Purely visual (aria-hidden); motion stops under prefers-reduced-motion (global rule).
 */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export function NightSky({ stars = 46, beams = true }: { stars?: number; beams?: boolean }) {
  const rnd = seeded(7);
  const dots = Array.from({ length: stars }, (_, i) => ({
    left: rnd() * 100,
    top: rnd() * 100,
    size: rnd() < 0.15 ? 3 : rnd() < 0.5 ? 2 : 1.5,
    delay: rnd() * 3,
    tone: i % 9 === 0 ? 'var(--gold)' : i % 5 === 0 ? 'var(--primary)' : 'var(--foreground)',
  }));
  return (
    <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden>
      <div className="absolute inset-0 bg-aurora" />
      {beams ? (
        <>
          <div className="absolute -left-[10%] -top-[30%] h-[140%] w-[22%] animate-beam bg-gradient-to-b from-[var(--beam)] via-[var(--glow)] to-transparent blur-2xl" />
          <div
            className="absolute left-[30%] -top-[40%] h-[140%] w-[12%] animate-beam bg-gradient-to-b from-[var(--beam)] to-transparent opacity-70 blur-2xl"
            style={{ animationDelay: '-3s' }}
          />
          <div
            className="absolute left-[62%] -top-[35%] h-[130%] w-[16%] animate-beam bg-gradient-to-b from-[var(--glow)] to-transparent blur-3xl"
            style={{ animationDelay: '-6s' }}
          />
        </>
      ) : null}
      {dots.map((d, i) => (
        <span
          key={i}
          className="absolute animate-twinkle rounded-full"
          style={{
            left: `${d.left}%`,
            top: `${d.top}%`,
            width: d.size,
            height: d.size,
            background: d.tone,
            animationDelay: `${d.delay}s`,
            opacity: 0.6,
          }}
        />
      ))}
    </div>
  );
}
