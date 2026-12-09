/**
 * How the signed-in account is named in the header menu. Display only: roles and access are
 * decided on the server (`currentUser` in lib/auth.ts, `effectiveRole`); nothing here grants
 * anything, and a role badge is shown only for the role the server returned.
 *
 * Priority for the main line:
 * 1. the person's name from our profile (first + last name, else full name);
 * 2. a username, when the sign-in provider gave one (StoreLens itself has no username field);
 * 3. the email address, only when there is neither.
 */

export type AccountRole = 'user' | 'admin' | 'superadmin';

export interface AccountIdentity {
  /** Main line: name, else @username, else email. Never empty. */
  primary: string;
  /** Second line, never a repeat of the first: @username, else email. Null when nothing is left. */
  secondary: string | null;
  /** One or two letters for the avatar; empty when no letter or digit is usable (show an icon). */
  initials: string;
  source: 'name' | 'username' | 'email' | 'none';
}

const MAX_NAME = 120;
// Letters, digits, dot, underscore and hyphen; starts and ends with a letter or digit; at most 39
// characters (GitHub's limit). An address such as some providers' preferred_username is rejected.
const HANDLE = /^[a-z0-9](?:[a-z0-9._-]{0,37}[a-z0-9])?$/i;
// Words that string templates leave behind when a part is missing (`${first} ${last}`).
const MISSING = new Set(['null', 'undefined']);

/** Trimmed, single-spaced text without control characters or leftover "null"/"undefined". */
export function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const words = value
    .replace(/\p{Cc}/gu, ' ')
    .split(/\s+/)
    .filter((w) => w && !MISSING.has(w));
  const text = words.join(' ').slice(0, MAX_NAME).trim();
  return text || null;
}

/** The person's name from our `User` row: first + last name, else the full name. */
export function profileName(p: {
  firstName?: string | null;
  lastName?: string | null;
  name?: string | null;
}): string | null {
  const parts = [cleanText(p.firstName), cleanText(p.lastName)].filter(Boolean);
  return parts.join(' ') || cleanText(p.name);
}

/** A usable username (without "@"), or null. */
export function cleanHandle(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const handle = value.trim().replace(/^@/, '');
  return HANDLE.test(handle) && !MISSING.has(handle.toLowerCase()) ? handle : null;
}

/**
 * Username from Supabase user metadata, when a sign-in provider set one (`user_name`,
 * `preferred_username` or `username`). Google and email sign-ups set none. Metadata is
 * user-editable, so this is only ever shown to the account itself, never used for access.
 */
export function usernameFromMetadata(meta: unknown): string | null {
  const m = meta && typeof meta === 'object' ? (meta as Record<string, unknown>) : {};
  for (const key of ['user_name', 'preferred_username', 'username']) {
    const handle = cleanHandle(m[key]);
    if (handle) return handle;
  }
  return null;
}

function firstLetter(word: string | undefined): string {
  return (Array.from(word ?? '')[0] ?? '').toUpperCase();
}

/** First letters of the first and last word ("Jordan Lee" → "JL", "Cher" → "C"). */
export function initialsOf(text: string | null | undefined): string {
  const words = (text ?? '')
    .split(/[\s._+-]+/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+/u, ''))
    .filter(Boolean);
  const first = firstLetter(words[0]);
  return words.length > 1 ? first + firstLetter(words.at(-1)) : first;
}

export function accountIdentity(account: {
  email: string;
  name?: string | null;
  username?: string | null;
}): AccountIdentity {
  const name = cleanText(account.name);
  const username = cleanHandle(account.username);
  const handle = username ? `@${username}` : null;
  const email = cleanText(account.email);
  const localPart = email?.split('@')[0] ?? '';
  const fallbackInitials = initialsOf(username) || initialsOf(localPart);

  if (name)
    return {
      primary: name,
      secondary: handle ?? email,
      initials: initialsOf(name) || fallbackInitials,
      source: 'name',
    };
  if (handle)
    return { primary: handle, secondary: email, initials: fallbackInitials, source: 'username' };
  if (email)
    return { primary: email, secondary: null, initials: fallbackInitials, source: 'email' };
  return { primary: 'Your account', secondary: null, initials: '', source: 'none' };
}

/** Badge text for staff roles, as the admin console names them; null for customers. */
export function roleBadge(role: AccountRole | string | null | undefined): string | null {
  if (role === 'superadmin') return 'Super admin';
  if (role === 'admin') return 'Admin';
  return null;
}
