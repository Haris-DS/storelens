# ADR-002: Supabase Postgres + S3-compatible object storage

Status: accepted (2026-10-30); amended (2026-12): `DATABASE_URL` uses Supabase's session pooler (port 5432), which also runs migrations; see `docs/DEPLOY.md` §1.

## Context

PRD allows Supabase or Neon for Postgres and Supabase Storage or Cloudflare R2 for files. ADR-001 already puts auth on Supabase.

## Decision

- Postgres on Supabase, accessed through Prisma 7 with `@prisma/adapter-pg`. `DATABASE_URL` uses the transaction pooler (serverless-friendly); `DIRECT_URL` is used for migrations.
- Object storage through the **S3-compatible API** (`@aws-sdk/client-s3`) pointed at Supabase Storage's S3 endpoint. This keeps the PRD env names (`STORAGE_BUCKET_URL`, `STORAGE_ACCESS_KEY`, `STORAGE_SECRET_KEY`) and makes Cloudflare R2 a configuration-only swap.
- Screenshots are of public store pages, so the bucket is public-read with unguessable object keys (`audits/<auditId>/<random>.webp`). Objects are deleted by the retention job together with the audit.

## Consequences

- No Supabase client SDK is needed in the worker; only S3.
- Public-read objects mean a leaked key reveals a screenshot of a public web page — acceptable. PDFs for claimed reports are served through the same bucket with unguessable keys.
