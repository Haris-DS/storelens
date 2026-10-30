import { afterAll } from 'vitest';
import { closeBrowser } from '../src/testing/browser';

afterAll(async () => {
  await closeBrowser();
});
