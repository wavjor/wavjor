# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Wavjor — an AI-powered trading/investment analytics platform. Next.js 15 (App Router), TypeScript, Tailwind CSS v4, shadcn/ui, Supabase (Postgres/Auth/RLS), Zustand, OpenAI (optional), Stripe (planned). Built phase-by-phase against an approved architecture plan — many files' doc comments reference a "Phase" (e.g. "Phase 2C.3", "Phase 6") that explains *why* something is scoped the way it is; read the nearest doc comment before assuming a limitation is accidental.

## Commands

```bash
pnpm install
pnpm dev                # dev server, http://localhost:3000
pnpm build               # production build (also runs typecheck + lint via Next)
pnpm lint                # ESLint
pnpm typecheck            # tsc --noEmit
pnpm format               # prettier --write .
pnpm format:check         # prettier --check .
pnpm test                 # vitest run (all tests)
```

Single test file / single test:

```bash
pnpm exec vitest run path/to/file.test.ts
pnpm exec vitest run -t "test name substring"
```

Package manager is **pnpm** (`packageManager` pinned in `package.json`) — don't use npm/yarn.

### Supabase (local dev)

CLI is a dev dependency: `pnpm exec supabase ...`. Config in `supabase/config.toml`, migrations in `supabase/migrations/` (timestamped, one concern per file). Requires Docker Desktop for `supabase start`. One-time setup: `pnpm exec supabase login` → `pnpm exec supabase link --project-ref <ref>` → `pnpm exec supabase start`.

### Dev preview mode

`NEXT_PUBLIC_DEV_PREVIEW=true` in `.env.local` renders the `(app)` shell with a fake signed-in user, no real Supabase project needed. Gated on `NODE_ENV === "development"` (`src/lib/dev-preview.ts`) — statically dead-code-eliminated from production builds, cannot leak into `pnpm build`. A real session always wins over dev-preview if one exists (`resolveSession()`, see below) — never silently reads/writes the demo account for a real logged-in user.

## Architecture

### Route groups (`src/app/`)

- `(app)/` — the authenticated shell: dashboard, portfolio, watchlist, alerts, assets, news, settings, admin, ai-analysis. Gated by `middleware.ts`.
- `(auth)/` — login/signup/reset-password/verify-email/update-password.
- `(marketing)/` — public landing pages.
- `onboarding/` — post-signup wizard, outside `(app)` so it can render without the full authenticated shell.
- `api/` — route handlers for FMP proxying (`api/fmp/*`, `api/market-data*`) and the Supabase auth callback.

`middleware.ts` is the first layer of access control: refreshes the Supabase session, redirects unauthenticated users off protected prefixes (unless dev-preview), redirects incomplete-onboarding users to `/onboarding`, and does a fast-fail RBAC check on `/admin` (real authority is `requirePanelAdmin()` in the admin route's own Server Component layout — middleware is only the "don't even flash the shell" guard).

### `src/features/*` — the real unit of organization

Business logic is NOT organized by route; it's organized by feature under `src/features/<feature>/`, each typically with:

- `service.ts` — server-only logic (`import "server-only"` at the top), pure/testable where possible.
- `actions.ts` — `"use server"` — thin wrappers: `resolveSession()` → derive everything server-side → call `service.ts` → return `{ error: string }` or `{ success: true, ...data }`. **Never** thrown exceptions across this boundary.
- `types.ts`, `schema.ts` (zod validation for the few actions that take real client input).
- `*.test.ts` colocated next to the module it tests (Vitest, `environment: "node"`, no jsdom/RTL — see Testing below).

`src/components/<feature>/` holds the UI for a feature; `src/components/ui/` is shadcn primitives.

**Security discipline that recurs everywhere and matters when adding a new action**: never trust client-supplied portfolio/watchlist/context/request objects. Every action that needs "the current user's real data" re-derives it server-side from `getServerPersonalSummaryInput()` (`features/personal-intelligence/service.ts`) or an equivalent DB-backed, session-scoped call — the client sends an id or a short string, never a shaped domain object. Several doc comments explicitly call this out as a "Phase N security fix" for a class of bug that used to trust `useLivePortfolio()`/Zustand client state.

### Auth (`src/lib/session.ts`, `src/lib/supabase/`)

`resolveSession()` is **the** place session + dev-preview fallback is decided — server code should go through it, not branch on `isDevPreviewEnabled` directly. Returns `{ user, isPreview, supabase }`; the standard action gate is `if (!user && !isPreview) return { error: "Not authenticated." }`.

`src/lib/supabase/` has separate `client.ts` (browser), `server.ts` (RSC/action, cookie-bound, RLS-scoped), `middleware.ts` (session refresh), `admin.ts` (service-role client — only for privileged writes that must bypass RLS, e.g. `features/admin/actions.ts`).

### The Wavjor Intelligence Engine (`src/features/intelligence-engine/`)

The core analytics pipeline, entirely deterministic (no AI) except where explicitly noted. Full pipeline, one call: `buildWavjorIntelligenceContext()` (`intelligence-engine/service.ts`):

```
Fact Builder → Signal Engine (12 evaluators) → suppression/sort → Story Engine → Brain
```

- **Fact Builder / Evaluators** (`fact-builder.ts`, `evaluators/*`) — turn real portfolio/watchlist/market data into typed `IntelligenceSignal`s (one evaluator per concern: concentration, diversification, single-position-risk, performance-driver/-drag, stress-exposure, watchlist-signal, market-environment/-session, historical-volatility, emerging-opportunity, portfolio-health).
- **Story Engine** (`story-engine.ts`) — groups active signals into `IntelligenceStory`s, capped to the top few for display.
- **The Brain** (`intelligence-engine/brain/`) — a second-pass, purely in-memory extension over the same signals/stories: `runBrain()` in `brain.ts` runs Compound Findings, Conflict Detection, Evidence Graph, Importance/Ranking, Decision Engine, Hypothesis Layer, Next Consideration selection, and produces `ResearchRequest`s (one per ranked finding, gated by `research-hook.ts`'s deterministic rules) — all synchronous, no I/O. Wrapped in try/catch by `buildWavjorIntelligenceContext()`: a Brain failure degrades `brain: null`, never breaks V1 `stories`/`signals`.

Both the Dashboard and Ask Wavjor call `buildWavjorIntelligenceContext()` (directly, or via `buildIntelligenceContextSummaries()` for the compressed AI-context version) — there is deliberately only ever one Intelligence Engine/Brain run per request; nothing should recompute a second, independent copy.

### The Research Engine (`src/features/research-engine/`)

A separate, fully-built pipeline that *investigates* a single `ResearchRequest` the Brain produced (never invents its own questions). Orchestrator sequence (`orchestrator.ts`'s `runResearch()`):

```
Plan → Cache check → Cost Gate → Collect (connectors) → Dedup → Verify
  → Source Quality → Rank → Contradiction Detection → Hypothesis Building
  → Advanced Confidence → Result Builder → Cache write
```

Production entry point is `runRealResearch()` (`service.ts`); `peekCachedResearchResult()` is the read-only counterpart used to check status without ever triggering collection. `request-resolver.ts` + `actions.ts` re-derive a `ResearchRequest` server-side from a plain `findingId` string — a `ResearchRequest` object is never accepted from a client.

**The Critical Data Integrity Rule**, referenced constantly throughout this module: every stage filters to `provenanceStatus` `LIVE`/`CACHED_LIVE` (`isEvidentiaryProvenance()`) before treating evidence as real support — a `MOCK`/`FALLBACK`/`ILLUSTRATIVE` item can never promote itself into supporting a `ResearchResult`, contradiction, or hypothesis, no matter what pipeline stage is looking at it.

### AI layer (`src/features/ai-analysis/`)

The **only** place any external AI model is called. `AiProvider` is one interface with two implementations, selected by `AI_PROVIDER` env var via `service.ts`'s `getProvider()`:

- `providers/deterministic-provider.ts` — the default, and a **required, fully-functional fallback** (not a stub) for every method — template/rule-based text derived only from already-computed fields, zero network calls.
- `providers/openai-provider.ts` — real OpenAI Chat Completions + Structured Outputs (`response_format: json_schema, strict: true`), only active with `AI_PROVIDER=openai` + a real `OPENAI_API_KEY`. Every method keeps the system prompt, the read-only data payload, and any user-authored text as three separate, never-concatenated messages (anti prompt-injection), and every raw model response is re-validated against a zod schema in `service.ts` before a caller ever sees it — the API's own schema enforcement is not treated as sufficient.

Every `AiProvider` method returns a typed result and is forbidden (by prompt + doc comment) from inventing a fact/number/source not in its input, implying a guaranteed outcome, or emitting a BUY/SELL/STRONG_BUY/STRONG_SELL instruction. `features/ai-analysis/actions.ts` is the one place client components call into this layer; nothing else calls a provider directly.

`PersonalIntelligenceContext` (`ai-analysis/types.ts`) is the single AI-safe, compressed context shape both Ask Wavjor (`features/ai-chat/`) and the Personal AI Briefing (`features/personal-intelligence/`) hand to a provider — never the full domain objects, never raw connector/evidence payloads.

### Other feature notes

- `features/personal-intelligence/` — `getServerPersonalSummaryInput()` is the shared, DB-backed (never client-trusted) source of "this user's real holdings/watchlist/cash," re-priced live via `lib/market-data.ts`'s `getQuotes()`. Everything else that needs "the user's real portfolio" goes through this.
- `features/alerts/trigger-engine.ts` — the one alert-evaluation engine; not duplicated elsewhere even when another feature needs alert-rule facts (they read the same `alert_rules` rows instead).
- `features/admin/` — privileged writes gated by `requirePanelAdmin()` (`lib/admin/guard.ts`), using the service-role client only where RLS must be bypassed.
- `lib/market-data.ts` — FMP integration with layered caching: an in-memory per-process cache for UI freshness, plus Next's persistent Data Cache (`revalidate: 600`) as a cross-invocation quota safety net (`FMP_REVALIDATE_SECONDS`). Falls back to deterministic simulated quotes when `VITE_FMP_API_KEY` is unset — `MarketQuote.isSimulated` flags which.

### Testing conventions

Vitest only, `environment: "node"` — **no jsdom, no React Testing Library, no `*.test.tsx` files**. Tests target pure functions and service-layer logic, colocated as `<module>.test.ts` next to `<module>.ts`. `server-only` is aliased to a stub (`test/stubs/server-only.ts`) in `vitest.config.ts` so server-only modules can still be imported under Node for testing; this has no effect on the real Next.js build. Test-only fixture builders live in each feature's own `test-fixtures.ts` (e.g. `research-engine/test-fixtures.ts`, `intelligence-engine/brain/test-fixtures.ts`) and are never imported by production code.

For UI logic that would normally warrant a component test, the established pattern is to keep the logic in a plain, exported, testable function and test that directly rather than introducing a new test-rendering stack.

### Env vars

Server-only vars are validated once at import time via zod in `src/lib/env.server.ts` (`serverEnv`) — add new server secrets there, not via ad-hoc `process.env` reads. See `.env.example` for the full current list and which phase introduced each.
