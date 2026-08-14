# Evidence Engine V2.2 — Agreement, Contradiction Severity, and Thesis Health — Final Report

## What was built

A further deterministic layer over V2.1's `EvidenceBundle`, answering the
task's 8 primary questions purely from already-computed evidence — no new
evidence source, no provider/LLM call, and (by deliberate design decision)
no wiring into the production `thesis-lifecycle/interpreter.ts` state
machine. Runs in **SHADOW MODE** — see `THESIS_LIFECYCLE_MODE` below.

1. **Family-level aggregation** (`family-state.ts`) — `computeFamilyStates()`
   groups an `EvidenceBundle`'s items into one `EvidenceFamilyState` per
   family (all 11, `UNAVAILABLE` included), weighting each item by
   `strength × reliability × freshness` (`effectiveStrength()`) and taking
   the **max**, never the sum, per direction — five correlated momentum
   items still contribute exactly one family's worth of strength.
   Dominance (`SUPPORTIVE`/`CONTRADICTORY`/`MIXED`/`NEUTRAL`/`UNAVAILABLE`)
   requires a real 20-point margin to call a winner when both sides have
   evidence; one-sided evidence (however weak) is that side's dominance,
   never `MIXED` — `MIXED` means genuine two-sided disagreement.
2. **Horizon-aware relevance** (`horizon-weights.ts`) — per-family weight
   multipliers for SWING/MEDIUM_TERM/LONG_TERM/UNKNOWN (reuses
   `thesis-lifecycle`'s own `ThesisHorizon`), plus a horizon-critical-family
   set determining which families have real invalidation power at each
   horizon. `NEWS_CATALYST` is critical at every horizon (Phase 25 — a
   confirmed catalyst always matters).
3. **Evidence Agreement** (`agreement.ts`) — `computeEvidenceAgreement()`,
   a 0-100 score + 5-band (`VERY_LOW`/`LOW`/`MIXED`/`HIGH`/`VERY_HIGH`)
   read on whether independent families agree, weighted by each family's
   own confidence and horizon relevance — never a flat vote. Deliberately
   distinct from V2.1's `EvidenceCoverage` (verified directly: high-
   coverage/low-agreement and low-coverage/high-agreement are both real,
   distinguishable outputs — see `agreement.test.ts`).
4. **Contradiction Severity** (`contradiction-severity.ts`) —
   `computeContradictionSeverity()`, a 5-level severity
   (`NONE`/`MINOR`/`MODERATE`/`STRONG`/`CRITICAL`) plus a `criticalContradictions`
   list. `CRITICAL` is reachable alone only for a horizon-critical family at
   near-maximum strength (≥85), or via 2+ independent contradicting
   families (escalation) — a stale/low-reliability item structurally can
   never reach `CRITICAL` (its `contradictoryStrength` is already zeroed/
   downweighted upstream).
5. **Thesis Health** (`thesis-health.ts`) — `computeThesisHealth()`, the
   composer. Transparent score decomposition: `agreement×0.45 (max 45) +
   coverage×6/family (max 30) + freshnessQuality×0.15 (max 15) +
   reliabilityQuality×0.10 (max 10) − contradictionPenalty[severity]`.
   6-state vocabulary (`VERY_STRONG`/`STRONG`/`HEALTHY`/`FRAGILE`/`WEAK`/
   `INVALIDATING`) — `INVALIDATING` is reachable **only** via an explicit
   critical-contradiction override, never from a low score alone (a zero-
   evidence bundle is honestly `WEAK`, never "invalidated" — absence is not
   disconfirmation, Phase 21).
6. **Trend + temporal comparison** (`thesis-health.ts`, `materiality.ts`) —
   `IMPROVING`/`STABLE`/`DETERIORATING`/`RAPIDLY_DETERIORATING`, derived from
   a caller-supplied previous `ThesisHealthComparisonInput`. Materiality
   (`MINOR`/`MEANINGFUL`/`MAJOR`) gates both trend classification and
   **hysteresis**: a `MINOR` delta (<5 points) never flips the reported
   state, preventing STRONG→HEALTHY→STRONG flip-flop on noise — verified
   directly by three chained near-identical evaluations producing an
   unchanged state. Rapid deterioration is detected two ways: a `MAJOR`
   score drop, or a horizon-critical family flipping straight from
   `SUPPORTIVE` to `CONTRADICTORY`.
7. **Deterministic change reasons** (`change-reasons.ts`) — plain-language,
   template-only (never LLM) strings built from real family-state deltas:
   flips, "aged out," agreement/severity shifts.
8. **Presentation** (`health-presentation.ts`) — `buildHealthPresentation()`,
   matching the task's target structure: headline (state + trend, never a
   raw number), Supporting/Weakening/Missing buckets, a distinct Critical
   Contradictions list, and a Low/Moderate/High invalidation-risk label.
9. **Shadow-mode compatibility proofs** (`lifecycle-shadow.ts`,
   `decision-guidance-health-adapter.ts`) — pure functions demonstrating
   directional compatibility with the real `ThesisState` and a bounded,
   unconsumed hint shape for a future Setup Quality/Action Confidence
   integration. Nothing in production imports either file.
10. **90 new tests** across 12 files, plus a dedicated regression canary
    (`decision-guidance-regression.test.ts`) pinning `computeSetupQuality`/
    `computeActionConfidence`'s exact output with zero dependency on
    anything in this task.
11. **Dev preview extended** — 6 scenarios (Improving, Strong-but-weakening,
    Fragile-and-weakening, Invalidating, Low-coverage-but-aligned, High-
    coverage-mixed) through the real `computeThesisHealth()`/
    `buildHealthPresentation()` pipeline. Every number was verified against
    real computed output (not hand-guessed) before being hardcoded into
    `fixtures.ts`. Verified locally at `200 OK` with real headlines,
    agreement/severity bands, and deterministic change reasons rendered.

---

EVIDENCE_ENGINE_V2_2_COMPLETE: YES

V2_1_COMPATIBLE: YES — every V2.2 function consumes `EvidenceBundle`/
`EvidenceItem`/`EvidenceCoverage` exactly as V2.1 defined them; nothing in
`evidence-engine/types.ts`, `collector.ts`, `coverage.ts`, `dedup.ts`, or any
V2.1 adapter was modified.

EXISTING_CONTRADICTION_ENGINE_REUSED: YES — audited three existing
"contradiction" systems (`research-engine/contradiction.ts`'s pairwise
text-comparison engine, `intelligence-engine/brain/conflict-engine.ts`'s
`IntelligenceSignal`-scoped rules, `reasoning-engine/contradiction-interpretation.ts`'s
`Contradiction`/`ResearchHypothesis` severity classifier) and found none
operate on the Radar/Cause-Attribution/Evidence-Engine pipeline this task
builds on — they consume genuinely different upstream objects for genuinely
different consumers (on-demand Research Engine investigations, Dashboard
Brain signals). The one contradiction detector that DOES already run on
this exact pipeline is Cause Attribution's own `contradictingEvidence:
CauseContradiction[]` — V2.1 already adapted that into `EvidenceItem`s
(`direction: "CONTRADICTORY"`); V2.2 builds severity/aggregation directly on
top of that, never re-detecting a contradiction from scratch.

EXISTING_HYPOTHESIS_ENGINE_REUSED: YES (by substitution, not reuse) — audited
`intelligence-engine/brain/hypothesis-layer.ts` (operates on a `Hypothesis`
type the Brain never actually generates today — its own doc comment: "Phase
1 never generates a Hypothesis, so this is always called with `[]`") and
`reasoning-engine`'s `ReasoningHypothesis` (scoped to Research Engine
investigations, a different upstream object entirely). Neither exists at the
Radar/Cause-Attribution layer this task operates on. `CauseSnapshot.classification`
(`CONFIRMED_CATALYST`/`LIKELY_DRIVER`/`CONTRIBUTING_FACTORS`/`CAUSE_UNKNOWN`)
already fills the "what does Wavjor believe is happening" role for this
pipeline — V2.1's adapter already surfaces it as evidence strength/reliability;
V2.2 does not build a second, parallel hypothesis object.

FAMILY_LEVEL_AGGREGATION: PASS

AGREEMENT_SCORE: PASS

AGREEMENT_BANDS: VERY_LOW, LOW, MIXED, HIGH, VERY_HIGH

COVERAGE_SEPARATE: YES — verified directly (`agreement.test.ts`): a 4-family
bundle with 2 supportive/2 contradictory families produces high coverage
(4 independent families) but a non-`VERY_HIGH` agreement band; a 1-family
bundle produces low coverage (1 family) but a `VERY_HIGH` agreement band.

CONTRADICTION_SEVERITY: PASS

CRITICAL_CONTRADICTIONS: PASS

HORIZON_AWARENESS: PASS — verified directly: the identical momentum-reversal
evidence produces `INVALIDATING` (score 16) at SWING (where `PRICE_MOMENTUM`
is critical) vs. `HEALTHY` (score 50) at LONG_TERM (where it isn't).

THESIS_HEALTH: PASS

THESIS_HEALTH_STATES: VERY_STRONG, STRONG, HEALTHY, FRAGILE, WEAK, INVALIDATING

THESIS_HEALTH_TREND: PASS

TREND_STATES: IMPROVING, STABLE, DETERIORATING, RAPIDLY_DETERIORATING

TEMPORAL_COMPARISON: PASS — `ThesisHealthComparisonInput` threads a prior
snapshot + prior family states; the T0→T3 sequence test (below) proves a
4-step deterioration chain end to end.

EARLY_DETERIORATION: PASS — the T0→T1 step (volume weakening to `MIXED`,
no contradiction yet) produces a real score drop and `DETERIORATING` trend
before any contradiction exists at all.

RAPID_DETERIORATION: PASS — verified via the T2→T3 step (a second
horizon-critical family flipping `SUPPORTIVE`→`CONTRADICTORY`) and via a
dedicated `MAJOR`-materiality-alone trigger.

STALE_SUPPORT_DECAY: PASS — `effectiveStrength()` zeroes `EXPIRED` evidence
entirely (never becomes contradictory, per Phase 22); a family that ages out
transitions to `UNAVAILABLE`, which alone lowers Agreement/Coverage/score.

MATERIALITY: PASS — `MINOR` (<5), `MEANINGFUL` (5-19), `MAJOR` (≥20), one
shared threshold set for both trend classification and hysteresis.

HYSTERESIS: PASS — verified via three chained evaluations with tiny score
deltas; state never changes on a `MINOR` delta, never suppressed when a
genuine critical override is (or was) in play.

CHANGE_REASONS: PASS — deterministic, template-only strings (family flips,
"aged out," agreement/severity deltas); empty array (not fabricated) when no
prior snapshot exists.

OBJECTIVE_PERSONAL_SEPARATION: PASS — `PORTFOLIO_PERSONAL` is excluded from
`MARKET_TRUTH_FAMILIES` and therefore from every Agreement/Contradiction/
Health computation; verified directly (`agreement.test.ts`,
`contradiction-severity.test.ts`, `change-reasons.test.ts`,
`thesis-health.test.ts`): a strong market thesis's score/state is byte-
identical with or without a `NOT_ALIGNED_WITH_YOUR_RISK_PROFILE` personal
contradiction present.

CAUSE_ATTRIBUTION_INTEGRATION: PASS — `thesis-health.test.ts`'s dedicated
integration test runs a real `CauseSnapshot` (`CONFIRMED_CATALYST`,
negative-direction primary driver) through `collectEvidence()` →
`computeThesisHealth()`, confirming the resulting `NEWS_CATALYST` family
reaches the health computation through the same real V2.1 adapter path,
never a second/parallel read of Cause Attribution.

THESIS_LIFECYCLE_MODE: SHADOW_ONLY — see `lifecycle-shadow.ts`'s own doc
comment for the full reasoning. Summary: `interpretThesisState()` is
production-critical and already gates every real Radar situation through
its own, separately-tuned `confirmation-gate.ts` thresholds; V2.2's model
uses entirely different math (family-weighted agreement vs. severity +
evidence-quality + cause-classification) that has not been validated
against real production situation history. Wiring it in as an authoritative
input risks silently reclassifying situations that already work correctly
today. `compareWithThesisLifecycle()` proves directional compatibility
(e.g. `CONFIRMED` thesis ↔ `STRONG`/`VERY_STRONG`/`HEALTHY` health,
`INVALIDATED` thesis ↔ `INVALIDATING`/`WEAK` health) without ever reading a
live `ThesisSnapshot` or writing anything — called by nothing in production.

SETUP_QUALITY_CHANGED: NO — confirmed via `git diff --stat
src/features/decision-guidance/`: zero diff. `decision-guidance-health-adapter.ts`
exists as a compatibility shape only, imported by nothing.

ACTION_CONFIDENCE_CHANGED: NO — same file, same proof; `decision-guidance-regression.test.ts`
pins the exact score (`computeSetupQuality` = 90/`EXCEPTIONAL` for the
standard fixture) as a canary against any future accidental wiring.

RANKING_MATH_CHANGED: NO — confirmed via `git diff --stat
src/features/discovery-feed/`: zero diff.

NEW_PROVIDER_CALLS: 0 — confirmed via grep across every `evidence-engine/*.ts`
non-test file for `fetch(`/`openai`/`axios`/`http.request`: zero matches.

NEW_LLM_CALLS: 0 — same grep, zero matches; `health-presentation.ts` is
template-string-only, same discipline as V2.1's `presentation.ts`.

PERSISTENCE_MODEL: Computed per-evaluation, never persisted — identical
discipline to V2.1, Cause Attribution, and Decision Guidance, all of which
also recompute per-request rather than storing derived scores.
`ThesisHealthSnapshot` (the Phase 18 small projection) is a real exported
type a future phase could persist (e.g. inside `ThesisSnapshot`'s existing
additive JSON payload), but this task threads it by hand in tests/dev
preview only — nothing is written to Supabase.

MIGRATION_REQUIRED: NO — confirmed via `ls supabase/migrations/`: no new
file; `git status --short supabase/migrations/`: clean.

MIGRATIONS: none

PRODUCTION_MIGRATION_APPLIED: NO

TESTS: 90 new tests across 12 files (`family-state.test.ts`,
`horizon-weights.test.ts`, `agreement.test.ts`, `contradiction-severity.test.ts`,
`materiality.test.ts`, `change-reasons.test.ts`, `thesis-health.test.ts` [20
tests, incl. the full T0→T3 deterioration sequence and fixture-matrix-style
state/trend/horizon cases], `health-presentation.test.ts`,
`lifecycle-shadow.test.ts`, `decision-guidance-health-adapter.test.ts`,
`decision-guidance-regression.test.ts`). Full suite: **2898/2898 passing**
(2808 pre-existing + 90 new), zero regressions.

LINT: PASS — 0 errors, 12 pre-existing warnings (unrelated files, unchanged).

TYPECHECK: PASS — `tsc --noEmit` clean.

BUILD: PASS — `pnpm build` succeeds; `/dev/radar-preview` still builds as a
static route (2.04 kB, unchanged size class from before this task).

DEV_PREVIEW: PASS — 6 scenarios verified live at `200 OK` against a local
dev server: real headlines ("Very strong — Improving", "Strong — Weakening",
"Fragile — Weakening", "Invalidating", etc.), real agreement/coverage/
contradiction-severity readouts, real critical-contradiction call-outs, and
real deterministic change-reason strings all confirmed present in the
rendered HTML. Production route 404 gate unchanged.

MOBILE: PASS (structural) — the new section uses the same `flex-col`
vertical-stacking, compact-hierarchy layout (headline → agreement/coverage/
contradiction line → bucketed lists) as every other section on this
already mobile-verified page; no wide matrix/table introduced.

LOCAL_COMMITS: YES — see below.

PUSH: NO — per this task's explicit instruction, nothing was pushed.

SAFE_FOR_NEXT_PHASE: YES

NEXT_PHASE: Decision Guidance V2 — Human Action Engine

AFTER_THAT: Wavjor Action-First UX V1

REMAINING_GAPS:
- `THESIS_LIFECYCLE_MODE` is `SHADOW_ONLY` by design — no real Radar
  situation's `ThesisState` is influenced by V2.2 yet. A future phase must
  decide how (or whether) to graduate from shadow comparison to real
  integration, likely starting with the bounded hint shapes already proven
  in `decision-guidance-health-adapter.ts`.
- `CauseContradiction` (Cause Attribution's own contract) carries no
  magnitude field — every contradiction built through the real
  `CauseSnapshot` → `collectEvidence()` path currently gets a flat
  `MODERATE`-equivalent strength (documented in V2.1's own adapter). This
  means real production data can reach `STRONG` contradiction severity, but
  `CRITICAL` severity today is reachable in practice mainly via the
  multiple-independent-families escalation path, not a single very-strong
  confirmed catalyst — a future phase adding real magnitude to
  `CauseContradiction` would sharpen this.
- No caller yet threads a real previous `ThesisHealthComparisonInput`
  between production evaluations — `familyStates` (needed for rich
  family-level change reasons) isn't persisted anywhere; a real integration
  needs to decide whether to re-derive it from existing persisted Cause
  Attribution history or add a small new additive field.
- `HISTORICAL_BEHAVIOR` remains an architectural stub (inherited from
  V2.1) — always `UNAVAILABLE`, correctly excluded from every V2.2
  computation via the same honest-absence handling as any other missing
  family.

RECOMMENDED_NEXT_ACTION: Before starting the Human Action Engine, wire one
real caller (Radar Engine's own situation-evaluation path is the natural
choice, since it already computes `CauseSnapshot` per situation every run)
to call `collectEvidence()` → `computeThesisHealth()` in shadow mode against
real production data, log the `compareWithThesisLifecycle()` result, and
observe over a real time window whether V2.2's health/trend reads track
real `ThesisState` transitions sensibly — this is the evidence needed to
decide `SHADOW_ONLY` → `INTEGRATED` responsibly, rather than guessing from
fixtures alone.
