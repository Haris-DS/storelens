# End-to-end tests

Playwright drives the real stack: web app, worker, Postgres, Redis and a local Shopify-like fixture store. No live network is used — the fixture store is served from `@storelens/checks/testing`, the LLM provider is `mock`, and PageSpeed Insights is skipped (no key).

## Run locally

```bash
docker compose up -d                                   # Postgres + Redis
pnpm --filter @storelens/db db:deploy                  # migrations

# Terminal 1 — fixture store (:4010) + static storage server (:4011)
pnpm --filter @storelens/web exec tsx e2e/stack.ts

# Terminal 2 — worker (test-only settings!)
LLM_PROVIDER=mock STORAGE_DRIVER=local STORAGE_LOCAL_DIR=.storage STORAGE_PUBLIC_URL=http://127.0.0.1:4011 \
ALLOW_PRIVATE_TARGETS=true E2E_DNS_OVERRIDE=fixture-store.com=127.0.0.1 \
pnpm --filter @storelens/worker dev

# Terminal 3 — web (dev captcha bypass, E2E helper route)
E2E_HELPERS=true pnpm --filter @storelens/web dev

# Terminal 4
pnpm --filter @storelens/web e2e
```

`ALLOW_PRIVATE_TARGETS`, `E2E_DNS_OVERRIDE` and `E2E_HELPERS` must never be set in production; the worker refuses to start with `ALLOW_PRIVATE_TARGETS` in `NODE_ENV=production`, and the helper route returns 404 there.

## Email-gate flow

`email-gate.spec.ts` needs the Supabase local stack so the magic link can be read from Mailpit:

```bash
supabase start                                          # prints API URL, anon key, Mailpit (Inbucket) URL
# web: NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY from `supabase status`
E2E_MAILPIT_URL=http://127.0.0.1:54324 pnpm --filter @storelens/web e2e
```

Without `E2E_MAILPIT_URL` that spec is skipped and the rest of the suite still covers submit → progress → report → share link → print layout → gated PDF.
