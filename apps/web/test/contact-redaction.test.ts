import { describe, expect, it } from 'vitest';
import { classifyDigits, createContactVault, redactChatMessages } from '@/lib/ai/contact-redaction';

/** No run of 7+ digits (ignoring separators) may survive redaction. */
function leaksDigits(text: string): boolean {
  return /\d(?:[\d \t().-]*\d){6}/.test(text);
}

describe('createContactVault: emails', () => {
  it('replaces emails with stable placeholders and restores them', () => {
    const v = createContactVault();
    const out = v.redact('Reach me at Jane.Doe+shop@Example.co.uk or jane.doe+shop@example.co.uk');
    expect(out).toBe('Reach me at <email_1> or <email_1>');
    expect(v.restore('I will write to <email_1>.')).toBe(
      'I will write to Jane.Doe+shop@Example.co.uk.',
    );
  });

  it('numbers different emails separately', () => {
    const v = createContactVault();
    expect(v.redact('a@b.io, c@d.com')).toBe('<email_1>, <email_2>');
    expect(v.size).toBe(2);
  });

  it('leaves text without contact details untouched', () => {
    const v = createContactVault();
    const text = 'My LCP is 4.2 s and 3 of 10 product pages fail. Score 72/100, CR 1.8%.';
    expect(v.redact(text)).toBe(text);
    expect(v.restore(text)).toBe(text);
  });
});

describe('createContactVault: phone numbers', () => {
  it.each([
    '+92 300 1234567',
    '0300-1234567',
    '03001234567',
    '(555) 123-4567',
    '+1 (555) 123-4567',
    '07700 900123',
    '555.123.4567',
    '06 12 34 56 78',
    '+44 20 7946 0958',
  ])('hides %s', (phone) => {
    const v = createContactVault();
    const out = v.redact(`Call me on ${phone} after 5pm`);
    expect(out).toBe('Call me on <phone_1> after 5pm');
    expect(v.restore(out)).toBe(`Call me on ${phone} after 5pm`);
  });

  it('hides numbers glued to punctuation in casual typing', () => {
    const v = createContactVault();
    const out = v.redact('number:03001234567.thanks, or WhatsApp,0321 7654321');
    expect(leaksDigits(out)).toBe(false);
  });

  it('hides two numbers written side by side and long card-like numbers', () => {
    const v = createContactVault();
    expect(leaksDigits(v.redact('0300 1234567 0321 7654321'))).toBe(false);
    expect(createContactVault().redact('card 4111 1111 1111 1111')).toBe('card <number_1>');
  });

  it('treats the same number in different formats as one placeholder', () => {
    const v = createContactVault();
    expect(v.redact('0300-1234567 / 0300 1234567')).toBe('<phone_1> / <phone_1>');
  });
});

describe('classifyDigits: what is not a phone number', () => {
  it.each([
    ['1234567', '$', ''],
    ['1234567', '', '%'],
    ['1234567', '', '€'],
    ['1234567', 'D', ''],
    ['2026-12-08', ' ', ' '],
    ['08.12.2026', ' ', ' '],
    ['192.168.10.200', ' ', ' '],
    ['123456.78', ' ', ' '],
    ['1.250.000', ' ', ' '],
    ['123-456', ' ', ' '],
  ])('%s (before %j, after %j)', (candidate, before, after) => {
    expect(classifyDigits(candidate, before, after)).toBeNull();
  });

  it('keeps prices and dates readable in a sentence', () => {
    const v = createContactVault();
    const text = 'Revenue was $1250000 on 2026-12-08 from 192.168.10.200, about €1.250.000.';
    expect(v.redact(text)).toBe(text);
  });
});

describe('restore', () => {
  it('accepts placeholders without brackets or in another case', () => {
    const v = createContactVault();
    v.redact('a@b.io and +92 300 1234567');
    expect(v.restore('Saved EMAIL_1 and <Phone_1>.')).toBe('Saved a@b.io and +92 300 1234567.');
  });

  it('leaves unknown placeholders alone', () => {
    const v = createContactVault();
    v.redact('a@b.io');
    expect(v.restore('<email_2> and <phone_1>')).toBe('<email_2> and <phone_1>');
  });
});

describe('redactChatMessages', () => {
  it('redacts every text part and keeps ids and roles', () => {
    const v = createContactVault();
    const out = redactChatMessages(
      [
        { id: 'u1', role: 'user' as const, parts: [{ type: 'text' as const, text: 'a@b.io' }] },
        {
          id: 'a1',
          role: 'assistant' as const,
          parts: [{ type: 'text' as const, text: 'Thanks, a@b.io' }],
        },
      ],
      v,
    );
    expect(out).toEqual([
      { id: 'u1', role: 'user', parts: [{ type: 'text', text: '<email_1>' }] },
      { id: 'a1', role: 'assistant', parts: [{ type: 'text', text: 'Thanks, <email_1>' }] },
    ]);
  });
});

describe('performance', () => {
  it('stays fast on long hostile input', () => {
    const v = createContactVault();
    const inputs = [
      '1 '.repeat(6_000),
      'a'.repeat(11_990) + '@',
      `${'a.'.repeat(5_000)}@${'b.'.repeat(1_000)}`,
      '(1)'.repeat(4_000),
    ];
    const started = performance.now();
    for (const text of inputs) v.redact(text);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
