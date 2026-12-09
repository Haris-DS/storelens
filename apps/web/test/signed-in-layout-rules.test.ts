import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Layout rules for the signed-in workspace and admin console (findings F-2 to F-5). CI cannot sign
 * in (no Supabase there), so the e2e responsive spec only covers public pages; these source checks
 * keep the signed-in fixes from regressing.
 */
const SRC = path.resolve(import.meta.dirname, '../src');
const SIGNED_IN = [
  'app/dashboard',
  'app/account',
  'app/admin',
  'components/account',
  'components/admin',
  'components/scans',
  'components/shopify',
  'components/app-shell.tsx',
];

function files(rel: string): string[] {
  const abs = path.join(SRC, rel);
  if (statSync(abs).isFile()) return [abs];
  return readdirSync(abs, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.tsx'))
    .map((f) => path.join(abs, f));
}

const sources = SIGNED_IN.flatMap(files).map((file) => ({
  file: path.relative(SRC, file),
  text: readFileSync(file, 'utf8'),
}));

/** Every static class string with its line number. */
function classStrings(text: string): Array<{ line: number; words: string[] }> {
  const out: Array<{ line: number; words: string[] }> = [];
  for (const m of text.matchAll(/(?:className=|=\s*)(["'`])([^"'`]*)\1/g)) {
    const line = text.slice(0, m.index).split('\n').length;
    out.push({ line, words: (m[2] ?? '').split(/\s+/).filter(Boolean) });
  }
  return out;
}

describe('signed-in layout rules', () => {
  it('reads the signed-in sources', () => {
    expect(sources.length).toBeGreaterThan(30);
  });

  it('F-2: a grid with breakpoint columns also declares its base column', () => {
    // Without one, the implicit column grows to its widest content (a tab row, a long product
    // name) and the whole page scrolls sideways on phones.
    const offenders = sources.flatMap(({ file, text }) =>
      classStrings(text)
        .filter(
          ({ words }) =>
            words.includes('grid') &&
            words.some((w) => /^(sm|md|lg|xl|2xl):grid-cols-/.test(w)) &&
            !words.some((w) => w.startsWith('grid-cols-')),
        )
        .map(({ line }) => `${file}:${line}`),
    );
    expect(offenders).toEqual([]);
  });

  it('F-2: the workspace shell keeps one bounded column below lg', () => {
    const shell = sources.find((s) => s.file === 'components/app-shell.tsx')?.text ?? '';
    expect(shell).toMatch(/\bgrid w-full max-w-7xl grid-cols-1\b/);
    expect(shell).toMatch(/<aside className="min-w-0\b/);
  });

  it('F-3: text fields are 16px on touch screens (no iOS zoom on focus)', () => {
    // `text-sm` alone is 14px everywhere; `text-base pointer-fine:text-sm` keeps 14px for a mouse.
    const offenders = sources.flatMap(({ file, text }) =>
      Array.from(text.matchAll(/<(input|select|textarea)\b[^>]*?className=(["'{])/g))
        .map((m) => {
          const start = m.index ?? 0;
          const tag = text.slice(start, text.indexOf('>', start + m[0].length));
          return { line: text.slice(0, start).split('\n').length, tag };
        })
        .filter(
          ({ tag }) =>
            !/type="(hidden|checkbox|radio|file|range|submit)"/.test(tag) &&
            /\btext-(xs|sm)\b/.test(tag) &&
            !/\btext-base\b/.test(tag),
        )
        .map(({ line }) => `${file}:${line}`),
    );
    expect(offenders).toEqual([]);
    // Shared field classes defined as constants follow the same rule.
    for (const { file, text } of sources)
      for (const m of text.matchAll(
        /const (?:INPUT|FIELD|field|input|control)\s*=\s*\n?\s*'([^']*)'/g,
      ))
        expect(`${file}: ${m[1]}`).toMatch(/text-base pointer-fine:text-sm|text-base(?!\S)/);
  });

  it('F-4: a table with a minimum width scrolls inside TableScroller', () => {
    const offenders = sources
      .filter(({ text }) => /<table className="[^"]*\bmin-w-\[/.test(text))
      .filter(({ text }) => !text.includes('<TableScroller'))
      .map(({ file }) => file);
    expect(offenders).toEqual([]);
  });

  it('F-5: the admin users search field can shrink and its button keeps its size', () => {
    const users = sources.find((s) => s.file === path.join('app/admin/users/page.tsx'))?.text ?? '';
    expect(users).toMatch(/id="user-q"[\s\S]*?className="[^"]*\bmin-w-0\b[^"]*\bflex-1\b/);
    expect(users).toMatch(/<button className="[^"]*\bshrink-0\b/);
  });
});
