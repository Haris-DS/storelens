import { describe, expect, it } from 'vitest';
import { sessionCookieOptions } from '@/lib/session-cookies';

describe('Supabase session cookies', () => {
  it('are never readable by page scripts and are secure over https', () => {
    expect(sessionCookieOptions('https://storelens.example')).toEqual({
      path: '/',
      sameSite: 'lax',
      httpOnly: true,
      secure: true,
    });
    expect(sessionCookieOptions('http://localhost:3000')).toMatchObject({
      httpOnly: true,
      secure: false,
    });
  });
});
