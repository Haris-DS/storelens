import { z } from 'zod';
import { isSafeRedirectPath } from '../url';
import { BudgetRangeSchema, ProgressStateSchema } from './common';

/** POST /api/audits */
export const CreateAuditInputSchema = z.object({
  url: z.string().trim().min(4).max(2048),
  turnstileToken: z.string().min(1).max(4096),
  /** Optional "email me when it's ready". */
  notifyEmail: z.email().max(254).optional(),
  /** Logged-in users may bypass the 24h cache. */
  force: z.boolean().optional(),
  /** Market the store sells to (2-letter playbook code, e.g. US, GB, AE). */
  targetMarket: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/)
    .transform((v) => v.toUpperCase())
    .optional(),
  /**
   * Other countries the store sells to or split-tests in (playbook codes). Each gets its own
   * section in the report. The main market (targetMarket) is always reported first.
   */
  additionalMarkets: z
    .array(
      z
        .string()
        .trim()
        .regex(/^[A-Za-z]{2}$/)
        .transform((v) => v.toUpperCase()),
    )
    .max(5)
    .optional(),
  /**
   * Share of the store's sales (or traffic) per country, in percent, as the merchant reports it
   * (e.g. { US: 65, GB: 20, CA: 7.5, AU: 7.5 }). Used to rank advice; never shown as measured.
   */
  marketShares: z
    .record(z.string().regex(/^[A-Za-z]{2}$/), z.number().min(0).max(100))
    .refine((r) => Object.keys(r).length <= 6, 'At most 6 countries.')
    .refine(
      (r) => Object.values(r).reduce((a, b) => a + b, 0) <= 100.5,
      'Shares add up to more than 100%.',
    )
    .optional(),
});
export type CreateAuditInput = z.infer<typeof CreateAuditInputSchema>;

/** PATCH /api/audits/:id/notify */
export const NotifyInputSchema = z.object({
  email: z.email().max(254),
});
export type NotifyInput = z.infer<typeof NotifyInputSchema>;

/** PATCH /api/findings/:id/progress */
export const UpdateProgressInputSchema = z.object({
  state: ProgressStateSchema,
});
export type UpdateProgressInput = z.infer<typeof UpdateProgressInputSchema>;

/** POST /api/leads */
export const LeadInputSchema = z.object({
  auditId: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(120),
  email: z.email().max(254),
  phone: z.string().trim().max(40).optional(),
  budgetRange: BudgetRangeSchema.optional(),
  message: z.string().trim().max(2000).optional(),
  /** Where a lead without an audit came from: the landing page or the website assistant's form. */
  source: z.enum(['landing', 'ai-chat']).optional(),
  /** Honeypot; must be empty. */
  website: z.string().max(0).optional(),
});
export type LeadInput = z.infer<typeof LeadInputSchema>;

/** POST /api/auth/magic-link (email gate) */
export const MagicLinkInputSchema = z.object({
  email: z.email().max(254),
  /** Where to send the user after the callback. Must be a relative path. */
  next: z
    .string()
    .max(500)
    .refine(isSafeRedirectPath, 'next must be a relative path on this site')
    .optional(),
});
export type MagicLinkInput = z.infer<typeof MagicLinkInputSchema>;

/** Generic API error body. */
export const ApiErrorSchema = z.object({
  error: z.object({
    code: z.string(),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

/** Password policy for email+password accounts (hashing is done by Supabase Auth). */
export const PasswordSchema = z
  .string()
  .min(10, 'Use at least 10 characters')
  .max(128, 'Use at most 128 characters')
  .refine((p) => /[A-Za-z]/.test(p) && /[0-9]/.test(p), 'Use letters and at least one number');

export const PasswordLoginInputSchema = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(128),
  next: z.string().max(500).refine(isSafeRedirectPath).optional(),
});

/** Customer profile collected at sign-up (also stored as Supabase user metadata). */
export const PhoneSchema = z
  .string()
  .trim()
  .min(7, 'Enter a valid phone number')
  .max(24, 'Phone number is too long')
  .regex(/^\+?[0-9][0-9 ()./-]{5,22}$/, 'Use digits, spaces and an optional leading +');

/** The store a customer signs up with (and audits most). */
export const StoreUrlSchema = z
  .string()
  .trim()
  .min(4, 'Enter your store URL')
  .max(300)
  .regex(/^(https?:\/\/)?[a-z0-9-]+(\.[a-z0-9-]+)+(\/.*)?$/i, 'Enter a valid store URL');

/** Message for a customer profile saved without a store URL. */
export const STORE_URL_REQUIRED_MESSAGE = 'Enter your store URL';

export const ProfileSchema = z.object({
  firstName: z.string().trim().min(1, 'Enter your first name').max(60),
  lastName: z.string().trim().min(1, 'Enter your last name').max(60),
  phone: PhoneSchema,
  storeUrl: StoreUrlSchema,
});
export type Profile = z.infer<typeof ProfileSchema>;

export const SignupInputSchema = ProfileSchema.extend({
  email: z.email().max(254),
  password: PasswordSchema,
  next: z.string().max(500).refine(isSafeRedirectPath).optional(),
});

/**
 * Profile edits from the account page: the sign-up rules, except that the store URL may be
 * empty or left out (it arrives as `undefined`). Whether this account may save without one is
 * decided on the server from its role: staff run the platform and need no store, customers do.
 */
export const ProfileUpdateSchema = ProfileSchema.extend({
  storeUrl: z.preprocess(
    (v) => (typeof v === 'string' && v.trim() === '' ? undefined : v),
    StoreUrlSchema.optional(),
  ),
});
export type ProfileUpdate = z.infer<typeof ProfileUpdateSchema>;

export const PasswordResetRequestSchema = z.object({ email: z.email().max(254) });

export const PasswordChangeSchema = z.object({ password: PasswordSchema });
