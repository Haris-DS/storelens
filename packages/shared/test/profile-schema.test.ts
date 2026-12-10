import { describe, expect, it } from 'vitest';
import { ProfileSchema, ProfileUpdateSchema, SignupInputSchema } from '../src/index';

const profile = {
  firstName: 'Sam',
  lastName: 'Rivera',
  phone: '+1 555 010 0199',
  storeUrl: 'shop.example.com',
};

const storeUrlErrors = (result: { success: boolean; error?: unknown }) =>
  result.success
    ? []
    : ((result.error as { flatten: () => { fieldErrors: Record<string, string[]> } }).flatten()
        .fieldErrors.storeUrl ?? []);

describe('sign-up still requires a store URL', () => {
  it.each([[''], ['   '], [undefined]])('rejects the store URL %j', (storeUrl) => {
    const input = { ...profile, storeUrl, email: 'sam@example.com', password: 'Str0ng-pass!word' };
    const result = SignupInputSchema.safeParse(input);
    expect(result.success).toBe(false);
    expect(storeUrlErrors(result).length).toBeGreaterThan(0);
  });

  it('ProfileSchema (the sign-up profile) rejects an empty store URL with the usual message', () => {
    expect(storeUrlErrors(ProfileSchema.safeParse({ ...profile, storeUrl: '' }))).toContain(
      'Enter your store URL',
    );
  });
});

describe('ProfileUpdateSchema (account page)', () => {
  it.each([[''], ['   '], [undefined]])('treats the store URL %j as not given', (storeUrl) => {
    const result = ProfileUpdateSchema.safeParse({ ...profile, storeUrl });
    expect(result.success).toBe(true);
    expect(result.data?.storeUrl).toBeUndefined();
  });

  it('accepts and trims a store URL', () => {
    const result = ProfileUpdateSchema.safeParse({ ...profile, storeUrl: '  shop.example.com  ' });
    expect(result.data?.storeUrl).toBe('shop.example.com');
  });

  it('still rejects a malformed store URL with its message', () => {
    expect(
      storeUrlErrors(ProfileUpdateSchema.safeParse({ ...profile, storeUrl: 'not a url' })),
    ).toEqual(['Enter a valid store URL']);
  });

  it('keeps every other field required', () => {
    const result = ProfileUpdateSchema.safeParse({ storeUrl: '' });
    expect(result.success).toBe(false);
    const fields = Object.keys(
      (result.error as unknown as { flatten: () => { fieldErrors: object } }).flatten().fieldErrors,
    );
    expect(fields.sort()).toEqual(['firstName', 'lastName', 'phone']);
  });
});
