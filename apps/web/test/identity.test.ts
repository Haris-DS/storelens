import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  accountIdentity,
  cleanText,
  displayName,
  initialsOf,
  menuAccount,
  NO_NAME_LABEL,
  profileName,
  roleBadge,
  triggerLabel,
  usernameFromMetadata,
} from '@/lib/identity';

const EMAIL = 'jordan.lee@example.com';

/** Everything the header menu would render for this /api/auth/me user. */
function menuFor(apiUser: Record<string, unknown>) {
  const me = menuAccount(apiUser);
  if (!me) throw new Error('signed in users always get a menu');
  const identity = accountIdentity(me);
  return {
    me,
    identity,
    trigger: triggerLabel(me),
    badge: roleBadge(me.role),
    adminLink: me.role !== 'user',
  };
}

describe('accountIdentity: name, then username; never the email', () => {
  it('full name and username: name first, @username second', () => {
    expect(accountIdentity({ name: 'Jordan Lee', username: 'jordanlee' })).toEqual({
      primary: 'Jordan Lee',
      secondary: '@jordanlee',
      initials: 'JL',
      source: 'name',
    });
  });

  it('full name, no username: the name alone, with no second line', () => {
    for (const username of [null, undefined, '', '   ', 'null', 'undefined', 'not a handle'])
      expect(accountIdentity({ name: 'Jordan Lee', username })).toEqual({
        primary: 'Jordan Lee',
        secondary: null,
        initials: 'JL',
        source: 'name',
      });
  });

  it('username, no name: @username alone', () => {
    expect(accountIdentity({ name: null, username: 'jordan_lee' })).toEqual({
      primary: '@jordan_lee',
      secondary: null,
      initials: 'JL',
      source: 'username',
    });
  });

  it('neither: a neutral label and the person icon, not the email', () => {
    for (const account of [{}, { name: null, username: null }, { name: '', username: '' }])
      expect(accountIdentity(account)).toEqual({
        primary: NO_NAME_LABEL,
        secondary: null,
        initials: '',
        source: 'none',
      });
    expect(NO_NAME_LABEL).toBe('Your account');
  });

  it('never shows an empty name or a literal null/undefined', () => {
    for (const name of ['', '   ', 'null', 'undefined', 'null undefined', '\u0000\u0007']) {
      expect(accountIdentity({ name, username: 'undefined' }).source).toBe('none');
      expect(accountIdentity({ name, username: 'jordanlee' }).primary).toBe('@jordanlee');
    }
    // A missing last name in a `${first} ${last}` template.
    expect(accountIdentity({ name: 'Jordan undefined' }).primary).toBe('Jordan');
    // A real word that only looks similar is kept.
    expect(accountIdentity({ name: 'Null Lee' }).primary).toBe('Null Lee');
  });

  it('an email address typed into the name is not shown', () => {
    expect(accountIdentity({ name: EMAIL, username: null }).source).toBe('none');
    expect(accountIdentity({ name: `Jordan ${EMAIL}`, username: 'jordanlee' })).toMatchObject({
      primary: '@jordanlee',
      secondary: null,
    });
    // An "@" on its own is not an address.
    expect(accountIdentity({ name: 'Jordan @ Acme' }).primary).toBe('Jordan @ Acme');
  });

  it('keeps long names and usernames whole for CSS truncation, capped at 120 characters', () => {
    const long = 'Maximiliana Alexandrovna Konstantinopolous-Vandersteen de la Cruz';
    const id = accountIdentity({ name: long, username: 'a'.repeat(39) });
    expect(id.primary).toBe(long);
    expect(id.secondary).toBe(`@${'a'.repeat(39)}`);
    expect(id.initials).toBe('MC');
    expect(accountIdentity({ name: 'x'.repeat(500) }).primary).toHaveLength(120);
  });
});

describe('header menu for every role and identity combination', () => {
  const identities = [
    {
      case: 'name + username',
      name: 'Jordan Lee',
      username: 'jordanlee',
      primary: 'Jordan Lee',
      secondary: '@jordanlee',
    },
    {
      case: 'name only',
      name: 'Jordan Lee',
      username: null,
      primary: 'Jordan Lee',
      secondary: null,
    },
    {
      case: 'username only',
      name: null,
      username: 'jordanlee',
      primary: '@jordanlee',
      secondary: null,
    },
    { case: 'neither', name: null, username: null, primary: 'Your account', secondary: null },
  ];
  const roles = [
    { role: 'user', badge: null, adminLink: false },
    { role: 'admin', badge: 'Admin', adminLink: true },
    { role: 'superadmin', badge: 'Super admin', adminLink: true },
  ];
  // Header button: staff see their role; customers their name, else "Account" (never @username).
  const triggerFor = (role: string, name: string | null) =>
    role === 'superadmin' ? 'Super admin' : role === 'admin' ? 'Admin' : (name ?? 'Account');

  for (const r of roles)
    for (const i of identities)
      it(`${r.role}, ${i.case}`, () => {
        const view = menuFor({ email: EMAIL, role: r.role, name: i.name, username: i.username });
        expect(view.identity.primary).toBe(i.primary);
        expect(view.identity.secondary).toBe(i.secondary);
        expect(view.badge).toBe(r.badge);
        expect(view.trigger).toBe(triggerFor(r.role, i.name));
        expect(view.adminLink).toBe(r.adminLink);
        // The email is not kept, and nothing the menu renders contains it.
        expect(view.me).not.toHaveProperty('email');
        const shown = JSON.stringify(view);
        expect(shown).not.toContain(EMAIL);
        expect(shown).not.toContain('example.com');
      });
});

describe('menuAccount: what the menu keeps from /api/auth/me', () => {
  it('keeps role, name and username only', () => {
    expect(
      menuAccount({ email: EMAIL, role: 'admin', name: 'Jordan Lee', username: 'jordanlee' }),
    ).toEqual({ role: 'admin', name: 'Jordan Lee', username: 'jordanlee' });
  });

  it('is null when signed out', () => {
    for (const user of [null, undefined, 'x', 0]) expect(menuAccount(user)).toBeNull();
  });

  it('treats a missing or unknown role as a customer (no badge, no admin link)', () => {
    for (const role of [undefined, null, '', 'owner', 'ADMIN', 1])
      expect(menuAccount({ email: EMAIL, role })?.role).toBe('user');
  });

  it('ignores names and usernames that are not text', () => {
    expect(menuAccount({ role: 'user', name: 7, username: {} })).toEqual({
      role: 'user',
      name: null,
      username: null,
    });
  });
});

describe('the account menu component never reads the email', () => {
  it('account-nav.tsx has no email reference outside comments', () => {
    const source = readFileSync(
      path.resolve(import.meta.dirname, '../src/components/account-nav.tsx'),
      'utf8',
    );
    const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
    expect(code).toContain('menuAccount(d.user)');
    expect(code).not.toMatch(/email/i);
  });
});

describe('the workspace sidebar card never gets the email', () => {
  const read = (rel: string) =>
    readFileSync(path.resolve(import.meta.dirname, '../src', rel), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');

  it('app-shell.tsx has no email reference outside comments', () => {
    const code = read('components/app-shell.tsx');
    expect(code).toContain('displayName(name)');
    expect(code).not.toMatch(/email/i);
  });

  it.each([
    'app/dashboard/page.tsx',
    'app/account/page.tsx',
    'app/account/billing/page.tsx',
    'app/account/password/page.tsx',
    'app/account/scans/page.tsx',
    'app/account/scans/[id]/page.tsx',
    'app/account/shopify/page.tsx',
    'app/account/shopify/[id]/page.tsx',
  ])('%s passes no email to AppShell', (rel) => {
    const code = read(rel);
    const start = code.indexOf('<AppShell');
    expect(start).toBeGreaterThan(-1);
    expect(code.slice(start, code.indexOf('>', start))).not.toMatch(/email/i);
  });
});

describe('triggerLabel: the header account button', () => {
  it('staff see their role, from the server role only', () => {
    expect(triggerLabel({ role: 'superadmin', name: 'Jordan Lee' })).toBe('Super admin');
    expect(triggerLabel({ role: 'admin', name: 'Jordan Lee' })).toBe('Admin');
    expect(triggerLabel({ role: 'admin', name: null })).toBe('Admin');
  });

  it('customers see their name, else "Account"', () => {
    expect(triggerLabel({ role: 'user', name: 'Jordan Lee' })).toBe('Jordan Lee');
    for (const name of [null, undefined, '', '  ', 'undefined', 'null'])
      expect(triggerLabel({ role: 'user', name })).toBe('Account');
  });

  it('never shows an email address, even one typed as the name', () => {
    expect(triggerLabel({ role: 'user', name: EMAIL })).toBe('Account');
    expect(triggerLabel({ role: 'user', name: `Jordan ${EMAIL}` })).toBe('Account');
  });

  it('a role claimed in profile metadata does not change it (menuAccount keeps the server role)', () => {
    const me = menuAccount({
      email: EMAIL,
      role: 'user',
      name: 'Spoof',
      user_metadata: { role: 'superadmin' },
    });
    expect(me && triggerLabel(me)).toBe('Spoof');
  });
});

describe('displayName', () => {
  it('cleans the name and rejects anything shaped like an address', () => {
    expect(displayName('  Jordan   Lee ')).toBe('Jordan Lee');
    expect(displayName('jordan@example.com')).toBeNull();
    expect(displayName('undefined')).toBeNull();
    expect(displayName(42)).toBeNull();
  });
});

describe('initials', () => {
  it.each([
    ['Jordan Lee', 'JL'],
    ['Cher', 'C'],
    ['  jordan   lee  ', 'JL'],
    ['Jean-Luc Picard', 'JP'],
    ['Mary Ann de la Cruz', 'MC'],
    ['(Bob) Smith', 'BS'],
    ['Élodie Ünal', 'ÉÜ'],
    ['李 小龙', '李小'],
    ['🚀', ''],
    ['', ''],
  ])('%s → %s', (name, initials) => {
    expect(initialsOf(name)).toBe(initials);
  });

  it('falls back to the username, then to the icon, when the name has no letters', () => {
    expect(accountIdentity({ name: '🚀', username: 'rocket_man' })).toMatchObject({
      primary: '🚀',
      initials: 'RM',
    });
    expect(accountIdentity({ name: '🚀' }).initials).toBe('');
  });
});

describe('profileName (our User row)', () => {
  it('prefers first + last name, then the full name', () => {
    expect(profileName({ firstName: 'Jordan', lastName: 'Lee', name: 'Old Name' })).toBe(
      'Jordan Lee',
    );
    expect(profileName({ firstName: 'Jordan', lastName: null, name: null })).toBe('Jordan');
    expect(profileName({ firstName: null, lastName: null, name: 'Jordan Lee' })).toBe('Jordan Lee');
    expect(profileName({ firstName: ' ', lastName: '', name: 'null' })).toBeNull();
    expect(profileName({})).toBeNull();
  });
});

describe('usernameFromMetadata', () => {
  it('reads user_name, preferred_username, then username', () => {
    expect(usernameFromMetadata({ user_name: 'octo-cat' })).toBe('octo-cat');
    expect(usernameFromMetadata({ preferred_username: '@jordanlee' })).toBe('jordanlee');
    expect(usernameFromMetadata({ username: 'j.lee_1' })).toBe('j.lee_1');
    expect(usernameFromMetadata({ user_name: 'bad name', username: 'good' })).toBe('good');
  });

  it('is null for missing, empty or unusable metadata', () => {
    for (const meta of [
      null,
      undefined,
      'text',
      {},
      { user_name: '' },
      { user_name: '  ' },
      { user_name: 'null' },
      { user_name: 42 },
      { preferred_username: 'person@example.com' }, // an address is not a username
      { username: '<script>' },
      { username: 'a'.repeat(40) },
      { username: '.leading-dot' },
    ])
      expect(usernameFromMetadata(meta)).toBeNull();
  });

  it('Google and email sign-up metadata carries no username', () => {
    expect(
      usernameFromMetadata({
        full_name: 'Jordan Lee',
        name: 'Jordan Lee',
        email: 'jordan@example.com',
        avatar_url: 'https://example.com/a.png',
        first_name: 'Jordan',
        last_name: 'Lee',
      }),
    ).toBeNull();
  });
});

describe('roleBadge', () => {
  it('names staff roles as the admin console does, and customers get none', () => {
    expect(roleBadge('superadmin')).toBe('Super admin');
    expect(roleBadge('admin')).toBe('Admin');
    expect(roleBadge('user')).toBeNull();
    expect(roleBadge(null)).toBeNull();
    expect(roleBadge('owner')).toBeNull();
  });
});

describe('cleanText', () => {
  it('trims, collapses spaces and drops control characters', () => {
    expect(cleanText('  Jordan \n\t Lee ')).toBe('Jordan Lee');
    expect(cleanText('Jor\u0000dan')).toBe('Jor dan');
    expect(cleanText(7)).toBeNull();
  });
});
