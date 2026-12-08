import { BrandMark } from '@/components/brand';
import { SectionHeading } from './section-heading';

/** Tools the audit detects on public pages (from the analytics / trust / payment checks). */
const INNER = [
  'Google Analytics 4',
  'Google Tag Manager',
  'Meta Pixel',
  'TikTok Pixel',
  'Klaviyo',
  'Hotjar',
];
const OUTER = [
  'Shop Pay',
  'Apple Pay',
  'Google Pay',
  'PayPal',
  'Klarna',
  'Judge.me',
  'Loox',
  'Okendo',
  'Trustpilot',
  'Microsoft Clarity',
];

function Ring({ items, radius, reverse }: { items: string[]; radius: number; reverse?: boolean }) {
  return (
    <div
      className="absolute inset-0 animate-spin-slow"
      style={{ animationDirection: reverse ? 'reverse' : 'normal' }}
    >
      <div
        className="absolute left-1/2 top-1/2 rounded-full border border-dashed border-border"
        style={{ width: radius * 2, height: radius * 2, marginLeft: -radius, marginTop: -radius }}
      />
      {items.map((t, i) => {
        const a = (i / items.length) * Math.PI * 2;
        return (
          <div
            key={t}
            className="absolute left-1/2 top-1/2"
            style={{
              transform: `translate(${Math.cos(a) * radius}px, ${Math.sin(a) * radius}px) translate(-50%, -50%)`,
            }}
          >
            {/* Counter-rotate so labels stay upright. */}
            <span
              className="glass block animate-spin-slow whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-medium"
              style={{ animationDirection: reverse ? 'normal' : 'reverse' }}
            >
              {t}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** "Detects your stack" orbit: what StoreLens recognises on a store, around the brand mark. */
export function StackOrbit() {
  return (
    <section className="relative overflow-hidden py-24">
      <div className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-14 px-4 sm:px-6 lg:grid-cols-[1fr_1.1fr]">
        <div>
          <SectionHeading
            align="left"
            eyebrow="Stack detection"
            title={
              <>
                Knows your stack <span className="text-glow">before you explain it</span>
              </>
            }
            lede="Every audit detects the analytics, ad pixels, payment methods and review apps running on your public pages — and flags what’s missing, duplicated or slowing you down."
          />
          <ul className="mt-7 grid gap-3 text-sm sm:grid-cols-2">
            {[
              ['Analytics & tags', 'GA4, Tag Manager, behaviour analytics'],
              ['Ad pixels', 'Meta, TikTok, Pinterest'],
              ['Express checkout', 'Shop Pay, Apple Pay, Google Pay, PayPal'],
              ['Reviews & trust', 'Judge.me, Loox, Okendo, Trustpilot'],
            ].map(([t, d]) => (
              <li key={t} className="glass rounded-2xl p-4">
                <div className="font-semibold">{t}</div>
                <div className="mt-0.5 text-muted-foreground">{d}</div>
              </li>
            ))}
          </ul>
          <p className="mt-4 text-xs text-muted-foreground">
            Detection only — StoreLens never connects to or changes these tools.
          </p>
        </div>
        <div
          className="relative aspect-square w-[520px] max-w-none origin-center justify-self-center scale-[0.62] sm:scale-90 lg:scale-100 -my-24 sm:-my-6 lg:my-0"
          aria-hidden
        >
          <div className="absolute left-1/2 top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary/20 blur-3xl" />
          <Ring items={OUTER} radius={235} reverse />
          <Ring items={INNER} radius={140} />
          <div className="glass rim absolute left-1/2 top-1/2 flex h-28 w-28 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full">
            <BrandMark size={56} />
          </div>
        </div>
      </div>
    </section>
  );
}
