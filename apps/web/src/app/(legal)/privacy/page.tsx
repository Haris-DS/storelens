import type { Metadata } from 'next';
import { Container } from '@storelens/ui';
import { LEGAL } from '@/lib/legal';

export const metadata: Metadata = { title: 'Privacy policy' };

/**
 * Privacy policy (PRD §8). Company details come from lib/legal.ts placeholders until the
 * owner provides the legal entity, contact address and jurisdiction.
 */
export default function PrivacyPage() {
  return (
    <Container className="max-w-3xl py-12">
      <h1 className="text-3xl font-semibold tracking-tight">Privacy policy</h1>
      <p className="mt-2 text-sm text-muted-foreground">Last updated: {LEGAL.lastUpdated}</p>

      <div className="prose-sl mt-8 space-y-6 text-[15px] leading-relaxed">
        <section>
          <h2 className="text-xl font-semibold">Who we are</h2>
          <p className="mt-2 text-muted-foreground">
            StoreLens is operated by {LEGAL.companyName}, {LEGAL.companyAddress}. You can reach us
            at{' '}
            <a href={`mailto:${LEGAL.contactEmail}`} className="underline">
              {LEGAL.contactEmail}
            </a>
            .
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">What we collect</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-muted-foreground">
            <li>
              <strong className="text-foreground">Store URLs you submit</strong> and the public
              pages, screenshots and performance data our crawler collects from them. These pages
              are public; we do not log in to or store credentials for any store.
            </li>
            <li>
              <strong className="text-foreground">Account data</strong> — your email address (and
              name, if you sign in with Google) — used to sign you in and save your audits.
            </li>
            <li>
              <strong className="text-foreground">Lead requests</strong> — name, email,
              phone/WhatsApp, budget range and message when you ask our team for help.
            </li>
            <li>
              <strong className="text-foreground">Technical data</strong> — a salted hash of your IP
              address (never the raw address) used to limit free audits, and standard server logs.
            </li>
          </ul>
        </section>
        <section>
          <h2 className="text-xl font-semibold">How we use it</h2>
          <p className="mt-2 text-muted-foreground">
            To produce your audit report, email you when it is ready, let you track fixes, respond
            to help requests and keep the service secure. Screenshots and page excerpts may be sent
            to an AI provider (Anthropic) to judge design and copy; we never send customer personal
            data to AI providers.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Retention</h2>
          <p className="mt-2 text-muted-foreground">
            Audits run without an account are deleted, including screenshots, 30 days after they are
            created. Audits saved to an account are kept until you delete them or close your
            account. Lead requests are kept while we work with you and for up to 24 months
            afterwards.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Sharing</h2>
          <p className="mt-2 text-muted-foreground">
            We use service providers to run StoreLens: hosting (Vercel, Railway), database and
            authentication (Supabase), email (Resend), performance data (Google PageSpeed Insights),
            AI analysis (Anthropic), bot protection (Cloudflare) and error monitoring (Sentry).
            Report share links are readable by anyone who has the link; do not share them if your
            report should stay private.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Your rights</h2>
          <p className="mt-2 text-muted-foreground">
            You can ask us to access, correct, export or delete your data at any time by emailing{' '}
            {LEGAL.contactEmail}. Depending on where you live you may have additional rights under
            GDPR, the UK GDPR or CCPA; we honour them for everyone. Governing law:{' '}
            {LEGAL.jurisdiction}.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Cookies</h2>
          <p className="mt-2 text-muted-foreground">
            We use only strictly necessary cookies: your sign-in session, a claim cookie that links
            an anonymous audit to the browser that started it, and your theme preference. No
            advertising cookies.
          </p>
        </section>
      </div>
    </Container>
  );
}
