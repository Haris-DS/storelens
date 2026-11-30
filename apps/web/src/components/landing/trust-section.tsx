import Link from 'next/link';
import {
  BadgeCheck,
  Bot,
  Check,
  Eye,
  FileSearch,
  Lock,
  Minus,
  ShieldCheck,
  Wrench,
} from 'lucide-react';
import { SectionHeading } from './section-heading';

const PILLARS = [
  {
    icon: Eye,
    title: 'Read-only, always',
    body: 'We load your public pages like a shopper would. No app install, no admin access, nothing on your store is changed.',
  },
  {
    icon: Bot,
    title: 'A crawler that says who it is',
    body: 'Our browser identifies itself in every request and has a public page explaining exactly what it does.',
    href: '/bot',
    link: 'About our crawler',
  },
  {
    icon: FileSearch,
    title: 'Proof for every finding',
    body: 'Each issue comes with the element, a screenshot crop and the measurement behind it — not a generic tip.',
  },
  {
    icon: BadgeCheck,
    title: 'Unverifiable means unscored',
    body: 'If a check cannot be confirmed on your store, it is marked “not verifiable” and left out of the score.',
  },
  {
    icon: Lock,
    title: 'Private by default',
    body: 'Reports live in your account. Share links are read-only and only exist when you create them.',
    href: '/privacy',
    link: 'Privacy policy',
  },
  {
    icon: Wrench,
    title: 'Made to work with your developer',
    body: 'We say what to change, why and where. Your developer or agency stays in charge of the build.',
  },
];

const COMPARE: Array<[string, boolean, boolean]> = [
  ['Every finding backed by a screenshot and measurement', true, false],
  ['Issues ranked by business impact, not alphabetically', true, false],
  ['Unknowns labelled instead of guessed', true, false],
  ['Audience ideas marked as hypotheses with confidence', true, false],
  ['No promised conversion lift without your real data', true, false],
  ['Country-specific CRO and payment advice', true, false],
];

export function TrustSection() {
  return (
    <section id="trust" className="relative scroll-mt-16 py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6">
        <SectionHeading
          eyebrow="Why trust StoreLens"
          title={
            <>
              Honest answers, <span className="text-glow">backed by evidence</span>
            </>
          }
          lede="An audit is only useful if you can believe it. These are the rules every StoreLens report follows."
        />

        <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {PILLARS.map(({ icon: Icon, title, body, href, link }) => (
            <article
              key={title}
              className="glass group relative overflow-hidden rounded-3xl p-6 transition-transform duration-300 hover:-translate-y-1"
            >
              <div
                className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-primary/20 opacity-0 blur-2xl transition-opacity duration-300 group-hover:opacity-100"
                aria-hidden
              />
              <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-[color-mix(in_oklab,var(--primary)_55%,var(--gold))] text-white shadow-[0_10px_30px_-10px_var(--beam)]">
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <h3 className="font-heading mt-5 text-2xl leading-none">{title}</h3>
              <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{body}</p>
              {href ? (
                <Link
                  href={href}
                  className="mt-3 inline-block text-sm font-medium text-primary underline-offset-4 hover:underline"
                >
                  {link} →
                </Link>
              ) : null}
            </article>
          ))}
        </div>

        {/* Honest comparison */}
        <div className="glass rim mt-10 overflow-hidden rounded-3xl">
          <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 border-b border-border px-5 py-4 sm:gap-x-10 sm:px-8">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-primary" aria-hidden />
              <span className="font-heading text-xl">What sets the report apart</span>
            </div>
            <span className="font-heading w-20 text-center text-lg text-primary sm:w-28">
              StoreLens
            </span>
            <span className="w-20 text-center text-xs text-muted-foreground sm:w-28">
              Typical checklist
            </span>
          </div>
          <ul>
            {COMPARE.map(([label, us, them]) => (
              <li
                key={label}
                className="grid grid-cols-[1fr_auto_auto] items-center gap-x-4 border-b border-border/60 px-5 py-3 text-sm last:border-0 sm:gap-x-10 sm:px-8"
              >
                <span>{label}</span>
                <span className="flex w-20 justify-center sm:w-28">
                  {us ? (
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-success/15 text-success">
                      <Check className="h-3.5 w-3.5" aria-label="Yes" />
                    </span>
                  ) : null}
                </span>
                <span className="flex w-20 justify-center text-muted-foreground sm:w-28">
                  {them ? (
                    <Check className="h-4 w-4" aria-label="Yes" />
                  ) : (
                    <Minus className="h-4 w-4" aria-label="Usually not" />
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
