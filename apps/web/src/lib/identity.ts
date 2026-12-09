/**
 * How the signed-in account is named in the header account menu. Display only: roles and access
 * are decided on the server (`currentUser` in lib/auth.ts, `effectiveRole`); nothing here grants
 * anything, and a role badge is shown only for the role the server returned.
 *
 * The header button and the menu never show the email address; it stays on the Account page.
 * - Header button: the role for staff (ADMIN / SUPER ADMIN), else the name, else "Account".
 * - Main line: the person's name from our profile (first + last name, else full name); else
 *   @username, when the sign-in provider gave one (StoreLens has no username field); else
 *   "Your account".
 * - Second line: @username under the name, only when there is one.
 */

export type AccountRole = 'user' | 'admin' | 'superadmin';

export interface AccountIdentity {
  /** Main line: name, else @username, else "Your account". Never empty, never an email. */
  primary: string;
  /** @username under the name; null when there is none or it is already the main line. */
  secondary: string | null;
  /** One or two letters for the avatar; empty means show the person icon. */
  initials: string;
  source: 'name' | 'username' | 'none';
}

/** What the header menu keeps of the signed-in user: no email. */
export interface MenuAccount {
  role: AccountRole;
  name: string | null;
  username: string | null;
}

/** Main line when there is neither a name nor a username. */
export const NO_NAME_LABEL = 'Your account';
/** Header button text for a customer without a name. */
export const TRIGGER_FALLBACK_LABEL = 'Account';

const MAX_NAME = 120;
// Letters, digits, dot, underscore and hyphen; starts and ends with a letter or digit; at most 39
// characters (GitHub's limit). An address such as some providers' preferred_username is rejected.
const HANDLE = /^[a-z0-9](?:[a-z0-9._-]{0,37}[a-z0-9])?$/i;
// Words that string templates leave behind when a part is missing (`${first} ${last}`).
const MISSING = new Set(['null', 'undefined']);
// An address typed into a name field ("jordan@example.com") is never shown as a name.
const EMAIL_LIKE = /[^\s@]+@[^\s@]+/;
const ROLES: ReadonlySet<string> = new Set<AccountRole>(['user', 'admin', 'superadmin']);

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

/** The name to show, or null: cleaned, and never anything that looks like an email address. */
export function displayName(value: unknown): string | null {
  const name = cleanText(value);
  return name && !EMAIL_LIKE.test(name) ? name : null;
}

export function accountIdentity(account: {
  name?: string | null;
  username?: string | null;
}): AccountIdentity {
  const name = displayName(account.name);
  const username = cleanHandle(account.username);
  const handle = username ? `@${username}` : null;

  if (name)
    return {
      primary: name,
      secondary: handle,
      initials: initialsOf(name) || initialsOf(username),
      source: 'name',
    };
  if (handle)
    return { primary: handle, secondary: null, initials: initialsOf(username), source: 'username' };
  return { primary: NO_NAME_LABEL, secondary: null, initials: '', source: 'none' };
}

/**
 * What the header menu keeps from a `/api/auth/me` user: role, name and username. The email in
 * that response (the sign-in card uses it) is dropped here, so the menu never holds it. An
 * unknown role is treated as a customer: no badge and no admin link (the server decides access).
 */
export function menuAccount(user: unknown): MenuAccount | null {
  if (!user || typeof user !== 'object') return null;
  const u = user as Record<string, unknown>;
  return {
    role: typeof u.role === 'string' && ROLES.has(u.role) ? (u.role as AccountRole) : 'user',
    name: typeof u.name === 'string' ? u.name : null,
    username: typeof u.username === 'string' ? u.username : null,
  };
}

/**
 * Text on the header account button: the role for staff ("Admin", "Super admin", shown in upper
 * case), from the role the server returned; otherwise the person's name; otherwise "Account".
 * Never a username or an email address.
 */
export function triggerLabel(account: { role: AccountRole; name?: string | null }): string {
  return roleBadge(account.role) ?? displayName(account.name) ?? TRIGGER_FALLBACK_LABEL;
}

/** Badge text for staff roles, as the admin console names them; null for customers. */
export function roleBadge(role: AccountRole | string | null | undefined): string | null {
  if (role === 'superadmin') return 'Super admin';
  if (role === 'admin') return 'Admin';
  return null;
}
