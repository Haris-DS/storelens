import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { cropWithHighlight } from '../../src/pipeline/steps/evidence.js';

async function testPng(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: { r: 240, g: 240, b: 240 } } })
    .png()
    .toBuffer();
}

describe('cropWithHighlight', () => {
  it('crops a CSS-px box from a 2x screenshot and downsizes to CSS px', async () => {
    const png = await testPng(780, 2000); // 390 css × 2
    const out = await cropWithHighlight(png, { x: 10, y: 100, w: 200, h: 80 }, 2, true);
    expect(out).toBeInstanceOf(Buffer);
    const meta = await sharp(out!).metadata();
    expect(meta.format).toBe('webp');
    expect(meta.width).toBe(200);
    expect(meta.height).toBe(80);
  });
  it('clamps boxes that run past the image and caps very large regions', async () => {
    const png = await testPng(1440, 6000);
    const edge = await cropWithHighlight(png, { x: 1400, y: 5950, w: 200, h: 200 }, 1, false);
    const edgeMeta = await sharp(edge!).metadata();
    expect(edgeMeta.width).toBe(40);
    expect(edgeMeta.height).toBe(50);
    const huge = await cropWithHighlight(png, { x: 0, y: 0, w: 1440, h: 6000 }, 1, false);
    const hugeMeta = await sharp(huge!).metadata();
    expect(hugeMeta.width).toBe(1200);
    expect(hugeMeta.height).toBe(900);
  });
  it('returns null for boxes outside the image or too small', async () => {
    const png = await testPng(100, 100);
    expect(await cropWithHighlight(png, { x: 500, y: 0, w: 10, h: 10 }, 1, true)).toBeNull();
    expect(await cropWithHighlight(png, { x: 0, y: 0, w: 2, h: 2 }, 1, true)).toBeNull();
  });
});
