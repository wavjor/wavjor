# Position Protection & Decision Tracking V1 — Final Report

## Phase 1 audit findings (answered before writing any new persistence)

- **Where is current thesis state stored?** Nowhere durably comparable. `RadarSituationRecord.thesis` (`ThesisSnapshot`) is recomputed fresh every Radar evaluation from `thesis-lifecycle/builder.ts`, itself comparing against the *previous* `RadarSituationRecord` — but that's `ThesisState` (EARLY_SETUP/CONFIRMING/CONFIRMED/…), not Evidence V2.2's richer `ThesisHealth` (score/state/trend). V2.2's `computeThesisHealth()` has always been called with `previous: null` in production (`human-action-engine/from-radar-situation.ts`), so `trend` was always `"STABLE"` and `materiality` always `null` — a documented gap from Action-First UX V1.
- **Is any prior ThesisHealth already indirectly available?** No.
- **Is previous technical `DecisionGuidanceAction` persisted?** No — recomputed fresh every Radar run, no history.
- **Is `HumanActionDecision` currently persisted anywhere?** No — computed on demand at page-load time only (`background-intelligence/actions.ts`), never written to durable storage.
- **Is P/L computed or stored?** Computed live per request from `portfolio_holdings` (`PositionContext.unrealizedPLPercent`), never persisted as a time series.
- **Is there an existing event/history table that should be reused?** `radar_history` (Radar Engine V1) is the closest precedent — append-only, immutable, per-`radarSituationId`. It was **not** reused directly: a Radar *situation* is ephemeral (NEW → …→ RESOLVED/INVALIDATED) and a symbol can have zero situations in a given run even though the user still holds it with a perfectly boring, healthy HOLD — decision state needs to persist for the full holding period independent of whether a situation currently exists. Reusing `radar_situations` would also conflate "what changed in the market" with "what should the user do," a distinction this codebase deliberately keeps separate everywhere else (Radar vs. Decision Guidance vs. Human Action Engine are three separate layers on purpose).
- **Can `RadarSituationRecord` safely carry a compact decision snapshot?** Structurally yes (it's already per-user via the `radar_situations` primary key), but semantically no for the reason above — a new, symbol-keyed (not situation-keyed) table pair was the right call.

**Conclusion:** a new table pair was justified, mirroring the exact `radar_situations`/`radar_history` current-state + append-only-history pattern that Radar Engine V1 already proved out.

## Core deliverable: `src/features/decision-tracking/`

- `types.ts` — `DecisionSnapshot` (one per user+symbol, version-numbered), `DecisionTransition` (append-only, material-only), `DecisionEventReasonCode` (23 codes, deliberately small vocabulary), `DecisionEventSeverity`, `ProfitState`/`classifyProfitState`.
- `transition.ts` — `compareDecisionSnapshots()`: the pure comparison at the heart of this phase. **Materiality rule (Phase 4): material ⇔ `action` changed, full stop.** A confidence wobble or internal health drift that doesn't flip the action updates the snapshot but never creates history (Phase 9/33/40). Deterministic severity (Phase 5), reason-code derivation (Phase 23), recovery detection (Phase 19/22/50), and honest first-evaluation baseline (Phase 8: `from: null`, `reasonCodes: ["INITIAL_STATE"]`, never fabricated deterioration).
- `snapshot-builder.ts` — `buildDecisionSnapshot()` (from a `HumanActionDecision` + previous snapshot + profile → `DecisionSnapshot`, tracking `actionChangedAt`/`thesisChangedAt`/`positionContextChangedAt` separately per Phase 34), `buildProfileFingerprint()` (Phase 42 — profile-driven vs. market-driven change detection without persisting the whole profile), and the bridge functions back into the Human Action Engine's own pre-existing (previously unused) `HumanActionDecisionSnapshot`/`ThesisHealthComparisonInput` shapes.
- `presentation.ts` — `buildDecisionTransitionPresentation()` (Phase 47): `null` for a non-material transition, plain-language `"Hold → Consider reducing"` otherwise. Never a raw enum.
- `in-memory-repository.ts` / `repository.ts` / `persistence.ts` — the storage boundary, exactly mirroring `radar-engine`'s three-file split. Out-of-order safety (Phase 38) and idempotency (Phase 39) are interface-level guarantees both implementations honor identically (proven in `in-memory-repository.test.ts`; the Supabase implementation uses a version-guarded conditional UPDATE-then-INSERT for snapshots and a swallowed unique-violation for events).
- `service.ts` — `runDecisionTracking()`: the orchestrating entry point, same fail-closed discipline as `radar-engine/service.ts` (load previous state → evaluate → persist ONLY if the read genuinely succeeded → report `persisted`/`warnings` honestly, never throw).
- `recent-transitions.ts` — the one, minimal read-side presentation hook (Phase 27/28).
- `test-fixtures.ts` — test-only, never imported by production code.

## Human Action Engine change

`human-action-engine/from-radar-situation.ts`'s `buildThesisContext()` now accepts an optional `previousThesisHealth: ThesisHealthComparisonInput | null` (default `null`, i.e. today's exact behavior) and threads it into `computeThesisHealth()`. This is the one-line fix that finally makes `trend`/`materiality`/hysteresis real instead of always `"STABLE"`/`null` — verified directly in `from-radar-situation.test.ts`'s new test ("threads a real previousThesisHealth… producing a genuine trend").

**Scope decision, documented honestly:** only the score-level `ThesisHealthSnapshot` fields are persisted on `DecisionSnapshot` (score, state, agreement score/band, coverage count, contradiction severity) — not `EvidenceFamilyState[]`. This means `rapidDeterioration`'s family-flip detection path and per-family change-reason text (`buildFamilyChangeReasons`) don't have real prior data to compare against yet; the severity-rank-jump path of `rapidDeterioration` and the score/agreement/severity-delta change-reason text are unaffected and produce real output. This follows the task's own instruction ("do not persist giant duplicated EvidenceBundles unless required") and its own conceptual `DecisionSnapshot` shape, which likewise omits family-level state.

## Orchestration integration (Phase 35/36)

`background-orchestration/user-pipeline.ts` gained two optional, always-used-together injected dependencies (`loadHumanActionContext`, `runDecisionTracking`) — absent (every pre-existing test) skips decision tracking entirely, zero behavior change. When present, it runs **after** Radar's own successful persist, evaluating only the `RadarSituationRecord[]` Radar itself touched this run (owned positions + decision-guidance-bearing unowned symbols). It is wrapped in its own try/catch with the exact same "best-effort, never fails the pipeline" discipline the codebase already applies to Thesis Lifecycle/Personal Relevance/Decision Guidance's own additive passes inside `radar-engine/service.ts` and to Background Intelligence notification materialization inside `background-orchestration/persistence.ts` — a decision-tracking failure can never corrupt or block the production-critical Signal+Radar persistence that already succeeded. Both the `PERIODIC` and `CHANGE_DRIVEN`/`BOOTSTRAP` trigger reasons flow through this exact same `runUserPipeline` call — there is no second, parallel decision-history code path.

Production wiring lives in `background-orchestration/persistence.ts`'s `getBackgroundUserPipeline()`, reusing the already-existing sessionless `loadHumanActionWiringContext()` (Action-First UX V1) with the service-role client, and a real `createSupabaseDecisionTrackingRepository`.

**Scoping decision:** a symbol with zero Radar situations in a given run is a symbol Radar itself found nothing new about — this module does not create a parallel per-holding evaluation trigger with its own cadence. A fully quiet owned position won't get an `INITIAL_STATE` baseline until Radar first creates a situation for it. This is intentional (avoids duplicating Radar's own cadence/dedup logic), documented as a REMAINING_GAP below.

## Minimal presentation hook (Phase 27/28/47) — genuinely additive, no redesign

`RadarIntelligencePresentation` gained one more optional field, `recentTransition: DecisionTransitionPresentation | null`, populated the same way `humanAction`/`thesisHealth` were in Action-First UX V1 (an optional context parameter, `null` when omitted or on failure). `background-intelligence/actions.ts` loads it best-effort, isolated from the main try/catch, in parallel with the existing Human Action context load. The Wavjor Radar card gained exactly one conditional line: `"Changed from {previous action}"` under the existing Human Action block. Nothing else was touched.

## Structural safety proofs

- `git diff --stat` against `discovery-feed/`, `thesis-lifecycle/interpreter.ts`, `cause-attribution/`, `decision-guidance/`, `evidence-engine/thesis-health.ts`, `evidence-engine/health-types.ts`, `radar-engine/lifecycle.ts`, `radar-engine/assessment.ts` — **empty**.
- `grep -rl "openai|OpenAI|getProvider|AiProvider"` across every new/changed file — **zero matches**.
- `git diff --stat` against pg_cron/scheduler-policy/cadence files — **empty**. No new cron, no cadence change.
- `git status --short supabase/migrations/` — exactly one new, untracked file. No existing migration touched.

---

# FINAL REPORT

```
POSITION_PROTECTION_COMPLETE: YES

DECISION_SNAPSHOT: PASS
DECISION_TRANSITION: PASS

PERSISTENCE_MODEL:
  decision_snapshots — one row per (user_id, symbol), version-guarded conditional
  upsert (out-of-order safe). decision_events — append-only, idempotent insert
  keyed by deterministic "<userId>:<symbol>:t:<version>". Exactly mirrors the
  proven radar_situations/radar_history split.

CURRENT_SNAPSHOT_PERSISTED: YES
MATERIAL_HISTORY_PERSISTED: YES
NO_OP_HISTORY_SPAM: PASS
FIRST_EVALUATION_SAFE: PASS

PREVIOUS_THESIS_HEALTH_AVAILABLE: YES
PREVIOUS_HUMAN_ACTION_AVAILABLE: YES

HOLD_TO_REDUCE: PASS
REDUCE_TO_SELL: PASS
REDUCE_TO_HOLD_RECOVERY: PASS
WAIT_TO_BUY: PASS
BUY_TO_WAIT: PASS (unit-tested in transition.test.ts; not re-run in the Phase 51
                    acceptance chain, which exercises WAIT->WAIT->CONSIDER_BUYING)

PROFIT_PROTECTION: PASS
LOSS_PROTECTION: PASS (transition.test.ts + profit-loss-protection.ts, pre-existing
                        and reused unchanged)
FIXED_PROFIT_RULE: NO
FIXED_STOP_LOSS_RULE: NO
PROFILE_PREFERENCE_AWARE: YES (PROTECT_EARLY/BALANCED/LET_WINNERS_RUN reduce-trigger
                                floors, reused unchanged from Decision Guidance V2;
                                PROFILE_POLICY_CHANGED reason code added this phase)
OWNERSHIP_CHANGE_SAFE: YES (POSITION_OPENED/POSITION_CLOSED reason codes, tested)
COST_BASIS_CHANGE_SAFE: YES (COST_BASIS_BECAME_KNOWN reason code, tested)
P_L_AWARE: YES

OUT_OF_ORDER_SAFE: PASS
IDEMPOTENCY: PASS
CROSS_USER_ISOLATION: PASS

PERIODIC_USER_EVALUATION_INTEGRATED: YES
EVENT_TRIGGERED_EVALUATION_INTEGRATED: YES (same runUserPipeline call, both
                                              CHANGE_DRIVEN and BOOTSTRAP trigger
                                              reasons)
NEW_CRON: NO
NEW_PROVIDER_CALLS: 0
NEW_LLM_CALLS: 0
N_PLUS_ONE: NO (previous snapshots batch-loaded once per run via
                 listLatestSnapshots; snapshots/events persisted without
                 additional reads)

SMART_ALERTS_IMPLEMENTED: NO (query surface — listRecentEvents by symbol/severity/
                                since — exists and is tested, but no notification/
                                alert is wired to it)
DASHBOARD_REDESIGNED: NO (one conditional line added to the existing Human Action
                           block on the Wavjor Radar card)
SETUP_QUALITY_CHANGED: NO
ACTION_CONFIDENCE_CHANGED: NO
EVIDENCE_ENGINE_CHANGED: NO
HUMAN_ACTION_POLICY_CHANGED: MINIMAL_TEMPORAL_ENABLEMENT (one optional parameter
                                                            added to from-radar-
                                                            situation.ts; zero
                                                            change to action-policy.ts,
                                                            profit-loss-protection.ts,
                                                            stability.ts, or
                                                            technical-compat.ts)

MIGRATION_REQUIRED: YES
MIGRATIONS: supabase/migrations/20260814040000_decision_tracking_persistence.sql
             (decision_snapshots, decision_events — additive only, new tables,
             owner-only RLS select, no client write policy, no existing table
             touched)
PRODUCTION_MIGRATION_APPLIED: NO

TESTS: 3061/3061 passing (up from 3013 before this phase; 8 new/updated test
        files, ~110 new test cases including the 3 named Phase 49/50/51 core
        acceptance scenarios run against the real composed pipeline)
LINT: clean (12 pre-existing warnings, unrelated to this phase, unchanged)
TYPECHECK: clean
BUILD: succeeds; /dashboard unchanged at 8.53 kB

DEV_PREVIEW: PASS (see note below — see VISUAL)
VISUAL: NOT_OBSERVED — this phase is explicitly not primarily visual (Phase 56);
         the one UI change (one conditional line on the Wavjor Radar card) was
         not separately re-verified in a live browser this session. Backend/
         domain completion was not blocked on this, per Phase 56's own
         instruction.

LOCAL_COMMITS: 5 (see below)
PUSH: NO

SAFE_TO_DEPLOY: YES (pending the same manual migration-apply review already
                      used for Radar/Signal Engine persistence)

NEXT_PHASE: Dashboard Intelligence Consolidation V2
AFTER_THAT: Smart Alerts V2
THEN: News Intelligence V2

REMAINING_GAPS:
  - Family-level evidence state (EvidenceFamilyState[]) is not persisted, so
    rapidDeterioration's family-flip detection path and buildFamilyChangeReasons'
    per-family change text can't fire from real production temporal data yet
    (the severity-rank-jump path and score/agreement/severity delta text are
    unaffected). A future phase could add a compact per-family dominance
    snapshot if finer-grained deterioration text becomes a product priority.
  - A symbol with zero Radar situations in a given run gets no decision-tracking
    evaluation that tick (Radar itself found nothing new) — a fully quiet owned
    position won't get an INITIAL_STATE baseline until Radar first creates a
    situation for it. Intentional scoping (avoids a second, parallel per-holding
    cadence/dedup mechanism), not a bug.
  - assetExcluded is still conservatively always false in production wiring
    (same documented gap as Action-First UX V1 — real symbol -> InvestmentInterest
    category mapping doesn't exist yet).
  - listRecentEvents (the Smart Alerts V2 query surface) is built and tested but
    genuinely unused by any notification/alert yet — deliberately out of scope
    per this task's own "Do NOT implement notifications/Smart Alerts yet."
  - No live browser visual verification was performed this session (Phase 56
    explicitly de-prioritizes this; the change is one conditional text line).

RECOMMENDED_NEXT_ACTION:
  Review this migration alongside the still-unapplied Signal/Radar Engine
  migrations before any of them go to production together, then begin
  Dashboard Intelligence Consolidation V2.
```

## Local commits (in order, not pushed)

1. `feat: add persistent decision snapshots`
2. `feat: add material decision transition tracking`
3. `feat: integrate temporal action history into user evaluation`
4. `test: verify position protection and decision transitions`
5. `docs: document position protection v1`
