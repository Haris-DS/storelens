import 'server-only';

/** Authenticated user as seen by route handlers and server components. */
export interface CurrentUser {
  id: string;
  email: string;
  role: 'user' | 'admin';
}

/**
 * Supabase Auth integration lands with the email gate (plan step 16). Until then every
 * visitor is anonymous, which is exactly the Phase 1 landing → progress flow.
 */
export async function currentUser(): Promise<CurrentUser | null> {
  return null;
}
