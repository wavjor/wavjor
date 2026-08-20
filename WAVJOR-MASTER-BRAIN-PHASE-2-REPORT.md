# Wavjor Master Brain — Phase 2 Report

Setup State + Material Change + Opportunity/Evidence Adaptation. Local commit base: `7f8fa39` (Phase 0–1), on top of `eaed917` (legacy cleanup). Neither rewritten. This phase adds one new local commit, still not pushed; `origin/main` remains two commits behind after this phase (three, once this one is committed).

Phase 0–1 was re-read in full before any Phase 2 code was written (§2.1) — no parallel replacement was created for any existing contract; every extension below is additive to the exact file that already owned the concept.

---

## A. SetupState implementation

**Files:**
- `src/features/master-brain/global/types.ts` — extended (not replaced) `SetupState` with two new fields: `provenance: SourceProvenanceStatus` and `stateHash: string`, plus `evidenceInformationFamilies: EvidenceInformationFamily[]`.
- `src/features/master-brain/global/setup-state-hash.ts` (new) — `computeSetupStateHash()`.
- `src/features/master-brain/global/setup-state-material-change.ts` (new) — `evaluateSetupStateMaterialChange()`, `isSetupStateMaterialChange()`.
- `src/features/master-brain/adapters/signal-engine-adapter.ts` — extended `toSetupState()` to populate the three new fields.

**A real gap found and closed:** Phase 0–1's `SetupState` type never actually carried `provenance`, even though Phase 0 had already proven it user-invariant and the adapter's own doc comment claimed to map it. This was a genuine oversight (caught by re-reading Phase 0–1's files per §2.1, not by the original author noticing it) — fixed by adding the field and wiring `signal.provenance` into it verbatim (no re-derivation, no upgrade).

**Global-only proof:** `SetupState` has no `userId`/holdings/cash/position/risk-preference field — enforced structurally (the type simply has none) and at runtime (`toSetupState()`'s return value is passed through `assertNoPersonalFields()` before returning, unchanged from Phase 0–1, now also covering the two new fields). `shadow/isolation.test.ts` and `global/global-guard.test.ts` (Phase 0–1, unmodified) still pass over the extended type.

**Required conceptual fields, all present:** asset identity (`setupId`, `symbol`), `evaluatedAt` (`version.evaluatedAt`), direction, strength (score + band), time horizon, evidence references (`evidence: CanonicalEvidence[]`), evidence-independence metadata (`evidenceInformationFamilies`), freshness, reliability, provenance, state/schema/engine version (`version: VersionedState`), source state references (`version.sourceStateIds`), and semantic-identity hash (`stateHash`). No speculative numeric field (e.g. a fabricated "quality score") was added — every field maps to something a real upstream engine already computed.

---

## B. Signal → Setup equivalence

Verified by `adapters/signal-engine-adapter.test.ts` (unchanged core proof from Phase 0, still passing) and the new, per-field `shadow/setup-state-comparison.ts`'s `runShadowEquivalenceHarness()`, exercised across 9 fixtures (bullish, bearish, neutral/weak, stale data, partial evidence, simulated/degraded data, conflicting evidence, a genuine cross-field mismatch, and an explicit lifecycle-status check) in `shadow/setup-state-comparison.test.ts`:

- **DIRECTION:** EQUIVALENT (verified across all 9 fixtures)
- **STRENGTH:** EQUIVALENT
- **EVIDENCE:** EQUIVALENT (evidence-id-set comparison, order-independent)
- **FRESHNESS:** EQUIVALENT (data-availability dimension — the one Phase 0 proved invariant; the derived `state`, e.g. STALE/FRESH, additionally depends on `evaluatedAt`, which is a caller-supplied clock, not a legacy-signal field, so it's out of scope for this specific field-equivalence check)
- **PROVENANCE:** EQUIVALENT (now that the field actually exists on `SetupState` — see §A)
- **TIME_HORIZON:** EQUIVALENT
- **LIFECYCLE: INTENTIONALLY_EXCLUDED** — every harness run reports this status for `lifecycle`, never `EQUIVALENT` or `MISMATCH`; verified explicitly in a dedicated test asserting the status is neither of the other two.

---

## C. Material change

**Exact rules (material — any ONE is sufficient):**
1. `direction` changed.
2. `strengthBand` crossed (any band-to-band move).
3. `strengthScore` moved ≥ `SETUP_MATERIAL_STRENGTH_SCORE_DELTA` (15, an independently-declared policy constant — not imported from `signal-engine/lifecycle.ts`'s own identical-valued constant, so the two can diverge without either silently affecting the other).
4. `timeHorizon` changed.
5. `reliability.band` crossed (any band-to-band move).
6. `freshness.state` transitioned into or out of `STALE` specifically (FRESH↔AGING alone is NOT material — only STALE is treated as "action-relevant").
7. The evidence **set** (by `evidenceId`) changed — an item added or removed.

**Exact non-material rules:**
- The very first evaluation of a setup (`previous === null`) — never a "change".
- `evaluatedAt`/persistence-metadata-only differences — the hash excludes them, so `isEqual` treats these as identical.
- Evidence array reordering with the same semantic set — the hash sorts evidence fingerprints before hashing.
- A strength-score move strictly below 15 within the same band.
- A freshness transition between FRESH and AGING (neither STALE).

**Semantic hashing:** `computeSetupStateHash()` reuses `research-engine/hash.ts`'s existing `hashString()` (djb2 variant) — no new hashing algorithm, no `node:crypto` introduced. Hashes over: `setupId`, `symbol`, `direction`, `strengthScore`, `strengthBand`, `timeHorizon`, sorted `invalidationConditionTypes`, `provenance`, sorted `evidenceInformationFamilies`, and a sorted list of per-evidence-item fingerprints (`evidenceId|relationship|provenanceClass|semanticCategory|reliability|isEvidentiary`, deliberately excluding each item's own `observedAt`/`effectiveAt`). Excludes `freshness`/`reliability`/`point`/`version` entirely — **which is why `isEqual` in `setup-state-material-change.ts` also separately compares `freshness.state`/`reliability.band`**, a real bug caught and fixed during this phase's own test-writing: a hash-only `isEqual` would have made a reliability- or freshness-only transition silently invisible to the materiality check (§2.4's own required test — "reliability/freshness boundary transitions" — is what caught this). The hash is proven, not just asserted: 7 dedicated tests (`setup-state-hash.test.ts`) cover determinism, order-independence, timestamp-independence, and that a genuinely different symbol/direction/evidence-set produces a different hash. The hash is explicitly NOT the materiality policy — `setup-state-material-change.ts`'s own doc comment states this, and `isEqual` demonstrates it (hash equality alone is necessary but not sufficient for "unchanged").

---

## D. Shadow persistence

**Schema:** `supabase/migrations/20260820000000_master_brain_shadow_setup_state.sql` (the same file created in Phase 1, extended this phase — not a new file, since it was still unapplied and the two tables are one cohesive concern, mirroring `signal_states`+`signal_history` living in one migration file). Two tables:
- `master_brain_shadow_setup_state` — one row per symbol (current state), now including a `state_hash` column + index.
- `master_brain_shadow_setup_state_history` (new this phase) — append-only, one row per MATERIAL transition only.

**RLS:** both tables have RLS enabled, `select` open `to authenticated` (`using (true)` — genuinely global, no `user_id` anywhere, mirrors `global_candidates`' proven shape), no insert/update/delete policy for `anon`/`authenticated` — service-role writes only, following the established convention exactly.

**Repository:** `shadow/repository.ts`'s `ShadowSetupStateRepository` interface extended with `appendHistoryEvent()` (idempotent by `eventId`) and `listHistoryForSymbol()`; the in-memory implementation is the only one that exists (no Supabase-backed implementation this phase either — see §I for why).

**Whether wired into orchestration:** Type-level and call-site YES, real-production-injection NO. `background-orchestration/user-pipeline.ts`'s `UserPipelineDependencies` gained an optional `runShadowSetupStateGeneration` hook, called best-effort immediately after Signal's stage completes (reusing `signalResult.signals`, no new provider call). `background-orchestration/persistence.ts` and `service.ts` — the actual production dependency construction — do **not** import `master-brain` or populate this hook (verified by a dedicated isolation test reading both files' raw content and asserting neither string appears). This was a deliberate, documented judgment call, not an oversight: with `REMOTE_MIGRATION_APPLIED: NO` and no Supabase-backed repository implementation, wiring a real call into `persistence.ts` today would either be inert or would fail on every single production orchestration tick against a table that doesn't exist remotely — neither outcome is worth the risk of touching a live, sensitive file for zero present benefit. The hook exists so a later phase's "apply migration + build Supabase-backed repo" work doesn't also require re-touching `user-pipeline.ts`'s own sequencing/failure-isolation logic.

---

## E. Opportunities ADAPT

**Reused (as a pattern, adapted onto canonical types, in `adapters/opportunities-adapter.ts`):**
- `service.ts`'s `classifyPresentationTier()` two-tier classification concept → `classifySetupPresentationTier()`, driven by `SetupState.strengthBand === "STRONG"` instead of `decisionGuidance.setupQuality.band`. Explicitly documented that these are two *different* underlying quality signals — the TWO-TIER PATTERN is what's reused, not a claim that the two bands mean the same thing.
- `service.ts`'s `isActiveQualifyingSituation()` eligibility-gate concept → `isEligibleSetupCandidate()`, checking canonical provenance/reliability/freshness instead of `RadarSituationRecord`'s personal lifecycle/thesis fields (which `SetupState` doesn't have).

**Rejected:** `fusion.ts`'s `applyRadarFusion()` (folding multiple same-symbol `RadarSituationRecord`s — one per `situationType` — into one card). The problem it solves doesn't recur at the `SetupState` layer: the top-level Signal Engine already produces exactly one `WavjorSignal` per symbol (`signalId: "sig:asset:<SYMBOL>"`), so a `SetupState` list is already deduplicated per symbol by construction. Documented in the adapter's own top comment rather than silently skipped.

**Remains future work:** all ranking/scope/sort logic (`OpportunitiesQuery`, `OpportunityScope`, discovery-feed ranking) — these operate on personal relevance/scores, explicitly out of scope for this phase's global-only `SetupState` work; belongs in a future Personal/Global Opportunity engine. No ranking weight, capital allocation, personal opportunity score, or BUY policy was invented.

---

## F. Evidence-view ADAPT

`adapters/evidence-view-adapter.ts`'s `buildCanonicalEvidenceView()` — a pure read-side projection over `CanonicalEvidence[]`, grouping by `relationship` (supporting/contradicting/neutral) and surfacing distinct `provenanceClass`/`semanticCategory`/`informationFamily` values, mirroring `evidence-view/builder.ts`'s own role ("a projection, never a new source of truth") but built on the canonical model instead of `RadarSituationRecord`'s `cause`/`thesis`/`decisionGuidance` overlays (which `SetupState` doesn't carry).

**Confirmation no fourth taxonomy was added:** every classification field in `CanonicalEvidenceView` (`provenanceClasses`, `semanticCategories`, `informationFamilies`) is typed directly as `evidence/types.ts`'s existing `ProvenanceClass`/`SemanticEvidenceCategory`/`EvidenceInformationFamily` — no new enum, no new grouping concept was declared in this file. The three-way separation (semantic category / provenance class / dedup grouping) the legacy module never had to maintain (its one taxonomy conflated all three) is preserved here as three explicitly distinct fields.

**Legacy consumers:** `features/evidence-view/builder.ts`/`types.ts` are completely untouched (not read-modified, not imported by the new adapter) — any existing caller keeps working exactly as before.

---

## G. Refresh-policy ADAPT

`freshness/setup-state-refresh.ts`'s `decideSetupStateRefresh()` — a thin wrapper calling `refresh-policy/policy.ts`'s `decideRefreshAction()` directly against `SetupState.version.evaluatedAt`. Answers exactly the two questions §2.13 named ("is this fresh enough" / "should this be prioritized"), returns a decision only — no scheduler, no queue, no loop over users. `background-orchestration`'s existing cadence/claim-lease machinery remains the sole scheduler; this function is not called from anywhere in the live pipeline.

---

## H. Failure isolation

Three independent layers:
1. `shadow/setup-state-shadow-service.ts`'s `runShadowSetupStateGeneration()` wraps **each signal individually** in try/catch — one symbol's adapter or repository failure increments a `failures` counter and logs, never throws, never stops the rest of the batch.
2. `user-pipeline.ts`'s call site wraps the ENTIRE shadow-generation call in its own try/catch, logs, and continues — Radar (the next real stage) always runs regardless of shadow outcome.
3. Tests prove both layers: a malformed signal object that throws inside the adapter (`signal-engine-adapter.ts`) is isolated (`setup-state-shadow-service.test.ts`); a repository method that rejects is isolated (same file); and at the pipeline level, an injected `runShadowSetupStateGeneration` that always throws still yields `run.status === "SUCCEEDED"` with Radar's own situations persisted normally (`user-pipeline.test.ts`).

No mock/fallback decision pollution: `toSetupState()` copies `signal.provenance`/`signal.isSimulated` verbatim into `SetupState.provenance`/the reliability degradation list — a simulated or non-evidentiary legacy signal always produces a correspondingly degraded canonical `reliability.band` (`SIMULATED_PROVIDER_DATA` forces `UNRELIABLE`, per `reliability.ts`'s existing Phase 0–1 rule, unchanged this phase), never a silent upgrade.

---

## I. Database changes

**Migrations created:** one file, extended this phase: `supabase/migrations/20260820000000_master_brain_shadow_setup_state.sql` (now defines both `master_brain_shadow_setup_state` and `master_brain_shadow_setup_state_history`).

**Local test status:** not executed against a real Postgres instance — this environment has no local Supabase/Docker (a pre-existing, documented limitation, unchanged since Phase 0–1). The SQL was written to exactly mirror the already-proven `global_candidates` RLS shape rather than a novel pattern, which is the best available substitute for direct execution in this environment.

**Remote apply status:** not applied.

**REMOTE_MIGRATION_APPLIED: NO**

---

## J. Production behavior

**USER_FACING_DECISION_BEHAVIOR_CHANGED: NO**
**TODAY_RADAR_HISTORY_READ_PATH_CHANGED: NO**
**HUMAN_ACTION_POLICY_CHANGED: NO**
**DECISION_TRACKING_MATERIALITY_CHANGED: NO**
**SMART_ALERT_BEHAVIOR_CHANGED: NO**
**NEW_LLM_CALLS: 0**
**MATERIAL_PROVIDER_CALL_INCREASE: NO**

Evidence: zero files under `features/human-action-engine/`, `features/decision-tracking/`, `features/signal-engine/` (its own logic — only `user-pipeline.ts`, which orchestrates it, was touched), `features/radar-engine/`, `features/intelligence-engine/`, `features/market-scanner/`, portfolio RPCs, `lib/market-data.ts`, `lib/portfolio-metrics.ts`, or any RLS/RBAC policy for an EXISTING table were modified. `background-orchestration/user-pipeline.ts` gained one new OPTIONAL, undefined-by-default parameter and a best-effort call site guarded by `if (deps.runShadowSetupStateGeneration)` — every pre-existing caller/test that doesn't inject it (which is all of them, including the real `persistence.ts`) executes byte-for-byte the same code path as before. The production build's route manifest and page sizes are unchanged from the Phase 0–1 build (`/today` 2.23 kB, `/radar` 10.8 kB, `/history` 4.9 kB, `/api/internal/orchestration/run` 184 B).

---

## K. Test results

Full suite: **369 test files, 4034 tests, all passing** (up from Phase 0–1's 363 files / 3973 tests — 6 new files, 61 net new tests; no existing test was deleted or modified to force a pass). Typecheck clean. Lint clean (13 pre-existing, unrelated warnings — same set as Phase 0–1). Build green, 41 routes, sizes unchanged.

New/extended this phase:
- `global/setup-state-hash.test.ts` (7) — determinism, order/timestamp independence, genuine-difference detection.
- `global/setup-state-material-change.test.ts` (14) — every material and non-material rule in §C, individually.
- `shadow/setup-state-comparison.test.ts` (rewritten, 9) — the full fixture set required by §2.9.
- `shadow/repository.test.ts` (extended, +4) — history append/read/idempotency/per-symbol scoping.
- `shadow/setup-state-shadow-service.test.ts` (new, 5) — end-to-end generation, idempotency, material-transition history, per-signal failure isolation, per-repository-call failure isolation.
- `adapters/opportunities-adapter.test.ts` (new, 9) — tier classification (no fabricated third tier) + eligibility gate.
- `adapters/evidence-view-adapter.test.ts` (new, 6) — relationship grouping, taxonomy reuse, evidentiary aggregation.
- `freshness/setup-state-refresh.test.ts` (new, 3).
- `background-orchestration/user-pipeline.test.ts` (extended, +4) — the shadow hook's absence-is-safe, presence-receives-real-data, failure-isolation, and non-blocking-of-Radar behaviors, using the file's own existing harness.
- `shadow/isolation.test.ts` (extended) — the refined, more precise safety boundary (see §D and the note in that file itself).

No external provider call appears in any test — every fixture is a hand-built literal (`WavjorSignal`/`SignalEvidenceRef`), confirmed by inspection (no `fetch`/`getQuotes`/HTTP mock needed in any new test file beyond what the pre-existing `user-pipeline.test.ts` harness already mocked).

---

## L. Remaining risks

- The shadow migration remains genuinely untested against a real Postgres instance (§I) — a real `supabase db reset`/local apply, when Docker becomes available, is the natural next verification step before ever considering a remote apply.
- No Supabase-backed `ShadowSetupStateRepository` implementation exists — the shadow generation hook is fully wired at the type/call-site level in `user-pipeline.ts` but cannot do anything useful in a real deployment until both this and the migration exist. This is a known, bounded gap, not a hidden one.
- `isSetupStateMaterialChange()`'s exact thresholds (strength delta 15, "only STALE is action-relevant") are reasonable, documented, independent policy choices — not derived from any user-specified number — and may need revisiting once real shadow data exists to look at.
- The `opportunities`/`evidence-view` adapters are intentionally partial (§E/§F) — real future work remains before either could support a genuine Global/Personal Opportunity surface.

---

## M. Phase 3 readiness

The natural next-smallest steps, none started here: (1) decide whether to apply the shadow migration remotely and build the Supabase-backed repository so `runShadowSetupStateGeneration` can actually be injected into `persistence.ts` for real; (2) begin a genuine Personal/Global Opportunity engine consuming `personal/types.ts`'s `PersonalOpportunityState` + this phase's `SetupState`; (3) revisit `evaluateSetupStateMaterialChange()`'s thresholds against real shadow data once it exists.

---

**MASTER_BRAIN_PHASE_2_STATUS: READY**

No safety boundary is unresolved: production behavior is unchanged (§J, verified), shadow generation is real but genuinely inert in production today (§D, verified by a dedicated isolation test reading the actual production wiring files), failure isolation is implemented and tested at two independent layers (§H), and no migration was applied remotely (§I). The remaining gaps (§L) are bounded, known, and do not represent an unresolved safety question — they are simply the next phase's starting point.
