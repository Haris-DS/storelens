# ADR-005: Postgres-backed anonymous rate limiting

Status: accepted (2026-10-30)

## Context

PRD: 3 anonymous audits per IP per day, Turnstile on the form.

## Decision

Each audit stores `ipHash = sha256(ip + AUTH_SECRET)`. `POST /api/audits` verifies the Turnstile token, then counts audits with the same `ipHash` created in the last 24h; ≥ 3 returns HTTP 429. Logged-in users are not subject to the IP limit (abuse is attributable to an account).

## Consequences

- No Redis on the web hot path; one indexed count query.
- Raw IPs are never stored.
