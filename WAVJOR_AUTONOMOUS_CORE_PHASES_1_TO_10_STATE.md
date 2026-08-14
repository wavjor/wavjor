# Wavjor Autonomous Core Phases 1–10 — Checkpoint State

_Last updated: 2026-08-14T20:50Z_

## CURRENT_PHASE
RUN COMPLETE. All 7 assigned phases (1,2,5-10) deployed and verified; 8 cross-phase integration scenarios built and passing; final report written: `WAVJOR_AUTONOMOUS_CORE_PHASES_1_TO_10_REPORT.md`. STOPPED after Phase 10 per the run's own instructions — no Design System, no page redesign, no later roadmap phases started.

## STATUS SUMMARY

| Phase | Status | SHA(s) |
|---|---|---|
| 1 — Risk-fit cleanup | **DEPLOYED + LIVE-VERIFIED** | 891fc14 |
| 2 — Opportunities V2 | **DEPLOYED** | c8186d4 |
| 5 — Full Portfolio Protection | **DEPLOYED** | 77c74e8 |
| 6 — Activity + Decision History | **DEPLOYED** | 26c9b72, 6e5fb88 |
| 7 — Position Sizing V1 | **DEPLOYED** | c87ea86 |
| 8 — Portfolio Intelligence | **DEPLOYED** | 7f11d3f |
| 9 — Personalization V3 | **DEPLOYED** | 3bcdc25 |
| 10 — Holdings/Watchlist/Search | **DEPLOYED** | cb5857c |
| Cross-phase scenarios | **DONE** (10 tests, all passing) | (pending push — see below) |

## PHASE 1 — Risk-fit cleanup

DEPLOYED and **LIVE-VERIFIED** with two production reads:
- Pre-deploy baseline (20:05 UTC): all 4 controlled symbols (AAPL/ONDS/TSLA/SPCX) carried the blanket `"Your risk fit for this asset isn't fully known yet."` caution despite a complete AGGRESSIVE profile — confirmed the bug was real and live.
- Post-deploy read (20:45 UTC): ONDS/SPCX/TSLA now show `cautionReasons: []` and `decisionBasis: "MARKET_THESIS"` populated — the fix is live and working. AAPL still shows the pre-fix state because it simply hasn't been re-evaluated since before the deploy (`updated_at` unchanged at 19:55) — not a bug, just ordinary cadence lag; Phase 5's new protection-freshness mechanism (72h bound) will not even consider this stale yet. Will self-correct on AAPL's next natural tick.

`RISK_FIT_LIVE: PASS` (3/4 directly observed; 4th pending a natural tick, no action needed).

Gates: typecheck/lint(0 errors)/test(3257→later grew)/build all passed before push. `LOCAL_HEAD == ORIGIN_HEAD` confirmed at push time.

## PHASE 2 — Opportunities V2 (commit c8186d4)

Report: `OPPORTUNITIES_V2_FUNCTIONAL_CORRECTNESS_REPORT.md`. Summary:
- Root-caused the Market Wide zero-results bug: structural (Discovery Bridge can only ever feed `BROADER_OPPORTUNITY`, never `MARKET_WIDE`, by design) + a data-quality issue (the only records that do classify `MARKET_WIDE` in production are non-evidentiary duplicate BTCUSD events, filtered out by the existing correct evidentiary gate). **PRODUCT_DECISION_REQUIRED** — 3 real options documented, none chosen (redesign is explicitly out of scope this run).
- Fixed the actively misleading part: empty-state copy no longer tells users to "clear filters" when Market Wide's sparsity is structural.
- Audited sort/filter/counts/contract/N+1/wait-wall — all already correct, no other bugs found.
- Open gap: 41/207 (≈20%) of controlled-user active situations lack `personalRelevance` entirely (separate event-ingestion pipeline, likely bypasses `applyPersonalRelevance`) — documented, not fixed (out of blast radius).
- Tests: +4. Gates: all passed. Pushed and `LOCAL_HEAD == ORIGIN_HEAD` confirmed.

## PHASE 5 — Full Portfolio Protection (about to commit/push)

Report: `FULL_PORTFOLIO_PROTECTION_V1_REPORT.md`. Summary:
- Root cause: the heavy stack (which actually recomputes `DecisionSnapshot`) is gated purely on price movement (`cheap-watch.ts`'s `isHeavyWorkWarranted`); even the existing `PERIODIC` heartbeat only proves a price *check* happened, never a protective *re-decision*.
- Implemented as an ADDITIVE second trigger to the existing gate (never a parallel engine): new `protection-freshness.ts` (pure; reuses the engines' own existing `EVIDENCE_STALE_AT_HOURS`=72h as the bound, not invented), wired through `stage-plan.ts`'s new `protectionStale` param and a new optional `checkProtectionFreshness` executor in `runner.ts`, production-wired in `persistence.ts` via one bounded `decision_snapshots` read (deliberately avoids a redundant `getQuotes()` call).
- Production holding inventory: all 6 controlled-user owned symbols currently `FRESH_PROTECTED` (AAPL lagging its siblings by ~40min but well within the 72h bound) — mechanism is real and tested but hasn't fired naturally yet (needs a quiet account/period to observe in production).
- Tests: +17 (protection-freshness pure fn, stage-plan gating, runner integration incl. "never wastes a read when already warranted" and "missing executor = zero behavior change").
- Gates: typecheck/lint(0 new errors)/test(3278/3278)/build all passed.

## PHASE 6 — Activity + Decision History (about to commit/push)

Report: `ACTIVITY_DECISION_HISTORY_V1_REPORT.md`. Summary:
- New `src/features/activity/` — canonical `ActivityEvent` contract + taxonomy composed from TWO existing immutable sources: `decision_events` (ACTION_CHANGED, material-only by construction) and `radar_history` (THESIS_STRENGTHENED/WEAKENED/RECOVERED, SETUP_CONFIRMED/RESOLVED, IMPORTANT_EVIDENCE_CHANGE — the low-severity "action unchanged" cases decision_events structurally can't capture).
- `getRecentActivityForUser` (bulk, decision_events only, no N+1) + `getSymbolActivityDetail` (adds radar_history for one symbol, bounded) + `withCurrentActionNow` (threads canonical DecisionSnapshot action, never re-derived from history).
- Confirmed While You Were Away already reads the same canonical decision_events source — no competing model created, no rewire needed.
- Two thin server actions wiring real session-derived RLS-scoped reads.
- Tests: +27. Gates: typecheck/lint(0 new errors)/test(3295/3295)/build all passed.
- Open gap: PORTFOLIO_RISK_CHANGE/RISK_FIT_CHANGE/POSITION_PROTECTION_EVENT categories have no persisted event source yet — documented, not fabricated.

## PHASE 7 — Position Sizing V1 (about to commit/push)

Report: `POSITION_SIZING_V1_REPORT.md`. Summary:
- New `src/features/position-sizing/` — pure `computeSizingGuidance()` producing qualitative bands only (DO_NOT_INCREASE/SMALL/MODERATE/MEANINGFUL for buy/add; SMALL/MODERATE/MEANINGFUL_REDUCTION for reduce), never a dollar/share figure.
- Capital-state-aware (KNOWN/ZERO/UNKNOWN/PARTIAL/STALE, mirroring `deployable-capital`'s own contract), concentration-guarded FIRST (reuses `radar-engine/relevance.ts`'s existing `HIGH_EXPOSURE_POSITION_WEIGHT_PERCENT`), risk-fit + volatility aware (volatility reuses the real `historical-volatility.ts` evaluator's own band vocabulary, not a parallel scale).
- `presentation.ts` — deterministic English explanations, no LLM.
- Deliberately NOT wired to a new server action: assembling sizing input needs `IntelligenceSignal[]`, and CLAUDE.md's own rule is "only ever one Intelligence Engine/Brain run per request" — a standalone action would need a second run. `context.ts`'s composer is meant for a caller that already has one Intelligence Engine context in hand (future UI wiring, minimal-only, left to the design phase).
- Tests: +43. Gates: typecheck/lint(0 new errors)/test(3319/3319)/build all passed.

## PHASE 8 — Portfolio Intelligence (about to commit/push)

Report: `PORTFOLIO_INTELLIGENCE_V1_REPORT.md`. Summary:
- New `src/features/portfolio-intelligence/` — real pairwise correlation engine (`correlation.ts`, reuses fact-builder's already-fetched historical prices, zero new provider calls, 60-observation floor mirroring the volatility evaluator's own default), hidden-overlap detection, asset-class exposure (real), sector exposure honestly `UNKNOWN` (no real metadata exists — not fabricated), a portfolio risk band (never a fake VaR), position contribution (concentration + risk, transparent), and the missing third opportunity-fit dimension (PORTFOLIO_FIT, distinct from existing OBJECTIVE_QUALITY/PERSONAL_RISK_FIT).
- Confirmed existing `diversificationIndex` was already weight-based (HHI), not count-based — no rebuild needed.
- Tests: +30. Gates: typecheck/lint(0 new errors)/test(3342/3342)/build all passed.

## PHASE 9 — Personalization V3 (about to commit/push)

Report: `PERSONALIZATION_V3_REPORT.md`. Summary:
- Audit found most of this phase already existed under "Personal Investment Profile V2": normalized contract (`normalize.ts`), completeness/confidence (`completeness.ts`), conflict detection (`risk.ts`), decision readiness, capital context separation — all pre-existing and confirmed correct.
- Two real gaps closed: (1) `riskProfileConflict` boolean now has a `conflictReason` explaining WHY in plain language; (2) `concentrationTolerance`/`liquidityConstraint` were collected but Position Sizing (Phase 7) either duplicated their logic with a hardcoded number or ignored them entirely — now wired to reuse the exact same personalized concentration ceiling the core Human Action policy already computes, plus a liquidity-aware sizing downgrade.
- New `diagnostics.ts` bundles RAW/NORMALIZED/CONFLICTS/COMPLETENESS/DECISION_READINESS into one inspectable view (9.9).
- Tests: +8. Gates: typecheck/lint(0 new errors)/test(3348/3348)/build all passed.
- Open gap: `assetPreferences` still has no downstream consumer (would extend Opportunities' scope, already closed this run).

## PHASE 10 — Holdings/Watchlist/Search (about to commit/push)

Report: `HOLDINGS_WATCHLIST_SEARCH_V1_REPORT.md`. Summary:
- Real bug found and fixed: `costBasisEstimated` was hardcoded `false` in `human-action-engine/context-loader.ts`'s `toPositionContext()` — the ONE place production position context is built for Human Action Engine/Position Sizing/Smart Alerts — even though the real DB column and flag existed. P/L-aware policy never actually respected a user's "I don't know my cost basis" flag. Fixed by threading the real value through `buildHolding()`/`personal-intelligence/sessionless.ts`, and nulling unrealized P/L when estimated (matching the file's own pre-existing documented contract).
- Confirmed by direct migration audit (not just app-level checks): RLS is fully and correctly enforced on both `portfolio_holdings` and `watchlist_items`.
- Confirmed watch↔holding transitions already work correctly by construction (independent tables, no cascade).
- New `features/search/context.ts` — a ready `enrichSearchResults()` domain contract (owned/watchlisted/opportunity/Radar flags) for search results; not wired into the live route/UI this session.
- Documented, not rewritten: bare-ticker symbol identity (no cross-market disambiguation) — matches the roadmap's own "do not perform massive identity rewrite" allowance.
- Tests: +6. Gates: typecheck/lint(0 new errors)/test(3354/3354)/build all passed.

## NEXT_TASK
None — run complete. If resumed later: read `WAVJOR_AUTONOMOUS_CORE_PHASES_1_TO_10_REPORT.md` for full final status before doing anything else. Do NOT start Design System/redesign/later roadmap phases without explicit new instructions.

## PRODUCT_DECISIONS_REQUIRED (carried across phases)
- Phase 2: what should `MARKET_WIDE` actually mean/contain, given Discovery Bridge structurally can't feed it. Three options documented in the Phase 2 report; none chosen.

## OPEN_GAPS (carried across phases)
- Phase 2: 41/207 controlled-user situations lack `personalRelevance` (separate event-ingestion pipeline gap).
- Phase 2: 7 non-evidentiary duplicate BTCUSD event records point at an event-intelligence data-quality issue outside Opportunities' own scope.
- Phase 5: 72h freshness bound is a documented default, not final production tuning (matches `cadence.ts`'s own framing for its own constants).
