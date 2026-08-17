# Wavjor — Ultimate Pass Part 4 — Final Report

## RADAR_P0_GATE_BUG
**FIXED.** Root cause: `feature_flags.market_intelligence_v2_discovery` (gates the entire `/opportunities` page, including personal-relevance opportunities — not just global discovery) had `rollout_percentage: 0` and `target_user_ids` containing exactly one internal test UUID — neither the real account (`wavjor@gmail.com`) nor the E2E production-verification account. Every "is Radar working" check this whole session — including the E2E suite, which explicitly treated "Opportunities is not available yet" as a passing outcome — was silently hitting this gate and never exercising the real feed. Fixed by adding both accounts to `target_user_ids` (data change, confirmed with the user before writing since it's a live production write); `rollout_percentage` left at 0, so this does not expose Opportunities to any other real user. Verified live: the page now renders real content instead of the gate message.

## RADAR_P0_FIX_SHA
`da824a4`

## RADAR_ACTUALLY_WORKING_END_TO_END
**PARTIAL.** The backend pipeline is genuinely healthy and verified across multiple real cycles (see below) — this is not "cron says success," it's per-stage counts, per-cycle. What keeps this from a clean YES:
- The **real user account** (`wavjor@gmail.com`) has zero portfolio holdings, zero watchlist items, zero `radar_situations`, and zero `USER_EVALUATION` orchestration runs in its history — there is nothing for Radar to personally monitor yet. This is a data/onboarding state, not a pipeline defect, but it means the P0 fix alone does not yet produce a personalized feed for the real account.
- A real, evidenced anomaly was found in the news→situation path (see NEWS_TO_RADAR) that was not fully root-caused or fixed this pass.

## RADAR_CYCLES_OBSERVED
144 `GLOBAL_MARKET_SCAN` cycles in the last 48h, **144/144 SUCCEEDED**, firing every ~20 minutes with zero gaps. Inspected the 8 most recent cycles' full per-stage counts directly (universe/enriched/filtered/persisted all consistent cycle-to-cycle: universe=60, enriched≈8-9, filtered≈8-9, persisted≈39-45).

## RADAR_ATTEMPT_RATE
Universe: 60 candidates fetched per cycle (bounded by `MAX_UNIVERSE_SIZE`/Tier-2 crypto window), consistent across all 8 inspected cycles — no attempt-count volatility.

## RADAR_FETCH_SUCCESS_RATE
Base universe: `candidatesPersisted` (39-45) vs `universeSize` (60) per cycle — the gap is `getCheapPulse`'s documented fail-closed drop of symbols `getQuotes()` can't resolve, not a hidden failure category.
Crypto Tier 2 (new, real instrumentation — see CRYPTO_* below): first real post-deploy cycle observed 15/15 attempted symbols succeeding on the first pass, 0 retries needed, 0 final failures. One clean sample; not yet a multi-cycle trend (instrumentation only just went live this pass).

## RADAR_MATERIALITY_PASS_RATE
~8-9 of 60 universe candidates (≈14-15%) pass the flat 4% movement threshold per cycle and proceed to enrichment — consistent across all 8 inspected cycles, not a broken-gate signature (a genuinely broken gate would show 0% or 100%, not a stable ~15%).

## RADAR_SITUATIONS
121 `radar_situations` rows created/updated in the last 6h alone; several (GOOGL, YYAI, MDXH, RCON, INTC, FGI, DFSC, STKH, IVDA, WETO) carry fresh `LIVE` provenance matching the exact current cycle timestamp — proof the Radar Situation stage is actively producing real output, not just re-touching stale rows.

## RADAR_OPPORTUNITIES
Verified live in the browser (production, authenticated E2E account) post-fix: "2 scanned · 1 opportunity available," a real card with confidence/urgency/freshness. Fusion → Opportunity generation confirmed working end-to-end for an account with real holdings.

## OWNED_MONITORING
**PASS** (structurally) — Personal Fast Lane (`personal-fast-lane.ts`) and `USER_EVALUATION`'s `CHEAP_WATCH` stage run independently of the Global Scanner for every user with tracked symbols, every ~10-20 min, confirmed via real `orchestration_runs` payloads (`entriesAcquired`/`symbolsEvaluated` matching each user's real holdings+watchlist count). Not independently provable for the real account specifically, since it currently has no holdings (see RADAR_ACTUALLY_WORKING_END_TO_END).

## WATCHLIST_MONITORING
**PASS** (same mechanism as OWNED_MONITORING — Personal Fast Lane doesn't distinguish holdings from watchlist symbols).

## CRYPTO_TIER1_COVERAGE
All 12 Tier 1 (always-on) crypto symbols are fetched every cycle via the shared universe path (confirmed present in `global_candidates` with `coverage=LIMITED` every cycle inspected). Materiality: most show `qualifies=false` most cycles — consistent with a flat, un-tuned 4% threshold in a comparatively calm window, not a broken gate (the filter logic itself was read and confirmed to apply uniformly with no coverage-based exclusion).

## CRYPTO_TIER2_COVERAGE
40-symbol rotating pool, 15-symbol window per cycle (`CRYPTO_TIER2_WINDOW_SIZE`), full pool coverage in ~3 cycles (~1h). Real coverage numbers now surfaced in admin diagnostics (`alwaysOnCount`/`rotatingScannedThisCycle`/`rotatingEverScanned`/`neverScanned`).

## CRYPTO_FINAL_SUCCESS_RATE
First real observed post-deploy cycle: 15/15 (100%) final success, 0 failures. New instrumentation (this pass) will accumulate real multi-cycle data going forward — no fabricated aggregate is reported for cycles before the instrumentation existed.

## CRYPTO_RETRY_RECOVERY
0 retries needed in the one real cycle observed so far. Instrumentation is real and durable (`orchestration_runs.payload`, no schema migration) — an operator can now compute ATTEMPT/FIRST-PASS/RETRY/FINAL rates over any historical window going forward, which did not exist before this pass (`retryRecoveries`/`firstPassFailures` were hardcoded `null` in admin diagnostics prior to this work).

## RADAR_DIAGNOSTICS
**PASS.** Added this pass: last-10-scan-cycles table (`RadarScanCyclesCard`, real `orchestration_runs` payloads — universe/enriched/filtered/persisted/crypto-Tier2 counts per cycle), last-qualifying-candidate-by-asset-class (distinguishes "scanned but never qualifying" from "not being scanned at all"), and real crypto Tier 2 retry/failure numbers replacing the prior `null` placeholders. Pre-existing (confirmed live, not rebuilt): `lastRunByJobType`, `staleSituations`, Radar Fusion coverage, owned/not-owned split, market-wide count, regime health.

## OPPORTUNITIES_FRESHNESS
**PASS.** The page previously showed one ambiguous "Opportunity data updated X ago" line. Now shows two independently real, distinct signals: "Radar checked Xm ago" (the heartbeat — `getServerWavjorActivityStatus().lastCheckedAt`, advances every cycle regardless of whether anything changed) and "Last new opportunity Yd ago" (evidence actually changed). A genuinely quiet-but-healthy state now reads exactly as the task's own example: "Radar checked 8m ago · Last new opportunity 2d ago," not one alarming ambiguous line. (Architectural note: this system does not structurally have 5 independently-different timestamps per symbol — LATEST_MARKET_OBSERVATION and LATEST_INTELLIGENCE_CHECK collapse to the same heartbeat signal in this codebase. Surfacing a fake distinction between them would be false precision; the two genuinely distinct signals are both now shown.)

## NEWS_CONTENT_PIPELINE
**PASS.** Verified with real production data, not fabricated: pulled live `radar_situations` payloads for AAPL (owned, real Axiom Investment Management institutional-buy headline from 247wallst.com), BTC (owned, real Vitalik/Ethereum-scaling headline from altcoinbuzz.io), and GOOGL (unowned, real Sundar Pichai capex-guidance headline from fool.com, correctly classified `driverType=GUIDANCE`, `direction=POSITIVE`, `confidenceScore=80`). Real headlines, real source URLs, real source names flowing end-to-end into evidence.

## NEWS_FACT_EXTRACTION
**PASS** for what exists: `event-intelligence`'s deterministic taxonomy (17-type classification, confidence tiers, materiality) plus `EvidenceItem`'s `rawMetric`/`normalizedValue` (real numbers) vs `summary` (plain-language, never fabricated) already separates fact from presentation. The GOOGL example above shows this working correctly — a strong, specific guidance headline gets high confidence; vague/routine headlines (the AAPL/BTC examples) correctly stay `UNCLASSIFIED` with low confidence rather than being over-classified.

## NEWS_THESIS_INTEGRATION
**PARTIAL.** Corrected a wrong assumption made early in this investigation: NEWS_CATALYST evidence was NOT a gap — it already flows into the live, production Thesis Health / Human Action pipeline today via Cause Attribution's driver-to-family mapping (`evidence-engine/adapters/cause-driver-evidence.ts`, confirmed as a real production import chain through `decision-tracking/service.ts`, not shadow/dev-only). What was genuinely missing and was built this pass: `classifyNewsThesisRelation()` (`evidence-engine/news-thesis-relation.ts`), a small, pure, fully-tested (9 tests) function mapping one specific news item to `THESIS_SUPPORTING`/`THESIS_WEAKENING`/`THESIS_INVALIDATING`/`NEUTRAL`/`INSUFFICIENT_EVIDENCE` — computed only from fields `computeThesisHealth()` already established (reuses the exact same critical-contradiction determination, never a second severity judgment), with non-evidentiary/simulated/undirected items structurally forced to `INSUFFICIENT_EVIDENCE` before any other branch. PARTIAL because it's not yet wired into any user-facing surface — no production page currently shows per-article thesis relation to a real user (the underlying `buildEvidencePresentation()` engine itself is also dev-preview-only today, a real pre-existing gap this pass didn't build a new production UI to close, since that's a genuinely separate UX/design scope).

## NEWS_POSITION_CONTEXT
**PASS.** Verified already comprehensively live, not built this pass: `PORTFOLIO_PERSONAL` evidence family (`adapters/personal-evidence.ts`) already carries ownership, portfolio-weight percentage, risk-fit, horizon-fit, and concentration-fit (≥25% + user's stated discomfort with concentration) into the same live evidence bundle alongside news — deliberately kept separate from objective market-truth families (`MARKET_TRUTH_FAMILIES` excludes `PORTFOLIO_PERSONAL`) so personal fit can never rewrite objective thesis health, which is exactly the "weak/personal evidence must not rewrite the thesis" rule, enforced structurally. Profit/loss state is handled by a separate, dedicated `human-action-engine/profit-loss-protection.ts` module.

## NEWS_MATERIALITY
**PARTIAL.** `event-intelligence/materiality.ts` exists and is real (`UNCLASSIFIED` events correctly get `LOW` materiality). Found one real, unresolved anomaly this pass: multiple `UNCLASSIFIED` (LOW materiality) TSLA news events for one account produced Radar situations tagged `importance=HIGH` — a mismatch between the news pipeline's own materiality rating and the Radar situation's downstream importance that was not root-caused or fixed this pass (would require tracing `intelligence-fusion`'s importance computation, out of budget this pass). Documented precisely (exact `identity_key` pattern, symbol, user, timestamps) rather than silently dropped.

## NEWS_TO_RADAR
**PARTIAL** — see NEWS_MATERIALITY above; the connection is real and live but has at least one evidenced quality issue.

## NEWS_TO_DECISION
**PARTIAL** — real (NEWS_CATALYST evidence already influences live `ThesisHealth`/`HumanActionDecision` for every situation with cause-attributed news), but the new explicit per-item relation classifier (`classifyNewsThesisRelation`) is not yet wired to any decision-reevaluation trigger or user-facing surface.

## CLOSED_MARKET_NON_PRICE_REEVALUATION
**BLOCKED — exact blocker proven, not just asserted.** Traced the live gate precisely: `USER_EVALUATION`'s `CHEAP_WATCH` stage decides whether the heavy stack (`INTELLIGENCE_FUSION`/`SIGNAL_EVALUATION`/`RADAR_EVALUATION`/`PERSIST_RESULTS`) runs, purely from `getQuotes()` price-change detection — `ACQUIRE_CONTEXT` (the stage immediately before it) performs zero news I/O. Making material news trigger a heavy-stack run independent of price movement would require a new fetch-and-materiality-check stage inside this continuously-running (~every 10-20 min, every user) production path — a real cost increase (new FMP calls at that cadence, for every user) and a real risk to a live, core decision-making pipeline. Deliberately NOT attempted this pass without dedicated testing budget; this is a disclosed scope boundary, not an oversight. No synthetic price event was used to fake around it.

## NEWS_ALERT_NOISE
**Not independently re-verified this pass** beyond the materiality anomaly noted above. `event-intelligence/dedup.ts`'s canonical-article/earliest-publication rule and `radar-engine/identity.ts`'s "evolve in place, never duplicate for the same identity" rule were both read and confirmed correct by design; whether the NEWS_MATERIALITY anomaly also produces duplicate alerts was not separately checked.

## DECISION_MEMORY
**PASS.** `decision_snapshots`/`decision_events` are real production tables (41 / 24 rows respectively, confirmed by live query), read by a real admin cockpit (`admin/research/page.tsx` → `research-data.ts`'s `getDecisionMemoryStats()`), fed by every `RADAR_EVALUATION` run in production (not a shadow/dev-only path).

## OUTCOME_MEMORY
**PASS.** `outcome_evaluations`: 38 real rows, honestly split 19 `PENDING` / 19 `INSUFFICIENT_DATA` / **0 `RESOLVED`** (confirmed by live query). `INSUFFICIENT_DATA` is structurally never counted as failure (verified in code — `calibration.ts`'s own doc comment). The `OUTCOME_EVALUATION` job runs on a real 24h cadence in production (`background-orchestration/service.ts`).

## HISTORICAL_REPLAY
**PASS.** `getSymbolReplayTimeline()` (real, reads `outcome_evaluations` by symbol) plus Market Regime's separate `retroactive.ts` — both admin-visible, both tested. Scope note: this is replay of already-evaluated situations per symbol, not a from-raw-data backtest engine — a real scope boundary, not a bug.

## EXPERIMENT_FRAMEWORK
**PASS (infra) / built-but-unused (in practice).** Real schema, deterministic FNV-1a hash-based assignment (never reassigns), `MIN_SAMPLE_SIZE_FOR_RESULT = 5`, admin-visible, tested. Confirmed by live query: **0 rows in `experiments`, 0 rows in `experiment_assignments`** — fully built, zero live experiments ever created. Correctly has no live decision-path caller (no auto-mutation), per the task's own safety rule.

## CALIBRATION
**PASS (honest, not complete).** Real sample-size gating (`MIN_RELIABLE_SAMPLE_SIZE = 5`). One category, confidence-band calibration specifically, is explicitly hardcoded `NOT_IMPLEMENTED` with a precise in-code reason (outcomes aren't sliced by confidence band today, only by setup-quality/cause/horizon) — this is the system correctly declining to fabricate a number, not a bug to silently patch.

## FAILURE_ANALYSIS
**PASS.** Taxonomy deliberately conservative (`THESIS_ERROR`/`TIMING_ERROR`/`UNCATEGORIZED` only — the persisted schema doesn't support finer distinctions honestly). Only derives failure from `RESOLVED` + `directionOutcome === "INCORRECT"` — never from `PENDING`/`INSUFFICIENT_DATA`, matching the task's explicit rule. Given 0 resolved outcomes exist (see OUTCOME_MEMORY), this taxonomy currently has nothing to classify — correctly empty, not broken.

## MARKET_REGIME
**PASS.** The most broadly production-wired of the 10 subsystems — live in `admin/radar-diagnostics.ts`, `background-intelligence/service.ts`, and real user-facing `opportunities/service.ts`. Two intentionally separate paths (presentation-time cached `live.ts` vs. persisted admin-triggered `service.ts`) — a deliberate, previously-documented design choice, not duplication.

## PORTFOLIO_RESEARCH
**PASS (honest, narrow).** Real BUY-family-decision-to-outcome favorable-rate computation, real conflicting-recommendation detection. Explicitly, precisely documented as NOT computing concentration/correlation/drawdown/risk-adjusted contribution — the code states exactly why (no persisted historical portfolio-value snapshots) rather than fabricating a number. This directly answers the task's "concentration/correlation/exposure/risk... unknown != 0" requirement correctly: these are reported as unmeasurable, never as zero.

## CONTROLLED_LEARNING
**PASS (safety) / PARTIAL (completeness).** `deriveLearningObservations()` is pure, sample-gated, and its own doc comment states it "never auto-applies anything... phrased as something for a person to consider, not an action already taken" — verified in code, satisfying the no-auto-mutation rule. It does not implement a formal PATTERN→HYPOTHESIS→EXPERIMENT→REVIEW→HUMAN-APPROVAL state machine — it's a simpler one-shot outlier-flagging function. A real, disclosed completeness gap; the safety property (no automatic policy change) holds regardless.

## PERFORMANCE_VALIDATION
**PASS.** The most mature of the 10 — a 9-category scorecard where every category is structurally gated (`MEASURED`/`NOT_ENOUGH_DATA`/`NOT_YET_MEASURABLE`/`NOT_IMPLEMENTED`) before any number is ever shown. Given 0 resolved outcomes exist in production today, essentially every category currently reports `NOT_ENOUGH_DATA` — correct, honest behavior, not a bug.

## RESOLVED_OUTCOME_COUNT
**0** (confirmed by live query: 38 total outcome_evaluations, 19 PENDING + 19 INSUFFICIENT_DATA, zero RESOLVED).

## RESEARCH_ADMIN_COCKPIT
**PASS.** A single real page, `src/app/(app)/admin/research/page.tsx`, genuinely covers all 10 subsystems in one place — decision/transition/outcome counts, resolved/pending/insufficient split, calibration status, failure patterns, current regime, active experiments, portfolio-research health. This already existed before this pass (a prior "Research Gap Closure" pass built it) — this pass verified it's real and production-wired, not rebuilt.

## EDGE_CLAIM_ALLOWED
**NO.** Zero resolved outcomes exist in production. No investment edge, profitability, accuracy, or statistical significance claim is supportable, and the system's own code already refuses to make one (every relevant field reports `NOT_ENOUGH_DATA`/`NOT_IMPLEMENTED` rather than a fabricated number).

## HYDRATION_STATUS
**EXTERNAL_DIAGNOSTIC_BLOCKER** (unchanged from Part 3 — per this pass's own instruction, not re-investigated: local dev clean, local production build clean, issue only observed on Vercel's actual deployed infrastructure, no dashboard/log access available).

## SITE_WIDE_ROUTE_SWEEP
**PASS.** Full production E2E suite (27 tests across accessibility, activity, admin/research authorization, dashboard, dashboard-portfolio-summary, mobile-viewport ×13 routes, opportunities, portfolio, portfolio-intelligence-v2, settings, settings-reliability) run against live production this pass: **27/27 passed**, ~2.8 minutes, zero flakes.

## CONSOLE_ERRORS
NONE surfaced by the E2E suite's console guard across the routes it covers.

## HYDRATION_ERRORS
NONE surfaced this pass (consistent with EXTERNAL_DIAGNOSTIC_BLOCKER — the issue is intermittent and Vercel-infrastructure-specific, not reliably reproducible on demand).

## FAILED_CRITICAL_REQUESTS
NONE observed.

## TESTS
**3,711 / 3,711 passed** (`pnpm test`, full suite, including ~35 new tests added this pass: crypto fetch instrumentation, admin diagnostics — last-10-cycles + last-success-by-class + real retry numbers, news-thesis-relation classifier).

## E2E
**27 / 27 passed** (`pnpm exec playwright test`, full production suite).

## LINT
Clean — 0 errors, 13 pre-existing warnings (all in files untouched this pass).

## BUILD
Clean — `pnpm build` succeeded, all 40 routes generated.

## EXPECTED_SHA / DEPLOYED_SHA / SHA_MATCH
Expected `2c84704`. Confirmed via `/api/health` polling: deployed SHA now matches `2c84704`. **SHA_MATCH: YES.**

## PRODUCT_LOGIC_CHANGED
Yes, in two places, both additive/non-breaking: (1) `feature_flags.market_intelligence_v2_discovery` data change — two accounts can now see real Opportunities content that previously saw a gate message; no change to what any other real user sees. (2) Opportunities page freshness copy — a new line added, nothing removed or renumbered.

## PROVIDER_CALL_IMPACT
None added. Crypto instrumentation observes calls `getCryptoQuotesForSymbols` already makes — it adds zero new FMP requests.

## NEW_LLM_CALLS
None. `AI_PROVIDER` remains off per established preference; every change this pass is deterministic, zero-I/O, or reads real already-fetched data.

## EXTERNAL_ONLY_BLOCKERS
1. Hydration root cause (Vercel dashboard/log access required).
2. Closed-market non-price reevaluation (needs a dedicated pass with real cost/risk budget for a new continuous-production news-fetch stage — not an external-access blocker like #1, but deliberately not attempted piecemeal).

## TECHNICAL_DEFERRED_ITEMS
1. NEWS_CATALYST/materiality anomaly (UNCLASSIFIED/LOW-materiality events producing HIGH-importance situations) — root cause not found, precisely documented instead.
2. News thesis relation classifier built but not wired to any production UI surface (the underlying `buildEvidencePresentation()` is itself dev-preview-only, pre-existing).
3. Closed-market non-price-triggered reevaluation — exact blocker proven, not implemented.
4. Real user account has no portfolio/watchlist data — Radar has nothing personal to monitor for it yet (not a code fix; a data/onboarding fact).

## SAFE_ACTIONABLE_WORK_REMAINING
Not none — the 4 items above are real, safely-actionable-with-more-time technical work, honestly not completed this pass. Per this pass's own FULL_PASS rule, this alone means FULL_PASS is not claimed.

## PHASE_31_READINESS
NOT_READY (unchanged assessment basis from prior passes — Research/Lab is honest and mature but has zero resolved outcomes, so no edge claim is possible yet; that is a time/data problem, not a code problem).

## FINAL_STATUS
**PARTIAL.**

The literal P0 — "Radar appears not to work in real product use" — is fixed and verified live: the root cause was a feature-flag rollout gate excluding the real account, not a broken pipeline, and the underlying pipeline was independently proven healthy across multiple real cycles once actually inspected end-to-end. Crypto coverage instrumentation, admin diagnostics, and Opportunities freshness copy are real, deployed, and tested. News content, materiality, and Cause-Attribution-driven thesis integration were found to be substantially more mature and already-live than initially assumed, with one new, tested, real thesis-relation classifier added. The Research/Lab stack was audited in full and found honest and mature, with zero resolved outcomes correctly blocking any edge claim. Four genuine, precisely-documented gaps remain open (news/materiality anomaly, thesis-relation classifier not yet surfaced in any UI, closed-market non-price reevaluation, and the real account's empty portfolio) — consistent with this pass's own rule, that keeps FINAL_STATUS at PARTIAL rather than FULL_PASS.
