import { describe, expect, it } from 'vitest';
import {
  brandFromPage,
  brandLogoType,
  readStoreBrand,
  reportFileName,
  resolveStoreName,
  REPORT_DOCUMENTS,
} from '../src';

// Synthetic pages on reserved hosts only.
const page = (over: Partial<Parameters<typeof brandFromPage>[0]> = {}) => ({
  url: 'https://shop.example/',
  meta: {},
  jsonLd: [],
  html: '<html><body></body></html>',
  ...over,
});

describe('brandFromPage (store name and logo from its own metadata)', () => {
  it('prefers og:site_name, then a JSON-LD Organization, then application-name', () => {
    const org = { '@type': 'Organization', name: 'Org Name', logo: 'https://shop.example/l.png' };
    expect(brandFromPage(page({ meta: { 'og:site_name': 'Northwind' }, jsonLd: [org] }))).toEqual({
      name: 'Northwind',
      nameSource: 'site_name',
      logoUrl: 'https://shop.example/l.png',
    });
    expect(brandFromPage(page({ jsonLd: [{ '@graph': [org] }] })).name).toBe('Org Name');
    expect(brandFromPage(page({ meta: { 'application-name': 'App' } })).nameSource).toBe(
      'application_name',
    );
  });

  it('never uses the page title, a URL or an e-mail address as the name', () => {
    expect(brandFromPage(page({ html: '<title>Buy now – Best shop</title>' })).name).toBeNull();
    expect(brandFromPage(page({ meta: { 'og:site_name': 'https://shop.example' } })).name).toBe(
      null,
    );
    expect(brandFromPage(page({ meta: { 'og:site_name': 'hi@shop.example' } })).name).toBeNull();
  });

  it('reads an ImageObject logo and resolves protocol-relative and relative URLs', () => {
    const logo = (l: unknown) =>
      brandFromPage(page({ jsonLd: [{ '@type': ['Organization'], name: 'N', logo: l }] })).logoUrl;
    expect(logo({ '@type': 'ImageObject', url: '//cdn.shop.example/logo.png' })).toBe(
      'https://cdn.shop.example/logo.png',
    );
    expect(logo('/files/logo.svg')).toBe('https://shop.example/files/logo.svg');
    expect(logo('javascript:alert(1)')).toBeNull();
    expect(logo('data:image/png;base64,AAAA')).toBeNull();
  });

  it('falls back to the header logo image, taking the largest srcset candidate', () => {
    const html =
      '<header><img src="/hero.jpg" alt="Hero"><img class="header-logo__image" alt="Home" ' +
      'src="//shop.example/logo.png?height=36" srcset="//shop.example/logo.png?height=36 1x, ' +
      '//shop.example/logo.png?height=108&amp;v=2 3x"></header>';
    expect(brandFromPage(page({ html })).logoUrl).toBe(
      'https://shop.example/logo.png?height=108&v=2',
    );
  });

  it('returns nothing when the store declares no brand', () => {
    expect(brandFromPage(page())).toEqual({ name: null, nameSource: null, logoUrl: null });
  });
});

describe('resolveStoreName', () => {
  const brand = { name: 'Declared', nameSource: 'site_name' as const };
  it('an explicit override wins, then the declared name, then the domain', () => {
    expect(resolveStoreName({ override: 'Override Co', brand, domain: 'shop.example' })).toEqual({
      name: 'Override Co',
      source: 'override',
    });
    expect(resolveStoreName({ override: '  ', brand, domain: 'shop.example' }).source).toBe(
      'site_name',
    );
    expect(resolveStoreName({ override: null, brand: null, domain: 'shop.example' })).toEqual({
      name: 'shop.example',
      source: 'domain',
    });
  });
});

describe('reportFileName', () => {
  const date = new Date('2026-12-10T18:30:50Z');
  it('names the store, the document and the report date', () => {
    expect(
      reportFileName({ storeName: 'Northwind', domain: 'shop.example', document: 'roadmap', date }),
    ).toBe('Northwind-30-60-90-Day-Growth-Roadmap-2026-12-10.pdf');
    expect(
      reportFileName({
        storeName: 'Café Nørd & Co.',
        domain: 'x.example',
        document: 'audit',
        date,
      }),
    ).toBe('Cafe-Nord-Co-CRO-Sales-Growth-Intelligence-Audit-2026-12-10.pdf');
  });

  it('gives every document type its own file name', () => {
    const names = REPORT_DOCUMENTS.map((document) =>
      reportFileName({ storeName: 'N', domain: 'shop.example', document, date }),
    );
    expect(new Set(names).size).toBe(REPORT_DOCUMENTS.length);
  });

  it('falls back to the domain when the name has no usable characters', () => {
    expect(
      reportFileName({ storeName: '★★★', domain: 'shop.example', document: 'findings', date }),
    ).toBe('shop-example-Audit-Findings-2026-12-10.pdf');
  });
});

describe('stored brand', () => {
  it('accepts only embeddable logo types and rejects malformed records', () => {
    expect(brandLogoType('image/png; charset=binary')).toBe('image/png');
    expect(brandLogoType('text/html')).toBeNull();
    expect(readStoreBrand({ name: 'N' })).toBeNull();
    expect(
      readStoreBrand({
        name: 'N',
        nameSource: 'site_name',
        logoSourceUrl: null,
        logo: null,
        capturedAt: '2026-12-10T18:30:50.000Z',
      })?.name,
    ).toBe('N');
  });
});
