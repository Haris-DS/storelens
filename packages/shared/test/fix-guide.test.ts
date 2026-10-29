import { describe, expect, it } from 'vitest';
import { renderFixGuide, renderTemplate, templateVariables } from '../src/index.js';

describe('renderTemplate', () => {
  it('substitutes known variables', () => {
    expect(
      renderTemplate('Open {{productName}} in {{themeName}}', {
        productName: 'Blue Hoodie',
        themeName: 'Dawn',
      }),
    ).toBe('Open Blue Hoodie in Dawn');
  });
  it('uses inline fallbacks, then generic fallbacks', () => {
    expect(renderTemplate('{{collectionName|a collection}}', {})).toBe('a collection');
    expect(renderTemplate('{{productName}}', {})).toBe('your product');
    expect(renderTemplate('{{productName}}', { productName: '   ' })).toBe('your product');
  });
  it('renders unknown variables without fallback as empty', () => {
    expect(renderTemplate('x{{nope}}y', {})).toBe('xy');
  });
  it('tolerates whitespace inside braces', () => {
    expect(renderTemplate('{{ themeName | Dawn }}', {})).toBe('Dawn');
  });
});

describe('renderFixGuide', () => {
  it('renders every field including each step', () => {
    const rendered = renderFixGuide(
      {
        what: 'Add a sticky bar to {{productName}}.',
        why: 'Because {{storeName}} loses taps.',
        steps: ['Open {{themeName}}', 'Enable it'],
        freeOption: 'Theme setting in {{themeName}}',
        appOption: 'A sticky add-to-cart app',
        measure: 'Compare add-to-cart rate',
      },
      { productName: 'Blue Hoodie', themeName: 'Dawn' },
    );
    expect(rendered.what).toBe('Add a sticky bar to Blue Hoodie.');
    expect(rendered.why).toBe('Because your store loses taps.');
    expect(rendered.steps).toEqual(['Open Dawn', 'Enable it']);
    expect(rendered.freeOption).toBe('Theme setting in Dawn');
  });
});

describe('templateVariables', () => {
  it('lists unique placeholders', () => {
    expect(templateVariables('{{a}} {{b|x}} {{a}}')).toEqual(['a', 'b']);
  });
});
