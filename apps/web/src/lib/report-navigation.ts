/** Where a report section starts, in pixels from the top of the screen. */
export interface SectionTop {
  id: string;
  top: number;
}

/**
 * The section being read: the last one, in page order, that starts at or above `line` (a height on
 * the screen, just below the header). Above the first section, that is the first section.
 */
export function sectionAtLine(tops: readonly SectionTop[], line: number): string | null {
  const inPageOrder = [...tops].sort((a, b) => a.top - b.top);
  const started = inPageOrder.filter((s) => s.top <= line);
  return (started.at(-1) ?? inPageOrder[0])?.id ?? null;
}

/** The element id a link within the page points to, or null for any other link. */
export function inPageTarget(href: string | null): string | null {
  if (!href || !href.startsWith('#') || href.length < 2) return null;
  try {
    return decodeURIComponent(href.slice(1));
  } catch {
    return null;
  }
}
