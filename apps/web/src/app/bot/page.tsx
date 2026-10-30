import type { Metadata } from 'next';
import { Container } from '@storelens/ui';

export const metadata: Metadata = { title: 'About StoreLensBot' };

/** Crawler disclosure page referenced from the crawler user agent (PRD §8, ADR-010). */
export default function BotPage() {
  return (
    <Container className="prose prose-neutral dark:prose-invert max-w-2xl py-12">
      <h1 className="text-3xl font-semibold tracking-tight">About StoreLensBot</h1>
      <p className="mt-4 text-muted-foreground">
        StoreLensBot is the crawler behind StoreLens conversion audits. It visits a store only when
        a person submits that store’s URL on our site — it never discovers or spiders sites on its
        own.
      </p>
      <h2 className="mt-8 text-xl font-semibold">What it fetches</h2>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-muted-foreground">
        <li>
          At most six pages per audit: the homepage, one collection page, one product page and the
          cart, on a phone-sized and a desktop-sized browser.
        </li>
        <li>
          Public JSON endpoints Shopify exposes to every browser (<code>/products.json</code>,{' '}
          <code>/products/&lt;handle&gt;.js</code>, <code>/cart.js</code>) and{' '}
          <code>robots.txt</code>.
        </li>
        <li>
          It adds one item to a temporary cart to review the cart page and drawer. It never visits
          checkout, never places orders and never logs in.
        </li>
        <li>
          No more than one request per second, finishing within about 90 seconds. Audits of the same
          store are cached for 24 hours.
        </li>
      </ul>
      <h2 className="mt-8 text-xl font-semibold">robots.txt</h2>
      <p className="mt-3 text-muted-foreground">
        We honour <code>robots.txt</code> rules for <code>StoreLensBot</code> and <code>*</code>.
        The one exception is a single view of <code>/cart</code> (which Shopify’s default file
        disallows for all crawlers) because the cart checks require it; the load is one request. To
        block audits of your store entirely, add:
      </p>
      <pre className="mt-3 rounded-lg bg-muted p-4 text-sm">
        {`User-agent: StoreLensBot
Disallow: /`}
      </pre>
      <h2 className="mt-8 text-xl font-semibold">Identification</h2>
      <p className="mt-3 text-muted-foreground">
        Requests carry the user agent token <code>StoreLensBot/1.0</code> with a link to this page.
        Questions or removal requests: contact us via the address in our{' '}
        <a href="/privacy" className="underline underline-offset-2">
          privacy policy
        </a>
        .
      </p>
    </Container>
  );
}
