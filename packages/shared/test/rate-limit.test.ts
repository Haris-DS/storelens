import { describe, expect, it } from 'vitest';
import { AUDIT_RATE_LIMITS, auditRateLimitDecision, isTurnstileTestKey } from '../src/index';

const anon = { authenticated: false, admin: false };
const user = { authenticated: true, admin: false };
const admin = { authenticated: true, admin: true };

describe('auditRateLimitDecision', () => {
  it('allows normal traffic', () => {
    expect(auditRateLimitDecision({ ipBurst: 0, anonymousDay: 0 }, anon)).toEqual({ ok: true });
    expect(auditRateLimitDecision({ ipBurst: 2, accountDay: 10 }, user)).toEqual({ ok: true });
  });

  it('cuts off bursts from one IP for everyone, with the shortest retry window', () => {
    for (const subject of [anon, user, admin]) {
      const d = auditRateLimitDecision({ ipBurst: AUDIT_RATE_LIMITS.ipBurst.max }, subject);
      expect(d.ok).toBe(false);
      if (!d.ok) {
        expect(d.limit).toBe('ip_burst');
        expect(d.retryAfterSeconds).toBe(600);
      }
    }
  });

  it('keeps the anonymous 3-per-day rule and tells people to sign in', () => {
    const d = auditRateLimitDecision({ ipBurst: 1, anonymousDay: 3 }, anon);
    expect(d.ok).toBe(false);
    if (!d.ok) {
      expect(d.limit).toBe('anonymous_day');
      expect(d.message).toMatch(/Sign in/);
    }
    expect(auditRateLimitDecision({ ipBurst: 1, anonymousDay: 2 }, anon).ok).toBe(true);
  });

  it('limits accounts per day but exempts admins', () => {
    const d = auditRateLimitDecision({ ipBurst: 1, accountDay: 25 }, user);
    expect(d.ok).toBe(false);
    if (!d.ok) expect(d.limit).toBe('account_day');
    expect(auditRateLimitDecision({ ipBurst: 1, accountDay: 500 }, admin).ok).toBe(true);
    // anonymous counts are irrelevant for accounts and vice versa
    expect(auditRateLimitDecision({ ipBurst: 1, anonymousDay: 99, accountDay: 0 }, user).ok).toBe(
      true,
    );
  });
});

describe('active audits per requester (ADR-016)', () => {
  const max = AUDIT_RATE_LIMITS.activePerRequester;
  it('stops an account or anonymous IP with too many audits waiting or running', () => {
    for (const authenticated of [true, false]) {
      const d = auditRateLimitDecision(
        { ipBurst: 0, active: max, accountDay: 0, anonymousDay: 0 },
        { authenticated, admin: false },
      );
      expect(d).toMatchObject({ ok: false, code: 'RATE_LIMITED', limit: 'active_audits' });
    }
    expect(auditRateLimitDecision({ ipBurst: 0, active: max - 1, accountDay: 0 }, user)).toEqual({
      ok: true,
    });
  });
  it('exempts admins and applies only when counted', () => {
    expect(auditRateLimitDecision({ ipBurst: 0, active: max + 5, accountDay: 0 }, admin)).toEqual({
      ok: true,
    });
    expect(auditRateLimitDecision({ ipBurst: 0, accountDay: 0 }, user)).toEqual({ ok: true });
  });
  it('still cuts off bursts first', () => {
    const d = auditRateLimitDecision({ ipBurst: AUDIT_RATE_LIMITS.ipBurst.max, active: max }, anon);
    expect(d).toMatchObject({ ok: false, limit: 'ip_burst' });
  });
});

describe('anonymous limit while bot protection is weak', () => {
  it('caps anonymous audits from all networks per hour only when counted', () => {
    const max = AUDIT_RATE_LIMITS.anonymousPerHourWeakCaptcha;
    const d = auditRateLimitDecision(
      { ipBurst: 0, anonymousDay: 0, anonymousGlobalHour: max },
      anon,
    );
    expect(d.ok).toBe(false);
    if (!d.ok) {
      expect(d.limit).toBe('anonymous_global');
      expect(d.retryAfterSeconds).toBe(3600);
      expect(d.message).toMatch(/sign in/i);
    }
    expect(
      auditRateLimitDecision({ ipBurst: 0, anonymousDay: 0, anonymousGlobalHour: max - 1 }, anon)
        .ok,
    ).toBe(true);
    // Real keys: no global count is passed, so there is no global limit.
    expect(auditRateLimitDecision({ ipBurst: 0, anonymousDay: 0 }, anon).ok).toBe(true);
    // Accounts never share the anonymous limit.
    expect(
      auditRateLimitDecision({ ipBurst: 0, accountDay: 0, anonymousGlobalHour: 999 }, user).ok,
    ).toBe(true);
  });
});

describe('isTurnstileTestKey', () => {
  it('recognises all of Cloudflare’s documented test keys', () => {
    for (const k of [
      '1x00000000000000000000AA',
      '2x00000000000000000000AB',
      '3x00000000000000000000FF',
      '1x00000000000000000000BB',
      '1x0000000000000000000000000000000AA',
      '2x0000000000000000000000000000000AA',
      '3x0000000000000000000000000000000AA',
    ]) {
      expect(isTurnstileTestKey(k), k).toBe(true);
    }
  });
  it('accepts real-looking keys and empty values', () => {
    expect(isTurnstileTestKey('0x4AAAAAAAB1c2D3e4F5g6H7')).toBe(false);
    expect(isTurnstileTestKey('0x4AAAAAAAB1c2D3e4F5g6H7i8J9k0L1m2N')).toBe(false);
    expect(isTurnstileTestKey(undefined)).toBe(false);
    expect(isTurnstileTestKey('')).toBe(false);
  });
});
