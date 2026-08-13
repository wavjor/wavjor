# Wavjor Market Intelligence V2 — Final Production Wiring Report

Generated at the end of the Final Production Wiring autonomous execution phase. Builds directly on `FINAL_V2_REPORT.md` (Phase 1-11 implementation) and the prior read-only Production Readiness Audit. This report reflects what was actually implemented, tested, and verified in this phase — not a plan.

---

## Status

**PRODUCTION_WIRING_COMPLETE:** YES

All 24 phases of the wiring spec are implemented, tested, and locally verified. No hard-stop blocker was encountered.

**WORKING_TREE_CLEAN:** YES — `git status` shows no uncommitted changes to tracked files. (Two pre-existing untracked items — `.overnight/` and `claude-watchdog.ps1` — predate this session and were left untouched, per the standing rule against overwriting/removing unfamiliar work.)

---

## Global Market Scanner wiring

**GLOBAL_MARKET_SCAN_JOB:** A new `OrchestrationJobType` value (`"GLOBAL_MARKET_SCAN"`), backed by a new Postgres enum value (`supabase/migrations/20260814000000_global_market_scan_job_type.sql`, `ALTER TYPE orchestration_job_type ADD VALUE 'GLOBAL_MARKET_SCAN'`). Reuses the existing `orchestration_jobs` table, claim/lease/retry machinery, and idempotency-key scheduling — no second scheduler, no new table.

**GLOBAL_SCANNER_SCHEDULE:** 20-minute cadence via `JOB_BUCKET_MINUTES.GLOBAL_MARKET_SCAN = 20` (`idempotency.ts`) — independent of `SHARED_CHEAP_WATCH`'s existing 15-minute bucket. Calling `scheduleGlobalMarketScan()` on every 5-minute cron tick collapses to one real scan per 20-minute window for free (same bucketing mechanism as every other job type).

**GLOBAL_SCANNER_AUTONOMOUS:** YES. `trigger.ts`'s `runOrchestrationTrigger()` calls `scheduleGlobalMarketScan()` unconditionally on every invocation (alongside the existing shared-watch and new outcome-evaluation scheduling calls) — the pg_cron → `trigger_orchestration_run()` → `POST /api/internal/orchestration/run` chain (already live in production) needs no changes to start driving it once the pending migrations are applied and the feature flag is enabled.

**GLOBAL_SCANNER_REQUIRES_USER_ACTIVITY:** NO. Verified by direct code search: `grep -rl "runMarketScanner\|scheduleGlobalMarketScan"` across `src/app`, `src/features/background-intelligence`, and `src/features/personal-intelligence` returns zero matches. The scanner is reachable only through the secret-gated internal trigger route, which accepts no user-controlled input and is never called from any Dashboard/user-facing code path. A live dev-server check (Phase 22, see below) confirmed loading `/dashboard`, `/watchlist`, `/portfolio`, and `/alerts` triggers none of this code.

**Enrichment Freshness Gate:** `market-scanner/enrichment-freshness.ts` — a symbol re-enriched within the last ~60 minutes with no meaningful reacceleration (≥3pp move-magnitude change) reuses its previous `SelectiveEnrichment` verbatim rather than re-fetching historical prices. Bounds worst-case provider calls per scan without adding new persistence (reuses the already-persisted `GlobalCandidateState.enrichmentComputedAt`, a new field added to the existing record shape).

**Staged rollout design:** the scanner's own on/off (`global_market_scanner` flag) and per-user discovery fan-out (`market_intelligence_v2_discovery` flag) are two independent flags — the scanner computes global truth exactly once regardless of which users are enabled for fan-out, satisfying "Stage 1: scanner on, fan-out limited to controlled user IDs" without recomputing anything per cohort.

**GLOBAL_CANDIDATE_PERSISTENCE:** Unchanged from Phase 7 — `global_candidates`, upserted by `market-scanner/repository.ts`. The new executor (`service.ts`'s `runGlobalMarketScan`) calls the existing `runMarketScanner()` entry point directly; no new table, no duplicated persistence logic.

---

## Discovery bridge → user pipeline wiring

**DISCOVERY_CANDIDATES_IN_USER_PIPELINE:** YES. `background-orchestration/persistence.ts`'s `getBackgroundUserPipeline()` reads `global_candidates` **once per orchestration tick** (`resolveDiscoveryCandidatesForProduction()`, service-role client) and passes the same array into every `USER_EVALUATION` job's `createUserPipelineExecutor` that tick processes — never re-fetched per user. `user-pipeline.ts` forwards it verbatim into the already-built `runRadarEngine({ ..., discoveryCandidates })` bridge parameter from the prior Final Bridge Phase; no bridge logic was reimplemented.

**UNKNOWN_SYMBOL_TO_RADAR_PRODUCTION_PATH:** YES, and proven through the real production wiring path (not just the isolated bridge unit tests from the prior phase): `user-pipeline.test.ts`'s "Global Scanner discovery bridge" suite drives an unknown, never-held/watched symbol (NVDA) through `createUserPipelineExecutor` → the real `runRadarEngine()` and confirms it lands as a real, persisted `BROADER_OPPORTUNITY` `RadarSituationRecord`.

**PERSONAL_FAST_LANE_PRESERVED:** YES. Same test suite proves a held symbol (BTC) that *also* appears as a global discovery candidate merges into exactly one situation (`relevance.tier: "OWNED"`, `relevanceClass: "DIRECTLY_AFFECTS_YOU"`) — no duplicate global/personal Radar entries.

**FANOUT_BOUNDED:** YES, re-verified against the real production path (not just `discovery-bridge`'s own unit tests): a regression test injects `MAX_GLOBAL_BROADER_OPPORTUNITY_CANDIDATES + 5` qualifying candidates for an unrelated user and confirms exactly `MAX_GLOBAL_BROADER_OPPORTUNITY_CANDIDATES` (10) discovery-origin situations materialize — never `candidate_count × user_count`.

**Per-user discovery rollout gate:** `market_intelligence_v2_discovery` — `user-pipeline.ts`'s `isDiscoveryEnabledForUser` withholds *only* `discoveryCandidates` for a non-enabled user; their own portfolio/watchlist Radar evaluation is completely unaffected (verified by a dedicated test suite). Fails closed to "withheld" on any evaluation error.

---

## Real risk profile / investment horizon

**REAL_RISK_PROFILE_WIRED:** YES.
**REAL_INVESTMENT_HORIZON_WIRED:** YES.

`personal-relevance/profile-service.ts`'s `loadPersonalRelevanceProfileForUser()` was hardened this phase: it no longer throws on a query error (e.g. the `risk_profile`/`investment_horizon` migration not yet applied) — it degrades to `DEFAULT_PERSONAL_RELEVANCE_PROFILE`, and additionally validates the stored value against the current known union per-field (an unrecognized legacy value defaults just that field, never the whole profile). Wired into `user-pipeline.ts` via a `loadPersonalProfile` dependency, with a *second* try/catch at the call site so an injected/future implementation throwing can never fail `RADAR_EVALUATION`. A dedicated test proves a `CONSERVATIVE` vs. `AGGRESSIVE` profile genuinely flips `riskAlignment` (`NOT_ALIGNED_WITH_YOUR_RISK_PROFILE` vs. `ALIGNED`) for the same real BTC situation through the real production path — personalization changes alignment, never the situation's own truth fields (verified identical `direction`/`relevance.tier` across both runs).

---

## Feature flags

**FEATURE_FLAG_EVALUATOR:** YES — one generic, reusable evaluator (`src/features/feature-flags/`): `evaluator.ts` (pure), `service.ts` (`isFeatureFlagEnabled()`, DB-backed, never throws). Precedence: disabled → false; `target_user_ids` match → true (overrides rollout); `target_plans` match → true; `rollout_percentage` 0 → false, 100 → true (works with no `userId`, for a purely global flag), in-between → deterministic per-`(key, userId)` hash bucketing; missing `userId` on a partial rollout → false (fails closed rather than guessing); missing flag row → false; query failure → false.

**GLOBAL_SCANNER_FLAG:** `global_market_scanner` — checked once per `scheduleGlobalMarketScan()` call with no `userId` (a purely global decision). **No row was inserted** — the scanner will not run in production until an operator explicitly creates and enables it.

**USER_DISCOVERY_ROLLOUT_FLAG:** `market_intelligence_v2_discovery` — checked per-user inside the pipeline. **No row was inserted.**

Both flag keys are centralized in `feature-flags/keys.ts` so the eventual admin-panel row author and every code reader agree on the exact string.

---

## Outcome Evaluation

**OUTCOME_EVALUATION_SCHEDULED:** YES — a new `OUTCOME_EVALUATION` job type (`supabase/migrations/20260814010000_outcome_evaluation_job_type.sql`), same single-stage dispatch-bypass pattern as `GLOBAL_MARKET_SCAN`, on its own 24-hour cadence (`JOB_BUCKET_MINUTES.OUTCOME_EVALUATION = 1440`), scheduled unconditionally (no feature flag — read-only measurement over already-persisted facts carries no rollout risk). Its executor (`background-orchestration/outcome-evaluation-source.ts`) reads every user's unresolved Radar situations with a real thesis horizon and a real `primarySymbol` in one bounded, service-role, cross-user pass (max 500 rows) — situations lacking either are honestly skipped, never fabricated. Persistence is idempotent by construction (`outcome_evaluations` is keyed by `radar_situation_id`, upsert). No LLM, no threshold mutation — pure measurement.

---

## Radar notifications

**RADAR_NOTIFICATIONS_WIRED:** YES. `background-orchestration/persistence.ts`'s pipeline wrapper snapshots a user's Radar situations *before* the pipeline runs, re-reads them after a successful run, pairs them by `radarSituationId` (`radar-notifications/pairing.ts`'s `pairRadarTransitions()` — a small, reusable, independently-tested function), and calls the existing `notifyRadarTransitions()` with a new service-role write path (`createServiceRoleWriteRadarNotification`, since the sessionless background worker has no cookie/session for the default `createClient()`-backed writer). Same `source_event_id` upsert-ignore dedup as before — no parallel notification system.

**FIRST_RUN_NOTIFICATION_BURST_PROTECTED:** YES, and a genuine bug was found and fixed while wiring this in: `detectActionChange()` in `radar-notifications/detector.ts` could previously fire on a situation's *very first* evaluation — a `null` previous action followed by a real `REVIEW_RISK`/`REVIEW_POSITION` current action read as a "transition into an important action" and would have notified, even with no real prior state to compare against. It now requires a real previous record before detecting any action change at all, matching how thesis-transition detection was already safe (its `"NONE->X"` key is never in the allowlist). Two regression tests cover this exactly. Separately, because "previous" is always a real pre-run database snapshot (never an in-memory "have I seen this before" flag), an *existing* situation with real prior history is correctly compared even on the very first tick after this code deploys — there is no cold-start burst risk for the fleet of already-existing situations either.

---

## Thesis transitions / While You Were Away / Wavjor Is Watching

**THESIS_PREVIOUS_STATE_AVAILABLE:** YES. `ThesisSnapshot.previousState` (new, additive field) is populated by the *existing* `thesis-lifecycle/builder.ts` pairing logic (it already compares against the previous persisted thesis to decide `sinceAt`) — no new diff algorithm. Sticky across unchanged runs (survives no-op evaluations, same as `sinceAt`), set to the real prior state on a genuine transition, cleared on a reopened or first-ever thesis. Never fabricated.

**WHILE_YOU_WERE_AWAY_TRANSITIONS:** YES. `BackgroundIntelligenceItem.previousThesisState` reads `ThesisSnapshot.previousState` straight through. `while-you-were-away-helpers.ts`'s `buildTimelineRow()` renders `"Early setup → Confirming"`-style wording only when a real previous state exists and differs from the current one; otherwise falls back to the pre-existing current-state-only wording — never fabricated.

**WAVJOR_IS_WATCHING_DISCOVERY_SUPPORT:** YES, confirmed with no code change needed. `wavjor-watching-helpers.ts`'s `buildMonitoringRows()`/`monitoringRowFromBackgroundItem()` already read `BackgroundIntelligenceItem` generically with no origin-based special-casing (proven by the presentation-layer proof from the prior Final Bridge Phase). A new regression test confirms a discovery-origin (`sourceEngine: "radar"`, `relevanceClass: "BROADER_OPPORTUNITY"`) `WATCHING`-tier item renders identically to any other Radar-origin item.

---

## Environment / configuration

**ENV_EXAMPLE_UPDATED:** Not modified — already current. `.env.example` (last touched in commit `210136a`, predating this entire V2 effort) already documents every variable this phase's spec listed (`NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_FMP_API_KEY`, `AI_PROVIDER`, `OPENAI_API_KEY`, `OPENAI_CHAT_MODEL`, `FRED_API_KEY`, `ORCHESTRATION_INTERNAL_SECRET`, `NEXT_PUBLIC_DEV_PREVIEW`), each with a required/optional comment and no real secret values. This phase introduces no new environment variable.

---

## Migrations

**ALL_PENDING_MIGRATIONS** (verified via `supabase migration list --linked`, read-only):

| Migration | Applied to production? |
|---|---|
| `20260813000000_personal_relevance_profile.sql` | NO |
| `20260813010000_market_scanner_persistence.sql` | NO |
| `20260813020000_notifications_source_event_dedup.sql` | NO |
| `20260813030000_outcome_evaluation_persistence.sql` | NO |
| `20260814000000_global_market_scan_job_type.sql` (new, this phase) | NO |
| `20260814010000_outcome_evaluation_job_type.sql` (new, this phase) | NO |

Every migration through `20260810030000_background_intelligence_notifications.sql` is already applied. No migration was applied as part of this phase.

**FINAL_MIGRATION_ORDER:** Exactly the chronological order above (timestamp order = dependency order; none of these six files depend on one another out of order).

**MIGRATION_FIRST_REQUIRED:** YES, for a specific, narrow reason: `scheduleGlobalMarketScan()`/`scheduleOutcomeEvaluation()` insert a row with `job_type = 'GLOBAL_MARKET_SCAN'` / `'OUTCOME_EVALUATION'` — values that do not yet exist in the `orchestration_job_type` enum until `20260814000000`/`20260814010000` are applied. This is **not** a crash risk: both scheduling functions wrap the insert in try/catch and degrade to `{enqueued: false, reason: "repository-unavailable"}` — but the two new jobs simply will not run at all until those two migrations land. Every other new code path in this phase (discovery candidates, personal profile, discovery-rollout flag check, notification writes, outcome-evaluation persistence) was deliberately written to degrade safely against the *other* four pending migrations too (see next section) — but the enum values are a hard requirement for those two specific jobs to function.

**OLD_CODE_NEW_SCHEMA:** SAFE, unconditionally. Every new column/table/enum value is additive; code that predates this phase simply never queries them. No column was renamed or removed, no constraint was tightened, no default was changed on an existing column.

**NEW_CODE_OLD_SCHEMA:** SAFE for everything except the two new job types (see `MIGRATION_FIRST_REQUIRED` above), and even that failure mode is a graceful no-op, never a crash. Specifically verified this phase:
- `resolveDiscoveryCandidatesForProduction()` (reads `global_candidates`, pending migration `20260813010000`) — try/catch, degrades to `[]`.
- `loadPersonalRelevanceProfileForUser()` (reads `user_settings.risk_profile`/`.investment_horizon`, pending migration `20260813000000`) — hardened this phase to catch the query error and degrade to the default profile.
- `createServiceRoleWriteRadarNotification()`'s upsert (needs `notifications.source_event_id` + its unique index, pending migration `20260813020000`) — the whole `notifyRadarTransitions()` call is wrapped in the pipeline wrapper's own try/catch; a failure here never fails the pipeline run.
- `runOutcomeEvaluationEngine()`'s persistence stage (needs `outcome_evaluations`, pending migration `20260813030000`) — already had its own internal try/catch (pre-existing, Phase 10), degrades to `persisted: false` with an honest warning; the new orchestration executor treats that as `ok: true` (the measurement itself succeeded, only the write didn't).
- `isFeatureFlagEnabled()` (reads `feature_flags`, **already applied**) — no compatibility concern; a missing row (both new flags: not inserted by design) evaluates to `false`.

---

## Tests, lint, typecheck, build

**TESTS:** PASS — 2455 tests across 217 files (full suite, `pnpm test`), up from 2413 at the start of this phase. New/extended coverage this phase: `background-orchestration` (scheduling, executor dispatch, and runner-level tests for `GLOBAL_MARKET_SCAN` and `OUTCOME_EVALUATION`; discovery-candidate wiring, bounded fan-out, and risk-profile propagation through the real `user-pipeline.ts` → `runRadarEngine()` path), `market-scanner/enrichment-freshness` (8 tests), `personal-relevance/profile-service` (6 tests), `feature-flags` (17 tests across evaluator + service), `background-orchestration/outcome-evaluation-source` (8 tests), `radar-notifications/pairing` (6 tests) and `radar-notifications/service`'s new service-role writer (3 tests), `radar-notifications/detector`'s burst-protection fix (2 new regression tests), `thesis-lifecycle/builder`'s `previousState` behavior (6 new tests), `while-you-were-away-helpers`'s transition-label rendering (5 tests), and a `wavjor-watching-helpers` discovery-origin regression test.

**LINT:** PASS — zero errors, zero warnings in any file touched this phase. (Four pre-existing `no-unused-vars` warnings remain in files this phase never touched — `expandable-search.tsx`, `decision-guidance/builder.test.ts`, `personal-relevance/builder.test.ts`, `news-data.test.ts` — confirmed via `git status` to predate this session.)

**TYPECHECK:** PASS — `tsc --noEmit` clean.

**BUILD:** PASS — `pnpm build` completes successfully; all 30 routes compile and prerender/generate as expected, including `/api/internal/orchestration/run`.

---

## Local dev-preview verification

Performed with `NEXT_PUBLIC_DEV_PREVIEW=true` in `.env.local`, restored to `false` immediately afterward (`.env.local` is gitignored — never touched `git status`). A local `pnpm dev` instance (port 3002, since a pre-existing unrelated dev server already held port 3000) was started, exercised, and stopped without disturbing any other running process on the machine.

- `/dashboard` → `200`, renders "While You Were Away", "Wavjor Radar", and "Wavjor Is Watching" section headers; WYWA correctly shows the honest `starting` Trust & Activity state (no background history yet for the dev-preview fake user — no fabricated findings).
- `/watchlist`, `/portfolio`, `/alerts` → `200`, no regressions.
- Server log reviewed for the full session: zero errors/exceptions attributable to this phase's code. The only warnings present are pre-existing FMP `402 plan-restricted` fallbacks for BIST symbols (known, unrelated limitation — the deterministic-fallback path handling them correctly).
- Confirmed (via both static code search and the live server log) that loading any of these routes never invokes `runMarketScanner`/`scheduleGlobalMarketScan`/`runOutcomeEvaluation`/`scheduleOutcomeEvaluation`.

---

## End-to-end code path trace

Every arrow below is real, implemented code (no conceptual-only step):

```
PG_CRON (live)
  → trigger_orchestration_run() [SQL fn, live migration 20260810020000]
  → POST /api/internal/orchestration/run [route.ts]
  → runOrchestrationTrigger() [trigger.ts]
      → scheduleSharedCheapWatchFromTrackedUniverse() [unchanged]
      → scheduleGlobalMarketScan() [NEW] → gated by global_market_scanner flag
      → scheduleOutcomeEvaluation() [NEW] → always on, no flag
      → runDueOrchestration() [service.ts]
          → executeOrchestrationJob() [runner.ts] dispatches by job.jobType:

  GLOBAL_MARKET_SCAN → runGlobalMarketScan() [service.ts executor]
      → runMarketScanner() [market-scanner/service.ts]
          → universe.ts → cheap-pulse.ts → candidate-filter.ts
          → enrichment.ts (gated by enrichment-freshness.ts) → state-builder.ts
      → global_candidates [persisted, market-scanner/repository.ts]

  USER_EVALUATION → runUserPipeline() [persistence.ts wrapper]
      → [pre-run] radarRepository.listSituations(userId) → previousSituations snapshot
      → createUserPipelineExecutor() [user-pipeline.ts]
          → discoveryCandidates (read once/tick) + isDiscoveryEnabledForUser gate
          → loadPersonalProfile() [profile-service.ts, hardened]
          → runRadarEngine() [radar-engine/service.ts]
              → buildDiscoveryRadarInputForUser() [discovery-bridge/service.ts]
              → evaluateRadarEngine() [frozen engine]
              → applyThesisLifecycle() [thesis-lifecycle/builder.ts, +previousState]
              → applyPersonalRelevance() → applyDecisionGuidance()
          → radar_situations [persisted, radar-engine/repository.ts]
      → [post-run] radarRepository.listSituations(userId) → currentSituations
      → pairRadarTransitions(previous, current) [radar-notifications/pairing.ts]
      → notifyRadarTransitions() [radar-notifications/service.ts]
          → createServiceRoleWriteRadarNotification() → notifications [existing table]
      → getAllBackgroundIntelligenceItemsForUser() + materializeBackgroundIntelligenceNotifications()
          [unchanged, Phase 4/5]

  OUTCOME_EVALUATION → runOutcomeEvaluation() [service.ts executor]
      → resolveOutcomeEvaluationInputsForProduction() [outcome-evaluation-source.ts]
      → runOutcomeEvaluation() [outcome-evaluation/service.ts, engine]
          → evaluateOutcome() [pure]
      → outcome_evaluations [persisted, outcome-evaluation/repository.ts]

Dashboard read (zero orchestration triggered):
  page.tsx → getBackgroundIntelligenceAction()
      → buildWavjorIntelligenceContext() / getAllBackgroundIntelligenceItemsForUser()
      → radarToBackgroundItem() [presentation.ts, +previousThesisState]
      → WhileYouWereAway [+thesisTransitionLabel] / WavjorWatching / WavjorRadar
```

---

## Local commits created

**LOCAL_COMMITS_CREATED:** YES — 3 commits, all local, none pushed:

1. `fdb0670` — `feat: wire Global Market Scanner into production orchestration` (Phases 2-11: job type, cadence, enrichment freshness, discovery-candidate wiring, real risk profile, feature-flag evaluator + scanner/discovery gating)
2. `04ef2c0` — `feat: schedule daily Outcome Evaluation and wire Radar transition notifications` (Phases 12-13, including the first-run burst-protection fix)
3. `47fc039` — `feat: persist honest thesis transitions for While You Were Away` (Phases 14-15)

**PRODUCTION_MUTATIONS:** NO
**MIGRATIONS_APPLIED:** NO
**PUSH:** NO

---

## Deployment readiness

**SAFE_TO_APPLY_MIGRATIONS:** YES — all six pending migrations are purely additive (new enum values, new tables, new nullable/defaulted columns). None rewrites existing data, none tightens an existing constraint.

**SAFE_TO_PUSH:** YES — working tree is clean, full suite/lint/typecheck/build all pass.

**SAFE_TO_DEPLOY:** YES, for the code itself — every new code path degrades safely if deployed before its backing migration (see `NEW_CODE_OLD_SCHEMA` above). Deploying this code changes production behavior for existing users in exactly one way: Personal Relevance/Decision Guidance fields begin populating on Radar situations using safe BALANCED/MEDIUM_TERM defaults (this was already true before this phase — confirmed unchanged in the prior audit). Everything genuinely new in this phase (scanner, discovery fan-out, notifications, outcome evaluation) stays inert until its flag/migration is deliberately turned on.

**SAFE_TO_ENABLE_GLOBAL_SCANNER:** Only after all six migrations are applied AND the `global_market_scanner` feature-flag row is created. Recommend enabling with `rollout_percentage: 100` (it's a global, non-per-user decision) only after a controlled smoke test (see below) with `market_intelligence_v2_discovery` still targeting a small `target_user_ids` set.

---

## Recommended deployment order

1. Review and apply the six pending migrations, in the listed order, to the linked Supabase project (outside this session's scope — requires explicit human approval per the standing "never apply migrations" rule).
2. Deploy this code (push + platform deploy) — safe regardless of migration timing, but do it *after* step 1 so `GLOBAL_MARKET_SCAN`/`OUTCOME_EVALUATION` jobs work immediately rather than silently no-op.
3. Verify one real orchestration trigger tick in production logs — confirm `SHARED_CHEAP_WATCH`/`USER_EVALUATION` behavior is byte-for-byte unchanged (regression, not a new check).
4. Create the `market_intelligence_v2_discovery` flag row with `is_enabled: true`, `rollout_percentage: 0`, `target_user_ids: [<1-2 internal/test accounts>]` — this alone changes nothing observable yet (the scanner itself is still off).
5. Create the `global_market_scanner` flag row with `is_enabled: true`, `rollout_percentage: 100` (see `SAFE_TO_ENABLE_GLOBAL_SCANNER`). Within 20 minutes, confirm a `GLOBAL_MARKET_SCAN` job ran successfully (`orchestration_runs` row, `SUCCEEDED`, real `counts`) and `global_candidates` has fresh rows.
6. Confirm the controlled test accounts from step 4 see discovery-origin Radar situations on next Dashboard load; confirm accounts NOT in `target_user_ids` see no discovery-origin situations and their existing Radar is unaffected.
7. Broaden `market_intelligence_v2_discovery`'s `target_user_ids`/`rollout_percentage` gradually.
8. After 24+ hours, confirm one `OUTCOME_EVALUATION` run occurred and `outcome_evaluations` has rows for eligible situations.

---

## Controlled user smoke test plan

With `market_intelligence_v2_discovery` targeting exactly 1-2 known test accounts:

1. Confirm the test account's existing portfolio/watchlist Radar situations are unchanged (identical `radarSituationId`s, `lifecycle`, `direction` before/after this rollout — regression, not new behavior).
2. Pick a real symbol the test account does **not** hold or watch. Confirm the Global Scanner discovers it (check `global_candidates`) and, within one `USER_EVALUATION` cycle, the test account's Radar shows it as `BROADER_OPPORTUNITY` with a real thesis/cause/decision-guidance.
3. Confirm a non-targeted account sees none of this — no discovery-origin situations, no change to their existing Radar count.
4. If the test account holds a symbol the scanner also flags, confirm exactly one situation exists for it (`OWNED`/`DIRECTLY_AFFECTS_YOU`), never two.
5. Trigger (or wait for) a real thesis-state transition on the test account and confirm exactly one notification is written (`notifications` table, `source_event_id` populated) — re-run the same tick and confirm no duplicate.
6. Confirm the Dashboard's While You Were Away shows honest transition wording for that situation on next load, and that an unrelated situation with no real prior state shows the existing (non-transition) wording instead.

---

## Known limitations

- Docker is not installed locally, so this phase's verification was necessarily limited to `pnpm dev` against the real linked Supabase project's schema as it exists today (pre-migration) rather than a full local stack — consistent with the standing project limitation already recorded from earlier phases.
- `.env.example`/`.env.local` review was visual only; no secret values are reproduced anywhere in this report or in git history from this phase.
- The controlled-rollout smoke test plan above is a *plan*, not something executed against production — no production mutation occurred in this phase.
- Outcome Evaluation and Global Scanner discovery are not yet exposed anywhere in the UI as their own dedicated surfaces (Discovery Feed route, calibration report view) — this was explicitly out of scope for the Final Production Wiring Phase (V2.1, per the prior audit) and remains so.

---

## Recommended next action

Route the six pending migrations, this session's three commits, and the deployment order above to whoever holds authority to approve a production Supabase migration and a `git push` — both remain explicitly outside this session's autonomy per the standing hard-stop rules. No further autonomous code work is blocking; the wiring itself is complete.
