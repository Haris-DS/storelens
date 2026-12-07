/**
 * Contact details never reach the AI provider (SR-08, D14). The assistants run on a free AI tier
 * whose terms let the provider keep and review prompts and ask for no personal information. So
 * email addresses and phone numbers typed into a chat are swapped for placeholders such as
 * `<email_1>` before the request is sent, and swapped back on our server in the answer.
 *
 * Detection is best effort and errs on the side of privacy: it may also hide a long number that
 * is not a phone number (the visitor still sees it; only the model does not). It does not catch
 * every obfuscated variant ("name at example dot com"), and the privacy policy says so.
 */

/** Bounded quantifiers keep matching linear on long or hostile input. */
const EMAIL = /[A-Z0-9._%+-]{1,64}@(?:[A-Z0-9-]{1,63}\.){1,8}[A-Z]{2,24}/gi;

/** A run of digits with phone-style separators; `classifyDigits` decides what it is. */
const DIGIT_RUN = /\+?\(?\d[\d \t().-]{5,24}\d/g;

const WORD_CHAR = /[\p{L}\p{N}_]/u;
const CURRENCY = /[$€£¥₹]/u;

export type RedactedKind = 'email' | 'phone' | 'number';

/**
 * What a digit run is, given the characters just before and after it: a phone number, another
 * long number worth hiding (a card number, two phone numbers in a row), or neither (`null`: a
 * price, percentage, date, IP address or part of a word).
 */
export function classifyDigits(
  candidate: string,
  before = '',
  after = '',
): 'phone' | 'number' | null {
  if (before && (WORD_CHAR.test(before) || CURRENCY.test(before))) return null;
  if (after && (after === '%' || CURRENCY.test(after))) return null;
  const digits = candidate.replace(/\D/g, '').length;
  if (digits < 7) return null;
  if (/^\d{4}[-.]\d{1,2}[-.]\d{1,2}$/.test(candidate)) return null; // 2026-12-08
  if (/^\d{1,2}[-.]\d{1,2}[-.]\d{4}$/.test(candidate)) return null; // 08.12.2026
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(candidate)) return null; // IPv4 address
  if (/^\d+\.\d{1,2}$/.test(candidate)) return null; // 123456.78 (an amount)
  if (/^\d{1,3}(?:\.\d{3})+$/.test(candidate)) return null; // 1.250.000 (thousands)
  return digits > (candidate.startsWith('+') ? 15 : 13) ? 'number' : 'phone';
}

export interface ContactVault {
  /** Replace each email address and phone number in `text` with its placeholder. */
  redact(text: string): string;
  /** Put the original values back wherever a placeholder appears. */
  restore(text: string): string;
  /** How many distinct values were replaced so far. */
  readonly size: number;
}

/**
 * One vault per request: the same value always gets the same placeholder, so the model can
 * still refer to "the email you gave", and nothing is kept after the response.
 */
export function createContactVault(): ContactVault {
  const byValue = new Map<string, string>();
  const byToken = new Map<string, string>();
  const counts: Record<RedactedKind, number> = { email: 0, phone: 0, number: 0 };

  function tokenFor(kind: RedactedKind, value: string): string {
    const key = `${kind}:${kind === 'email' ? value.toLowerCase() : value.replace(/[^\d+]/g, '')}`;
    const existing = byValue.get(key);
    if (existing) return existing;
    counts[kind] += 1;
    const token = `<${kind}_${counts[kind]}>`;
    byValue.set(key, token);
    byToken.set(token, value);
    return token;
  }

  return {
    redact(text) {
      if (!text) return text;
      const out = text.includes('@') ? text.replace(EMAIL, (m) => tokenFor('email', m)) : text;
      return out.replace(DIGIT_RUN, (m: string, offset: number, whole: string) => {
        const kind = classifyDigits(m, whole.charAt(offset - 1), whole.charAt(offset + m.length));
        return kind ? tokenFor(kind, m) : m;
      });
    },
    restore(text) {
      if (!byToken.size || !text) return text;
      // Models sometimes drop the angle brackets or change the case; accept both.
      return text.replace(
        /<?\b(email|phone|number)_(\d{1,4})\b>?/gi,
        (m, kind: string, n: string) => byToken.get(`<${kind.toLowerCase()}_${n}>`) ?? m,
      );
    },
    get size() {
      return byToken.size;
    },
  };
}

/** Redact every text part of already-sanitized chat messages. */
export function redactChatMessages<M extends { parts: Array<{ type: 'text'; text: string }> }>(
  messages: M[],
  vault: ContactVault,
): M[] {
  return messages.map((m) => ({
    ...m,
    parts: m.parts.map((p) => ({ ...p, text: vault.redact(p.text) })),
  }));
}

/** Tells the model what the placeholders are, so it neither asks again nor guesses them. */
export const REDACTION_NOTE =
  'Privacy: email addresses and phone numbers in this conversation are replaced with placeholders such as <email_1> or <phone_1>. Never guess, rebuild or ask the visitor to repeat them, and never ask for contact details in the chat.';
