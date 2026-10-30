import type { Box, ElementSnapshot } from '@storelens/shared';

export function intersects(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function center(b: Box): { x: number; y: number } {
  return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
}

/** Vertical gap between two boxes (0 when they overlap vertically). */
export function verticalGap(a: Box, b: Box): number {
  if (a.y + a.h <= b.y) return b.y - (a.y + a.h);
  if (b.y + b.h <= a.y) return a.y - (b.y + b.h);
  return 0;
}

/** Shortest edge-to-edge distance between two boxes. */
export function distance(a: Box, b: Box): number {
  const dx = Math.max(0, Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w));
  const dy = Math.max(0, Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h));
  return Math.hypot(dx, dy);
}

/** Whether a box lies at least partly within the initial viewport. */
export function isAboveFold(box: Box, viewport: { width: number; height: number }): boolean {
  return (
    box.y < viewport.height && box.y + box.h > 0 && box.x < viewport.width && box.x + box.w > 0
  );
}

/** Whether the whole box is within the initial viewport. */
export function isFullyAboveFold(box: Box, viewport: { width: number; height: number }): boolean {
  return box.y >= 0 && box.y + box.h <= viewport.height;
}

/** Tap target meets the minimum size on both axes. */
export function tapTargetOk(box: Box, min: number): boolean {
  return box.w >= min && box.h >= min;
}

/** Union of boxes. */
export function unionBox(boxes: readonly Box[]): Box | undefined {
  if (boxes.length === 0) return undefined;
  let x1 = Number.POSITIVE_INFINITY;
  let y1 = Number.POSITIVE_INFINITY;
  let x2 = Number.NEGATIVE_INFINITY;
  let y2 = Number.NEGATIVE_INFINITY;
  for (const b of boxes) {
    x1 = Math.min(x1, b.x);
    y1 = Math.min(y1, b.y);
    x2 = Math.max(x2, b.x + b.w);
    y2 = Math.max(y2, b.y + b.h);
  }
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** Elements within `px` of a reference element (edge-to-edge). */
export function near(
  ref: ElementSnapshot,
  candidates: readonly ElementSnapshot[],
  px: number,
): ElementSnapshot[] {
  return candidates.filter((c) => c.idx !== ref.idx && distance(ref.box, c.box) <= px);
}

/** Sort by document position (top, then left). */
export function byPosition(a: ElementSnapshot, b: ElementSnapshot): number {
  return a.box.y - b.box.y || a.box.x - b.box.x;
}

/** Element area in CSS px². */
export function area(b: Box): number {
  return b.w * b.h;
}
