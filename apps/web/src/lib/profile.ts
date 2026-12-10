import {
  InvalidStoreUrlError,
  isStaff,
  normalizeStoreUrl,
  STORE_URL_REQUIRED_MESSAGE,
} from '@storelens/shared';

/** What a profile save does with the store URL, or why it is refused. */
export type ProfileStoreUrlDecision =
  | { ok: true; storeUrl: string | null }
  | { ok: false; code: 'STORE_URL_REQUIRED' | 'INVALID_STORE_URL'; message: string };

/**
 * Decide the store URL a profile save stores, from the validated input (`undefined` when the
 * field was empty or left out) and the account's effective role from our database.
 *
 * Customers keep the sign-up rule: they audit a store, so they must name one. Admins and super
 * admins run the platform and own no store, so they may save without one (an empty field clears
 * it). The role comes from the server (`currentUser`), never from the request, and a suspended
 * staff member acts as a customer (`effectiveRole`).
 */
export function decideProfileStoreUrl(
  input: string | undefined,
  role: string,
): ProfileStoreUrlDecision {
  if (input === undefined) {
    return isStaff(role)
      ? { ok: true, storeUrl: null }
      : { ok: false, code: 'STORE_URL_REQUIRED', message: STORE_URL_REQUIRED_MESSAGE };
  }
  try {
    return { ok: true, storeUrl: normalizeStoreUrl(input).url };
  } catch (e) {
    if (e instanceof InvalidStoreUrlError)
      return { ok: false, code: 'INVALID_STORE_URL', message: e.message };
    throw e;
  }
}
