import { describe, expect, it } from 'vitest';
import cta from '../../src/checks/landing/landing.cta_above_fold';
import productLinks from '../../src/checks/landing/landing.product_links';
import readability from '../../src/checks/landing/landing.readability';
import socialProof from '../../src/checks/landing/landing.social_proof';
import seo from '../../src/checks/landing/landing.seo_basics';
import { ALL_CHECKS } from '../../src/registry';
import { runDeterministicChecks } from '../../src/run';
import { buildContext, captureFixture, homePage } from '../../src/testing/index';
import { evaluate } from '../helpers';

const para = (n: number, px = 17) =>
  `<p style="font-size:${px}px">${'Frequency healing uses sound to help the body relax and recover. '.repeat(n)}</p>`;

function landing({
  head = '<title>Hidden benefits of frequency healing</title><meta name="description" content="What frequency healing is, the science behind it and how to start at home with simple tools.">',
  hero = '<a class="button" href="/collections/tuning-forks" style="display:inline-block;padding:14px 24px">Shop tuning forks</a>',
  body = para(2) + para(2),
  extra = '',
} = {}) {
  return `<html><head><meta name="viewport" content="width=device-width,initial-scale=1">${head}</head><body><header><a href="/">Calminity</a><nav><a href="/collections/all">Shop</a></nav></header><main><h1>Hidden benefits of frequency healing</h1>${hero}${body}${extra}</main><footer><a href="/pages/contact">Contact</a></footer></body></html>`;
}
const ctxFor = async (html: string) =>
  buildContext([await captureFixture(html, { pageType: 'landing', device: 'mobile' })]);

describe('landing page checks', () => {
  it('passes a well-built content page', async () => {
    const ctx = await ctxFor(
      landing({
        extra:
          '<a href="/products/tuning-fork-set">Tuning fork set</a><div class="testimonials"><p>“Five stars — I sleep better.” ★★★★★ 120 reviews</p></div>',
      }),
    );
    expect(evaluate(cta, ctx).status).toBe('pass');
    expect(evaluate(productLinks, ctx).status).toBe('pass');
    expect(evaluate(readability, ctx).status).toBe('pass');
    expect(evaluate(seo, ctx).status).toBe('pass');
  });
  it('fails a blog-style page with no way to shop', async () => {
    const ctx = await ctxFor(landing({ hero: '', head: '<title>Blog</title>' }));
    expect(evaluate(cta, ctx).status).toBe('fail');
    expect(evaluate(productLinks, ctx).status).toBe('fail');
    expect(evaluate(socialProof, ctx).status).toBe('fail');
    expect(evaluate(seo, ctx).status).toBe('fail');
  });
  it('flags small body text', async () => {
    const ctx = await ctxFor(landing({ body: para(2, 12) + para(2, 12) }));
    expect(evaluate(readability, ctx).status).toBe('fail');
  });
  it('does not count header menu links as product links', async () => {
    const ctx = await ctxFor(landing({ hero: '' }));
    expect(evaluate(productLinks, ctx).status).toBe('fail');
  });
  it('landing checks are skipped entirely when no page was pasted', async () => {
    const home = await captureFixture(homePage(), { pageType: 'home', device: 'mobile' });
    const { findings } = runDeterministicChecks(ALL_CHECKS, buildContext([home]));
    expect(findings.some((f) => f.check.pageType === 'landing')).toBe(false);
  });
});

describe('landing.readability walls of text', () => {
  it('warns about a paragraph taller than most of the phone screen', async () => {
    const ctx = await ctxFor(landing({ body: para(2) + para(40) }));
    expect(evaluate(readability, ctx).status).toBe('warning');
  });
});
