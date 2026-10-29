# ADR-008: Claude model selection

Status: accepted (2026-10-30)

## Context

PRD: Anthropic Claude via `@anthropic-ai/sdk`, model from `ANTHROPIC_MODEL` (default `claude-sonnet-5-5`), vision for screenshots, audit LLM + API spend < $0.15.

## Decision

Verified on docs.claude.com (2026-10-30): current IDs are `claude-fable-5-1`, `claude-opus-5-5`, `claude-sonnet-5-5`, `claude-haiku-5-5`.

- `ANTHROPIC_MODEL=claude-sonnet-5-5` for vision checks ($2 / $10 per MTok).
- `ANTHROPIC_FAST_MODEL=claude-haiku-5-5` for fix-guide personalization (from $0.10 / $0.50 per MTok).
- Per-audit cap `LLM_MAX_COST_CENTS_PER_AUDIT` (default 10); beyond the cap, remaining LLM checks return `not_detectable`.

## Consequences

- Estimated LLM spend ≈ $0.04 per audit; PSI is free.
- Both IDs are pinned snapshots; model upgrades are an env change plus a prompt-version bump if output drifts.
