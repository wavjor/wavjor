# Observability / Reliability V1 — Phase 16 Report

## Audit findings

No error-tracking/APM SaaS (Sentry, Datadog, etc.) configured — adding one is a new paid third-party dependency requiring an account/API key, out of scope for this phase (`STOP_CONDITION: PAID_PROVIDER_REQUIRED`, DEFERRED). Console logging already follows a consistent `[module/file] message` convention everywhere in the codebase (verified — no shared logger wrapper needed; formalizing an already-consistent convention with no log-aggregation backend to route to would be a redundant abstraction, not a real gap). Vercel captures all stdout/stderr as function logs automatically, so every existing `console.error` is already durable.

Two real, previously-missing pieces of reliability infrastructure found and closed:

### 1. No root-level `global-error.tsx`

Every route already has (or, per Phases 1-15, now has) its own scoped `error.tsx`, but Next's outermost catch-all — the one that fires when an error escapes even the root layout itself (font loading, `ThemeProvider`, `NextIntlClientProvider`) — didn't exist. Without it, that class of error falls through to Next's fully generic, unstyled, unlogged built-in error screen. Added `src/app/global-error.tsx`: self-contained (its own `<html>`/`<body>`, inline styles only — it cannot depend on `globals.css`/Tailwind/any provider, since those are exactly what might have just failed), logs via `console.error`, offers a "Try again" recovery button.

### 2. No health-check endpoint

Nothing existed for an external uptime monitor or status page to poll. Added `GET /api/health` — unauthenticated (a health check requiring a secret defeats the point), does one cheap `profiles` count query to prove Postgres connectivity, returns `200 {status: "ok", database: "ok", latencyMs}` or `503 {status: "error", database: "error"}`. Never leaks the underlying error message in the public response body — only to server logs.

## Tests

+3 (`api/health/route.test.ts`): success path, failure path (verifies no error detail leaks into the response), and a client-construction throw (verifies the endpoint never itself throws).

## Gates

- `tsc --noEmit`: clean.
- `eslint`: 0 new errors/warnings (12 pre-existing, unrelated files).
- `vitest run`: 3416/3416 passed.
- `next build`: succeeds, 34 routes generated (added `/api/health`).

## Status: PASS
