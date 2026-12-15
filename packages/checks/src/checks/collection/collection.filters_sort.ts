import { defineCheck, result } from '../../define-check';
import { FILTER_RE, SORT_RE } from '../../lib/text';

/** Fewer products than this are all in view at once; there is nothing to filter or sort. */
const MIN_PRODUCTS = 4;

export default defineCheck({
  id: 'collection.filters_sort',
  category: 'navigation_discovery',
  pageType: 'collection',
  devices: ['mobile'],
  method: 'rule',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 3,
  defaultEffort: 2,
  version: 2,
  title: 'Collection pages offer filters and sorting',
  whyItMatters:
    'Shoppers who can narrow a collection by size, color or price find a product they want much faster — and those who cannot, leave.',
  fixGuide: {
    what: 'Enable product filters (size, color, price, availability) and a sort dropdown on collection pages, visible on mobile.',
    why: 'On collections with more than ~12 products, filtering is how shoppers find “the one”; without it they scroll, get tired and bounce.',
    steps: [
      'Install Shopify’s free “Search & Discovery” app from the App Store if it is not installed.',
      'In the app, open Filters → Add filter. Add Availability, Price, and the product options you use (Size, Color). Group similar values (e.g. “Navy” and “Dark blue”).',
      'Open Online Store → Themes → Customize → Collections → Default collection. Select the “Product grid” section and enable “Enable filtering” and “Enable sorting” (names vary slightly in {{themeName}}).',
      'Choose the filter layout: “Drawer” works best on mobile; make the “Filter” button obvious at the top of the grid.',
      'Set a sensible default sort (Best selling) under Products → Collections → the collection → Sort.',
      'Test on a phone: filter by one size and confirm the product count updates.',
    ],
    freeOption:
      'Shopify Search & Discovery (free) plus the theme’s built-in filter and sort settings.',
    appOption:
      'A search & filter app (category: search and discovery) adds color swatches in filters, instant results and merchandising rules for larger catalogs.',
    measure:
      'Collection → product page click-through rate and exits from collection pages (Shopify Analytics → Sessions by landing page / Behavior reports).',
  },
  evaluate(ctx) {
    const page = ctx.page('collection', 'mobile') ?? ctx.page('collection', 'desktop');
    if (!page) return result.notDetectable('No collection page was captured.');

    // A filter *container* only counts when it actually contains controls (themes often render
    // an empty facets wrapper when filtering is disabled).
    const filterContainer = page
      .selectVisible(
        '#FacetFiltersForm, .facets, facet-filters-form, [data-filter], .collection-filters, .boost-pfs-filter-tree, .filter-form, .filters, #filters, .sidebar-filter',
      )
      .find((container) => {
        const controls = page
          .descendantsOf(container)
          .filter(
            (d) => d.visible && (d.interactive || d.tag === 'details' || d.tag === 'summary'),
          );
        return controls.some(
          (d) =>
            d.tag === 'input' ||
            d.tag === 'summary' ||
            d.tag === 'details' ||
            FILTER_RE.test(d.text) ||
            (d.ariaLabel !== undefined && FILTER_RE.test(d.ariaLabel)) ||
            (d.name !== undefined && /^filter\./.test(d.name)),
        );
      });
    const filterControl =
      filterContainer ??
      page.elements.find(
        (e) =>
          e.visible &&
          e.interactive &&
          (FILTER_RE.test(e.text) || (e.ariaLabel !== undefined && FILTER_RE.test(e.ariaLabel))) &&
          e.text.length <= 40,
      ) ??
      page.select('input[name^="filter."]').find((e) => e.visible || e.box.h > 0);

    const sortControl =
      page
        .selectVisible(
          'select[name="sort_by"], #SortBy, .facet-filters__sort, [data-sort], .collection-sort, select#sort-by',
        )
        .find((e) => e.box.h > 10) ??
      page.elements.find(
        (e) =>
          e.visible &&
          e.interactive &&
          SORT_RE.test(e.text) &&
          e.text.length <= 60 &&
          (e.tag === 'select' || e.tag === 'button' || e.role === 'button'),
      );

    const productCount = new Set(
      page
        .linksMatching(/\/products\/[^/?#]+/, { visibleOnly: true })
        .map((l) => l.href?.split('?')[0]),
    ).size;

    const evidence = [];
    if (filterControl)
      evidence.push(
        page.evidenceFor(filterControl, 'Filter controls are available on the collection page.'),
      );
    if (sortControl)
      evidence.push(
        page.evidenceFor(sortControl, 'A sort control is available on the collection page.'),
      );

    if (filterControl && sortControl)
      return result.pass(evidence, { summary: 'Filters and sorting are available.' });

    if (productCount > 0 && productCount < MIN_PRODUCTS && !filterControl && !sortControl) {
      return result.notDetectable(
        `The collection we captured lists only ${productCount} product${productCount === 1 ? '' : 's'}, too few to need filters or sorting, so larger collections could not be assessed.`,
      );
    }

    const missing = [!filterControl && 'filters', !sortControl && 'sorting']
      .filter(Boolean)
      .join(' and ');
    evidence.push(
      page.evidenceMissing(
        `No ${missing} found on the collection page (${productCount} products listed).`,
      ),
    );

    // Small collections can live without filters; treat as warning.
    if (!filterControl && sortControl && productCount <= 8) {
      return result.warning(evidence, {
        summary: `Sorting available; no filters (small collection of ${productCount} products).`,
        confidence: 0.7,
        impact: 2,
      });
    }
    if (!filterControl && !sortControl)
      return result.fail(evidence, { summary: 'Neither filters nor sorting found.' });
    return result.warning(evidence, { summary: `Missing ${missing}.` });
  },
});
