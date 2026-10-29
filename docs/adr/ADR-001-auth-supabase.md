# ADR-001: Supabase Auth for authentication

Status: accepted (2026-10-30)

## Context

The PRD requires email magic link + Google sign-in and lets us choose Supabase Auth or Clerk. The key product flow is the report email gate: an anonymous visitor enters an email, receives a magic link, and an account is created on click.

## Decision

Use Supabase Auth.

- `signInWithOtp({ email, options: { shouldCreateUser: true } })` sends a magic link and creates the user implicitly — exactly the gate flow, no separate sign-up step.
- Google OAuth is built in.
- Same vendor as Postgres and Storage: one dashboard, one bill, no user-sync webhooks. Our Prisma `User` row is upserted lazily on first authenticated request keyed by the Supabase user id.
- Sessions are verified server-side with `@supabase/ssr` in Next.js (middleware + route handlers).
- Free tier covers 50k MAU (Clerk: 10k).
- Supabase's built-in SMTP is rate-limited (~2 emails/hour), so Resend is configured as custom SMTP in the Supabase dashboard.

## Consequences

- Login UI is our own simple form (no prebuilt components). Acceptable; the gate UI is custom anyway.
- Row-level access is enforced in application code (`lib/access.ts`) since Prisma connects as the service role; Supabase RLS is not used.
- Local development needs either a hosted Supabase project or `supabase start` (Docker).
