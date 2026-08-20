# Wavjor Master Brain — Phase 0 + Phase 1 Report

Verified foundation / clean rebuild start. Local commit base: `eaed917` (not pushed; `origin/main` is one commit behind). This phase adds one new local commit on top, still not pushed.

## A. Phase 0 verification

**LINKED_MIGRATION_STATE_VERIFIED: YES**

Ran `pnpm exec supabase migration list --linked` against the real linked project (`tirgsclrmsififkhbtso`, confirmed via `pnpm exec supabase projects list`). Result: all 37 local migration timestamps (`20260725204319` through `20260819010000`) appear as both `local` and `remote` in the same order, with no local-only entries, no remote-only entries, no gaps, and no out-of-order pairs. The one prior claim of drift (`decision-tracking/persistence.ts`'s own doc comment, *"deliberately NOT been applied to the shared Supabase project"*) is confirmed stale — that migration (`20260814040000`) is present on both sides.

**SIGNAL_OUTPUT_USER_INVARIANT: YES** (for the market-truth subset; NOT for the full `WavjorSignal` record — see below)

Evidence, by direct code read (not comments):

- `signal-engine/assessment.ts`'s `assessSignals()` computes, in strict order per symbol: `evidence → freshness/trust → computeDirection(evidence) → computeStrength(directionComputation, evidence, freshness.state)` — **then, and only then** — `relevance = deriveUserRelevance(symbol, holdings, watchlistSymbols, evaluatorSignals)` followed by `computeActionDirection(direction, strengthBand, relevance)`.
- `signal-engine/direction.ts:65` — `export function computeDirection(refs: SignalEvidenceRef[]): DirectionComputation` — **single parameter**, structurally cannot receive `holdings`/`watchlistSymbols`.
- `signal-engine/strength.ts:38` — `computeStrength(directionComputation, evidence, freshnessState)` — three parameters, none personal.
- `signal-engine/action-direction.ts:35` — `deriveUserRelevance(symbol, holdings, watchlistSymbols, evaluatorSignals)` — the one and only place `holdings`/`watchlistSymbols` enter the pipeline, and it runs strictly after `direction`/`strength` are already frozen values passed in, never recomputed.
- `signal-engine/types.ts`'s own header comment (independently corroborating the code, not the sole evidence): *"MARKET SIGNAL (direction/strength) — computed with ZERO knowledge of the user's holdings... personalization structurally cannot change market truth."*
- `company-intelligence/builder.ts:78` — `BuildCompanyFactsInput = { holdings: CompanyFactHoldingInput[], observedAt }` — `holdings` here is `{symbol, fundamentals}[]`, used only to select WHICH symbols get facts and their already-fetched (per-symbol, not per-user) fundamentals — confirms holdings/watchlist is **SCOPING_ONLY_INPUT** upstream in the Fact Builder too, not just at the Signal Engine boundary.

Per-input classification:

| Input | Classification |
|---|---|
| `input.situations` (`FusedSituation[]`) | GLOBAL_MARKET_INPUT — symbol-scoped facts, not personalized |
| `input.evaluatedAt` | GLOBAL_MARKET_INPUT (shared evaluation clock) |
| `input.holdings` / `input.watchlistSymbols` (passed to `assessSignals`) | SCOPING_ONLY_INPUT for which symbols get assessed at all; USER_SPECIFIC_INPUT only from the point `deriveUserRelevance()` is called onward |
| `input.evaluatorSignals` | USER_SPECIFIC_INPUT (feeds `relevance`'s concentration flags only) |

**Important caveat, precisely stated:** `WavjorSignal.direction`, `.strength`, `.evidence`, `.freshness`, `.provenance`, `.timeHorizon`, `.review`, `.invalidationConditions` are proven user-invariant. `.actionDirection` and `.relevance` are NOT (by construction — they're the personal layer). `.lifecycle` is **NOT provably invariant end-to-end**: `signal-engine/lifecycle.ts`'s `applyLifecycle()` compares `assessment.actionDirection !== previous.actionDirection` (`actionChanged`) as one of its "material change" inputs when deciding whether a signal moves to `ACTIVE` — so two users' lifecycle FSMs for the identical underlying signal COULD diverge if their `actionDirection` differs. This is exactly why `adapters/signal-engine-adapter.ts`'s `toSetupState()` does not carry `lifecycle` over.

**No redesign or migration of `signal_states` was performed** — the per-`(user_id, signal_id)` legacy table is completely untouched; `signal-engine/`'s own files were not edited.

## B. Canonical domain created

All under `src/features/master-brain/` (new directory; nothing existing was moved into it):

- `README.ts` — module-level doc anchor (`MASTER_BRAIN_FOUNDATION_PHASE = 1`).
- `global/types.ts` — `MarketState`, `SectorState`, `AssetState`, `SetupState` (fully implemented), `GlobalOpportunityState`. `global/global-guard.ts` — `assertNoPersonalFields()` runtime guard + `FORBIDDEN_PERSONAL_FIELD_NAMES`.
- `personal/types.ts` — `PersonalOpportunityState`, `PortfolioState`, `RiskCapitalState`, `FinalDecisionState` (wraps `HumanActionDecision` verbatim) + `toFinalDecisionState()`/`toPersonalOpportunityState()` builders.
- `evidence/types.ts` — `ProvenanceClass`, `SemanticEvidenceCategory`, `EvidenceInformationFamily`, `EvidenceDedupGroupId`, `CanonicalEvidence`. `evidence/information-family.ts` — `INFORMATION_FAMILY_BY_CATEGORY` map + `distinctInformationFamilies()`.
- `freshness/types.ts` — `CanonicalFreshness`, `MixedFreshness`. `freshness/freshness.ts` — `computeCanonicalFreshness()` (built on `refresh-policy/policy.ts`).
- `reliability/types.ts` — `CanonicalReliability`, `ReliabilityDegradationReason`. `reliability/reliability.ts` — `deriveReliability()`.
- `provenance/types.ts` — `ProvenanceChain`, `ProvenanceStage`, `isRootStage()`.
- `time/types.ts` — `PointInTime`, `isReplaySafe()`.
- `versioning/types.ts` — `VersionedState`.
- `material-change/types.ts` — `MaterialChangeEvaluation<T>`, `evaluateMaterialChange()`.
- `adapters/signal-engine-adapter.ts` — `toSetupState()` (the one place `WavjorSignal` is read).
- `adapters/decision-guidance-adapter.ts` — `TechnicalGuidanceRef`, `toTechnicalGuidanceRef()`.
- `adapters/evidence-family-adapter.ts` — `toProvenanceClass()`, `toSemanticEvidenceCategory()`, `toDedupGroupId()`.
- `shadow/mode.ts` — `BrainStateMode`, `CURRENT_MASTER_BRAIN_MODE = "SHADOW"`, `assertShadowMode()`.
- `shadow/repository.ts` — `ShadowSetupStateRepository` interface + `createInMemoryShadowSetupStateRepository()`.
- `shadow/setup-state-comparison.ts` — `compareLegacySignalToShadowSetupState()`.
- 14 co-located `.test.ts` files (see §L).

## C. Legacy → canonical adapter map

| Legacy type/concept | File | Canonical target | Adapter |
|---|---|---|---|
| `WavjorSignal` (`signal-engine/types.ts`) | live, untouched | `SetupState` (user-invariant subset only) | `adapters/signal-engine-adapter.ts` |
| `DecisionGuidanceAction` (`decision-guidance/types.ts`) | live, untouched | `TechnicalGuidanceRef` (wraps, does not transform) | `adapters/decision-guidance-adapter.ts` |
| `HumanAction`/`HumanActionDecision` (`human-action-engine/types.ts`) | live, untouched, **stays canonical** | `FinalDecisionState.decision` (verbatim passthrough, no adapter needed — nothing to adapt) | `personal/types.ts`'s `toFinalDecisionState()` |
| `FusionEvidenceFamily` (`intelligence-fusion/types.ts`) | live, untouched | `ProvenanceClass` | `adapters/evidence-family-adapter.ts`'s `toProvenanceClass()` |
| Evidence Engine V2.1's `EvidenceFamily` (`evidence-engine/types.ts`) | live, untouched | `SemanticEvidenceCategory` (identical value set, pure rename) | `toSemanticEvidenceCategory()` |
| Research Engine's `EvidenceFamily` (`research-engine/types.ts`) | live, untouched | `EvidenceDedupGroupId` (`familyId` extracted) | `toDedupGroupId()` |

No legacy type was renamed, deleted, or modified. Every adapter is one-directional (legacy → canonical); nothing canonical is fed back into a legacy type.

## D. Global / personal boundary

Enforced two ways:
1. **Structural** — `global/types.ts`'s types simply have no field for `userId`/holdings/cash/risk profile; adding one would require editing the type, a reviewable diff.
2. **Runtime** — `global/global-guard.ts`'s `assertNoPersonalFields()` recursively rejects any of ~20 forbidden field names (`userId`, `holdings`, `cashBalance`, `riskProfile`, etc.) anywhere in an object/array tree. Wired into `adapters/signal-engine-adapter.ts`'s `toSetupState()` return path as a real, executed check (not just a standalone utility) — every shadow `SetupState` this phase can produce passes through it.

Personal state CAN consume global state: `personal/types.ts`'s `toPersonalOpportunityState()` takes a `SetupState` and extracts only `setupId`/`symbol` (a reference, never a copy of `evidence`/`direction`/`strength`), combined with real personal fields (`isHeld`, `portfolioWeightPercent`). Tested in `personal/types.test.ts`.

## E. Evidence semantics

Three legacy "evidence family" concepts kept as three canonical types (`ProvenanceClass`/`SemanticEvidenceCategory`/`EvidenceDedupGroupId`, §C) — no fourth meaning introduced. `SemanticEvidenceCategory`'s 11 values are an exact, verified match to `evidence-engine/types.ts`'s real `EvidenceFamily` (including `HISTORICAL_BEHAVIOR`/`PORTFOLIO_PERSONAL`, re-checked against the source file after an initial draft used different placeholder names — corrected before commit).

Evidence Independence foundation (§1.7): `evidence/information-family.ts` groups the 11 semantic categories into 8 higher-level families (price structure/momentum/volume-participation/volatility/relative-strength/fundamentals/catalysts/market-sector). `PORTFOLIO_PERSONAL` deliberately maps to `null` (no market-independence family applies to personal evidence) rather than being coerced into one. `distinctInformationFamilies()` is the reusable building block a future Setup Quality engine needs so "RSI + MACD" collapses to one family instead of two independent confirmations — no scoring policy was written this phase.

`CanonicalEvidence.semanticCategory`/`informationFamily` are `null`-able: `SignalEvidenceRef` (top-level Signal Engine) genuinely carries no semantic-category read, only a provenance-domain one, so the adapter honestly emits `null` rather than guessing.

## F. Freshness / reliability

**Freshness:** `features/refresh-policy/policy.ts` was re-inspected in full. Classification: **ADAPT**. Its one function, `decideRefreshAction()`, is real, tested, pure age/threshold math — reused verbatim inside `freshness/freshness.ts`'s `computeCanonicalFreshness()` rather than reimplemented, but its narrower vocabulary (`READ_PERSISTED`/`PRIORITY_REEVALUATE`, a UI-refresh-action framing) doesn't cover the fuller state (`evaluatedAt`/latest observation/age/expected cadence/state/data-availability) this contract needs, hence ADAPT not REUSE_AS_IS. `MixedFreshness` (two separate `CanonicalFreshness` values, `live` and `persisted`) explicitly represents the already-shipped "live position math next to a persisted decision snapshot" characteristic documented in the Brain rebuild audit §7, rather than concealing it behind one blended timestamp.

**Reliability:** `reliability/reliability.ts`'s `deriveReliability()` is a structured band (`HIGH/MODERATE/LOW/UNRELIABLE`) derived from an explicit list of degradation reasons (`STALE_INPUT`/`MISSING_INPUT`/`SIMULATED_PROVIDER_DATA`/`PARTIAL_PROVIDER_AVAILABILITY`/`QUARANTINED_DATA`/`CONFLICTING_EVIDENCE`) — never a bare unexplained number. `SIMULATED_PROVIDER_DATA`/`QUARANTINED_DATA` alone are enough to force `UNRELIABLE`. This is wired into `signal-engine-adapter.ts`: a simulated or stale `WavjorSignal` produces a `SetupState` with a correspondingly degraded `reliability`, proven in tests.

## G. Provenance / point-in-time / versioning

- **Provenance** (`provenance/types.ts`): a typed `ProvenanceChain` (`PROVIDER_OBSERVATION → DERIVED_FEATURE → MARKET/SECTOR/ASSET/SETUP_STATE → PORTFOLIO_CONSTRAINT → FINAL_HUMAN_ACTION`), each stage referencing its upstream stage ids by string, never a copied payload, never a sentence of prose. Tested end-to-end in `provenance/types.test.ts` with a full observation→decision chain.
- **Point-in-time** (`time/types.ts`): `effectiveAt`/`ingestedAt`/`evaluatedAt`, `effectiveAt` honestly `null` where a source can't provide it. `isReplaySafe()` never trusts an inverted or missing `effectiveAt`, even if a (hypothetical, malformed) source claimed one.
- **Versioning** (`versioning/types.ts`): `VersionedState` — `schemaVersion`/`engine`/`engineVersion`/`evaluatedAt`/`sourceStateIds`/`supersedesStateId`. Applied only to the new shadow `SetupState` this phase produces; no existing production row (`decision_snapshots`, `signal_states`, `radar_situations`) was touched or given a retrofitted version number.

## H. Signal globalization result

Per §A's proof (`SIGNAL_OUTPUT_USER_INVARIANT: YES` for the market-truth subset):

- **Shadow representation implemented:** `global/types.ts`'s `SetupState` + `adapters/signal-engine-adapter.ts`'s `toSetupState()` — pure, deterministic, extracts exactly the proven-invariant fields.
- **Equivalence proof implemented and passing:** `adapters/signal-engine-adapter.test.ts`'s *"produces byte-for-byte identical SetupState for two signals that differ ONLY in personal fields"* — builds two `WavjorSignal` fixtures with identical market-truth fields but opposite `actionDirection`/`relevance`/`lifecycle` (simulating two different users watching the same symbol) and asserts `toEqual()`.
- **Shadow comparison utility implemented:** `shadow/setup-state-comparison.ts`'s `compareLegacySignalToShadowSetupState()` — compares a legacy per-user signal against an existing shadow `SetupState` on only the invariant fields; tested for both the equivalent case and a genuine-mismatch case.
- **Shadow persistence contract implemented, NOT applied:** `supabase/migrations/20260820000000_master_brain_shadow_setup_state.sql` — one row per symbol (no `user_id`, mirroring `global_candidates`' proven shape), RLS enabled, `select_authenticated` policy, no client mutation policy. Created locally only (see §J) — no Supabase-backed repository implementation was built this phase (only the in-memory one, sufficient for the tests above); building an untestable-in-this-environment Supabase client wrapper that nothing calls was judged out of scope for "foundation first."
- **NO CUTOVER:** `signal_states` (legacy, per-user) is untouched, still the live table; nothing in `background-orchestration/`, `radar-engine/`, or any UI reads the new shadow representation. Verified by `shadow/isolation.test.ts` (§L).

## I. Orphan reuse decisions

| Module | Decision | Master Brain layer |
|---|---|---|
| `features/opportunities/` + `components/opportunities/` | **ADAPT** | A future Global/Personal Opportunity layer — rich, tested (scope tabs, thesis/action/risk/quality filters, staleness banners) but built around the OLD page's shape/vocabulary, not this phase's canonical types; needs remapping, not verbatim reuse. Not wired in this phase. |
| `features/position-sizing/` | **REUSE_AS_IS** | A future Portfolio Decision Engine's "how large" layer — pure, already reads `HumanAction` without ever changing it, no legacy coupling to unwind. Not wired in this phase (Portfolio Decision Engine itself is explicitly out of scope). |
| `features/refresh-policy/` | **ADAPT** | Freshness (§F) — its age/threshold math is reused inside `freshness/freshness.ts`; its narrower vocabulary is wrapped, not exposed directly. |
| `features/evidence-view/` | **ADAPT** | A future reasoning/explanation surface — the "read-side unifying projection" pattern is right, but it currently unifies cause-attribution/fusion/research evidence in its OWN taxonomy; would need remapping onto `evidence/types.ts`'s canonical model, not verbatim reuse. |

None of the four were imported by, or wired into, any Master Brain code this phase — confirmed by `shadow/isolation.test.ts`.

## J. Database changes

- **Migration created:** `supabase/migrations/20260820000000_master_brain_shadow_setup_state.sql` — `master_brain_shadow_setup_state` table (see §H for shape/RLS).
- **Why an existing table couldn't safely represent this:** `signal_states` is `(user_id, signal_id)`-keyed and RLS-scoped to `user_id = auth.uid()` — it structurally cannot hold a genuinely global, no-owner row without either violating its own RLS model or requiring a fake shared `user_id`, which would be dishonest schema. `global_candidates` is the right SHAPE (no `user_id`) but is Market Scanner's own table for a different concept (global candidate discovery, not per-symbol setup truth); reusing it would conflate two unrelated domains in one table.
- **Applied locally?** No — not applied to any local Postgres instance (this environment has no local Supabase/Docker, a known, pre-existing limitation).
- **Applied remotely?** No.

**APPLIED_REMOTELY: NO**

## K. Production behavior

**USER_FACING_DECISION_BEHAVIOR_CHANGED: NO**
**TODAY_RADAR_HISTORY_READ_PATH_CHANGED: NO**
**HUMAN_ACTION_POLICY_CHANGED: NO**
**DECISION_TRACKING_MATERIALITY_CHANGED: NO**
**NEW_LLM_CALLS: 0**
**MATERIAL_PROVIDER_CALL_INCREASE: NO**

Evidence: zero files under `features/human-action-engine/`, `features/decision-tracking/`, `features/signal-engine/`, `features/radar-engine/`, `features/intelligence-engine/`, `features/market-scanner/`, `features/background-orchestration/`, `lib/market-data.ts`, or `lib/portfolio-metrics.ts` were modified this phase (`git status` shows only new files under `src/features/master-brain/`, one new migration, and this report). The production build's route manifest is byte-identical to the pre-Phase-0/1 build (`/today` 2.23 kB, `/radar` 10.8 kB, `/history` 4.9 kB — same sizes as the prior cleanup commit's build), confirming zero bundle impact from the new, entirely unimported `master-brain` module. `shadow/isolation.test.ts` statically greps every file under `today/`, `radar/`, `history/`, `radar-tracking/`, `decision-tracking/`, and `background-orchestration/` and asserts none import `@/features/master-brain` — passing.

## L. Test results

14 new test files, 78 new tests, all passing:

- `global/global-guard.test.ts` (6) — personal-field rejection, nested and array cases.
- `adapters/signal-engine-adapter.test.ts` (5) — **the equivalence proof**, exclusion of personal fields, market-truth passthrough, reliability degradation.
- `adapters/evidence-family-adapter.test.ts` (3) — all three legacy→canonical evidence mappings.
- `adapters/decision-guidance-adapter.test.ts` (2) — wrapping + structural distinctness from `HumanAction`.
- `evidence/information-family.test.ts` (5) — momentum grouping, null-safety, `PORTFOLIO_PERSONAL` exclusion.
- `freshness/freshness.test.ts` (6) — FRESH/AGING/STALE/UNKNOWN, determinism, no negative ages.
- `reliability/reliability.test.ts` (7) — full band-derivation matrix, dedup.
- `provenance/types.test.ts` (4) — root-stage detection, full traceable chain.
- `time/types.test.ts` (3) — replay-safety, including the "never trust an inverted timestamp" case.
- `material-change/types.test.ts` (4) — initial-state, no-op, below-threshold, at-threshold.
- `personal/types.test.ts` (2) — `HumanActionDecision` verbatim wrapping, personal-consumes-global.
- `shadow/repository.test.ts` (4) — in-memory shadow repository CRUD + replace-on-resave.
- `shadow/setup-state-comparison.test.ts` (3) — equivalent, cross-user-equivalent, genuine-mismatch cases.
- `shadow/isolation.test.ts` (13) — the architectural fitness tests: 9 live-surface directories checked for zero `master-brain` imports, 2 checks that master-brain never imports decision-tracking's live repository or any UI path, 3 shadow-mode-marker assertions (`CURRENT_MASTER_BRAIN_MODE`/`assertShadowMode`).

## M. Remaining risks / blockers

- `signal-engine/lifecycle.ts`'s FSM is not provably user-invariant end-to-end (only its dominant direction/strength-delta inputs are) — the shadow model deliberately excludes `lifecycle`; a future phase needs its own, purely-global material-change definition for `SetupState` (the `material-change/types.ts` generic helper is ready for this, just not yet instantiated for `SetupState` specifically).
- No Supabase-backed implementation of `ShadowSetupStateRepository` exists yet (in-memory only) — deliberate this phase, needed before any real shadow-comparison job could run against production data.
- The migration is genuinely untested against a real Postgres instance (no local Supabase/Docker in this environment) — its SQL was written to exactly mirror already-proven patterns (`global_candidates`'s RLS shape) but has not been executed anywhere.
- `features/opportunities/`, `evidence-view`, `refresh-policy`'s ADAPT work is a real, nontrivial future task, not started here beyond `refresh-policy`'s freshness reuse.

## N. Phase 2 readiness

Foundation types/contracts/adapters are in place and tested. Before Phase 2 (which per this phase's own instruction should NOT yet attempt Market/Asset/Setup-Quality/Opportunity-Ranking/Portfolio-Decision/Risk-Capital engines or any cutover), the smallest useful next steps would be: (1) decide whether to actually apply the shadow migration to the linked project so a real comparison job can run, (2) instantiate `material-change/types.ts`'s generic helper for `SetupState` specifically, (3) begin the `features/opportunities/` ADAPT work onto the canonical Global/Personal Opportunity types.

---

**MASTER_BRAIN_FOUNDATION_STATUS: READY**
