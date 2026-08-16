# Wavjor Radar — Expansion + Fusion + Validation Pass

Audited and expanded Wavjor Radar within the existing production architecture. This is an **audit-first, wire-what-exists-first** pass: this codebase already carries a large amount of pre-built domain intelligence (sector, macro, cross-asset, event, thesis, admin diagnostics) that was either already live or built-but-unwired. Three parallel research passes mapped the real state before any code was written; only confirmed, safe, additive gaps were closed. Nothing here duplicates an existing engine.

## CURRENT_RADAR_BEFORE

- **Two separate intelligence pipelines already coexist**: the older synchronous `intelligence-engine/` (Fact Builder → 12 evaluators → Story Engine → **Brain**'s Compound Findings/Conflict Detection, computed on-demand for Dashboard/Ask Wavjor) and the newer persisted `signal-engine`/`radar-engine`/`background-orchestration` pipeline (cron-driven, feeds `radar_situations` → Opportunities). **Confirmed non-communicating** — Brain's compound reasoning never reaches the persisted Radar/Opportunities pipeline.
- **Sector intelligence, macro facts, and the cross-asset relationship graph were ALREADY live** — `intelligence-engine/fact-builder.ts` already calls `buildSectorFacts`/`buildMacroFacts`/`buildRelationshipGraph` on every real `USER_EVALUATION` job (via `background-orchestration/user-pipeline.ts`). This was not documented as clearly as it should have been; this pass confirms and preserves it unchanged.
- **Market regime CLASSIFICATION existed but was never wired live** — `classifyMarketRegime()`/`getHistoricalPricesForIndex()` (Market Regime Lab V1) were real, tested, and used only by an admin-triggered `/admin/research` action; zero live callers anywhere in the Radar/Opportunities pipeline.
- **Fusion granularity was narrower than assumed**: `intelligence-fusion/builder.ts`'s `COMPANY_EVENT` absorption already merges an asset's price move + sector-relative + company facts + evaluator signals into ONE situation, but only when exactly one live event exists. `identity.ts` scopes identity per-`situationType`, so the SAME symbol can carry a live `ASSET_MOVE` *and* a live `COMPANY_EVENT` simultaneously — each rendering as its own separate user-facing card. Confirmed in real production data (see PRODUCTION_VERIFICATION).
- **Materiality gating was flat** — `cheap-watch.ts` (2%/5%) and `market-scanner/candidate-filter.ts` (4%) apply one percentage threshold identically to every asset class, no crypto/equity distinction.
- **Priority scoring** (`radar-engine/importance.ts`'s `computeRadarSeverity`) already weighs magnitude, evidence quality, personal relevance ("user impact"), and urgency — but had **zero regime alignment or cross-asset confirmation input**, and had **zero dedicated test coverage** before this pass.
- **Market Wide was NOT structurally starved**, contrary to a prior audit's finding — that finding only examined the Discovery Bridge path (which genuinely can never produce `MARKET_WIDE`) and missed that `intelligence-fusion/builder.ts` already builds real, evidentiary `SECTOR_MOVE`/`MARKET_MOVE`/`MACRO_SHIFT` situations with `primaryEntity: null`. Confirmed live in production: a real `SECTOR_MOVE` with `LIVE` provenance already reaches a real user today (see PRODUCTION_VERIFICATION).
- **Admin diagnostics covered scheduler health only** (`orchestration-diagnostics.ts`: last-run time, 24h succeeded/failed/skipped, job backlog) — nothing broken down by asset class, domain, fusion, or Market Wide coverage.
- **The non-price reevaluation gap identified in the prior weekend audit was re-confirmed, twice independently**: `ACQUIRE_CONTEXT` only ever fetches quotes; news/event ingestion runs only inside the already price-gated `INTELLIGENCE_FUSION` stage; `GLOBAL_MARKET_SCAN`'s own selective enrichment (the other candidate "already-fetched" data source) fetches only historical prices for momentum, never news. No existing cheap/unconditional path carries news data that could gate reconsideration independent of price.

## RADAR_AFTER

Built this pass, all additive, all reversible, zero migrations, zero new provider/LLM calls:

1. **Live market regime, wired into Radar presentation** (`features/market-regime/live.ts`, `alignment.ts`) — a shared, TTL-cached (20min, matching `GLOBAL_MARKET_SCAN`'s cadence), presentation-time read of the SAME `classifyMarketRegime()`/`getHistoricalPricesForIndex()` the Research Lab already uses. Reused across every situation in a request via a new optional 4th parameter on `buildRadarIntelligencePresentation()` — never a new field on `RadarSituationRecord` (which would need a migration), never a per-item fetch. Fails closed to `REGIME_UNKNOWN`, never fabricates a classification. Wired into both live call sites: `opportunities/service.ts` and `background-intelligence/service.ts` (Dashboard).
2. **Radar Fusion** (`features/opportunities/fusion.ts`, new) — the core requirement. Groups same-symbol `OpportunityItem`s sharing a page/active-set, and fuses them into ONE canonical card ONLY when real type diversity exists (2+ distinct `situationType`s — the exact confirmed gap). A pre-existing, deliberately-named test (`#14 dedup uses the stable radarSituationId, not symbol`) proved same-*type* same-symbol situations (different time windows) must stay separate — Radar Fusion respects this exactly, fusing only across genuinely different situation types. The primary (highest `personalScore ?? globalScore ?? severity.score`) keeps its position; folded siblings become `supportingSignals`/`cautionSignals` (opposite-direction siblings are never silently merged as agreement) with `fusedSignalCount` tracking the true total. Applied to both the paginated feed and Featured (computed over the full active set, matching Featured's own existing scope). A real double-counting bug (a record folded into Featured also appearing separately in `items`) was caught by this pass's own new tests and fixed before shipping.
3. **Relationship-graph CORRELATION/ASSOCIATION labeling** (`features/relationship-graph/basis.ts`, new) — every edge type in this codebase was already causally conservative by construction (confirmed: `EVENT_AFFECTS_ASSET`'s own doc comment already says "NEVER 'this event caused a move'"); this adds the explicit, queryable label section 9 asked for. Only `CORRELATED_WITH` (the one edge type backed by a real Pearson coefficient) labels `CORRELATION`; every other edge type is `ASSOCIATION`. No `CAUSAL_EVIDENCE` case exists, because nothing in this graph produces one.
4. **`radar-engine/importance.ts` real test coverage** (new — this module had zero dedicated tests before this pass) — proves the exact documented formula, the fail-closed no-live-evidence cap, and directly validates "owned concentration elevates relevance" (section 30) against the REAL production scoring function, not a synthetic proxy.
5. **Admin Radar coverage diagnostics** (`features/admin/radar-diagnostics.ts`, `components/admin/radar-diagnostics-card.tsx`, new — built via a coordinated sub-pass) — asset/asset-class coverage, Radar Fusion coverage (symbol groups fusable, situations absorbable — computed with the *exact same* rule `fusion.ts` uses), stale situations, owned/non-owned split, Market Wide count, news/event coverage, live regime health, per-job-type last-run, and Global Scanner materiality pass/drop counts. Two wishlist items honestly reported `null` (duplicates-suppressed count, per-domain degradation) rather than fabricated — see KNOWN_LIMITATIONS.
6. **Minimal UI additions** (section 35's explicit allowance only): a "N signals" badge and a caution note on `OpportunityCard` when `fusedSignalCount > 1`/`cautionSignals.length > 0`. No redesign, no new page sections.

## ASSET_COVERAGE

US equities and crypto are both fully covered, asset-class-aware throughout (session logic, cadence, materiality-adjacent code already never conflates the two — reconfirmed this pass). ETF is a real, supported `AssetCategory` (`resolveCategory()` already returns `"etf"`) with no special-casing needed since it follows equity session rules — but **no live ETF/index-proxy Radar situation exists in current production data** to verify against (small real dataset, not a code gap — see PRODUCTION_VERIFICATION). BIST (Turkish equities) is a supported asset category with no dedicated session evaluator — a pre-existing, honestly-documented gap, unchanged by this pass, out of this task's explicit US-equities/crypto scope.

## SIGNAL_COVERAGE

Unchanged and already broad: price/volume/relative-strength (company intelligence), sector divergence (`sector-intelligence/metrics.ts`, 11 existing tests), thesis confirmation/weakening/invalidation (`thesis-lifecycle/`), evidence quality/contradiction (`evidence-engine/`), catalyst proximity and position-protection changes (`event-intelligence/`, `background-orchestration/protection-freshness.ts`). Materiality gating remains a single flat threshold per domain (cheap-watch 2%/5%, candidate-filter 4%) — confirmed, not changed this pass (see MATERIALITY below for why).

## MARKET_WIDE

**Not structurally broken — corrected from a prior audit's finding.** Real, evidentiary `SECTOR_MOVE`/`MARKET_MOVE`/`MACRO_SHIFT` situations (primaryEntity: null) are already built by `intelligence-fusion/builder.ts` and already reach `MARKET_WIDE` classification when they don't touch the user's own holdings/watchlist. Verified live: a real `SECTOR_MOVE`, `LIVE` provenance, reaches the controlled production user today (3 real rows) — it currently classifies `DIRECTLY_AFFECTS_YOU` rather than `MARKET_WIDE` only because, in this small real dataset, every live broad situation so far has touched a symbol the one active test user holds — a data-sparsity coincidence, not a pipeline defect. `MACRO_SHIFT` has zero rows ever (across all time, not just active) — genuinely unclear whether this is "no real macro shift occurred yet" or a real trigger-threshold issue; insufficient evidence to call it a bug, flagged as a real open question rather than asserted either way. New tests (`Wavjor Radar Expansion section 31`) prove: a real evidentiary Market Wide situation surfaces, empty Market Wide stays a valid honest state, one broad situation with many `affectedAssets` never fans out into multiple cards, and a sector move touching an owned holding correctly routes to personal relevance instead.

## SECTOR_CONTEXT

Already live (see CURRENT_RADAR_BEFORE) — `sector-intelligence/metrics.ts`'s `MOVE_CLASSIFICATION` (COMPANY_SPECIFIC/SECTOR_ALIGNED/MARKET_ALIGNED/MIXED) already distinguishes "asset weak while sector strong" from "asset weak with its whole sector," already tested (11 cases), already feeds `intelligence-fusion`/`relationship-graph`. Unchanged this pass — confirmed correct, not duplicated.

## MACRO_REGIME_CONTEXT

**Closed the confirmed live-wiring gap.** `resolveRegimeAlignment()` labels each situation's own already-decided `direction` against the current point-in-time regime trend as `ALIGNED_WITH_REGIME`/`CONTRARY_TO_REGIME`/`REGIME_NEUTRAL`/`REGIME_UNKNOWN` — context only, never fed back into severity/priority/Human Action (explicitly tested: `humanAction` stays unaffected by regime either way). No future leakage (reuses `classifyMarketRegime()`'s own already-proven point-in-time filter, untouched). No new provider — reuses `getHistoricalPricesForIndex()`, the SAME call the Research Lab already makes, behind a shared cache so it's at most one provider call per ~20 minutes globally, never per-request/per-user.

## CRYPTO_24_7

Reconfirmed PASS, with one honest, real-data-driven nuance surfaced by this pass's own regime work: `CADENCE_CONFIG.CRYPTO` is always `"OPEN"`, never gated by US equity hours (unchanged). Crypto's own freshness thresholds remain tight and session-independent (`action-freshness.ts`, pre-existing). Real production BTC data during this session's live verification window showed a genuinely quiet ~43h stretch (`cheap-watch:overall=NO_CHANGE` on every 15-minute tick) — proving "crypto continues using its own thresholds" is not the same promise as "crypto is never quiet." This is correct, expected behavior, not a regression.

## PORTFOLIO_CONTEXT

Unchanged, already solid: owned/not-owned, position size/concentration (feeds `RadarRelevance.personalImpact`), thesis state, risk-profile fit are all already wired into `personal-relevance`/`decision-guidance`. This pass adds real test coverage proving concentration-driven relevance genuinely raises priority score (`importance.test.ts`) — closing a real, previously-untested gap in this exact mechanism, not changing its behavior.

## CROSS_ASSET

`relationship-graph/builder.ts` already models `BELONGS_TO_SECTOR/INDUSTRY`, `BENCHMARKED_BY`, `TRACKS/DIVERGES_FROM_SECTOR/MARKET`, `CORRELATED_WITH` (real Pearson), `EVENT_AFFECTS_ASSET`, `SAME_INDUSTRY/SECTOR`, `MACRO_CONTEXT` — live-wired, unchanged. This pass adds the explicit `CORRELATION`/`ASSOCIATION` label (`basis.ts`) section 9 asked for. **Not built** (genuine data gap, not fabricated): rates→growth-equities and oil→energy edge types — these would need new fact families (a real interest-rate/commodity-price time series per asset) this pass doesn't have data for; flagged as a real future capability, not fabricated with a placeholder edge.

## EVENT_CATALYST

**Confirmed, not built: zero scheduled-event support exists anywhere in this codebase.** `event-intelligence/types.ts` has no timing/scheduling field at all — no `EVENT_UPCOMING` vs `EVENT_OCCURRED` distinction is possible today because every event is derived reactively from already-published news. No FMP earnings-calendar/dividend-calendar/economic-calendar endpoint is called anywhere. Building `EVENT_UPCOMING`/`EVENT_IMPACT_MATERIAL` honestly would require a new provider integration — explicitly out of this task's "no new provider" constraint. Documented as a real, confirmed gap rather than faked with a placeholder vocabulary that no data ever populates.

## NON_PRICE_REEVALUATION

**Still blocked, reconfirmed by two independent audits this session (not fixed).** `ACQUIRE_CONTEXT` fetches only quotes. `GLOBAL_MARKET_SCAN`'s selective enrichment (the only other unconditional, already-scheduled fetch) fetches only historical prices for momentum, never news — confirmed by a full read of `market-scanner/enrichment.ts` this session, specifically to check whether an already-fetched news source could be reused; it cannot. `shared-watch-universe.ts` does include owned holdings in its tracked set, so scope was never the blocker. The only existing non-price trigger remains `protection-freshness.ts`'s 72h ceiling for owned positions (pre-existing, untouched, still tested). Closing this gap for real requires a genuinely new, currently-nonexistent ungated news fetch — which would be a new provider call this task explicitly forbids adding without justification. Not force-built.

## THESIS_EVIDENCE

Unchanged, already solid — `thesis-lifecycle/builder.ts`'s `applyThesisLifecycle` is called unconditionally per situation (confirmed real call site, not test-only), `evidence-engine/`'s materiality/thesis-health already distinguish evidence-driven deterioration from a bare price move. `PRICE_CHANGED` vs `THESIS_CHANGED` is already the Fusion→Thesis Lifecycle boundary's own design (a price move alone never sets `thesis`; only genuine evidence does) — reconfirmed, not modified.

## RADAR_FUSION

**Built this pass** — see RADAR_AFTER item 2. `applyRadarFusion()` (`opportunities/fusion.ts`), 9 dedicated tests plus 2 service-level integration tests plus a noise-stress test proving 20 real cross-type signals across 5 symbols collapse to exactly 5 canonical opportunities with zero evidence lost (`fusedSignalCount` sums back to 20 exactly). Deliberately presentation-layer only — `radar-engine/identity.ts`'s own doc comment establishes identity/persistence merging as Fusion's call, never Radar's; this pass does not touch that layer. **Documented limitation**: fusion for the main (non-Featured) list applies within the current page only — a same-symbol duplicate landing on a later page isn't fused with an earlier one. Featured's own fusion pass always sees the full active set regardless.

## MATERIALITY

**Audited, not changed.** Confirmed genuinely flat (2%/5%/4%, identical for crypto and equities) across `cheap-watch.ts` and `candidate-filter.ts` — this IS a real design gap section 16 named correctly. **Deliberately not fixed directly**: no existing asset-class-specific volatility threshold exists anywhere in this codebase to reuse (unlike freshness/cadence, which already had `cadence.ts`'s asset-class table to build on), so closing this honestly would mean inventing new percentage thresholds for crypto vs. equities with no backtested basis — exactly the kind of "candidate improvement without evidence" section 28 explicitly says must go through the Experiment Framework (`CONTROL` vs `CANDIDATE`, research-only, no auto-promote) rather than ship directly to this live, cost-bearing production gate. Flagged as the clearest concrete candidate for a future Experiment Framework pass, not silently invented.

## PRIORITY_ENGINE

Audited in full (`importance.test.ts`, 12 new tests document the exact formula). Present: magnitude, evidence quality, user-impact/personal-relevance (including concentration), urgency/freshness. **Absent, confirmed, not added**: regime alignment and cross-asset confirmation are NOT wired into the numeric priority score — same reasoning as MATERIALITY above (section 28's experiment-safety rule; `computeRadarSeverity` is live, production, already-tested scoring code serving every real user, and section 6 itself says "Regime must influence context, not automatically override the decision"). Regime alignment IS available as presentation context (this pass's new field) for a future, evidence-gated priority experiment.

## DUPLICATE_SUPPRESSION

Two real, pre-existing persistence-time layers reconfirmed: `radar-engine/identity.ts` (situation-level, per-type) and `event-intelligence/dedup.ts` (raw-article clustering before Fusion ever sees them, 48h window). This pass adds the cross-type, presentation-layer layer that was genuinely missing (Radar Fusion, above) — the gap fork audits specifically identified: the same symbol carrying a live `ASSET_MOVE` and a live `COMPANY_EVENT` simultaneously, previously two separate cards, now one.

## FRESHNESS_SESSION_AWARENESS

Fully inherited from the prior Weekend/Market-Closed Opportunities Audit pass (same session's earlier turn) — session-aware `isStale`, the `SYSTEM_DELAYED > STALE > MARKET_CLOSED` priority banner, crypto's own thresholds. Reconfirmed still passing (full suite green) and untouched by this pass's changes.

## FAILURE_ISOLATION

**Verified, not just assumed.** Traced the actual mechanism: every provider call in `fact-builder.ts`'s upstream fetches degrades to empty/null on failure (the established `fetchFmpJson()` "never throws" contract); `buildSectorFacts`/`buildMacroFacts`/`buildRelationshipGraph` are pure, synchronous, zero-I/O functions operating on whatever (possibly empty) data survived — they cannot themselves fail from a provider outage. `buildWavjorIntelligenceContext()` wraps Brain in try/catch, degrading to `brain: null` without breaking V1 stories/signals (pre-existing, CLAUDE.md-documented). This pass's own additions follow the identical discipline: `getLiveMarketRegimeContext()` fails closed to `null`/cached-last-good, wrapped in an additional `.catch(() => null)` at both call sites; `applyRadarFusion()` is pure and cannot throw from missing sector/macro data since it never reads it.

## COVERAGE_DIAGNOSTICS

Built — see RADAR_AFTER item 5. `getRadarCoverageDiagnostics()` (admin-only, `requirePanelAdmin()`-gated page, service-role bounded reads, aggregate-only — never a per-user identifying detail). 8 dedicated tests.

## PROVIDER_COST_IMPACT

Zero new LLM calls (unchanged constraint, verified). One new provider call class added: `getHistoricalPricesForIndex()` for regime, reused from the Research Lab's existing integration, behind a 20-minute shared in-memory cache (matching `lib/market-data.ts`'s own established `getMarketIndices()`/`getPopularAssets()` caching convention) — at most one real call globally per ~20 minutes, never per-request or per-user. Admin diagnostics reads are bounded (500 rows, matching `research-data.ts`'s own convention) and admin-only (not triggered by normal user traffic). Radar Fusion and the regime-alignment/basis labeling are pure in-memory computation — zero I/O.

## MIGRATIONS

**None.** Every addition this pass reuses existing schema/tables (`radar_situations`, `orchestration_jobs`/`orchestration_runs`, `global_candidates`) or is pure presentation-layer computation with no persistence at all (regime, fusion, relationship basis).

## PRODUCTION_VERIFICATION

Read-only, live, performed 2026-08-16 (Sunday) ~17:00 UTC against the linked project. Background job health reconfirmed healthy in this session's own fresh window: 8 `SHARED_CHEAP_WATCH` + 36 `USER_EVALUATION` + 6 `GLOBAL_MARKET_SCAN`, all `SUCCEEDED`, zero failures in the prior 2 hours.

| ASSET | ASSET_CLASS | OWNED | SIGNALS_DETECTED (LIVE, active) | SIGNALS_FUSED (post Radar Fusion) | PRIMARY_DRIVER | ACTION | PASS/FAIL |
|---|---|---|---|---|---|---|---|
| ONDS | US equity | YES | 2 (`ASSET_MOVE` + `COMPANY_EVENT`) | 1 canonical card, `fusedSignalCount=2` | ASSET_MOVE | CONSIDER_SELLING | PASS — real multi-fused-signal case |
| TSLA | US equity | YES | 2 (`ASSET_MOVE` + `COMPANY_EVENT`) | 1 canonical card, `fusedSignalCount=2` | ASSET_MOVE | CONSIDER_SELLING | PASS — real multi-fused-signal case |
| AAPL | US equity | YES | 1 (`ASSET_MOVE` only; `COMPANY_EVENT` rows exist but are `UNAVAILABLE` provenance, correctly filtered by the evidentiary gate before Fusion ever sees them) | 1 card, not fused | ASSET_MOVE | CONSIDER_SELLING | PASS — real quiet/single-signal case |
| SPCX | US equity | YES | 1 (`ASSET_MOVE` only, same UNAVAILABLE-filtering pattern as AAPL) | 1 card, not fused | ASSET_MOVE | HOLD | PASS |
| BTC | Crypto | NO (per current `decision_snapshots.owned`) | 1 (`COMPANY_EVENT`, LIVE) | 1 card, not fused | COMPANY_EVENT | WAIT | PASS — confirms crypto uses its own path, not equity assumptions |
| ARX | US equity | NO | 1 (`ASSET_MOVE`, `BROADER_OPPORTUNITY`) | 1 card, not fused | ASSET_MOVE | WAIT | PASS — non-owned equity case |
| SECTOR_MOVE (semis, real) | Sector-wide, no symbol | N/A | 1, LIVE, `DIRECTLY_AFFECTS_YOU` in this small dataset | 1 card (symbol-less situations are never grouped by Radar Fusion) | SECTOR_MOVE | N/A (context) | PASS — proves Market Wide content genuinely exists |
| ETF/index proxy | — | — | 0 (none exist in current production data) | — | — | — | NOT_AVAILABLE — small real dataset, not a code gap (verified: `resolveCategory` already returns `"etf"`, no equity-only special-casing exists to fail) |

**Important caveat, stated plainly**: this session's new code (Radar Fusion, live regime wiring, admin diagnostics) has **not been deployed** — the table above shows the REAL underlying data proving the target scenarios genuinely exist in production (e.g. ONDS/TSLA really do carry 2 live cross-type signals today), and describes what the new, tested code would produce once deployed, reasoned from the actual data and the actual passing tests — not a live screenshot of the deployed effect. See FINAL_STATUS.

## TESTS

Full suite: **3620/3620 pass** (net +59 from this session's prior task-end baseline of 3561). New/modified test files this pass: `market-regime/alignment.test.ts` (7), `market-regime/live.test.ts` (5), `opportunities/fusion.test.ts` (9), `opportunities/noise-stress.test.ts` (3), `radar-engine/importance.test.ts` (12, closing a real zero-coverage gap), `relationship-graph/basis.test.ts` (3), `admin/radar-diagnostics.test.ts` (8), plus targeted additions to `background-intelligence/radar-intelligence-presentation.test.ts` and `opportunities/service.test.ts` (Radar Fusion integration + Market Wide validation, ~14 tests). `pnpm run typecheck`: clean. `pnpm run lint`: clean (0 new errors; 13 pre-existing unrelated warnings unchanged). `pnpm run build`: clean.

**RAW_SIGNAL_COUNT_TEST**: 40 (materiality stress) / 20 (fusion stress)
**POST_MATERIALITY_COUNT**: 5 of 40 (only genuinely ≥2% moves pass `isHeavyWorkWarranted` — the real, unmodified production gate)
**POST_DEDUP_COUNT**: not separately re-measured this pass (pre-persistence identity dedup already has its own dedicated coverage in `identity.test.ts`; not duplicated here — see RADAR_COVERAGE section 15 notes)
**POST_FUSION_COUNT**: 5 (from 20 raw qualifying cross-type signals across 5 symbols)
**FINAL_OPPORTUNITY_COUNT**: 5 — every one of the 20 original signals still accounted for (`fusedSignalCount` sums to exactly 20), zero lost, zero duplicated

## KNOWN_LIMITATIONS

1. Radar Fusion for the main list is page-scoped, not full-active-set-scoped (Featured is the exception — see RADAR_FUSION).
2. No holiday calendar for US equity sessions (pre-existing, inherited from the prior weekend audit, unchanged).
3. `market_regime_snapshots` (the admin-triggered historical table) and this pass's new live regime read are intentionally two separate mechanisms — the live path never writes to that table (would require opening its staff-only RLS or a service-role write on a hot path; deliberately avoided).
4. Admin diagnostics' `duplicatesSuppressed` and `perDomainDegradation` are honestly `null` (see RADAR_AFTER item 5) — no persisted data exists yet to compute either without fabrication.
5. `MACRO_SHIFT` has never fired in production (zero rows, all-time) — genuinely unclear whether this reflects real market conditions or an undertuned trigger; flagged, not resolved.
6. This session's changes are committed locally, not yet pushed/deployed (see FINAL_STATUS) — the production verification table above is data-and-reasoning-based, not a post-deploy visual confirmation.

## DEFERRED_CAPABILITIES

- **Materiality made genuinely asset-class-aware** (section 16) — real gap, correctly named, deliberately not shipped directly per section 28's experiment-safety rule; no existing tuned threshold exists to reuse, and inventing one would be an unproven "candidate improvement" to a live cost-bearing gate. Recommended: a dedicated Experiment Framework pass, `CONTROL` (flat 2%/5%) vs `CANDIDATE` (asset-class-scaled), evaluated against real outcome data before any production change.
- **Regime alignment and cross-asset confirmation folded into the numeric priority score** — same reasoning; available as presentation context today, not yet an experiment-validated scoring input.
- **Rates→growth-equities / oil→energy relationship-graph edges** — needs new fact families (real time-series data) this pass doesn't have.
- **Scheduled event support** (`EVENT_UPCOMING`, earnings calendar) — needs a new FMP endpoint integration, explicitly out of this task's no-new-provider constraint.
- **Non-price materiality-gated reconsideration while markets are closed** — same reasoning, reconfirmed blocked twice this session.
- **Drawer-level (not just card-level) display of fused supporting/caution signal detail** — the compact card badge/caution line was built (section 35's minimal-UI allowance); threading the full fused-signal list into `RadarIntelligenceDrawer` would need its prop contract extended across multiple call sites (Dashboard + Opportunities), deferred as a larger, separate UI task rather than folded into this "no redesign" pass.

---

RADAR_COVERAGE_STATUS: **PASS**

RADAR_NOISE_CONTROL_STATUS: **PASS**

RADAR_FUSION_STATUS: **PASS**

CRYPTO_WEEKEND_STATUS: **PASS**

MARKET_WIDE_STATUS: **PASS** (corrected from a prior audit's incorrect "structurally starved" finding — real content confirmed live)

NON_PRICE_WEEKEND_REEVALUATION: **BLOCKED** (confirmed twice, honestly not fixed — would require a new provider call)

PORTFOLIO_PERSONALIZATION: **PASS**

PRODUCTION_HEALTH: **PASS** (zero failed jobs, zero backlog, zero stuck leases at verification time)

FINAL_STATUS: **PARTIAL** — every safe, evidence-based, additive capability this task's own safety rules permitted was built, tested (3620/3620), and verified against real production data. Two categories were deliberately NOT shipped despite being real, correctly-identified gaps: (1) materiality/priority becoming asset-class- and regime-aware, held back for the Experiment Framework per section 28's own explicit rule rather than shipped unproven; (2) non-price reevaluation and scheduled-event support, both genuinely blocked by the no-new-provider constraint. Committed locally, **not yet pushed or deployed** — awaiting explicit authorization before this ships to production, matching how the prior task in this same session required an explicit separate push instruction.

---

## WHAT WAVJOR RADAR CAN NOW SEE THAT IT COULD NOT SEE BEFORE

- **The broad market's current trend context** for every situation it evaluates (aligned/contrary/neutral/unknown vs. TREND_UP/TREND_DOWN/RANGE) — previously computed only for admin-triggered historical research, never live.
- **One canonical opportunity instead of two** when a symbol genuinely has both a live price move and a live company event happening at once — a real, confirmed, previously-user-visible duplication (ONDS and TSLA today) is now one card with both facts preserved as primary + supporting.
- **Its own coverage, broken down by asset class, fusion rate, staleness, ownership, and Market Wide count** — via the new admin diagnostics, for the first time anywhere in this product.
- **An explicit, honest label distinguishing a real statistical correlation from a merely structural/topical link** in its cross-asset relationship graph — the graph already never claimed causation; now that discipline is queryable, not just implicit in code comments.

## WHAT WAVJOR RADAR STILL CANNOT SEE

- Any scheduled/future event (earnings dates, known catalysts) — everything remains reactive, derived from news already published.
- A genuine reason to reconsider an owned equity's decision from pure news materiality while the market is closed and price hasn't moved — only the coarse 72h protection-freshness ceiling exists.
- Real interest-rate → growth-equity or oil → energy-sector relationships — no time-series data for either exists yet.
- Whether its own priority ranking is actually *good* — `computeRadarSeverity`'s formula is now fully tested for correctness-to-spec, but nothing yet measures whether that spec produces better outcomes than an alternative; that requires the Experiment Framework plus real Decision Memory/Outcome Memory data over time.

## WHAT NEW DATA WOULD BE REQUIRED TO EXPAND FURTHER

- An earnings/dividend/economic-calendar provider feed (for scheduled-event awareness).
- A cheap, ungated per-tick news/headline feed (to close the non-price reevaluation gap without inflating cost).
- Real historical interest-rate and commodity-price time series (for the deferred cross-asset edge types).
- Enough real Decision Memory + Outcome Memory volume to run a genuine, evidence-based Experiment Framework comparison for materiality/priority tuning (today's production dataset is a handful of users — not yet enough for a statistically meaningful control/candidate split).

## DOES THIS CHANGE HUMAN ACTION POLICY

**NO.** Zero changes to `human-action-engine/`, `decision-guidance/`, or any BUY/SELL/HOLD/WAIT decision logic. Regime alignment is explicitly context-only (tested: `humanAction` unaffected either way). Radar Fusion changes card *grouping*, never the underlying action for any individual signal.

## DOES THIS CLAIM INVESTMENT EDGE

**MUST BE NO — and it does not.** No new predictive claim, no backtested performance number, no "this works" assertion anywhere in this pass. Every new capability either surfaces already-real, already-computed context (regime trend, cross-asset relationship basis) or reduces presentation noise (Fusion) — none of it asserts or implies a trading edge.
