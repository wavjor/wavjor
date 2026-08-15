# Security V1 — Phase 17 Report

## Real gaps found and closed

### 1. Every FMP/market-data proxy route was completely unauthenticated

`/api/market-data`, `/api/market-data/search`, `/api/fmp/asset-detail`, `/api/fmp/news`, `/api/fmp/popular` all spend the app's shared, quota-limited FMP allowance (`fmp_daily_usage`, tracked and visible on `/admin` — see Phase 15). None checked for a session. Every page that legitimately calls them (`/assets`, `/watchlist`, `/dashboard`, `/news`) is already behind `(app)/*`'s `middleware.ts` auth gate — but `middleware.ts`'s `PROTECTED_PREFIXES` list doesn't include `/api`, so these routes were directly reachable by anyone on the internet, letting an unauthenticated caller exhaust the whole app's daily FMP quota for every real user (a real cost/availability abuse vector, not theoretical).

Added `lib/api-auth.ts`'s `requireProxySession()` — the same `resolveSession()` gate every other action in this codebase uses (real user or dev-preview passes, otherwise 401) — to all five routes. Changes nothing for real usage (every legitimate caller already has a session); only closes the direct-hit path.

Two of the five (`fmp/asset-detail`, `fmp/popular`'s category-browse response) previously set a `Cache-Control: public, s-maxage=...` header for shared CDN caching. Caching a now-session-gated response `public` would risk a CDN serving a cached authenticated response to an unauthenticated caller — dropped those headers in the same change; `lib/market-data.ts`'s own in-memory + Next Data Cache layers still cache the underlying FMP calls.

### 2. No security response headers anywhere

Added to `next.config.ts`'s `headers()`, applied to every route: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` (denies camera/microphone/geolocation/payment). This is the well-understood subset that essentially never breaks an app.

## Audited, clean (no gap)

- No `dangerouslySetInnerHTML` anywhere in the codebase.
- `.env.local` correctly gitignored; only `.env.example` tracked. No hardcoded secrets found in a targeted grep for key-like patterns.
- Supabase Auth's own built-in rate limiting covers login/signup/reset-password; no custom auth bypass found.

## DEFERRED — Content-Security-Policy

A full CSP was deliberately not added: Next's inline hydration scripts and this app's dynamic Tailwind-driven inline styles (e.g. `global-error.tsx` from Phase 16) require careful nonce/hash management to avoid silently breaking rendering, and verifying that needs live browser access this environment doesn't have (same blocker as the ongoing Opportunities crash investigation). Building a CSP blind, with no way to confirm it doesn't break the app, would trade a security gap for a real production-breaking risk. Marked DEFERRED, not skipped.

## Tests

+3 (`lib/api-auth.test.ts`): real authenticated user passes, dev-preview passes, genuinely unauthenticated caller gets a 401.

## Gates

- `tsc --noEmit`: clean.
- `eslint`: 0 new errors/warnings (12 pre-existing, unrelated files).
- `vitest run`: 3419/3419 passed.
- `next build`: succeeds, all 34 routes generated.

## Status: PASS (CSP DEFERRED — requires live browser verification)
