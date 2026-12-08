# Architecture Decision Records

Short records of decisions that are hard to reverse. Format: context → decision → consequences. New ADRs get the next number; superseded ADRs are kept and marked.

| #                                                  | Title                                                   | Status                                                            |
| -------------------------------------------------- | ------------------------------------------------------- | ----------------------------------------------------------------- |
| [001](ADR-001-auth-supabase.md)                    | Supabase Auth for authentication                        | accepted                                                          |
| [002](ADR-002-supabase-postgres-and-s3-storage.md) | Supabase Postgres + S3-compatible object storage        | accepted; database pooler amended (session pooler)                |
| [003](ADR-003-railway-worker-and-redis.md)         | Railway for the worker and Redis                        | amended by 013 and 014 (Railway not used)                         |
| [004](ADR-004-progress-polling.md)                 | Polling for live audit progress                         | accepted                                                          |
| [005](ADR-005-postgres-rate-limiting.md)           | Postgres-backed anonymous rate limiting                 | accepted                                                          |
| [006](ADR-006-llm-personalization-scope.md)        | LLM personalizes titles only; fix steps are templated   | accepted                                                          |
| [007](ADR-007-checks-as-pure-functions.md)         | Checks are pure functions over serialized page captures | accepted                                                          |
| [008](ADR-008-models.md)                           | Claude model selection                                  | accepted                                                          |
| [009](ADR-009-toolchain-pins.md)                   | Toolchain version pins                                  | accepted                                                          |
| [010](ADR-010-robots-txt.md)                       | robots.txt policy for the crawler                       | accepted                                                          |
| [011](ADR-011-git-workflow.md)                     | Local git workflow until a remote exists                | superseded (GitHub remote, pull requests into a protected `main`) |
| [012](ADR-012-store-http-through-browser.md)       | All store-facing HTTP goes through the audit browser    | accepted                                                          |
| [013](ADR-013-free-tier-deployment.md)             | Free-tier deployment topology (amends 003)              | accepted; worker host amended by 014                              |
| [014](ADR-014-github-actions-worker.md)            | On-demand worker on GitHub Actions (amends 013)         | accepted; waiting audits amended by 016                           |
| [015](ADR-015-revenue-estimation-policy.md)        | Revenue estimation policy (sourced uplift ranges)       | accepted                                                          |
| [016](ADR-016-audit-queue-recovery.md)             | Audit queue recovery (Postgres is the source of truth)  | accepted                                                          |
