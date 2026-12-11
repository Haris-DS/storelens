import type { ReactNode } from 'react';
import { BrandMark } from '@/components/brand';
import type { ReportBrand } from '@/lib/report-data';

/**
 * First page of every document in the report pack, in a fixed hierarchy: the store's logo
 * (when the audit stored one), the store's name, the document title, the domain and dates, and
 * a discreet StoreLens credit at the foot. A store without a usable logo gets the same layout
 * with its name alone: no placeholder, no broken image, no invented mark.
 */
export function PackCover({
  brand,
  logoSrc,
  title,
  domain,
  reportDate,
  capturedDate,
  children,
  note,
}: {
  brand: ReportBrand;
  /** The stored logo as a data URI, or null for a name-only cover. */
  logoSrc: string | null;
  title: string;
  domain: string;
  reportDate: string;
  capturedDate: string | null;
  /** Document-specific cover content (key figures, contents). */
  children?: ReactNode;
  /** Method or companion note above the credit. */
  note?: ReactNode;
}) {
  return (
    <section
      className="pr-cover pr-pack-cover"
      aria-label="Cover"
      data-cover-logo={logoSrc ? 'yes' : 'no'}
    >
      <header className="pr-pack-head">
        {logoSrc ? (
          // A data URI of our stored copy: no network fetch at print time, so it cannot break.
          // eslint-disable-next-line @next/next/no-img-element
          <img className="pr-pack-logo" src={logoSrc} alt={`${brand.name} logo`} />
        ) : null}
        <p className="pr-pack-store" data-name-source={brand.source}>
          {brand.name}
        </p>
        <h1 className="pr-pack-title">{title}</h1>
        <p className="pr-pack-meta">
          {/* A store without a declared name is already titled by its domain. */}
          {brand.source === 'domain' ? null : <span>{domain}</span>}
          <span>Report date {reportDate}</span>
          {capturedDate ? <span>Evidence captured {capturedDate}</span> : null}
        </p>
      </header>
      <div className="pr-pack-body">{children}</div>
      <footer className="pr-pack-foot">
        {note ? <div className="pr-pack-note">{note}</div> : null}
        <p className="pr-pack-credit">
          <BrandMark size={12} />
          <span>Prepared by StoreLens</span>
        </p>
      </footer>
    </section>
  );
}

/** Key figures on a companion cover: number over label, with a hairline above. */
export function CoverFigures({ items }: { items: Array<{ value: ReactNode; label: string }> }) {
  return (
    <dl className="pr-pack-figures">
      {items.map((i) => (
        <div key={i.label}>
          <dt>{i.label}</dt>
          <dd>{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** The document's sections, in order (the PDF outline gives the page numbers). */
export function CoverContents({ items }: { items: string[] }) {
  return (
    <div className="pr-pack-contents">
      <p className="pr-pack-contents-title">Contents</p>
      <ol>
        {items.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ol>
    </div>
  );
}
