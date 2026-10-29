# ADR-009: Toolchain version pins

Status: accepted (2026-10-30)

## Decision

| Tool            | Pin                                    | Reason                                                                                                         |
| --------------- | -------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Node            | `>=22` (deploy on 22 LTS)              | Vercel/Railway support; local machine runs 26                                                                  |
| pnpm            | 10.x via `packageManager`              | corepack is not bundled with Node 25+, install with `npm i -g pnpm@10`                                         |
| TypeScript      | `~6.0`                                 | Last JavaScript-based compiler line; TS 7 (native) is too new for typescript-eslint (`<6.1`) and other tooling |
| ESLint          | 10.x flat config + typescript-eslint 8 | ESLint 9 is end-of-life                                                                                        |
| Prisma          | 7.x (`@prisma/client` 7.10)            | CLI `latest` tag is an 8.0 RC; stay on stable                                                                  |
| Next.js / React | 16 / 19                                | current stable                                                                                                 |
| Tailwind        | 4                                      | current stable                                                                                                 |
| zod             | 4                                      | current stable                                                                                                 |
| BullMQ          | 6                                      | current stable                                                                                                 |
| Playwright      | 1.64                                   | current stable; Docker image pinned to the same version                                                        |
| Vitest          | 5                                      | current stable                                                                                                 |

## Consequences

- Dependabot-style upgrades should respect these majors until an ADR revises them.
