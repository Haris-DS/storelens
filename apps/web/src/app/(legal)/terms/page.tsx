import type { Metadata } from 'next';
import { Container } from '@storelens/ui';
import { LEGAL } from '@/lib/legal';

export const metadata: Metadata = { title: 'Terms of service' };

export default function TermsPage() {
  return (
    <Container className="max-w-3xl py-12">
      <h1 className="text-3xl font-semibold tracking-tight">Terms of service</h1>
      <p className="mt-2 text-sm text-muted-foreground">Last updated: {LEGAL.lastUpdated}</p>
      <div className="mt-8 space-y-6 text-[15px] leading-relaxed">
        <section>
          <h2 className="text-xl font-semibold">The service</h2>
          <p className="mt-2 text-muted-foreground">
            StoreLens, operated by {LEGAL.companyName}, audits publicly accessible online stores for
            conversion-rate and average-order-value opportunities and provides recommendations. By
            submitting a URL you confirm that you own the store or are authorised to have it
            audited, and you accept these terms.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Acceptable use</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-muted-foreground">
            <li>
              Do not use StoreLens to audit sites you have no right to audit, or to harass, scrape
              or overload any website.
            </li>
            <li>Do not attempt to bypass rate limits, captchas or access other users’ reports.</li>
            <li>
              Free audits are limited per day; we may suspend accounts that abuse the service.
            </li>
          </ul>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Reports are recommendations</h2>
          <p className="mt-2 text-muted-foreground">
            Findings are based on automated checks of public pages at the time of the audit and,
            where marked, AI-assisted judgment. They are recommendations, not guarantees of any
            result. You are responsible for changes you make to your store; test changes on a theme
            copy first.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Done-for-you services</h2>
          <p className="mt-2 text-muted-foreground">
            Requesting a quote through a report creates no obligation on either side. Any
            implementation work is governed by a separate written agreement.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Liability</h2>
          <p className="mt-2 text-muted-foreground">
            The service is provided “as is”. To the maximum extent permitted by law,{' '}
            {LEGAL.companyName} is not liable for indirect or consequential losses, and our total
            liability for the free service is limited to the amount you paid for it (zero).
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Changes and contact</h2>
          <p className="mt-2 text-muted-foreground">
            We may update these terms; continued use after an update means you accept the new terms.
            Questions:{' '}
            <a href={`mailto:${LEGAL.contactEmail}`} className="underline">
              {LEGAL.contactEmail}
            </a>
            . Governing law and venue: {LEGAL.jurisdiction}.
          </p>
        </section>
      </div>
    </Container>
  );
}
