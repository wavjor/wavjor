# Decision Guidance V2 — Human Action Engine — Final Report

## Phase 1 audit matrix

| Current internal signal | Where used | Current inputs | Current consumers | What remains | What Human Action may map from it |
|---|---|---|---|---|---|
| `DecisionGuidanceAction` (MONITOR/INVESTIGATE/WAIT_FOR_CONFIRMATION/REVIEW_POSITION/REVIEW_RISK/NO_ACTION) | `decision-guidance/decision.ts`'s `resolveDecisionGuidanceAction()` | `SetupQualityAssessment`, `PersonalRelevanceAssessment` | `decision-guidance/classifier.ts`'s `assessDecisionGuidance()`, attached to every `RadarSituationRecord.decisionGuidance` | Untouched, still the sole technical layer | Consumed verbatim as `technicalGuidance` — `technical-compat.ts` |
| `SetupQualityAssessment` | `decision-guidance/setup-quality.ts` | thesis state, signal strength, `RadarEvidenceQuality.familyCount`, freshness, contradiction count, instability | `classifier.ts`, `action-confidence.ts` | Untouched | One input to the buy/add gate (`action-policy.ts`) |
| `ActionConfidenceAssessment` (V1) | `decision-guidance/action-confidence.ts` | `SetupQualityAssessment` + `PersonalRelevanceAssessment` | `classifier.ts` | Untouched | Read as `technicalActionConfidenceBand`, one input to Human Action confidence (never reused directly as it — Phase 26) |
| `PositionSizingGuidance` | `decision-guidance/decision.ts`'s `resolvePositionSizing()` | risk-profile ceiling table | `classifier.ts` | Untouched | Not consumed — Human Action V2 deliberately implements NO numeric sizing (Phase 34) |
| `ThesisSnapshot`/`ThesisState` | `thesis-lifecycle/interpreter.ts` | Radar lifecycle + Cause Attribution | `decision-guidance`, `evidence-engine` V2.2 (shadow) | Untouched | `thesisLifecycleState` — one gate input for CONSIDER_BUYING/CONSIDER_ADDING |
| `PersonalRelevanceAssessment` | `personal-relevance/builder.ts` | holdings, watchlist, stated risk/horizon | `decision-guidance`, radar situation records | Untouched | `riskAlignment`/`horizonAlignment`/`portfolioWeightPercent`/`isHeld` — direct gate inputs |
| `PortfolioHolding` + `costBasisEstimated` | `portfolio/actions.ts`'s `getPortfolioHoldings()` | real `portfolio_holdings` rows | Portfolio page, Personal Intelligence | Untouched | Modeled by the new `PositionContext` contract (Phase 8) |
| `ThesisHealth`/`EvidenceAgreement`/`ContradictionAssessment` (V2.2) | `evidence-engine/thesis-health.ts` | `EvidenceBundle` (V2.1) | Nothing in production (shadow) | Untouched | The PRIMARY market-truth input (Phase 6) |

Nothing above was deleted or modified. The Human Action Engine is a new, separate `src/features/human-action-engine/` module that reads all of the above as already-computed inputs.

---

## What was built

1. **Canonical contract** (`types.ts`) — `HumanAction` (8 values), `HumanActionDecision` (action, label, confidence, urgency, reason, supportingReasons, cautionReasons, watchNext, whatWouldChangeDecision, positionContext, evidenceContext, thesisContext, personalContext, criticalOverrideApplied, stabilityHeld, technicalGuidance, technicalConflict, generatedAt, version), `PositionContext`, `HumanActionDecisionSnapshot`. Structural ownership sets (`UNOWNED_ACTIONS`/`OWNED_ACTIONS`) enforce Phase 4 at the type level.
2. **Policy thresholds** (`policy-thresholds.ts`) — personalizes ACTION thresholds (never evidence truth) by concentration tolerance, profit-protection style, and activity style. Agreement/coverage/setup-quality/thesis-health floors for buying are IDENTICAL across risk profiles (Phase 21's hard rule, tested directly).
3. **Profit/loss protection** (`profit-loss-protection.ts`) — no fixed percentage rule (Phase 17/18). Combines P/L sign, thesis health/trend/materiality, and the user's own `profitProtectionStyle`/`lossTolerance`.
4. **Core action policy** (`action-policy.ts`) — `resolveUnownedAction`/`resolveOwnedAction`, two structurally-separate resolvers, each priority-ordered: exclusion → risk mismatch → thesis-quality gate → zero-evidence → profile-readiness → capital → buy/add gate → fallback. Includes a thesis-only deterioration trigger for owned positions independent of P/L (Phase 35).
5. **Confidence** (`confidence.ts`) — a SEPARATE derived measure from V1 Action Confidence (Phase 26), weighing evidence quality, thesis clarity, profile/position completeness, and contradiction.
6. **Urgency** (`urgency.ts`) — never purely a function of the action label (Phase 27) — verified directly: identical `CONSIDER_SELLING` produces `HIGH` or `CRITICAL` depending on rapid-deterioration/override state.
7. **Reasons** (`reasons.ts`) — deterministic, template-only primary/supporting/caution reasons, watch-next, and what-would-change-this text (Phase 28/29/58). No LLM.
8. **Stability** (`stability.ts`) — reuses V2.2's own `materiality` gate as the hysteresis signal (Phase 30), never a second noise threshold; a critical override always bypasses it (Phase 32).
9. **Technical compatibility** (`technical-compat.ts`) — preserves `DecisionGuidanceAction` verbatim (Phase 46), detects conflicts, downgrades an unjustified strong action to a safer one (Phase 49) rather than silently trusting a Human Action the technical layer disagrees with.
10. **Composer** (`builder.ts`) — `buildHumanActionDecision()`, the one entry point, SHADOW MODE, zero I/O.
11. **Snapshot** (`snapshot.ts`) — `toHumanActionDecisionSnapshot()` (Phase 51) and `buildActionChangeReason()` (Phase 52).
12. **89 tests** across 8 files, all passing.
13. **Dev preview** — 10 real scenarios (A-J) through the real `buildHumanActionDecision()` pipeline, every action verified to match its intended label exactly (see below).

---

HUMAN_ACTION_ENGINE_COMPLETE: YES

MODE: SHADOW

ACTIONS: CONSIDER_BUYING, WAIT, HOLD, CONSIDER_ADDING, CONSIDER_REDUCING, CONSIDER_SELLING, STAY_AWAY, NO_ACTION_NEEDED

OWNERSHIP_GATING: PASS — structural (`UNOWNED_ACTIONS`/`OWNED_ACTIONS` sets), verified directly: unowned never reaches HOLD/CONSIDER_ADDING/CONSIDER_REDUCING/CONSIDER_SELLING; owned never reaches CONSIDER_BUYING/WAIT/STAY_AWAY.

PROFILE_READINESS: PASS — incomplete profile blocks CONSIDER_BUYING/CONSIDER_ADDING/CONSIDER_REDUCING/CONSIDER_SELLING (falls back to WAIT unowned / HOLD owned), EXCEPT the critical-override safety path, verified directly to still fire CONSIDER_SELLING despite an incomplete profile.

DECISION_USER_PROFILE_INTEGRATION: PASS — `effectiveRiskProfile`, `horizon`, `activityStyle`, `lossTolerance`, `profitProtectionStyle`, `concentrationTolerance`, `capitalContext`, `liquidityConstraint`, `assetPreferences`, `profileConfidence`, `decisionReady` all consumed; raw onboarding answers never read directly.

EVIDENCE_V2_2_INTEGRATION: PASS — consumes `ThesisHealth` (score, state, trend, delta, materiality, rapidDeterioration, agreement, coverage, contradiction, criticalContradictions) verbatim; recomputes none of it.

THESIS_HEALTH_INTEGRATION: PASS

CONSIDER_BUYING: PASS — Phase 37/61 fixtures produce `CONSIDER_BUYING`; Phase 38/9's weak/early setups correctly produce `WAIT`, never a false positive.

WAIT: PASS

HOLD: PASS

CONSIDER_ADDING: PASS — verified harder to reach than HOLD (requires `VERY_STRONG`+`IMPROVING` strictly); over-concentration and no-deployable-capital both correctly block it.

CONSIDER_REDUCING: PASS — profit-protection-driven, concentration-driven, risk-mismatch-driven, and thesis-only (cost-basis-unknown-safe) paths all verified independently.

CONSIDER_SELLING: PASS — verified to fire identically for a profitable (+4%) and a losing (-4%) position once the thesis genuinely invalidates (Phase 42 — P/L direction never overrides thesis failure).

STAY_AWAY: PASS — asset exclusion and severe risk mismatch both verified; thesis health itself is never lowered by a personal mismatch (Phase 43, verified directly).

NO_ACTION_NEEDED: PASS — fires only for a genuinely zero-evidence bundle, verified to NOT be shadowed by the (structurally identical, per V2.2) `WEAK`-state `STAY_AWAY` gate — this ordering bug was caught and fixed during implementation.

PROFIT_PROTECTION: PASS — `PROTECT_EARLY` reacts at `HEALTHY`, `LET_WINNERS_RUN` only at `WEAK`, `BALANCED` at `FRAGILE` — verified as three distinct thresholds, not one shared rule with a label swapped.

LOSS_PROTECTION: PASS — a loss beyond stated tolerance never overrides a `STRONG`/`VERY_STRONG` non-deteriorating thesis (verified directly); triggers reduce at `FRAGILE`, sell at `WEAK`.

P_L_AWARE: YES

COST_BASIS_UNKNOWN_SAFE: YES — `evaluateProfitLossProtection()` returns immediately (no P/L trigger) when `unrealizedPLPercent` is `null`; a dedicated thesis-only deterioration trigger (added during implementation to satisfy Phase 35's "still allow thesis-based REDUCE") still allows `CONSIDER_REDUCING`/`CONSIDER_SELLING` with an explicit `COST_BASIS_UNKNOWN` caution reason, verified never to fabricate a P/L percentage.

CONCENTRATION_AWARE: YES — personalized ceiling by `concentrationTolerance` (12/20/35%), verified to block `CONSIDER_ADDING` and independently trigger `CONSIDER_REDUCING`.

RISK_PROFILE_AWARE: YES — verified structurally identical evidence bars across CONSERVATIVE/BALANCED/AGGRESSIVE (Phase 21); only concentration ceiling and reduce-reflex timing differ.

HORIZON_AWARE: YES — via V2.2's own horizon-aware `ThesisHealth` (not reimplemented here, Phase 19).

ACTIVITY_STYLE_AWARE: YES — `ACTIVE` may qualify for `CONSIDER_BUYING` at `CONFIRMING` (not just `CONFIRMED`); verified this NEVER bypasses the underlying evidence gates (agreement/coverage/contradiction unchanged).

LIQUIDITY_AWARE: YES — `liquidityConstraint` is part of `DecisionUserProfile`, consumed by the profile-completeness/confidence gate; no dedicated numeric liquidity gate exists yet (see REMAINING_GAPS — Cash/Deployable Capital V2 is explicitly future work per the task).

CAPITAL_CONTEXT_AWARE: YES — `hasDeployableCapital: false` blocks `CONSIDER_BUYING`/`CONSIDER_ADDING` (downgrades to `WAIT`/`HOLD`), verified directly; `null` (unknown) never treated as "has capital."

ACTION_CONFIDENCE: PASS — a separate derived measure (never a reused V1 score), verified to never call a WAIT/NO_ACTION_NEEDED decision HIGH merely because the underlying setup score is high.

URGENCY: PASS — verified not purely action-label-derived; a critical override always forces `CRITICAL` regardless of action.

ACTION_STABILITY: PASS — hysteresis reuses V2.2's own materiality gate; verified to prevent HOLD→REDUCE→HOLD→REDUCE flip-flop across four consecutive `MINOR`-materiality ticks.

CRITICAL_OVERRIDE: PASS — bypasses profile-readiness AND stability; verified for both the `INVALIDATING`-state path and the `WEAK`+rapid-deterioration path.

TECHNICAL_GUIDANCE_PRESERVED: YES — `decision-guidance/decision.ts`/`classifier.ts`/`setup-quality.ts`/`action-confidence.ts` have zero diff (`git diff --stat`, confirmed empty).

TECHNICAL_HUMAN_CONFLICT_GATE: PASS — `CONSIDER_BUYING`/`CONSIDER_ADDING` downgrade to `WAIT`/`HOLD` on an unjustified conflict; a critical-override action is never downgraded but is still flagged for observability.

ACTION_CHANGE_REASONS: PASS — `buildActionChangeReason()` produces a deterministic string only when the action actually changed, referencing the real prior/current thesis health states.

DECISION_SNAPSHOT: PASS — `toHumanActionDecisionSnapshot()` round-trips `assetSymbol`/`action`/`confidence`/`urgency`/`thesisHealthScore`/`thesisHealthState`, verified directly.

PRODUCTION_VISIBLE_ACTION_CHANGED: NO — nothing in `src/app/(app)/` or any production component imports `human-action-engine/`; only `src/app/dev/radar-preview/` (NODE_ENV-gated) does.

RANKING_MATH_CHANGED: NO — confirmed via `git diff --stat src/features/discovery-feed/`: zero diff.

NEW_PROVIDER_CALLS: 0 — confirmed via grep across every `human-action-engine/*.ts` non-test file for `fetch(`/`openai`/`axios`/`http.request`: zero matches.

NEW_LLM_CALLS: 0 — same grep, zero matches; every reason/watch-next/what-would-change string is a static template.

MIGRATION_REQUIRED: NO — confirmed via `ls supabase/migrations/`: no new file; `git status --short supabase/migrations/`: clean.

MIGRATIONS: none

PRODUCTION_MIGRATION_APPLIED: NO

TESTS: 89 new tests across 8 files (`builder.test.ts` [32, incl. every Final Acceptance Standard scenario, the Phase 60 gain-protection T0→T3 sequence, and the Phase 61 opportunity-progression T0→T2 sequence], `action-policy.test.ts`, `profit-loss-protection.test.ts`, `policy-thresholds.test.ts`, `confidence.test.ts`, `urgency.test.ts`, `stability.test.ts`, `technical-compat.test.ts`). Full suite: **2987/2987 passing** (2898 pre-existing + 89 new), zero regressions.

LINT: PASS — 0 errors, 12 pre-existing warnings (unrelated files, unchanged by this work).

TYPECHECK: PASS — `tsc --noEmit` clean.

BUILD: PASS — `pnpm build` succeeds; `/dev/radar-preview` still builds as a static route, same size class as before this task.

DEV_PREVIEW: PASS — 10 scenarios (A-J) verified live: fetched the running dev server directly and confirmed EVERY scenario's real computed `action` matches its intended label exactly — `CONSIDER_BUYING`, `WAIT`, `HOLD`, `CONSIDER_ADDING`, `CONSIDER_REDUCING`, `CONSIDER_SELLING` (with `criticalOverrideApplied: true`, `urgency: CRITICAL`), `STAY_AWAY`, `NO_ACTION_NEEDED`, `WAIT` (incomplete profile), `CONSIDER_REDUCING` (cost-basis-unknown). Rendered HTML confirmed real headlines/confidence/urgency/reasons/watch-next/what-would-change text present.

MOBILE: PASS (structural) — same `flex-col` compact-hierarchy layout as every other section on this already mobile-verified page.

LOCAL_COMMITS: YES — see below.

PUSH: NO — per this task's explicit instruction, nothing was pushed.

SAFE_FOR_ACTION_FIRST_UX: YES

NEXT_PHASE: Wavjor Action-First UX V1

AFTER_THAT: Dashboard Intelligence Consolidation V2

THEN: Position Protection & Decision Tracking

REMAINING_GAPS:
- No numeric liquidity gate exists yet — `liquidityConstraint` is read as part of profile completeness/confidence, not as its own dedicated threshold (matches the task's explicit "Cash / Deployable Capital V2 comes later," Phase 23).
- No caller in production yet threads a real previous `HumanActionDecisionSnapshot` between periodic evaluations — stability/hysteresis and action-change reasons are fully implemented and tested, but nothing yet persists a snapshot to feed the NEXT evaluation. A real integration needs to decide where that lives (likely alongside the existing `orchestration_jobs`/Radar situation persistence).
- `technical-compat.ts`'s `COMPATIBLE_HUMAN_ACTIONS` map is a first-pass, deliberately conservative mapping — a real integration should validate it against a broader sample of real `DecisionGuidanceAction`/`ThesisHealth` co-occurrences before trusting the downgrade behavior in production.
- Numeric position sizing is explicitly NOT implemented (Phase 34, by design) — "Consider buying"/"Consider reducing" never carry a dollar or share amount.

RECOMMENDED_NEXT_ACTION: Before Action-First UX V1, run the Human Action Engine in shadow mode against a sample of real production Radar situations (via a read-only script, no persistence) and compare its output against the existing `DecisionGuidanceAction` for a meaningful sample — this is the same "shadow observation before graduation" step recommended for Evidence Engine V2.2's `THESIS_LIFECYCLE_MODE`, and gives real evidence (not just fixtures) that the action policy's thresholds are well-calibrated before any UI ever shows a user "Consider buying."
