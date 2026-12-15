import type { FixGuide } from './schemas/check';

/**
 * Variables available to fix-guide templates. All optional; templates provide fallbacks
 * with the `{{name|fallback}}` syntax.
 */
export type FixGuideVars = Partial<
  Record<
    | 'storeName'
    | 'storeDomain'
    | 'themeName'
    | 'productName'
    | 'productUrl'
    | 'collectionName'
    | 'currency'
    | 'freeShippingThreshold'
    | (string & {}),
    string
  >
>;

const PLACEHOLDER = /\{\{\s*([a-zA-Z][a-zA-Z0-9_]*)\s*(?:\|\s*([^}]*?)\s*)?\}\}/g;

/**
 * Replace `{{var}}` / `{{var|fallback}}` placeholders. Unknown variables without a
 * fallback render as the variable's generic noun form ("your product" for productName, …).
 */
export function renderTemplate(template: string, vars: FixGuideVars): string {
  return template.replace(PLACEHOLDER, (_m, name: string, fallback: string | undefined) => {
    const value = vars[name];
    if (value !== undefined && value.trim() !== '') return value.trim();
    if (fallback !== undefined) return fallback;
    return GENERIC_FALLBACKS[name] ?? '';
  });
}

const GENERIC_FALLBACKS: Record<string, string> = {
  storeName: 'your store',
  storeDomain: 'your store',
  themeName: 'your theme',
  productName: 'your product',
  productUrl: 'your product page',
  collectionName: 'your collection',
  currency: '',
  freeShippingThreshold: 'your free-shipping threshold',
};

/** Render every string in a fix guide template. */
export function renderFixGuide(guide: FixGuide, vars: FixGuideVars): FixGuide {
  return {
    what: renderTemplate(guide.what, vars),
    why: renderTemplate(guide.why, vars),
    steps: guide.steps.map((s) => renderTemplate(s, vars)),
    freeOption: renderTemplate(guide.freeOption, vars),
    appOption: renderTemplate(guide.appOption, vars),
    measure: renderTemplate(guide.measure, vars),
    ...(guide.rollout ? { rollout: guide.rollout } : {}),
  };
}

/** Collect placeholder names used in a template (for catalog docs and tests). */
export function templateVariables(template: string): string[] {
  const names = new Set<string>();
  for (const m of template.matchAll(PLACEHOLDER)) {
    const name = m[1];
    if (name) names.add(name);
  }
  return [...names];
}
