import { describe, expect, it } from 'vitest';
import { SignupSettingSchema, inactiveAccountMessage } from '../src/billing';

describe('sign-up approval', () => {
  it('is on for settings saved before the option existed', () => {
    const s = SignupSettingSchema.parse({ planId: 'premium', trialDays: 14 });
    expect(s.requireApproval).toBe(true);
  });
  it('can be switched off', () => {
    const s = SignupSettingSchema.parse({ planId: null, trialDays: 0, requireApproval: false });
    expect(s.requireApproval).toBe(false);
  });
  it('explains each blocked status', () => {
    expect(inactiveAccountMessage('pending')).toMatch(/waiting for approval/);
    expect(inactiveAccountMessage('rejected')).toMatch(/not approved/);
    expect(inactiveAccountMessage('suspended')).toMatch(/suspended/);
  });
});
