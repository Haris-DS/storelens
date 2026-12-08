## What and why

<!-- One or two sentences. Link the issue or decision if there is one. -->

## How it was tested

<!-- The commands you ran and what you checked by hand. Synthetic data only, never production. -->

## Checklist

- [ ] Branched from an up-to-date `main`; nothing was pushed to `main` directly
- [ ] `pnpm format:check`, `pnpm lint`, `pnpm typecheck` and `pnpm test` pass
- [ ] No secrets, customer data or security reports in the code, the commits, the tests or this description
- [ ] Database changes are additive (no drops, renames or data rewrites), or the owner approved them
- [ ] No check, score or report removed or weakened; new checks are additive and tested
- [ ] No new paid service, API, plan or dependency without approval
- [ ] New environment variables are documented in `.env.example` and the docs

## Deploy and rollback

<!-- Migrations, new environment variables, settings the owner must change, and how to undo it. "Normal deploy" is fine. -->
