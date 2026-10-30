import { defineCheck, result } from '../../define-check.js';

/**
 * LLM (vision) check: is it clear within the first screen what the store sells, for whom,
 * and why to buy here? Deterministic rules cannot judge clarity, so this defers to the LLM
 * with the above-the-fold screenshot and the visible headings/text.
 */
export default defineCheck({
  id: 'home.value_prop_above_fold',
  category: 'trust',
  pageType: 'home',
  devices: ['mobile', 'desktop'],
  method: 'llm',
  appliesTo: ['*'],
  tags: [],
  defaultImpact: 4,
  defaultEffort: 2,
  version: 1,
  title: 'The first screen makes clear what you sell, for whom, and why here',
  whyItMatters:
    'Visitors decide in a few seconds whether a store is for them; a vague hero (“Welcome!”) loses people who would have bought.',
  fixGuide: {
    what: 'Rewrite the hero headline and subheading on the homepage so that, without scrolling, a new visitor knows what you sell, who it is for, and one reason to buy from {{storeName}}.',
    why: 'The first screen is the only part of your homepage most visitors see. Clear positioning lowers bounce rate and pushes more people into collections and product pages.',
    steps: [
      'Open Online Store → Themes → Customize and select the first section on the homepage (Image banner / Slideshow / Hero in {{themeName}}).',
      'Write a headline of at most 8 words that names the product category and the customer, e.g. “Heavyweight hoodies for cold-weather runners”.',
      'Write a one-sentence subheading with your strongest proof or benefit: free returns, made in your country, 10,000+ five-star reviews, or your guarantee.',
      'Set the button label to a specific action (“Shop hoodies”) linking to your best-selling collection — not “Learn more”.',
      'Switch the preview to mobile and confirm headline, subheading and button are all visible without scrolling. Reduce the banner height if they are not.',
      'Remove any second slide that repeats the message; one strong slide beats a carousel.',
    ],
    freeOption: 'Edit the existing banner section text in the theme editor — no app needed.',
    appOption:
      'Not needed. If you want to test two headlines, an A/B testing app (category: conversion testing) can split traffic between variants.',
    measure:
      'Homepage bounce rate and click-through rate to collections/products in Shopify Analytics (Sessions → Landing page). Compare 2 weeks before and after.',
  },
  llm: {
    promptName: 'home.value_prop_above_fold',
    promptVersion: 1,
    buildInput(ctx) {
      const mobile = ctx.page('home', 'mobile');
      const desktop = ctx.page('home', 'desktop');
      const page = mobile ?? desktop;
      if (!page) return null;
      const headings = page.dom.headings
        .filter((h) => h.level <= 2)
        .slice(0, 6)
        .map((h) => `h${h.level}: ${h.text}`)
        .join('\n');
      const aboveFoldText = page.elements
        .filter((e) => e.aboveFold && e.visible && e.text.length >= 3 && e.text.length <= 160)
        .map((e) => e.text)
        .filter((t, i, arr) => arr.indexOf(t) === i)
        .slice(0, 25)
        .join('\n');
      const images = [];
      if (mobile)
        images.push({
          pageType: 'home' as const,
          device: 'mobile' as const,
          kind: 'aboveFold' as const,
        });
      if (desktop)
        images.push({
          pageType: 'home' as const,
          device: 'desktop' as const,
          kind: 'aboveFold' as const,
        });
      return {
        images,
        text: `Store: ${ctx.store.domain}\nPage title: ${page.dom.title}\nMeta description: ${page.dom.meta['description'] ?? '(none)'}\n\nHeadings:\n${headings || '(none)'}\n\nVisible above-the-fold text (mobile):\n${aboveFoldText || '(none)'}`,
        instructions:
          'Judge only the first screen (above the fold) as shown in the screenshot(s). A pass requires that a first-time visitor can tell (1) what kind of products are sold, (2) roughly who they are for, and (3) at least one reason to buy here (benefit, proof, offer or guarantee). Generic text like "Welcome to our store" or "Shop now" alone is a fail. If the hero is an image with no readable text and the product type is still obvious from the imagery, return warning.',
      };
    },
    interpret(output, ctx) {
      const page = ctx.page('home', 'mobile') ?? ctx.page('home', 'desktop');
      if (!page) return result.notDetectable('The homepage could not be captured.');
      if (output.status === 'not_detectable') {
        return result.notDetectable(output.evidence.note);
      }
      const evidence = [
        page.evidenceMissing(output.evidence.note, {
          x: 0,
          y: 0,
          w: page.viewport.width,
          h: page.viewport.height,
        }),
      ];
      if (output.evidence.quote) {
        evidence.push(
          page.evidenceText(
            output.evidence.quote,
            `Visible text in the ${output.evidence.region}.`,
          ),
        );
      }
      const extra = { confidence: output.confidence, summary: output.reasoning.slice(0, 300) };
      if (output.status === 'pass') return result.pass(evidence, extra);
      if (output.status === 'warning') return result.warning(evidence, extra);
      return result.fail(evidence, extra);
    },
  },
});
