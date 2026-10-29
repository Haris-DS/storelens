# ADR-006: LLM personalizes titles only; fix steps are templated

Status: accepted (2026-10-30)

## Context

PRD §2.3 step 9: fix guides come from stored templates; the LLM may only personalize wording with store-specific details and must not invent new steps.

## Decision

- Fix-guide steps, free option, app option and measurement guidance are rendered deterministically from the check's template with variable substitution (`{{productName}}`, `{{themeName}}`, `{{collectionName}}`, `{{currency}}`, …).
- The LLM (fast model) writes only `personalizedTitle` and a 1–2 sentence `whyItMattersForThisStore` per failing finding, in one batched call per audit, validated with zod. If the call fails, the template title and generic "why it matters" are used.

## Consequences

- Zero risk of invented steps; step content is reviewable in the repo.
- Personalization cost is a fraction of a cent per audit.
