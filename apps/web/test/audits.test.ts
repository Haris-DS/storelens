import { describe, expect, it } from 'vitest';
import { CreateAuditInputSchema, normalizeStoreUrl } from '@storelens/shared';

/**
 * Route-handler logic that does not need a database: input validation and URL normalization
 * are exercised here; the create/cache/rate-limit flow is covered by the E2E suite against a
 * real stack.
 */
describe('POST /api/audits input contract', () => {
  it('accepts a bare domain and normalizes it to an https origin', () => {
    const input = CreateAuditInputSchema.parse({
      url: '  MyStore.com/collections/all ',
      turnstileToken: 'tok',
    });
    expect(normalizeStoreUrl(input.url).url).toBe('https://mystore.com');
  });
  it('rejects missing captcha tokens and bad emails', () => {
    expect(CreateAuditInputSchema.safeParse({ url: 'mystore.com' }).success).toBe(false);
    expect(
      CreateAuditInputSchema.safeParse({
        url: 'mystore.com',
        turnstileToken: 't',
        notifyEmail: 'nope',
      }).success,
    ).toBe(false);
  });
});
