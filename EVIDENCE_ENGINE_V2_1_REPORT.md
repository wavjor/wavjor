# Evidence Engine V2.1 — Multi-Evidence Architecture — Final Report

## What was built

A new `src/features/evidence-engine/` domain — a deterministic, read-side
projection that gives every piece of evidence behind a trading setup one
canonical shape: family, source, direction, strength, reliability,
freshness, provenance, and a plain-language explanation, all derived from
data this app already computes. No AI/LLM call is anywhere in this module;
evidence is never invented, only re-expressed from existing sources of
truth.

1. **Canonical contract** (`types.ts`) — `EvidenceItem`, `EvidenceBundle`,
   `EvidenceCoverage`, the 11-value `EvidenceFamily` enum
   (`PRICE_MOMENTUM`, `VOLUME_LIQUIDITY`, `VOLATILITY`,
   `RELATIVE_STRENGTH`, `SECTOR_PEER`, `FUNDAMENTAL`, `NEWS_CATALYST`,
   `MACRO`, `MARKET_REGIME`, `HISTORICAL_BEHAVIOR`, `PORTFOLIO_PERSONAL`),
   `EvidenceDirection` (SUPPORTIVE/CONTRADICTORY/NEUTRAL/UNKNOWN),
   `EvidenceStrength` (0-100 + band), `EvidenceReliabilityBand`,
   `EvidenceFreshnessState`.
2. **Family-specific decay policy** (`decay-policy.ts`) — `deriveFreshness()`
   derives FRESH/AGING/STALE/EXPIRED at read time from `observedAt` + a
   per-family policy matched to this app's real data cadence (intraday
   price/volume ages in hours; fundamentals age over months; macro over
   data cycles). A hard `expiresAt` is checked first and independently.
3. **Reliability model** (`reliability.ts`) — base band by source type
   (market/company/macro/portfolio/profile = HIGH, derived/news = MEDIUM),
   downgraded one band for non-evidentiary provenance, forced UNKNOWN when
   provenance is UNAVAILABLE.
4. **Strength banding** (`strength.ts`) — pure 0-100 → VERY_WEAK..VERY_STRONG.
5. **Six adapters**, each converting an ALREADY-COMPUTED upstream object
   into `EvidenceItem[]`, zero new I/O:
   - `cause-driver-evidence.ts` (PRIMARY) — from `CauseSnapshot`/
     `CauseDriver`/`CauseContradiction` (already attached to every
     production `RadarSituationRecord.cause`). Covers PRICE_MOMENTUM,
     VOLUME_LIQUIDITY, VOLATILITY, RELATIVE_STRENGTH, SECTOR_PEER,
     MARKET_REGIME, NEWS_CATALYST, MACRO.
   - `personal-evidence.ts` — PORTFOLIO_PERSONAL, from
     `PersonalRelevanceAssessment` + optional `DecisionUserProfile`.
   - `fundamental-evidence.ts` — FUNDAMENTAL, from optional `CompanyFact[]`.
   - `macro-evidence.ts` — richer MACRO evidence from optional `MacroFact[]`.
   - `market-regime-evidence.ts` — supplementary MARKET_REGIME from
     `EnvironmentSignal[]` (always available, always NEUTRAL — no
     situation-level thesis to compare against).
   - `historical-behavior-evidence.ts` — architectural stub for
     HISTORICAL_BEHAVIOR; always returns `[]` (no backtest infrastructure
     exists yet — an honest `UNAVAILABLE`, never fabricated).
6. **Dedup** (`dedup.ts`) — identity-based, by the adapters' own
   deterministic ids; ties broken by most-recent `observedAt`.
7. **Coverage** (`coverage.ts`) — `computeEvidenceCoverage()` counts
   INDEPENDENT families (never raw item count), splits them into
   supportive/contradictory/neutral/unavailable, plus structural
   supportive/contradictory item counts. No final score.
8. **Collector** (`collector.ts`) — `collectEvidence()`, the one
   orchestrator: composes every adapter from already-in-hand inputs, dedupes,
   computes coverage, stamps a `provenanceSummary` and `version`. Zero
   provider/LLM calls, zero N+1 pattern — every input is data the caller
   already has.
9. **Presentation** (`presentation.ts`) — `buildEvidencePresentation()`,
   a deterministic (never LLM-generated) STRONG_EVIDENCE / SUPPORTING /
   CONTRADICTING / MISSING bucketing over a bundle, built entirely from the
   adapters' own plain-language `summary` strings.
10. **Setup Quality compatibility proof** (`setup-quality-adapter.ts`) —
    `toRadarEvidenceQualityShape()` demonstrates
    `EvidenceCoverage.supportiveFamilies.length` is the same KIND of number
    `RadarEvidenceQuality.familyCount` already is, without touching
    `decision-guidance/setup-quality.ts` at all.
11. **Dev preview extended** (`/dev/radar-preview`) — three new scenarios
    (momentum-only/weak, multi-family confirmation/strong, mixed-
    contradictory) rendered through the real `collectEvidence()` /
    `buildEvidencePresentation()` pipeline, fixed fixture clock, zero
    provider calls. Verified locally: `200 OK`, all four buckets render
    with real family labels and counts; the route's own `404` outside
    `NODE_ENV === "development"` is unchanged (still gated by the same
    check the page already had).

---

EVIDENCE_ENGINE_V2_1_COMPLETE: YES

CURRENT_EVIDENCE_AUDITED: YES — traced the existing "Phase 5A-5H" Fact/
Fusion architecture (`market-intelligence`, `company-intelligence`,
`sector-intelligence`, `macro-intelligence`, `event-intelligence`,
`relationship-graph`, `intelligence-fusion`), Cause Attribution
(`cause-attribution/`), and `evidence-view/` (the narrower, pre-existing
Cause Attribution presentation layer) before writing any new code. Chose
`CauseSnapshot` as the primary adapter source specifically because it is
already attached to every production `RadarSituationRecord.cause` — the
lowest-risk, most production-faithful insertion point.

CANONICAL_EVIDENCE_CONTRACT: PASS — `EvidenceItem`/`EvidenceBundle`/
`EvidenceCoverage` in `types.ts`.

### Per-family status

| Family | Status |
|---|---|
| PRICE_MOMENTUM | PASS (cause-driver-evidence.ts) |
| VOLUME_LIQUIDITY | PASS (cause-driver-evidence.ts) |
| VOLATILITY | PASS (cause-driver-evidence.ts) |
| RELATIVE_STRENGTH | PASS (cause-driver-evidence.ts) |
| SECTOR_PEER | PASS (cause-driver-evidence.ts) |
| FUNDAMENTAL | PASS (fundamental-evidence.ts, optional input) |
| NEWS_CATALYST | PASS (cause-driver-evidence.ts) |
| MACRO | PASS (cause-driver-evidence.ts + macro-evidence.ts, optional input) |
| MARKET_REGIME | PASS (cause-driver-evidence.ts + market-regime-evidence.ts) |
| HISTORICAL_BEHAVIOR | UNAVAILABLE (architectural stub only — no backtest data source exists) |
| PORTFOLIO_PERSONAL | PASS (personal-evidence.ts) |

DIRECTION: PASS — explicit `SUPPORTIVE`/`CONTRADICTORY`/`NEUTRAL`/`UNKNOWN`
on every item, always relative to the situation's own established
direction, never inferred from display color or guessed when a source's
own direction is UNKNOWN.

STRENGTH: PASS — separate 0-100 + band field, never conflated with
reliability (`strength.ts`).

RELIABILITY: PASS — separate source-quality band, base-by-source-type then
downgraded for non-evidentiary provenance (`reliability.ts`).

FRESHNESS: PASS — derived at read time, never a persisted label
(`decay-policy.ts`'s `deriveFreshness()`).

FAMILY_SPECIFIC_DECAY: PASS — 10 of 11 families have a tuned policy
(`EVIDENCE_DECAY_POLICY`); HISTORICAL_BEHAVIOR intentionally has none (no
data to decay).

PROVENANCE: PASS — every item carries the real `SourceProvenanceStatus`
and `isSimulated` from its upstream source, never overridden.

EVIDENCE_DEDUP: PASS — `dedup.ts`, identity-based on the adapters'
deterministic ids, never similarity-based (which would risk collapsing
independent families).

INDEPENDENT_FAMILY_COVERAGE: PASS — `coverage.ts` counts distinct
`EvidenceFamily` values present, verified directly: five momentum-derived
items from the same driver type collapse to `independentFamilyCount: 1`;
three distinct driver types (MOMENTUM/VOLUME/RELATIVE_STRENGTH) count as 3
(see `coverage.test.ts`).

MISSING_DATA_NOT_NEGATIVE: PASS — `unavailableFamilies` is a structural
list, never folded into `contradictoryFamilies`; `presentation.ts`'s
MISSING bucket renders "No {family} evidence available," never a negative
claim.

CONTRADICTORY_EVIDENCE_SUPPORTED: YES — `CauseContradiction` → `EvidenceItem`
with `direction: "CONTRADICTORY"`, preserved through dedup/coverage/
presentation untouched.

FINAL_AGREEMENT_SCORING_IMPLEMENTED: NO — `coverage.ts` stops at structural
counts; no single confidence/agreement number exists anywhere in this
module. That's explicitly V2.2's job.

SETUP_QUALITY_CHANGED: NO — `decision-guidance/setup-quality.ts` untouched;
`setup-quality-adapter.ts` is a new, separate, purely additive file.

THESIS_THRESHOLDS_CHANGED: NO.

CAUSE_ATTRIBUTION_CHANGED: NO / ADAPTER_ONLY — `cause-attribution/` is
read-only input to `cause-driver-evidence.ts`; nothing in that module was
modified.

DECISION_GUIDANCE_CHANGED: NO.

RANKING_MATH_CHANGED: NO.

NEW_PROVIDER_CALLS: 0

NEW_LLM_CALLS: 0

N_PLUS_ONE: NO — every adapter/collector input is data the caller already
has; `collectEvidence()` performs zero I/O of its own.

PERSISTENCE_MODEL: Computed per-evaluation, never persisted — same
discipline as `evidence-view`/Cause Attribution/Decision Guidance, all of
which are also recomputed per-request rather than stored.

MIGRATION_REQUIRED: NO — nothing in this module writes to or reads from
Supabase.

TESTS: 99 new tests across 14 files (`decay-policy.test.ts`,
`reliability.test.ts`, `strength.test.ts`, 6 adapter test files, `dedup.test.ts`,
`coverage.test.ts`, `collector.test.ts`, `presentation.test.ts`,
`setup-quality-adapter.test.ts`). Full suite: **2808/2808 passing**
(2709 pre-existing + 99 new), zero regressions.

LINT: PASS — 0 errors, 12 pre-existing warnings (unrelated files, unchanged
by this work).

TYPECHECK: PASS — `tsc --noEmit` clean.

BUILD: PASS — `pnpm build` succeeds; `/dev/radar-preview` still builds as a
static route, same size class as before this task.

DEV_PREVIEW: YES — three scenarios (weak/momentum-only ARX, strong/
multi-family NVDA, mixed-contradictory TSLA), verified live at `200 OK`
against a local dev server with real bucketed output (family labels,
independent-family counts, live/simulated provenance counts all present in
the rendered HTML).

MOBILE: Uses the same `flex-col` vertical-stacking layout as every other
section on this already mobile-verified page — no new horizontal-only
layout introduced.

LOCAL_COMMITS: YES — see below.

PUSH: NO — per this task's explicit instruction, nothing was pushed.

SAFE_FOR_NEXT_PHASE: YES

NEXT_PHASE: V2.2 (final agreement/contradiction scoring over
`EvidenceBundle`/`EvidenceCoverage`) → THEN Human Action Engine readiness
typing → THEN any Dashboard/UI surfacing of evidence bundles.

REMAINING_GAPS:
- `HISTORICAL_BEHAVIOR` has no real backing data source (by design — no
  backtest infrastructure exists in this codebase yet).
- No production surface (Dashboard/Radar card) yet reads `EvidenceBundle`
  directly — this phase deliberately stopped at domain + dev preview.
- `FUNDAMENTAL`/`MACRO`'s richer adapters require the caller to already
  have fetched `CompanyFact[]`/`MacroFact[]`; a caller that hasn't will see
  those families satisfied only via the single coarse `CauseDriver` bucket
  (still `FUNDAMENTAL`'s own PASS relies solely on that fallback today,
  since no current caller passes `companyFacts` yet — worth wiring a real
  caller in a future phase before V2.2 needs richer FUNDAMENTAL coverage).

RECOMMENDED_NEXT_ACTION: Wire a real caller (likely Radar Engine or the
Radar situation detail path) to pass its already-fetched `CauseSnapshot`/
`PersonalRelevanceAssessment` into `collectEvidence()` and surface the
resulting `EvidencePresentation` in a UI drawer — proving the pipeline
against live production data — before starting V2.2's agreement scoring.
