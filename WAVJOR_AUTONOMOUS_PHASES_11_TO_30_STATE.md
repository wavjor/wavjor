# Wavjor Autonomous Phases 11–30 — Checkpoint State

_Started: 2026-08-15_. Baseline: Phases 1–10 complete and deployed (see `WAVJOR_AUTONOMOUS_CORE_PHASES_1_TO_10_REPORT.md`). Repo clean at `8c08aae`, `LOCAL_HEAD == ORIGIN_HEAD`.

## CURRENT_PHASE
Starting Phase 11 (Smart Alerts V3).

## STATUS SUMMARY

| Phase | Status | SHA(s) |
|---|---|---|
| 11 — Smart Alerts V3 | Not started | — |
| 12 — i18n | Not started | — |
| 13 — Mobile/Accessibility/Trust | Not started | — |
| 14 — Settings/Account | Not started | — |
| 15 — Admin/Diagnostics | Not started | — |
| 16 — Observability | Not started | — |
| 17 — Security | Not started | — |
| 18 — Analytics/Release | Not started | — |
| 19 — Legal Infrastructure | Not started | — |
| 20 — Billing Readiness | Not started | — |
| 21 — Decision Memory | Not started | — |
| 22 — Outcome Memory | Not started | — |
| 23 — Historical Replay | Not started | — |
| 24 — Experiment Framework | Not started | — |
| 25 — Calibration Lab | Not started | — |
| 26 — Failure Analysis Lab | Not started | — |
| 27 — Market Regime Lab | Not started | — |
| 28 — Portfolio Research Lab | Not started | — |
| 29 — Controlled Learning | Not started | — |
| 30 — Performance Validation | Not started | — |

## P0 HOTFIX (interrupted Phase 11, now resolved — resuming)

### P0_OPPORTUNITIES_CRASH
**ROOT_CAUSE:** Not independently reproduced. Exhaustive server-side investigation (real production `radar_situations`/`decision_snapshots`/`user_settings` data run through the actual `getOpportunitiesFeedForUser` → `buildRadarIntelligencePresentation` pipeline, every scope×sort combination, a full realistic `DecisionUserProfile`, JSON-serialization checks) found zero throws anywhere in the data/presentation pipeline or in the client component source (`opportunity-card.tsx`, `opportunities-feed.tsx`, `opportunity-filters.tsx`, `opportunity-scope-tabs.tsx`, `radar-intelligence-drawer.tsx` — all manually reviewed for unsafe property access). Live browser reproduction was unavailable (Claude-in-Chrome extension disconnected) and no production login credentials exist. **Real, concrete gap found and fixed regardless**: `/opportunities` was the only core `(app)` route with no scoped `error.tsx` (unlike `news`/`settings`/`admin`, which already have this exact pattern) — so ANY exception on that route, however rare, fell through to Next.js's fully generic built-in error page instead of a graceful recoverable state.
**FIX:** Added `src/app/(app)/opportunities/error.tsx` mirroring the existing sibling-route pattern exactly (logs via `console.error` with `error.digest`, "Try again" recovery button). Does not suppress or mask anything — purely changes what the user sees while root cause is tracked, consistent with how every other route in this codebase already handles this.
**TEST:** N/A (framework-level boundary; not independently unit-testable without a real thrown error to catch).
**PRODUCTION_VERIFY:** Deployed (`75ab824`). Could not visually confirm in a live browser (no credentials/extension). If the crash recurs, it will now render the scoped fallback instead of the generic page, and `error.digest`/console output will make the next investigation much faster.
**STATUS: PARTIAL** — symptom contained, underlying trigger (if one still exists beyond what's fixed below) not independently confirmed.

**2026-08-15 re-investigation (user confirmed live crash persists, error.tsx now correctly catching it — "Opportunities couldn't load" — but underlying failure not fixed):** Ran a second, deeper production-data-driven reproduction against the real `getOpportunitiesFeedForUser` pipeline for the controlled user (`4f5b9b43-6bd1-4b7f-89ad-a2d0be944c15`, service-role reads, real `radar_situations`/`decision_snapshots`): 220 real active situations, full scope×sort matrix (16 combos) plus every individual filter option plus 3 realistic multi-filter combinations plus full cursor pagination to exhaustion within each (62 total query executions) — zero throws. Additionally deep-scanned every returned `OpportunityItem`/`featured` object tree for anything that would break passing a value from a Server Component to a Client Component (functions, Symbols, non-plain-object class instances) — zero found. Manually re-read `opportunity-card.tsx`, `opportunities-feed.tsx`, `opportunity-filters.tsx`, `radar-intelligence-drawer.tsx`, `url-params.ts` line by line for unguarded property access, bad Select values, and unsafe date/array handling — nothing found; every risky access is already `?.`/`??`/`&&`-guarded, and URL param parsing fails closed to defaults rather than throwing.
**BLOCKED — cannot proceed further without one of:** (a) live browser access (Claude-in-Chrome extension not connected in this environment), (b) Vercel deployment/function logs (no CLI installed, no API token in env), or (c) the actual browser console error / network response the user is seeing. Every reproduction path available to this environment (server-side pipeline execution against real prod data, RSC-serialization-safety scan, manual component review) has come back clean. Continuing to guess at this point without new signal would violate the "do NOT guess" instruction. Surfaced to user directly, requesting one of the above.

**2026-08-15 — RESOLVED with the browser console error.** User supplied the exact error: `TypeError: Cannot read properties of undefined (reading 'length')` + React error #418. This was the missing signal — server-side data-pipeline execution (what every prior reproduction attempt tested) never actually renders the React component tree, so a `.length` throw INSIDE a component's JSX (which also executes during SSR, before hydration — explaining #418 as a downstream hydration-mismatch symptom of the same aborted render, not a separate bug) was invisible to every prior test.
**ROOT_CAUSE: CONFIRMED.** `decision_snapshots.payload` is read back via an unchecked `payload as DecisionSnapshot` cast in `decision-tracking/repository.ts` (3 call sites: `getLatestSnapshot`, `listLatestSnapshots`, `listSnapshotsForUser`). Verified directly against production: **6 of 27 real rows** (including the controlled test user's own MSFT snapshot, `version: 1`) predate "Production Decision Consistency Fix," which added `reason`/`watchNext`/`supportingReasons`/`cautionReasons`/`criticalOverrideApplied`/`decisionBasis`/`hasDeployableCapital` to the schema — those keys are simply absent from the old rows' JSON. `buildHumanActionPresentationFromSnapshot()` copies `snapshot.watchNext` verbatim into `HumanActionPresentation.watchNext` (typed as required `string[]`, actually `undefined` for these rows); `opportunity-card.tsx`/`radar-intelligence-drawer.tsx` read `.watchNext.length`/`.supportingReasons.length`/`.cautionReasons.length` unguarded (correctly, per the type contract) — the exact crash.
**FIX (at the correct boundary — the repository read, not scattered `?.` at every render site):** new `decision-tracking/snapshot-normalize.ts`'s `normalizeDecisionSnapshotPayload()`, applied at all 3 `repository.ts` read sites. Defaults every legacy-missing array field to `[]` (never fabricates fake reasons/watch-next text), `reason` to `""`, `criticalOverrideApplied` to `false`, `decisionBasis` to `"MIXED"` (the one value that doesn't claim a basis this row never recorded), `hasDeployableCapital` to `null`. Every already-current-schema row passes through completely unchanged. Since Dashboard/Radar/Drawer all read the SAME repository, they were also silently exposed to this for the same stale snapshots — the fix protects all of them uniformly, preserving "current Human Action remains canonical" (no new divergence introduced).
**TEST:** `snapshot-normalize.test.ts` (4 tests) using a production-equivalent legacy payload (the exact key-set the real bad row has) — proves normalization, proves untouched-when-already-current, and proves the built `HumanActionPresentation`'s `.length`-accessed fields never throw (the literal regression this guards).
**PRODUCTION_VERIFY:** Ran the real `createSupabaseDecisionTrackingRepository` against live production (temporary, cleaned-up verification script, not committed) — all 27 real snapshots for the controlled user (including the MSFT `version: 1` row) now build a `HumanActionPresentation` with zero `.length` throws; a full cross-user sweep of all 27 `decision_snapshots` rows (5 confirmed legacy) confirms the same. React #418 could not be visually re-checked in a live browser (still no extension/log access), but since it's a hydration-mismatch class error and the underlying render-aborting exception is now provably gone from real data, it should not recur — reasoned, not visually confirmed.
**STATUS: PASS.**

### 2026-08-15 — "11h ago" staleness audit (Opportunities data freshness)

User reported the Opportunities page showing "Opportunity data updated 11h ago" and asked whether the visible ONDS/AAPL/TSLA CONSIDER_SELLING + "Nothing has changed meaningfully" presentation was proof the P0 semantic fix was still broken. Traced the full chain (Global Scanner → Cheap Watch → Radar/Decision persistence → Opportunities query → page render) with direct production reads (read-only, no mutation).

**FINDING: not a bug.** `orchestration_jobs`/`orchestration_runs` confirm `GLOBAL_MARKET_SCAN` and `USER_EVALUATION` for the controlled user both SUCCEEDED as recently as ~4-14 minutes before the check, on their normal ~10-minute cadence — the pipeline is running continuously. `cheap_watch_snapshots` confirms Cheap Watch itself is being freshly recomputed every tick with real fetched quotes (e.g. a live BTC price 6.6 minutes old). But every tick since `2026-08-14T20:50:00.986Z` (~10.7h before the check) classified as `cheap-watch:overall=NO_CHANGE`, so `INTELLIGENCE_FUSION`/`SIGNAL_EVALUATION`/`RADAR_EVALUATION`/`PERSIST_RESULTS` were all correctly `SKIPPED` (`skip:change-class-NO_CHANGE`) — `isHeavyWorkWarranted()` only fires on `MEANINGFUL_CHANGE`/`URGENT_CHANGE` (≥2% delta), by design (`cheap-watch.ts`). Real data supports this: BTC (24/7) moved essentially nothing (~63,054 → ~63,030 over the period), and 20:50 UTC is shortly after NYSE close (20:00 UTC) — the whole window is a genuinely quiet, largely market-closed overnight period, not a stuck pipeline. No `revalidate`/cache directive exists anywhere in the Opportunities data path (confirmed via grep) — the page reads the DB directly every request, so the "11h ago" figure is not a caching artifact either; it's the honest true age of the last real change.

Re-verified the P0 semantic fix against this same frozen data: ONDS/AAPL/TSLA all still show `actionChangedAt !== observedAt`, so `recentTransition` still correctly resolves to `null` under the fix — no stale "Changed from X" badge, confirming the regression remains fixed.

**Real, actionable gap found:** nothing distinguished "10 minutes old, normal" from "10.7 hours old, unusually stale" in the UI — both rendered as plain muted-gray relative-time text, which could read as implicitly fresh. Fixed: `OpportunitiesScanStatus` gained `isStale: boolean`, computed in `buildScanStatus()` against `CHEAP_WATCH_MAX_QUOTE_AGE_HOURS` (4h — reusing this codebase's own existing "a quote this old cannot honestly gate anything" threshold rather than inventing a new one). `/opportunities` now shows a "Stale — no new activity detected recently" badge when crossed.

WHY_OPPORTUNITIES_11H_STALE: Cheap Watch correctly found no meaningful price movement (< threshold) across every watched symbol for ~65 consecutive 10-minute ticks during a largely market-closed overnight window — by design, this gates the heavy Radar/Decision pipeline off, so no new data was written; the pipeline itself never stopped running.
SCANNER_STILL_RUNNING: YES
NEW_RADAR_DATA_EXISTS: NO
NEW_DECISION_SNAPSHOTS_EXIST: NO
OPPORTUNITY_PERSISTENCE_STALE: YES (as a correct reflection of "nothing changed," not a persistence failure)
QUERY_RETURNING_OLD_ROWS: NO (query correctly returns the latest rows; those rows are genuinely old)
CACHE/REVALIDATION_ISSUE: NO

**FIX:** `isStale` field + UI badge (above). Tests: +3 in `service.test.ts` (fresh/stale/no-data cases, using the real ~11h production scenario as one of them). Gates: typecheck/lint(0 new)/test(3443/3443)/build all passed.

### P0_ACTION_REASON_REGRESSION
**ROOT_CAUSE:** CONFIRMED. `recent-transitions.ts`'s `recentTransitionsBySymbol` lookback is 7 DAYS. `radar-intelligence-presentation.ts`'s existing "not superseded" guard only checked that `recentTransition.toAction` still equals the current action — never WHEN the transition happened. A position that transitions once and then holds steady (very common — hysteresis/stability naturally produces "Nothing has changed meaningfully since the last check" on every subsequent quiet tick) kept showing "Changed from Hold" for up to a week after the real transition, alongside a reason that explicitly says nothing changed. Verified directly against live production data: ONDS/TSLA/AAPL all show `actionChangedAt !== observedAt` (action changed 45min–2.5hr ago, not at the current tick) combined with the exact "Nothing has changed meaningfully..." fallback reason — precisely the reported bug.
**FIX:** For the canonical `DecisionSnapshot`-sourced path (`humanActionSource === "SNAPSHOT"` — the path every real owned-position card takes), `recentTransition` is now additionally gated on `latestSnapshot.actionChangedAt === latestSnapshot.observedAt` (the action must have changed AT this evaluation, not an earlier one). The rarer `FALLBACK_COMPUTED` path (no snapshot available to check) is untouched — preserves exact pre-existing behavior there.
**TEST:** 2 new regression tests in `radar-intelligence-presentation.test.ts` — one reproduces the exact live bug (stale-but-unsuperseded transition + stability no-op reason → `recentTransition` must be `null`), one confirms the fallback-computed path's behavior is unchanged. Also fixed a pre-existing test whose fixture never set `actionChangedAt` (silently relying on an unrelated base-fixture default) — now explicitly sets it to represent a genuine "just changed" snapshot.
**PRODUCTION_VERIFY:** Re-queried live `decision_snapshots` post-deploy: ONDS/TSLA/AAPL all still show `actionChangedAt !== observedAt` with the stability reason — under the deployed fix, `recentTransition` now resolves to `null` for all three, eliminating the exact reported contradiction. Cannot visually confirm in a browser (no credentials), but the data-level verification is direct and conclusive.
**STATUS: PASS**

**HOTFIX_COMMITS:** 75ab824
**HOTFIX_DEPLOYED_SHA:** 75ab824 (LOCAL_HEAD == ORIGIN_HEAD confirmed)

**SAFE_TO_RESUME_PHASE_11_TO_30: YES** — resuming Phase 11 now from where it was interrupted (thesis-warning alert wiring already implemented and gate-tested locally, not yet committed — will finish and commit as part of Phase 11's own deploy).

## PHASE 11 — Smart Alerts V3 (about to commit/push)

Report: `SMART_ALERTS_V3_REPORT.md`. Summary:
- Audit found the taxonomy/dedup/flood-control machinery already mature under "V2."
- Real gap 1 closed: `THESIS_DETERIORATION_NO_ACTION_CHANGE`/`isThesisWarningWorthy()` existed but were never wired to a builder or the service pipeline — closed (also found+fixed a real bug in my own new wiring: the service's zero-transitions early-return short-circuited before the thesis-warning check).
- Real gap 2 closed: `user_settings.alert_preferences` written by Settings but never read by Smart Alerts — new `preferences.ts` (downgrade-only, opt-out, same JSON column, no migration), wired into production.
- 11.7 periodic summary foundation built (pure composer, no delivery wiring).
- Tests: +37. Gates: typecheck/lint(0 new errors)/test(3390/3390)/build all passed.

## STATUS SUMMARY (phases 11-30)

| Phase | Status | SHA(s) |
|---|---|---|
| P0 hotfix | **DEPLOYED** | 75ab824 |
| 11 — Smart Alerts V3 | **DEPLOYED** | be647cc |
| 12 — i18n | **PASS** (migration applied + verified 2026-08-15, user-approved) | 922369a |
| 13 — Mobile/Accessibility/Trust | **PASS** | 87db3fd |
| 14 — Settings/Account/User Data | **PASS** (account deletion DEFERRED) | d70d497 |
| 15 — Internal Admin/Diagnostics | **PASS** | 5261745 |
| 16 — Observability/Reliability | **PASS** | 9105d61 |
| 17 — Security | **PASS** (CSP DEFERRED) | 644f2dd |
| 18 — Analytics/Release Control | **PASS** | a1c063d |
| 19 — Legal/Compliance Infrastructure | **PASS** (content DEFERRED) | 9423d1a |
| 20 — Billing/Business Model Readiness | **DEFERRED** (audit-only) | 481094b |
| 21 — Decision Memory V1 | **PASS** | d0de9d3 |
| 22 — Outcome Memory V1 | **PASS** | d0de9d3 |
| 23 — Historical Replay Engine | **PASS** | d0de9d3 |
| 24 — Research Experiment Framework | **DEFERRED** (audit-only) | d0de9d3 |
| 25 — Calibration Lab | **PASS** | d0de9d3 |
| 26 — Failure Analysis Lab | **PASS** | d0de9d3 |
| 27 — Market Regime Lab | **DEFERRED** (audit-only) | d0de9d3 |
| 28 — Portfolio Research Lab | **PASS** | d0de9d3 |
| 29 — Controlled Learning | **PASS** | d0de9d3 |
| 30 — Performance Validation Engine | **PASS** | d0de9d3 |

## PHASES 21–30 — Research Lab (about to commit/push, single combined delivery)

Reports: `DECISION_MEMORY_V1_REPORT.md`, `OUTCOME_MEMORY_V1_REPORT.md`,
`HISTORICAL_REPLAY_ENGINE_V1_REPORT.md`, `RESEARCH_EXPERIMENT_FRAMEWORK_V1_REPORT.md`,
`CALIBRATION_LAB_V1_REPORT.md`, `FAILURE_ANALYSIS_LAB_V1_REPORT.md`,
`MARKET_REGIME_LAB_V1_REPORT.md`, `PORTFOLIO_RESEARCH_LAB_V1_REPORT.md`,
`CONTROLLED_LEARNING_V1_REPORT.md`, `PERFORMANCE_VALIDATION_ENGINE_V1_REPORT.md`.

Key discovery: Market Intelligence V2 already built a deep, production-real
Decision Memory (`decision_snapshots`/`decision_events`, 27/17 rows at audit
time) and Outcome Memory + Calibration engine (`outcome_evaluations`,
`getCalibrationReport()`, 38 rows at audit time) — `outcome-evaluation/
persistence.ts`'s own doc comment claiming its migration was "deliberately
NOT applied" is STALE; direct production verification confirmed it WAS
applied and real data is accumulating. All of it had ZERO visibility
anywhere in the app. Rather than building 6-8 separate/duplicate backend
engines, built ONE consolidated `/admin/research` "Research Lab" hub +
`features/admin/research-data.ts` (one fact-table read layer, several
report/query functions — Decision Memory stats, Outcome Memory stats,
Historical Replay per-symbol timeline, Failure Analysis (worst wrong-
direction calls ranked by magnitude), Portfolio Research (buy-signal ->
outcome join), Controlled Learning (plain-language, sample-size-gated
observations from calibration data — never auto-applied, matching
calibration.ts's own explicit constraint), and a Performance Validation
scorecard composing all of the above + Phase 15's pipeline health). Phase
25 (Calibration Lab) is entirely "wire the existing `getCalibrationReport()`
to a screen" — zero new calibration logic.

Two phases genuinely DEFERRED (audited, no code changes): 24 (Experiment
Framework — needs a product decision about what variant dimension to
experiment on; existing calibration/feature-flag machinery is reusable once
one is defined) and 27 (Market Regime Lab — no persisted historical regime
data exists; would need either a new migration, pending the same approval
as Phase 12's, or non-trivial retroactive index-close fetching; building a
weak proxy instead would be manufactured busywork, not real infrastructure).

Tests: +21 (`research-data.test.ts`). Gates: typecheck/lint(0 new)/
test(3436/3436)/build all passed for the combined delivery.

## PHASE 20 — Billing/Business Model Readiness (about to commit/push)

Report: `BILLING_BUSINESS_MODEL_READINESS_V1_REPORT.md`. Summary:
- Audited existing billing UI (simulated upgrade, honest "demo"/"no provider connected" labeling, no fake persistence) — already correctly scoped, no gap to close.
- Real Stripe integration DEFERRED: `PAYMENT_PROVIDER_REQUIRED` + `PRICING_DECISION_REQUIRED`, both explicit stop conditions. No code changes this phase (audit-only, nothing speculative built).

## PHASE 19 — Legal/Compliance Infrastructure (about to commit/push)

Report: `LEGAL_COMPLIANCE_INFRASTRUCTURE_V1_REPORT.md`. Summary:
- Zero legal pages existed; footer's Privacy/Terms text was dead (non-link) spans.
- Built real `/privacy` and `/terms` pages (honest "being finalized" placeholders, not fabricated legal text) and wired the footer links. Actual policy content, cookie-consent banner, and signup consent checkbox all DEFERRED — genuine legal-review decisions, not engineering ones.
- Gates: typecheck/lint(0 new)/test(3423/3423)/build all passed.

## PHASE 18 — Analytics/Release Control (about to commit/push)

Report: `ANALYTICS_RELEASE_CONTROL_V1_REPORT.md`. Summary:
- Analytics already covered (Vercel Analytics + TrafficAnalyticsCard, Phase 15).
- Real gap closed: the feature-flag engine already existed and gated a real rollout, but there was no way to create/view/edit a flag row except direct SQL — `keys.ts`'s own doc comment confirms a missing flag silently evaluates to disabled. Built `getFeatureFlags()`/`upsertFeatureFlag()` (two-step create-or-update, preserves `created_by` on edit) + `/admin/feature-flags` UI.
- Tests: +4. Gates: typecheck/lint(0 new errors)/test(3423/3423)/build all passed.

## PHASE 17 — Security (about to commit/push)

Report: `SECURITY_V1_REPORT.md`. Summary:
- Real gap closed: all 5 FMP/market-data proxy routes were completely unauthenticated, letting anyone on the internet exhaust the app's shared daily FMP quota directly (middleware only gates page prefixes, not `/api`). Gated all 5 with a new `requireProxySession()`; dropped two now-unsafe `public` CDN cache headers in the same change.
- Real gap closed: no security response headers at all — added the safe, essentially-never-break subset (X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy).
- Audited clean: no `dangerouslySetInnerHTML`, no hardcoded secrets, `.env.local` correctly gitignored, Supabase Auth's own rate limiting covers login/signup.
- CSP DEFERRED — needs live browser verification not available in this environment (same blocker as the Opportunities crash investigation).
- Tests: +3. Gates: typecheck/lint(0 new)/test(3419/3419)/build all passed.

## PHASE 16 — Observability/Reliability (about to commit/push)

Report: `OBSERVABILITY_RELIABILITY_V1_REPORT.md`. Summary:
- Sentry/APM deferred (`PAID_PROVIDER_REQUIRED`); console logging already consistently structured, no shared logger needed.
- Real gap 1 closed: no root-level `global-error.tsx` (Next's outermost catch-all) — added, self-contained/inline-styled since it can't depend on anything from the root layout.
- Real gap 2 closed: no `/api/health` endpoint for uptime monitoring — added, unauthenticated, single cheap DB check, never leaks error detail publicly.
- Tests: +3. Gates: typecheck/lint(0 new)/test(3416/3416)/build all passed.

## PHASE 15 — Internal Admin/Diagnostics (about to commit/push)

Report: `INTERNAL_ADMIN_DIAGNOSTICS_V1_REPORT.md`. Summary:
- Audit found zero visibility into the pg_cron background orchestration pipeline itself (only user/traffic/FMP/AI health existed) — a cron job silently stopping would be invisible without a direct DB query.
- Built `getOrchestrationDiagnostics()` (last run time, 24h succeeded/failed/skipped, job backlog, recent failures) + `PipelineDiagnosticsCard`, wired into the existing `/admin` overview page. Flags "Stale" past 30 minutes since last run.
- Tests: +3. Gates: typecheck/lint(0 new)/test(3413/3413)/build all passed.

## PHASE 14 — Settings/Account/User Data (about to commit/push)

Report: `SETTINGS_ACCOUNT_USER_DATA_V1_REPORT.md`. Summary:
- Wired Phase 12's locale preference into a real Settings UI control (Profile page, next to Time zone) — still blocked on the same pending migration approval to actually persist.
- Audit found zero existing account-management functionality (no export, no deletion) — built real data export (`buildUserDataExport()` + `exportUserData()` action + `DataExportCard` UI, "Download my data").
- Account deletion DEFERRED — requires a retention/grace-period policy decision (or a second pending migration), not an engineering call.
- Tests: +3. Gates: typecheck/lint(0 new)/test(3410/3410)/build all passed.

## PHASE 13 — Mobile/Accessibility/Trust (about to commit/push)

Report: `MOBILE_ACCESSIBILITY_TRUST_V1_REPORT.md`. Summary:
- Audit: mobile nav, focus trapping, reduced-motion, jsx-a11y lint, AI advice disclaimers, non-disabled pinch-zoom all already mature — no gap.
- Real gap 1 closed: no skip-to-main-content link on either the app or marketing shell (WCAG 2.4.1) — added to both.
- Real gap 2 closed: `MarketQuote.isSimulated` (confirmed actually triggering in production, e.g. FMP `402 plan-restricted` on `XU100.IS`/`^NDX` during this session's own build) was surfaced by zero UI components — a silent-fabrication gap against this codebase's own stated discipline. Added a small "sim" indicator to the two components rendering raw quotes directly (`watchlist-table.tsx`, `dashboard-watchlist-card.tsx`); `market-shifts.tsx` deliberately left out of scope (shared translation function, larger change).
- Gates: typecheck/lint(0 new)/test(3407/3407)/build all passed.

## PHASE 12 — Internationalization (about to commit/push)

Report: `INTERNATIONALIZATION_V1_REPORT.md`. Summary:
- `next-intl` wired, cookie-based locale resolution (no `[locale]` URL segment — navigation architecture unchanged), English canonical + Turkish translation across 5 namespaces (common/humanAction/glossary/riskAlignment/thesisState).
- `src/i18n/format.ts`: new locale-aware formatters, additive alongside the existing `en-US`-pinned ones in `lib/utils.ts` (not replaced — much larger/riskier retrofit than this phase's scope).
- `updateLocalePreference()` server action built (Phase 12.7) — persists `user_settings.locale` + sets the resolution cookie in one step. Not yet wired to any UI control (Phase 14's job, 14.6).
- **APPLIED 2026-08-15:** `supabase db push` for `20260815010000_locale_preference.sql` was initially blocked by the Claude Code permission classifier (live production DB write) and DEFERRED pending explicit user approval. User reviewed a full decision report and approved. Applied and production-verified: both existing rows backfilled to `'en'`, check constraint rejects out-of-range values, `updateLocalePreference()`'s write path confirmed (wrote `'tr'`, wrote back `'en'`, zero unrelated-field diff), RLS unaffected (anon client still denied), controlled test user's locale unchanged from before the test (`'en'`).
- Tests: +17 (`locales.test.ts`, `format.test.ts`). Gates: typecheck/lint(0 new)/test(3407/3407)/build all passed.

## NEXT_TASK
1. Commit + push Phase 12, verify `LOCAL_HEAD == ORIGIN_HEAD`.
2. Begin Phase 13 — Mobile Functionality + Accessibility + Trust.

### 2026-08-15 — Opportunities staleness (22h) + stale-decision-presentation audit

User escalated: page now reads "Opportunity data updated 22 hr ago" / "Stale — no new
activity detected recently" (the badge from the prior 11h audit, now correctly firing),
while the featured ONDS card still showed `CONSIDER_SELLING` / "Based on: Market evidence"
/ *"Nothing has changed meaningfully since the last check, so this stays the same for
now."* as if that were the decision's actual cause. Two questions: (1) why hasn't
Opportunities produced fresh activity in ~22h, and (2) why is a stale protective action
presented like a freshly-validated one.

**PART A — FRESHNESS ROOT CAUSE: re-confirmed EXPECTED_QUIET_MARKET, gap simply grew.**
Direct production reads (read-only, service-role, controlled user
`4f5b9b43-6bd1-4b7f-89ad-a2d0be944c15`): `USER_EVALUATION`/`GLOBAL_MARKET_SCAN` jobs are
SUCCEEDING every ~10-20 minutes (latest `2026-08-15T19:20:00Z`), `cheap_watch_snapshots`
is being freshly recomputed every tick with real quotes for all 4 target symbols. But the
MAX `lastObservedAt` across all 220 of this user's persisted `radar_situations` rows is
still `2026-08-14T20:50:00.986Z` — 22.66h old at check time, matching the page's "22 hr
ago" exactly. `decision_snapshots` for ONDS/AAPL/TSLA/SPCX are frozen at the same instant.
Verdict unchanged from the prior audit, just further along the same quiet stretch:
`SCANNER_STILL_RUNNING: YES`, `NEW_RADAR_DATA_EXISTS: NO`, `QUERY_RETURNING_OLD_ROWS: NO`,
`CACHE/REVALIDATION_ISSUE: NO`, `OPPORTUNITY_PERSISTENCE_STALE: YES (honest reflection of
real quiet, not a persistence failure)`. Not re-fixing anything here — the existing
`isStale` badge (previous commit) is already doing its job correctly.

**PART B/C — REAL BUG FOUND AND FIXED: stability-hold text was overwriting the primary
reason.** `human-action-engine/builder.ts`'s `reasonsForFinalAction()` replaced the
ENTIRE reason set with a hardcoded "Nothing has changed meaningfully..." string whenever
`stability.ts`'s hysteresis held the action steady — discarding the substantive reason
the (held) action actually exists for, and conflating PRIMARY_DECISION_REASON with
STABILITY_STATUS exactly as the task named it. Confirmed live in the exact persisted
rows above: ONDS/TSLA/AAPL all show this placeholder as `decision_snapshots.payload.reason`
with `primaryReasonCode: "PROFIT_PROTECTION"` sitting right next to it unused — the real
cause was known and persisted, just never rendered. SPCX (HOLD, never stability-held in
this window) was unaffected — its `reason` was already substantive
("The thesis remains intact and nothing here currently requires a change.").

**FIX (86257e9, pushed to `main`):**
- `reasonsForFinalAction()` now returns `[]` on a stability hold instead of the placeholder
  — `primaryReasonText()`/`classifyDecisionBasis()` already define a deterministic,
  non-fabricated per-action fallback for "no real reasons available" (same discipline used
  elsewhere in this file), so the very next real evaluation self-heals with zero new
  invented copy.
- "Did the action just change" is now its own field end-to-end: `HumanActionDecision.
  stabilityHeld` (pre-existing) → `HumanActionPresentation.stabilityHeld`/
  `stabilityStatusLabel` → persisted `DecisionSnapshot.stabilityHeld` (legacy rows
  normalize to `false`) → surfaced separately from `reason` on Opportunities cards.
- A legacy snapshot with `reason: ""` (pre-"Production Decision Consistency Fix" schema,
  `snapshot-normalize.ts`'s existing sentinel) now renders "Reason unavailable from this
  older evaluation" instead of a blank/contradictory line.
- New `human-action-engine/action-freshness.ts`: deterministic FRESH/AGING/STALE/
  VERY_STALE tiers per decision, derived from already-tuned constants only (per-asset-
  class/session cadence from `cadence.ts`, the existing 4h `CHEAP_WATCH_MAX_QUOTE_AGE_HOURS`
  "too old to gate" bar, the existing 72h `EVIDENCE_STALE_AFTER_HOURS` bar) — crypto vs.
  equity thresholds genuinely differ, never one global rule. Wired into
  `RadarIntelligencePresentation.lastEvaluatedAt`/`actionFreshness`; `opportunity-card.tsx`
  shows "Last confirmed Xh ago — Wavjor hasn't seen enough fresh activity to revalidate
  this yet" only when STALE/VERY_STALE, never implying a stale action was just
  reconfirmed. UI-only addition, no redesign.
- Tests: +15, including an end-to-end regression using the real ~22h ONDS numbers above.
  Gates: typecheck/lint(0 new)/test(3458/3458)/build all passed.

**PRODUCTION_VERIFY (post-deploy, read-only):** Confirmed `stabilityHeld` is absent
(`undefined`) on the currently-persisted ONDS/AAPL/TSLA rows — proof these are pre-fix
rows, not proof the fix is wrong. Because `isHeavyWorkWarranted()` is still correctly
gating off Decision Tracking during this same quiet stretch (Part A), these SPECIFIC
already-persisted rows will keep rendering their old "Nothing has changed..." text
until Wavjor's own next genuine market-driven heavy evaluation naturally re-runs and
rebuilds them — automatic, event-driven, no manual step. Deliberately did NOT backfill/
rewrite existing production rows to force an immediate visual change: that would be a
production data mutation outside this task's scope (code fix + read-only verification
only, no policy change, no new provider/LLM calls). Every NEW evaluation from this
deploy forward (including the very next real one for these 4 symbols) is provably
correct per the regression tests above, which replay the exact real persisted values.

| SYMBOL | ACTION | STABILITY (persisted, pre-fix) | FRESHNESS (age vs. now) | LAST_EVALUATED | LATEST_RADAR (lastObservedAt) |
|---|---|---|---|---|---|
| ONDS | CONSIDER_SELLING | held, reason not yet self-healed (no new evaluation since deploy) | STALE (~22.6h) | 2026-08-14T20:50:00.986Z | 2026-08-14T16:35:00.785Z (FRESH band, different anchor) |
| AAPL | CONSIDER_SELLING | held, reason not yet self-healed | STALE (~23.6h) | 2026-08-14T19:55:00.856Z | 2026-08-11T17:35:00.814Z (STALE) |
| TSLA | CONSIDER_SELLING | held, reason not yet self-healed | STALE (~22.6h) | 2026-08-14T20:50:00.986Z | 2026-08-14T20:35:00.945Z (FRESH) |
| SPCX | HOLD | not held — reason already substantive, unaffected by this bug | STALE (~22.6h) | 2026-08-14T20:50:00.986Z | 2026-08-14T20:50:00.986Z (FRESH) |

**STATUS: PASS** (code fix deployed and verified; existing stale rows self-heal on next
real evaluation by design, not backfilled).
