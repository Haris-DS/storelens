import { describe, expect, it } from 'vitest';
import nextConfig from '../next.config';

/**
 * /_next/image fetches and resizes whatever its `url` parameter names, for any host the config
 * allows. A wildcard host turned it into an open image proxy on our bill (and a way to make our
 * servers fetch arbitrary URLs), so remote hosts must be named exactly, if any are needed.
 */
describe('next.config images', () => {
  it('never lets the image optimizer fetch from arbitrary hosts', () => {
    const images = nextConfig.images ?? {};
    for (const pattern of images.remotePatterns ?? []) {
      expect(pattern.hostname, 'remote image hosts must be named exactly').not.toMatch(/\*/);
    }
    expect(images.domains ?? []).toEqual([]);
    expect(images.dangerouslyAllowLocalIP ?? false).toBe(false);
  });
});
