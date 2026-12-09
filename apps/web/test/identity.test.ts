import { describe, expect, it } from 'vitest';
import {
  accountIdentity,
  cleanText,
  initialsOf,
  profileName,
  roleBadge,
  usernameFromMetadata,
} from '@/lib/identity';

describe('accountIdentity: name, then username, then email', () => {
  it('full name and username: name first, @username second', () => {
    expect(
      accountIdentity({ email: 'jordan@example.com', name: 'Jordan Lee', username: 'jordanlee' }),
    ).toEqual({
      primary: 'Jordan Lee',
      secondary: '@jordanlee',
      initials: 'JL',
      source: 'name',
    });
  });

  it('full name, no username: name first, email second', () => {
    expect(
      accountIdentity({ email: 'jordan@example.com', name: 'Jordan Lee', username: null }),
    ).toEqual({
      primary: 'Jordan Lee',
      secondary: 'jordan@example.com',
      initials: 'JL',
      source: 'name',
    });
  });

  it('username, no name: @username first, email second', () => {
    expect(
      accountIdentity({ email: 'jordan@example.com', name: null, username: 'jordan_lee' }),
    ).toEqual({
      primary: '@jordan_lee',
      secondary: 'jordan@example.com',
      initials: 'JL',
      source: 'username',
    });
  });

  it('neither: falls back to the email, shown once', () => {
    expect(accountIdentity({ email: 'qa.user@example.com' })).toEqual({
      primary: 'qa.user@example.com',
      secondary: null,
      initials: 'QU',
      source: 'email',
    });
  });

  it('never shows an empty name or a literal null/undefined', () => {
    for (const name of ['', '   ', 'null', 'undefined', 'null undefined', '\u0000\u0007']) {
      const id = accountIdentity({ email: 'a@example.com', name, username: 'undefined' });
      expect(id.primary).toBe('a@example.com');
      expect(id.secondary).toBeNull();
    }
    // A missing last name in a `${first} ${last}` template.
    expect(accountIdentity({ email: 'a@example.com', name: 'Jordan undefined' }).primary).toBe(
      'Jordan',
    );
    // A real word that only looks similar is kept.
    expect(accountIdentity({ email: 'a@example.com', name: 'Null Lee' }).primary).toBe('Null Lee');
  });

  it('has a safe label even without an email', () => {
    expect(accountIdentity({ email: '' })).toEqual({
      primary: 'Your account',
      secondary: null,
      initials: '',
      source: 'none',
    });
  });

  it('keeps long names and usernames whole for CSS truncation, capped at 120 characters', () => {
    const long = 'Maximiliana Alexandrovna Konstantinopolous-Vandersteen de la Cruz';
    const id = accountIdentity({ email: 'a@example.com', name: long, username: 'a'.repeat(39) });
    expect(id.primary).toBe(long);
    expect(id.secondary).toBe(`@${'a'.repeat(39)}`);
    expect(id.initials).toBe('MC');
    expect(accountIdentity({ email: 'a@example.com', name: 'x'.repeat(500) }).primary).toHaveLength(
      120,
    );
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

  it('falls back to the username, then the email, when the name has no letters', () => {
    expect(
      accountIdentity({ email: 'z@example.com', name: '🚀', username: 'rocket_man' }),
    ).toMatchObject({ primary: '🚀', initials: 'RM' });
    expect(accountIdentity({ email: 'zoe.lee@example.com', name: '🚀' }).initials).toBe('ZL');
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
