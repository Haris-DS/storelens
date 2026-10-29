# ADR-010: robots.txt policy for the crawler

Status: accepted (2026-10-30)

## Context

PRD §8: respect robots.txt user-agent rules where reasonable; identify the crawler. Shopify's default `robots.txt` disallows `/cart`, `/checkout`, `/search`, `/collections/*sort_by*` and similar for all user agents. Honoring it strictly would make every cart check impossible on most Shopify stores.

## Decision

- The crawler identifies itself as `StoreLensBot/1.0 (+<APP_URL>/bot)`; `/bot` explains what we fetch and how to opt out (block the UA in robots.txt).
- robots.txt is fetched and honored for discovery and navigation, with exactly one exception: a single `GET /cart` page view and `GET /cart.js` (plus the `POST /cart/add.js` needed to populate the cart), because the audit's cart checks require them and the load is one request each at ≤ 1 req/s.
- `/checkout` is never requested.
- If robots.txt disallows the homepage for our UA, the audit fails with `ROBOTS_DISALLOWED` and a clear message.
- The audit is initiated by the store owner or a prospect entering the URL; the crawler never spiders beyond the ≤ 6 pages needed.

## Consequences

- Best-selling product discovery cannot use `?sort_by=best-selling` when robots.txt disallows it; the fallback is the first product on the homepage or the first collection.
