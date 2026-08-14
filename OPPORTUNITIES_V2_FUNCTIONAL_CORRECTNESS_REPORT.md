# Opportunities V2 — Functional/Domain Correctness Report

Scope: Phase 2 of the autonomous core build. Functional/domain correctness only — no visual redesign (per the run's own Absolute No-Design Rule).

## 2.1 Scope model audit

| Scope | Product meaning | Domain rule | Data source |
|---|---|---|---|
| `ALL` | Everything Radar currently holds an active, evidenced record for | No `relevanceClass` filter | `radar_situations` for this user, filtered to `isActiveQualifyingSituation` |
| `FOR_YOU` | Things that touch your own portfolio | `relevanceClass ∈ {DIRECTLY_AFFECTS_YOU, RELEVANT_TO_YOU}` | Held or watchlisted primary/affected symbol |
| `BROADER` | Unowned, unwatchlisted, *qualifying* single-symbol setups | `relevanceClass = BROADER_OPPORTUNITY` | Almost entirely Discovery Bridge (`discovery-bridge/eligibility.ts`) — global candidates that already passed the market scanner's `filter.qualifies` gate |
| `MARKET_WIDE` | Everything else unowned/unwatchlisted: no primary symbol (macro/sector), or a symbol-specific situation that failed the qualifying bar | `relevanceClass = MARKET_WIDE` | This user's own Fusion situations only — **never** Discovery Bridge (see 2.2) |

**Finding**: `BROADER` and `MARKET_WIDE` are *not* semantically redundant as defined — they're genuinely different axes (qualifying-with-a-symbol vs. not) — but they are **structurally asymmetric feed sources**: Discovery Bridge, the primary engine that populates unowned content at all, can only ever feed `BROADER`. `MARKET_WIDE` has no comparable dedicated source. See 2.2.

## 2.2 Market Wide zero bug

**Root cause — two compounding issues, traced end to end:**

**A. Architectural (by design, not an accident).** `discovery-bridge/eligibility.ts`'s `isMaterializable()` requires `candidate.filter.qualifies === true` before a global candidate is ever turned into a Radar situation for any user — its own doc comment states this explicitly: *"A merely-WATCHING (i.e. non-qualifying) candidate is never materialized for anyone... Radar is reserved for situations worth active, ongoing, persisted monitoring."* Since a materialized discovery candidate always has a concrete `symbol` and always already passed the qualifying bar, it is structurally impossible for a Discovery-Bridge-sourced situation to ever classify as `MARKET_WIDE` — only `BROADER_OPPORTUNITY`. Discovery Bridge is the dominant source of unowned/unwatchlisted content (24 of the controlled user's 31 non-portfolio situations), so `MARKET_WIDE` was already starved of its main possible feed by design.

**B. Data quality (a real, fixable-elsewhere bug, but out of this phase's safe blast radius).** Verified against live production data (`radar_situations`, controlled user): the *only* records that do classify `MARKET_WIDE` are 7 near-duplicate `BTCUSD` event-intelligence records (`radar:event:asset:BTCUSD:event:fev:btcusd:{unclassified,macro,m_and_a,lawsuit}:...`), every one of which carries `provenance: "UNAVAILABLE"` and `magnitude.band: "NONE"` (`reasons: ["magnitude:no-live-supporting-evidence"]`). `isActiveQualifyingSituation()` in `opportunities/service.ts` correctly requires evidentiary provenance (`isEvidentiaryProvenance`), so **100% of the records that do reach `MARKET_WIDE` classification are filtered back out** before the feed ever sees them. Net result: literal zero, matching the reported symptom exactly.

This second finding points at an upstream event-intelligence/cause-attribution issue (generating multiple near-duplicate, non-evidentiary "unclassified" BTCUSD situations) — real, but a different subsystem than Opportunities, and fixing *event generation quality* is outside "Opportunities functional correctness" scope; flagged as an open gap, not fixed here.

**Classification: `PRODUCT_DECISION_REQUIRED`** (per this run's own decision tree) — not because the zero result is a bug in the query/filter code (it isn't; the code is behaving exactly as designed), but because the *design itself* leaves `MARKET_WIDE` with no reliable source of content. Three real options exist and are genuinely a product call, not a technical one:
1. Give Discovery Bridge a second, separate "broad market" eligibility path (e.g. sector/macro candidates with no single symbol) so `MARKET_WIDE` has real content.
2. Retire `MARKET_WIDE` as a user-facing scope/tab and fold its narrow legitimate use case (macro/no-symbol situations) into `BROADER`'s copy, since in practice it will otherwise stay empty for nearly every user.
3. Keep `MARKET_WIDE` as-is (rare macro-only content) and make its rarity legible instead of implying malfunction — this is the safe, non-invented, technical-only fix implemented below (2.9).

**What was fixed without inventing product scope**: the empty-state was actively misleading — it told the user *"No opportunities match these filters"* with a "Clear filters" link, implying a narrower filter combination was at fault, when the true cause is structural sparsity by design. `opportunities-feed-helpers.ts`'s new `resolveOpportunitiesEmptyStateCopy()` gives `MARKET_WIDE` (when it's the only active filter) its own honest copy explaining what the scope means and that it's often quiet, with no "Clear filters" affordance that would falsely suggest a fix exists. See `opportunities-feed.test.ts` (4 new tests).

## 2.3 Sort correctness

Audited `discovery-feed/query.ts`: `RANKING` (personal rank, falls back to global), `SETUP_QUALITY`, `ACTION_CONFIDENCE`, `LATEST`, `CONFIRMATION` — every comparator has an explicit, deterministic tie-breaker (`radarSituationId.localeCompare`), and `null` scores/ranks always sort last rather than being silently dropped. Ranking is always computed over the full input set before filtering (Top-N is presentation-only), matching the Phase 8 spec this module already implements. Cursor pagination (`encodeCursor`/`decodeCursor`) is a stable opaque token (last item's id) that round-trips correctly through `url-params.ts`; a stale/invalid cursor fails closed to page 1 rather than crashing or silently truncating. **No bug found** — this module was already correct.

## 2.4 Filter correctness

Audited `url-params.ts` + `discovery-feed/query.ts`'s `matchesFilter()`. Every filter dimension (`thesisState`, `action`, `relevanceClass`, `riskAlignment`, `setupQualityBand`) is `undefined`-means-no-restriction by construction (never a raw enum sentinel like `"ANY"` leaking into a comparison). `buildOpportunitiesUrl()` always drops `cursor` when any other field changes — filter/sort/scope changes correctly reset pagination. Unrecognized/malformed URL param values fail closed to `null`/default rather than throwing. **No bug found.**

## 2.5 Counts

`{scannedCount} scanned · {totalMatching} opportunities available` (page.tsx) — `scannedCount` is honestly scoped (its own type doc explicitly warns it's "the freshest update among situations **shown to this user**", never a global scanner claim) and `totalMatching` is always the specific scope/filter's own count, not compared across incompatible universes.

**Open gap found (documented, not fixed this phase — see rationale)**: 41 of this user's 207 active production situations (≈20%) have `personalRelevance: null` entirely — not `MARKET_WIDE`, genuinely absent. These are exclusively `radar:event:asset:...` discrete event records (real symbols: AAPL, GOOGL, MSFT, SPCX, BTCUSD, etc.), distinct in shape from the aggregated Fusion "situation" records that carry `personalRelevance`/`thesis`/`decisionGuidance`. They render fine under `ALL` (no relevance filter applied) but can never appear under any specific scope tab, and are invisible to this phase's own count/scope model. This looks like a separate event-ingestion pipeline (see `event-intelligence`) that bypasses `runRadarEngine`'s `applyPersonalRelevance`/`applyThesisLifecycle`/`applyDecisionGuidance` passes — worth a dedicated audit, but re-architecting event ingestion is outside "Opportunities correctness" blast radius and risks exactly the kind of scope creep this run is meant to avoid. Flagged in `KNOWN_REMAINING_GAPS`.

## 2.6 Canonical opportunity contract

`OpportunityItem` (types.ts) already composes cleanly: `RankedSituation` (rank/score) + `RadarIntelligencePresentation` (the same presentation mapper Dashboard/Radar/Drawer/While-You-Were-Away all already share) + `tier`. Current Human Action is read from the canonical, symbol-scoped `DecisionSnapshot` (`humanActionContextFor()` in `service.ts`, explicitly documented as the Phase 17 "no stale action + fresh reason" fix) rather than being recomputed per card. One `listSituations` read, no N+1 (see 2.10). **No changes needed** — already correct.

## 2.7 Owned/unowned action semantics

Verified against live production data: of 207 active controlled-user situations, 102 owned / 64 unowned personally-relevant (the remaining 41 are the ungrouped event records from 2.5). Owned/unowned Human Action vocabularies are enforced at the `human-action-engine` policy layer (untouched by this phase, per the run's own "never rewrite Human Action policy in a functional-correctness phase" constraint) — Opportunities only *renders* whatever that canonical resolver already decided, never re-derives it. **No forced mapping found.**

## 2.8 Wait Wall analysis

Methodology note: the roadmap's CONSIDER_BUYING/WAIT/HOLD/... vocabulary is the *Human Action Engine's* per-card action, computed at request time from `DecisionSnapshot` + Radar record — it isn't persisted directly on `radar_situations`, so a literal census requires running the real resolver rather than a raw table scan. As a faithful proxy, the table below uses Radar's own persisted, filterable `decisionGuidance.action` field (`discovery-feed`'s own `action` filter dimension) across the controlled user's 207 active situations:

```
MONITOR:               43
REVIEW_RISK:           59
NO_ACTION:              36
WAIT_FOR_CONFIRMATION:  25
INVESTIGATE:             3
(unclassified — 2.5's gap):     41
```
```
OWNED:    102
UNOWNED:   64
(unclassified):  41
```
```
thesis.state — EARLY_SETUP: 27, CONFIRMING: 3, CONFIRMED: 5, RESOLVED: 1, (no thesis attached): 171
```

`REVIEW_RISK` (59, ~28%) is the largest bucket, not a `WAIT`-equivalent stall state — it's concentrated in the 3 owned symbols currently in active profit-protection/thesis-deterioration (AAPL/ONDS/TSLA, all `CONSIDER_SELLING` per the live `decision_snapshots` read in Phase 1's verification). There is no evidence of an engine-level bias toward manufacturing a "WAIT wall" — the distribution instead reflects this specific controlled account's real, concentrated, currently-deteriorating book. **No Human Action policy change made or needed**, consistent with the run's own instruction not to alter policy just to make the page "look exciting."

## 2.9 Empty state semantics

Implemented (see 2.2): `resolveOpportunitiesEmptyStateCopy()` in `opportunities-feed-helpers.ts` now distinguishes:
- **Scope-only sparsity** (e.g. Market Wide with no other filter) → honest, scope-specific copy, no false "try clearing filters" affordance.
- **Filters remove all results** (any real filter combination) → existing "No opportunities match these filters" + Clear filters.
- **No qualifying opportunities at all** (unfiltered, empty) → existing "still scanning" copy.
- `NOT_ELIGIBLE` (rollout gate) and `UNAVAILABLE` (fetch failure) were already correctly distinct at the page level (`page.tsx`) — untouched, already correct.

`STALE_SCANNER_DATA` as its own distinct state was not implemented: `scanStatus.lastScannedAt` already surfaces staleness textually ("Opportunity data updated {relative time}"), and inventing a hard staleness threshold/second visual state would cross into the subjective-design territory this run is required to skip. Documented as an open gap, not fabricated.

## 2.10 Performance

`getOpportunitiesFeedForUser()`: exactly one `radarRepository.listSituations()` read, ranking/filtering/sorting/pagination all done in-memory over that one result set, presentation built via a pure mapper (`buildRadarIntelligencePresentation`) with no further I/O per item. **No N+1 found**, no new provider/LLM call added.

## Tests

New: `opportunities-feed.test.ts` (4 tests, `resolveOpportunitiesEmptyStateCopy`). Full suite (pre-existing 3257 + these) run and gated below.

## Safety

```
CORE_POLICY_CHANGED: NO — zero changes to human-action-engine, decision-guidance, radar-engine's pure evaluators, or the classifier's relevanceClass/riskAlignment rules. All changes are presentation copy (opportunities-feed.tsx/-helpers.ts) + a `scope`/`isScopeOnlyFilter` prop threaded through page.tsx.
MIGRATION: NO
NEW_PROVIDER_CALLS: 0
NEW_LLM_CALLS: 0
```

## Known remaining gaps (carried to final report)

- Market Wide's structural sparsity (2.2A) is a `PRODUCT_DECISION_REQUIRED` — three real options documented, none chosen here.
- The 7 non-evidentiary duplicate BTCUSD event records (2.2B) point at an event-intelligence data-quality issue outside this phase's scope.
- 41 controlled-user situations (2.5) lack `personalRelevance`/`thesis`/`decisionGuidance` entirely — a separate event-ingestion pipeline that appears to bypass Radar's normal Fusion pipeline passes. Worth its own audit.
- `STALE_SCANNER_DATA` as a distinct empty-state (2.9) intentionally not built — textual staleness already exists; a second visual state risked crossing into subjective design territory.
