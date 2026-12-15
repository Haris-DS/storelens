# Rules for agents working on StoreLens

These rules apply to every AI coding agent (Claude Code, Cursor, Codex, Copilot and others) and to
people working in this repository. This is the only instruction file: `CLAUDE.md` imports it. Don't
add other agent instruction files (`.cursor/rules`, `.cursorrules`, `GEMINI.md`,
`.github/copilot-instructions.md`); change this one through a pull request instead.

The owner approves every merge and every production deploy.

## Git workflow (mandatory)

1. **Never push directly to `main`.**
2. **Always create a feature branch**, from an up-to-date `origin/main`: `feat/…`, `fix/…`,
   `docs/…`, `security/…`, `ci/…` or `chore/…`.
3. **Make changes on the feature branch** only. Use conventional commits (`feat(scope): …`,
   `fix: …`, `docs: …`).
4. **Run the relevant tests and security checks** before you push: `pnpm format:check`, `pnpm lint`,
   `pnpm typecheck` and `pnpm test` (Postgres and Redis come from `docker compose up -d` or
   `pnpm dev:services`).
5. **Create a pull request** into `main` and fill in its template.
6. **Review the changes before merging**: the owner reads the diff and the check results.
7. **Merge only after the required checks pass** ("Lint, typecheck, test", "End-to-end (web +
   worker + fixture store)" and "Secret scan (gitleaks)") and the owner has approved that pull
   request, or the pull request falls under the owner's auto-merge policy below. Otherwise agents
   never merge, and never turn on auto-merge, on their own.

GitHub enforces the merge gate: the "Protect main" ruleset requires a pull request, the three checks
above on a branch that is up to date with `main`, and resolved review threads, and blocks force
pushes and deletion. Its bypass list is empty, so it applies to the owner's account and to agents
(see [`docs/DEPLOY.md`](docs/DEPLOY.md#repository-safeguards)). The local `pre-push` hook still
refuses pushes to `main`: `pnpm install` points `core.hooksPath` at `.githooks`. Never bypass it
(`--no-verify`), never change `core.hooksPath`, and never weaken or disable the ruleset.

**Auto-merge policy (owner, 2026-12-11).** While the ruleset is active, an agent may turn on GitHub
auto-merge for a routine, isolated, low-risk pull request: copy or documentation, UI presentation
without authorization changes, detection or test fixes that weaken no check or score, small
frontend performance fixes, and worker robustness fixes whose failure behavior is tested. Detection
and worker fixes also need the owner's go-ahead first (see below), and a pull request that the owner
or its issue says not to merge is never auto-merged. Update
the branch by merging `main` into it (never force-push), confirm the checks are green with no
unresolved threads or unexpected files, merge one pull request at a time, record the merge commit
and wait for the checks on `main` to pass before the next. The owner still approves, and an agent
never auto-merges: authentication or authorization, RLS or tenant isolation, permissions,
migrations or schema, production data, audit imports or Storage, sharing and privacy, billing,
secrets, infrastructure, and anything destructive. A change to the worker or `packages/checks`
runs in production as soon as it reaches `main` (the worker workflow checks out `main`), so it
also needs the owner's go-ahead. Deploys always need the owner's approval.

## Production safety

- Never deploy to production (`vercel deploy --prod`, `vercel promote`, `vercel rollback`) without
  the owner's approval for that deploy. A production deploy applies pending database migrations
  first (`scripts/vercel-migrate.mjs`).
- Never change production configuration without approval: environment variables; Vercel, Supabase,
  Upstash, Cloudflare, Stripe or Shopify settings; GitHub settings, secrets, variables (such as
  `WORKER_ENABLED` and `RETENTION_MODE`), rulesets or permissions.
- Migrations are additive: new tables, nullable columns, new enum values. No drops, renames, type
  changes, data rewrites, `prisma migrate reset` or `prisma db push` against a shared database
  without the owner's approval and a backup first. Supabase Free has no automatic backups.
- Every new table enables Row Level Security in the migration that creates it
  (`packages/db/test/rls.test.ts` checks this).
- Tests, seeds and scripts use local or CI services and synthetic data, never a production database,
  queue or bucket. Never copy production credentials into a worktree, `.env` file, test, script, log
  or prompt.
- Deleting data, purging queues or storage, rotating keys, and closing pull requests or branches you
  did not open all need the owner's approval.

## Secrets

- The repository is public. Code, history, issues, pull requests and Actions logs are readable by
  anyone, and deleting a commit does not unpublish it.
- Never commit, print, log or paste a secret: API keys, tokens, passwords, connection strings with
  passwords, Supabase service-role or secret keys, Shopify tokens, OAuth client secrets, internal API
  secrets. Configuration comes from environment variables documented in `.env.example`, which holds
  placeholders only.
- Never expose a secret to the browser: no secrets in client code or `NEXT_PUBLIC_*` variables.
- Test fixtures are synthetic. Connection strings in code, docs and tests use local or reserved hosts
  (`localhost`, `example.com`, `*.example`, `*.test`) or placeholders (`<password>`,
  `${DB_PASSWORD}`).
- If gitleaks or GitHub push protection flags something, stop:
  - A real credential: don't push it. If it was already pushed, tell the owner at once, naming the
    service but never the value, and recommend rotating it. Removing it from history is not enough.
  - A synthetic value: switch to a placeholder or a reserved host. An exception belongs in
    `.gitleaks.toml`, scoped to one file, in its own pull request that the owner approves. Inline
    `gitleaks:allow` comments and `.gitleaksignore` files are ignored by the scan.
- Never weaken `.gitleaks.toml`, the workflows in `.github/`, `.githooks/` or the tests to make a
  check pass, and never bypass push protection.
- Never commit security reports or review findings, customer data, private commercial agreements or
  investor information.

## Product baseline

- The audit engine registers 61 checks (`packages/checks/src/registry.ts`). Never remove, merge,
  disable or weaken checks, scoring or reporting. New checks are additive and come with tests.
  Change product copy about the number of checks only after counting the registry.
- No fake data: no invented findings, analytics, benchmarks, customer counts or traction in product
  code or copy. Seed data lives only in `scripts/seed` and tests.
- Keep existing features, API contracts and the Shopify integration working, and add regression
  tests for important changes.
- No new paid services, APIs, plans or dependencies without approval: the budget for new
  infrastructure is $0. Read the official documentation before integrating an external service, and
  never use private or undocumented APIs.

## Several agents at once

- Other agents may be working in this repository at the same time. Use your own git worktree and
  branch. Never edit, reset or switch branches in another agent's checkout.
- The git stash is shared by every worktree: never run a bare `git stash` or `git stash pop`.
- Never force-push a branch you did not create, and never rewrite `main`.
