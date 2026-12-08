import { expect, test } from '@playwright/test';

/**
 * The image optimizer must not fetch images from other hosts: with a wildcard in
 * images.remotePatterns, /_next/image was an open proxy that fetched and resized any URL.
 * Next answers 400 before fetching anything when the host is not allowed.
 */
test('the image optimizer refuses images from other hosts', async ({ request }) => {
  const external = encodeURIComponent('https://example.com/storelens-e2e.png');
  const res = await request.get(`/_next/image?url=${external}&w=64&q=75`);
  expect(res.status()).toBe(400);
  expect(await res.text()).toContain('"url" parameter is not allowed');
});
