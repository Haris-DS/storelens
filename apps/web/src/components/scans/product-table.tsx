'use client';

import { ExternalLink, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { CatalogProduct } from '@storelens/shared';
import { cn, TableScroller } from '@storelens/ui';
import { money } from './format';

type Sort = 'newest' | 'price-asc' | 'price-desc' | 'discount' | 'title';
type Filter = 'all' | 'sale' | 'soldout';

const PAGE = 50;
const off = (p: CatalogProduct) => (p.compareAt ? 1 - p.price / p.compareAt : 0);
const time = (s: string | null) => (s ? Date.parse(s) || 0 : 0);

/** Searchable, sortable product list from a scan. */
export function ProductTable({ products, origin }: { products: CatalogProduct[]; origin: string }) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('newest');
  const [filter, setFilter] = useState<Filter>('all');
  const [shown, setShown] = useState(PAGE);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const list = products.filter(
      (p) =>
        (filter === 'all' ||
          (filter === 'sale' && p.compareAt !== null) ||
          (filter === 'soldout' && !p.available)) &&
        (!needle ||
          p.title.toLowerCase().includes(needle) ||
          p.vendor.toLowerCase().includes(needle) ||
          p.type.toLowerCase().includes(needle) ||
          p.tags.some((t) => t.toLowerCase().includes(needle))),
    );
    const by: Record<Sort, (a: CatalogProduct, b: CatalogProduct) => number> = {
      newest: (a, b) => time(b.publishedAt) - time(a.publishedAt),
      'price-asc': (a, b) => a.price - b.price,
      'price-desc': (a, b) => b.price - a.price,
      discount: (a, b) => off(b) - off(a),
      title: (a, b) => a.title.localeCompare(b.title),
    };
    return list.sort(by[sort]);
  }, [products, q, sort, filter]);

  const control =
    'h-9 rounded-full border border-input bg-background/60 px-3 text-base pointer-fine:text-sm outline-none focus:border-primary';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-48 flex-1">
          <span className="sr-only">Search products</span>
          <Search
            className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground"
            aria-hidden
          />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setShown(PAGE);
            }}
            placeholder="Search title, vendor, type or tag"
            className={cn(control, 'w-full pl-9')}
          />
        </label>
        <label>
          <span className="sr-only">Show</span>
          <select
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value as Filter);
              setShown(PAGE);
            }}
            className={control}
          >
            <option value="all">All products</option>
            <option value="sale">On sale</option>
            <option value="soldout">Sold out</option>
          </select>
        </label>
        <label>
          <span className="sr-only">Sort by</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            className={control}
          >
            <option value="newest">Newest first</option>
            <option value="price-asc">Price: low to high</option>
            <option value="price-desc">Price: high to low</option>
            <option value="discount">Biggest discount</option>
            <option value="title">Name A–Z</option>
          </select>
        </label>
      </div>
      <p className="text-xs text-muted-foreground">
        {rows.length.toLocaleString()} of {products.length.toLocaleString()} products
      </p>
      <div className="overflow-hidden rounded-xl border border-border">
        <TableScroller label="Products table" hintClassName="px-3 pb-3">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Product</th>
                <th className="px-3 py-2 font-medium">Type</th>
                <th className="px-3 py-2 text-right font-medium">Price</th>
                <th className="px-3 py-2 text-right font-medium">Was</th>
                <th className="px-3 py-2 text-right font-medium">Variants</th>
                <th className="px-3 py-2 font-medium">Stock</th>
                <th className="px-3 py-2 font-medium">Published</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, shown).map((p) => (
                <tr key={p.id} className="border-t border-border">
                  <td className="max-w-72 px-3 py-2">
                    <a
                      href={`${origin}/products/${p.handle}`}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="inline-flex items-center gap-1 hover:text-primary"
                    >
                      <span className="truncate">{p.title}</span>
                      <ExternalLink className="h-3 w-3 shrink-0 opacity-60" aria-hidden />
                    </a>
                    {p.vendor ? (
                      <div className="truncate text-xs text-muted-foreground">{p.vendor}</div>
                    ) : null}
                  </td>
                  <td className="max-w-40 truncate px-3 py-2 text-muted-foreground">
                    {p.type || '—'}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {money(p.price)}
                    {p.priceMax > p.price ? (
                      <span className="text-xs text-muted-foreground">–{money(p.priceMax)}</span>
                    ) : null}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                    {p.compareAt ? (
                      <>
                        <s>{money(p.compareAt)}</s>{' '}
                        <span className="text-xs font-medium text-primary">
                          −{Math.round(off(p) * 100)}%
                        </span>
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{p.variants}</td>
                  <td className="px-3 py-2">
                    {p.available ? (
                      <span className="text-xs">In stock</span>
                    ) : (
                      <span className="text-xs text-destructive">Sold out</span>
                    )}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">
                    {p.publishedAt ? p.publishedAt.slice(0, 10) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroller>
      </div>
      {shown < rows.length ? (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE * 4)}
          className="btn-ghost h-9 rounded-full px-4 text-sm"
        >
          Show more
        </button>
      ) : null}
    </div>
  );
}
