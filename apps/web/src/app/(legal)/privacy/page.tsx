import type { Metadata } from 'next';
import { Container } from '@storelens/ui';
import { LEGAL } from '@/lib/legal';

export const metadata: Metadata = { title: 'Privacy policy' };

/** Service providers (sub-processors), with what each one receives. Keep in step with the code. */
const PROVIDERS: Array<{ name: string; purpose: string; data: string; when?: string }> = [
  {
    name: 'Vercel',
    purpose: 'Hosts this website and its API.',
    data: 'Every request to the site, including IP addresses in short-lived server logs.',
  },
  {
    name: 'Supabase',
    purpose: 'Database, sign-in and file storage.',
    data: 'Accounts, audits, screenshots, PDF reports, help requests and store connections.',
  },
  {
    name: 'GitHub (Actions)',
    purpose: 'Runs the audit worker that visits store pages.',
    data: 'Store URLs and the public pages being audited. Its logs hide URLs and email addresses.',
  },
  {
    name: 'Upstash',
    purpose: 'Job queue between the website and the audit worker.',
    data: 'Audit job IDs and their status; no account or contact details.',
  },
  {
    name: 'Google',
    purpose:
      'AI analysis and the assistants (Gemini API), speed data (PageSpeed Insights) and, if you choose it, Google sign-in.',
    data: 'See "AI features" above. PageSpeed Insights receives the public URLs being audited.',
  },
  {
    name: 'Cloudflare',
    purpose: 'Turnstile bot protection on the audit form.',
    data: 'Browser and connection signals used to tell people from bots.',
  },
  {
    name: 'Shopify',
    purpose: 'Store data for owners who connect their store.',
    data: 'Store and order data, read through Shopify’s API.',
    when: 'only if you connect a store',
  },
  {
    name: 'Resend',
    purpose: 'Sends emails such as report and help-request notifications.',
    data: 'Recipient addresses and the email content (a help-request notice includes the request).',
    when: 'when email sending is switched on',
  },
  {
    name: 'Stripe',
    purpose: 'Card payments for paid plans.',
    data: 'Billing details you enter at checkout (we never see full card numbers).',
    when: 'when online payments are switched on',
  },
  {
    name: 'Sentry',
    purpose: 'Error monitoring.',
    data: 'Technical details of errors, such as the page address and browser type.',
    when: 'when error monitoring is switched on',
  },
  {
    name: 'Groq, OpenRouter or Anthropic',
    purpose: 'Back-up AI providers if Gemini is unavailable.',
    data: 'The same as Gemini, under the same rules.',
    when: 'only if we switch one on',
  },
];

/**
 * Privacy policy (PRD §8). Every statement here must match what the code does: update it with
 * any change to what we collect, which providers receive it, or how long we keep it. Company
 * details come from the NEXT_PUBLIC_LEGAL_* settings (lib/legal.ts).
 */
export default function PrivacyPage() {
  return (
    <Container className="max-w-3xl py-12">
      <h1 className="text-3xl font-semibold tracking-tight">Privacy policy</h1>
      <p className="mt-2 text-sm text-muted-foreground">Last updated: {LEGAL.privacyLastUpdated}</p>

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
              pages, screenshots and speed data our crawler collects from them. The crawler only
              visits public pages and never signs in to a store.
            </li>
            <li>
              <strong className="text-foreground">Store connections</strong>: if you connect a
              Shopify store, we keep the access details you give us (encrypted) and read store and
              order data through Shopify&apos;s API to show your revenue and orders. We keep totals,
              not your customers&apos; names or contact details. You can disconnect the store at any
              time.
            </li>
            <li>
              <strong className="text-foreground">Store figures you enter</strong>, such as traffic
              and sales, to estimate what issues cost you.
            </li>
            <li>
              <strong className="text-foreground">Account data</strong>: your email address (and
              name, if you sign in with Google), used to sign you in and save your audits.
            </li>
            <li>
              <strong className="text-foreground">Help requests</strong>: name, email,
              phone/WhatsApp (optional), budget range and message, from the report&apos;s request
              form or the website assistant&apos;s contact form.
            </li>
            <li>
              <strong className="text-foreground">Assistant questions</strong> you type into the
              report assistant or the website assistant. We do not store these conversations.
            </li>
            <li>
              <strong className="text-foreground">Technical data</strong>: a salted hash of your IP
              address (never the raw address) to limit free audits and abuse; a sign-in log (email,
              sign-in method, hashed IP address and browser type) to protect accounts; and
              short-lived server logs.
            </li>
          </ul>
        </section>
        <section>
          <h2 className="text-xl font-semibold">How we use it</h2>
          <p className="mt-2 text-muted-foreground">
            To produce your audit report, sign you in, send account emails, respond to help requests
            and keep the service secure. We do not sell your data, and this website runs no
            analytics or advertising trackers.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">AI features</h2>
          <ul className="mt-2 list-disc space-y-1.5 pl-5 text-muted-foreground">
            <li>
              During an audit, screenshots and text from the store&apos;s public pages are sent to
              Google&apos;s Gemini API to judge design and copy.
            </li>
            <li>
              The AI summary, the report assistant and the website assistant send the report&apos;s
              findings and your questions to the Gemini API. Before anything is sent, we replace the
              email addresses and phone numbers we can detect with placeholders. The contact form in
              the website assistant goes only to us, never to the AI. We never send your Shopify
              sales data or the store figures you enter.
            </li>
            <li>
              We use Gemini&apos;s free tier. Under Google&apos;s terms for it, Google may use what
              we send to improve its products, and people at Google may review it. Please do not
              type personal or confidential information into the assistants.
            </li>
            <li>
              AI answers can be wrong. The checks and evidence in your report are the source of
              truth.
            </li>
          </ul>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Retention</h2>
          <p className="mt-2 text-muted-foreground">
            Audits run without an account are deleted, including screenshots, 30 days after they are
            created. Audits saved to an account are kept while you have the account; ask us and we
            will delete them. The sign-in log is kept for 180 days. Help requests are kept while we
            work with you and for up to 24 months afterwards.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Service providers</h2>
          <p className="mt-2 text-muted-foreground">
            These companies process data for us to run StoreLens. Some of them process it outside
            your country, including in the United States.
          </p>
          <ul className="mt-3 space-y-2 text-muted-foreground">
            {PROVIDERS.map((p) => (
              <li key={p.name}>
                <strong className="text-foreground">{p.name}</strong>
                {p.when ? <span> ({p.when})</span> : null}: {p.purpose} {p.data}
              </li>
            ))}
          </ul>
          <p className="mt-3 text-muted-foreground">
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
          <h2 className="text-xl font-semibold">Cookies and local storage</h2>
          <p className="mt-2 text-muted-foreground">
            We use only what the site needs to work: sign-in session cookies, a claim cookie that
            links an anonymous audit to the browser that started it, and your theme preference, kept
            in your browser&apos;s local storage. No advertising or analytics cookies.
          </p>
        </section>
        <section>
          <h2 className="text-xl font-semibold">Changes</h2>
          <p className="mt-2 text-muted-foreground">
            We update this page when what we collect, who processes it or how long we keep it
            changes. The date at the top shows the latest change.
          </p>
        </section>
      </div>
    </Container>
  );
}
