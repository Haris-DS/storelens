# ADR-003: Railway for the worker and Redis

Status: accepted (2026-10-30)

## Context

The crawler cannot run on Vercel (browser + execution-time limits). BullMQ requires a persistent TCP Redis connection and uses blocking commands. PRD allows Upstash or Railway Redis and Railway or Fly.io for the worker.

## Decision

- Worker runs on Railway from a Dockerfile based on the official Playwright image.
- Redis is Railway Redis in the same project, reached over the private network by the worker; the Vercel web app connects over the TLS public proxy only to enqueue jobs and read job state.
- Upstash is rejected because it bills per command; BullMQ's polling and blocking commands make that cost unpredictable.

## Consequences

- Two deploy targets (Vercel + Railway); documented in `docs/DEPLOY.md`.
- The web app holds a module-level BullMQ `Queue` producer with a lazily created ioredis connection.
