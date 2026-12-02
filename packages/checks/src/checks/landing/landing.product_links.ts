import { defineCheck, result } from '../../define-check';

const PRODUCT_RE = /\/products\/[^/?#]+/i;
const COLLECTION_RE = /\/collections\/[^/?#]+/i;

export default defineCheck({
  id: 'landing.product_links',
  category: 'navigation_discovery',
  pageType: 'landing',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: ['quick_win_candidate'],
  defaultImpact: 4,
  defaultEffort: 1,
  version: 1,
  title: 'Your page links to the products it talks about',
  whyItMatters:
    'Readers who are convinced by the page need a direct path to buy. Pages that only link to the menu leave the sale to chance.',
  fixGuide: {
    what: 'Link to the specific products (or a collection) mentioned on the page, inside the content and at the end.',
    why: 'In-content product links and product cards are the shortest route from interest to add to cart.',
    steps: [
      'List the products or collection this page should sell.',
      'In the page editor, link product names in the text to their product pages.',
      'Add a “Featured product” or “Featured collection” section at the end of the page ({{themeName}}).',
      'Avoid linking only to the homepage.',
    ],
    freeOption: 'Featured product / collection sections are built into Online Store 2.0 themes.',
    appOption: 'A shoppable content app can embed product cards inside blog posts and pages.',
    measure: 'Product views and add-to-carts from sessions that landed on this page.',
  },
  evaluate(ctx) {
    const page = ctx.page('landing', 'mobile') ?? ctx.page('landing', 'desktop');
    if (!page) return result.notDetectable('Your page could not be captured.');
    // Only links in the page body count; the header menu and footer are on every page.
    const body = page.elements.filter(
      (e) => e.tag === 'a' && e.href !== undefined && !page.inChrome(e),
    );
    const products = body.filter((e) => PRODUCT_RE.test(e.href ?? ''));
    const collections = body.filter((e) => COLLECTION_RE.test(e.href ?? ''));
    const firstProduct = products[0];
    const first = firstProduct ?? collections[0];
    if (firstProduct) {
      return result.pass(
        [
          page.evidenceFor(
            firstProduct,
            `The page links to ${new Set(products.map((p) => p.href)).size} product page(s).`,
          ),
        ],
        {
          summary: `${new Set(products.map((p) => p.href)).size} product link(s) in the page content.`,
        },
      );
    }
    if (first) {
      return result.warning(
        [page.evidenceFor(first, 'The page links to a collection but not to specific products.')],
        { summary: 'Links to a collection only, no specific products.' },
      );
    }
    return result.fail(
      [page.evidenceMissing('The page content does not link to any product or collection.')],
      { summary: 'No product or collection links in the page content.' },
    );
  },
});
