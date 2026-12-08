# ADR-011: Local git workflow until a remote exists

Status: superseded (2026-12). The repository now lives on GitHub: every change lands on `main` through a pull request with green checks ([`AGENTS.md`](../../AGENTS.md); whether GitHub enforces it: [`docs/DEPLOY.md`](../DEPLOY.md#repository-safeguards)). Conventional commits still apply.

## Context

PRD requires small reviewable commits through GitHub PRs. The owner chose local-only git for now.

## Decision

- Conventional commits (`feat(scope): …`, `fix: …`, `chore: …`, `docs: …`, `test: …`).
- One feature per branch (`feat/shared-schemas`, …), merged into `main` with `git merge --no-ff` so each unit of work is visible as a merge commit, mirroring a PR.
- When a GitHub remote is added, branches are pushed and merged through real PRs; CI (`.github/workflows/ci.yml`) is already in place.

## Consequences

- History remains PR-shaped for later review; no rewriting needed.
