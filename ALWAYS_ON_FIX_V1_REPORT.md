# Always-On Fix V1 — Final Report

## What was built

1. **Periodic USER_EVALUATION heartbeat** (`background-orchestration`) — a
   third trigger path (`triggerReason: "PERIODIC"`) alongside the existing
   `CHANGE_DRIVEN` fanout and `BOOTSTRAP` paths, reusing the exact same job
   type, queue, claim/lease, retry, and stage-plan machinery. Wired into
   `trigger.ts` as a fourth `schedule*` call on the existing 5-minute
   pg_cron tick — no new cron, no new endpoint.
2. **Bounded, cursor-paginated eligibility** (`eligible-users.ts`) — every
   `onboarding_complete = true` user, paged (default 200/tick), never an
   unbounded scan.
3. **Recency skip** (`heartbeat.ts`'s `listRecentlySucceededUserIds`) — a
   user with ANY successful `USER_EVALUATION` (periodic, change-driven, or
   bootstrap) within the last 5 minutes is skipped this tick, so a
   change-triggered evaluation never gets immediately duplicated by a
   periodic one.
4. **A real check, never a fabricated heartbeat** — a periodic job runs
   `ACQUIRE_CONTEXT` + `CHEAP_WATCH` genuinely; the heavy Fusion→Signal→
   Radar pipeline only runs if cheap watch finds an actual meaningful
   change (`triggerReason: "PERIODIC"` does NOT bypass the gate the way
   `BOOTSTRAP` does — verified by two dedicated `runner.test.ts` cases).
   Either way the job completes `SUCCEEDED`, which is exactly what should
   advance the heartbeat.
5. **The heartbeat itself needs no new table** — `orchestration_jobs`
   already durably records this: a `SUCCEEDED` row's `updated_at` is its
   permanent completion timestamp (`completeJob()` never touches it again
   after success). `getLastSuccessfulUserEvaluationAt()` reads exactly
   that, scoped to one user, session-gated in `always-on-status/service.ts`
   so a client can never request another user's status.
6. **`WavjorActivityStatus`** (`always-on-status/activity-status.ts`) —
   deterministic ACTIVE/DELAYED/STALE/UNAVAILABLE bands relative to the
   configured cadence (2x/4x multipliers, not hardcoded absolute minutes).
   Never reports "LIVE."
7. **Multi-market session model** (`always-on-status/market-session.ts`) —
   US equities (real session-aware) and crypto (always open) as two
   independent venues, replacing the single collapsed boolean everywhere
   it was misused. `buildMarketStatusCopy()` tailors the Dashboard subtitle
   to the user's own tracked asset classes (crypto-only → crypto-led copy;
   mixed/unknown → both venues named; nothing tracked yet → omitted).
8. **One global Dashboard indicator** (`WavjorActivityIndicator`) replacing
   four duplicated freshness labels:
   - `PortfolioCommand`'s "Last checked" — **removed** (redundant with the
     new global indicator).
   - `DailyBrief`'s "Updated" — **removed** (same reason).
   - `WhileYouWereAway`'s footer — **relabeled** to "Last meaningful
     change" (kept, because it genuinely already measured that, not
     "last checked" — the same field, corrected wording).
   - `WavjorWatching`'s "Last background check" — **removed**.
9. **Crypto asset-page bug fixed** — `asset-header.tsx` no longer shows the
   US-equity-hours "Markets closed" badge on crypto pages; it now says
   "Trades 24/7," always.
10. **Dev preview extended** with all four activity states and both
    market-status copy variants, using a fixed fixture clock (zero DB/
    provider calls) — one known cosmetic caveat noted below.

---

ALWAYS_ON_FIX_V1_COMPLETE: YES

PERIODIC_USER_EVALUATION: YES

CHOSEN_USER_EVALUATION_CADENCE: 10 minutes (`PERIODIC_USER_EVALUATION_BUCKET_MINUTES`)

WHY_THIS_CADENCE: Inside the product's stated 5-10 minute target range. Chosen over 5 minutes because: (a) the prior Always-On audit found only a handful of active production users, so 10 minutes is already a large improvement over the observed up-to-9-hour change-only gaps; (b) `ACQUIRE_CONTEXT` reuses `getQuotes()`'s shared cache, itself backed by a ~10-minute-scale Next Data Cache revalidate window, so polling every 5 minutes would mostly re-read the same cached quotes rather than buying real freshness; (c) the fast path for anything genuinely urgent remains `SHARED_CHEAP_WATCH`'s ~15-minute change-triggered fanout — periodic is the safety-net heartbeat, not the primary detection mechanism.

EVENT_TRIGGERED_EVALUATION_PRESERVED: YES — `CHANGE_DRIVEN` fanout and `BOOTSTRAP` paths are completely untouched; `runner.test.ts`'s existing fanout/bootstrap tests still pass unmodified.

PERIODIC_EVENT_DEDUP: PASS — own 10-minute idempotency bucket (`buildPeriodicUserEvaluationJobId`), a distinct literal shape from both the bootstrap key and the change-driven fanout key (verified: zero collision risk, tested explicitly); the recency-skip additionally prevents a periodic tick from duplicating real work a change-driven job just did seconds earlier.

ELIGIBILITY_RULE: `profiles.onboarding_complete = true` — the same flag `middleware.ts` already treats as "a real, fully set up account." No invented billing/plan rule. Personal Investment Profile V2 completeness is explicitly NOT required (background monitoring works for every onboarded user regardless of profile completeness — Phase 26).

BOUNDED_BATCHING: PASS — `PERIODIC_EVALUATION_BATCH_LIMIT = 200`, keyset-paginated on `id` (never offset/limit), one user's symbol-resolution/enqueue failure never blocks the rest of the batch (tested).

HEARTBEAT_IMPLEMENTED: YES

HEARTBEAT_STORAGE_SOURCE: Reused `orchestration_jobs` (Phase 6 preference A) — no new table. `getLastSuccessfulUserEvaluationAt()` reads the latest `status = 'SUCCEEDED'` row's `updated_at` for `job_type = 'USER_EVALUATION'`, scoped to one user.

HEARTBEAT_ADVANCES_ON_NO_CHANGE_SUCCESS: YES — proven by `runner.test.ts`: a periodic tick with no prior snapshot (BASELINE, heavy stages skipped) still completes `SUCCEEDED`.

HEARTBEAT_ADVANCES_ON_FAILURE: NO — `completeJob` only sets `updated_at` on the specific status transition requested; a `FAILED`/retried-`PENDING` job never reaches `status = 'SUCCEEDED'`, so it's invisible to the heartbeat query by construction.

LAST_MEANINGFUL_CHANGE_SEPARATE: YES — `While You Were Away`'s relabeled field is untouched data-wise (still `BackgroundMonitoringStatus.lastCheckedAt`, i.e. freshest new-evidence timestamp); the new global indicator reads an entirely different source (the orchestration heartbeat). The two can and will diverge, by design.

GLOBAL_ACTIVITY_STATUS: PASS

HEALTH_STATES: ACTIVE (≤2x cadence) / DELAYED (2x–4x) / STALE (>4x) / UNAVAILABLE (no heartbeat ever recorded, or unparseable) — bands relative to the configured cadence, not hardcoded absolute minutes (tested explicitly with two different cadences producing different states for the same age).

DASHBOARD_GLOBAL_FRESHNESS: PASS

DUPLICATE_FRESHNESS_LABELS: REMOVED — 2 removed outright (`PortfolioCommand`, `DailyBrief`), 1 removed and replaced by the new global indicator (`WavjorWatching`), 1 relabeled to its true meaning (`WhileYouWereAway`).

RADAR_OBSERVED_TIME_PRESERVED: YES — `RadarIntelligenceDrawer`'s "Observed Xm ago" and cause "· Xm ago" were not touched at all (already correctly scoped per the prior audit).

WHILE_AWAY_CHANGE_TIME_PRESERVED: YES — same underlying field, corrected label only.

MARKET_SESSION_ASSET_AWARE: YES

CRYPTO_MARKET_CLOSED_BUG: FIXED

GENERIC_MARKETS_CLOSED: REMOVED — Dashboard subtitle and the asset-detail badge both now read from `resolveMultiMarketSessionStatus()`/`buildMarketStatusCopy()`; neither can emit a bare "Markets closed" anymore.

US_EQUITIES_SESSION: PASS

CRYPTO_SESSION: PASS

USER_VISIT_REQUIRED: NO — the heartbeat only ever advances via the background worker (`executeOrchestrationJob` → `completeJob`); the Dashboard's `getServerWavjorActivityStatus()` is a pure read, confirmed unchanged from the prior audit's finding that page load never triggers evaluation.

USER_EVALUATION_EXTERNAL_CALLS: `ACQUIRE_CONTEXT` calls `getQuotes()` (the existing shared, cached market-data path) — the only stage that can reach a provider. Cheap watch, gating, scheduling, and the heartbeat read are all DB-only/pure. Zero LLM/Research calls anywhere in this feature (unchanged, structural guarantee of the whole `background-orchestration` module).

ESTIMATED_EVALUATIONS_PER_USER_PER_DAY: Up to 144/day/user (24h × 6 ticks/hour at 10-minute cadence) in the worst case where nothing is ever recently-evaluated by another path; realistically lower once change-driven fanout and the recency-skip are accounted for.

COST_RISK: LOW — `getQuotes()` is a shared, cached path (in-memory + Next Data Cache), so multiple users' periodic ticks requesting overlapping symbols within the same cache window cost at most one real provider call, not one per user. At current production scale (a handful of onboarded users) the absolute added call volume is small; the architecture is bounded (batch limit, recency skip, idempotency) so it stays safe as user count grows, though the batch limit and cadence should be revisited well before user count approaches `PERIODIC_EVALUATION_BATCH_LIMIT`.

MIGRATION_REQUIRED: NO

MIGRATIONS: none — the heartbeat reuses existing `orchestration_jobs` columns/data verbatim.

SCHEMA_ADDITIVE: N/A (no schema change)

CRON_CHANGE_REQUIRED: NO

CRON_MIGRATION: none — periodic scheduling rides the existing `*/5 * * * *` `orchestration-trigger` pg_cron job; only application code decides per-tick whether periodic work is due (10-minute idempotency bucket).

PRODUCTION_MIGRATION_APPLIED: NO

PRODUCTION_CRON_CHANGED: NO

ROLLOUT_CHANGED: NO — zero feature-flag writes, zero `target_user_ids` changes.

NEW_LLM_CALLS: 0

NEW_DASHBOARD_PROVIDER_CALLS: 0 — `getServerWavjorActivityStatus()`/`getServerMarketStatusForUser()` are DB-only reads (orchestration heartbeat, portfolio/watchlist asset types) plus a pure local-clock session computation; no market-data/AI call was added to the Dashboard's own render path.

TESTS: 2709 / 2709 PASS (up from 2636 before this task — 73 new tests: periodic job identity/dedup, eligibility pagination, heartbeat read/recency-check degradation semantics, scheduler wiring/failure-isolation, runner-level proof that PERIODIC is a real gated check not a bootstrap bypass, activity-status health bands, multi-market session resolution and copy composition, and session-scoped Dashboard service reads).

LINT: PASS (0 errors, 12 pre-existing unrelated warnings, unchanged)

TYPECHECK: PASS

BUILD: PASS

MOBILE: NOT_OBSERVED — Chrome browser extension would not connect this session (attempted once more, consistent with every prior attempt across this entire multi-task session). Verified instead via curl-extracted SSR content from the dev-preview route confirming all four activity states and both market-status copy variants render with correct text/color-class differentiation; the new indicator is a single inline flex row using the same size/spacing conventions already live-verified elsewhere in this app, and the market-status subtitle is plain wrapped text with no fixed-width elements — a source-level judgment, not a fresh mobile screenshot.

LOCAL_COMMITS: 4 — `325420f` (feat: periodic user evaluation heartbeat), `b0ec62b` (feat: always-on activity status and multi-market session domain), `2328455` (fix: correct dashboard freshness semantics), `faa44d6` (fix: make market session presentation asset-aware)

PUSH: NO

SAFE_TO_DEPLOY: YES

REMAINING_GAPS:
- Mobile layout not visually confirmed this session (Chrome extension unavailable) — recommend a live check before/at deploy time.
- The dev-preview fixture's activity-status demo shows correct state colors/labels for all four bands, but the relative-time TEXT ("Checked Xm ago") reads "Just now" for all of them in local testing, because `formatRelativeTime` (a shared, unmodified utility used everywhere in this app) always computes against real wall-clock `Date.now()` at render time, not an injectable fixture clock — the STATE classification itself is correctly pinned to the fixture clock and visually distinct (different dot colors, different labels: "Wavjor active"/"Update delayed"/"Update significantly delayed"/"Last check unavailable"), only the minutes-ago phrasing is clock-coincidental in this specific dev environment. Cosmetic only; not a production concern (real `lastCheckedAt` and real render time are never artificially pinned together in production).
- `PERIODIC_EVALUATION_BATCH_LIMIT` (200) and per-user symbol resolution (N+1 queries, bounded by the batch limit) should be revisited once onboarded-user count approaches real scale — documented as an operational tuning knob, not a correctness issue at current scale.

NEXT_ACTION: Safe migration + push + production always-on verification

NEXT_PHASE_AFTER_DEPLOY: Evidence Engine V2.1 — Multi-Evidence Architecture

AFTER_THAT: Evidence Engine V2.2 — Agreement / Contradiction / Thesis Health

THEN: Decision Guidance V2 — Human Action Engine

THEN: Wavjor Action-First UX V1
