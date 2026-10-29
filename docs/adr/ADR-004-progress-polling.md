# ADR-004: Polling for live audit progress

Status: accepted (2026-10-30)

## Context

The progress screen must show step names live. PRD allows polling or SSE.

## Decision

The progress page polls `GET /api/audits/:id` every 2 seconds. The worker writes `Audit.status`, `Audit.progress` and `Audit.steps` to Postgres after each step, so the endpoint is a single indexed read.

## Consequences

- No long-lived connections on Vercel serverless; trivially cacheable and retry-safe.
- Latency of up to 2 seconds on step transitions — acceptable for a ~2-minute process.
