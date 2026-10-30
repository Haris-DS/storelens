import { afterAll } from 'vitest';
import { closeBrowser } from '../src/testing/browser.js';

afterAll(async () => {
  await closeBrowser();
});
