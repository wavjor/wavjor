# Personalization V3 — Report

Scope: Phase 9 of the autonomous core build. Make Wavjor's understanding of the user explicit, correctable, and measurable.

## Audit finding: most of this phase already existed

Before writing anything, an audit of `src/features/investment-profile/` found that "Personal Investment Profile V2" (an earlier phase) already built almost everything Phase 9 asks for:

| Roadmap ask | Already-existing implementation |
|---|---|
| 9.1 Normalized profile summary | `normalize.ts`'s `toDecisionUserProfile()` — the exact "single normalized contract" |
| 9.2 Completeness vs. confidence | `completeness.ts`'s `PersonalInvestmentProfileCompleteness` (minimum/decision-ready/position-guidance-ready) + `ProfileConfidence` (HIGH/MEDIUM/LOW) |
| 9.3 Profile conflicts | `risk.ts`'s `deriveEffectiveRiskProfile()` — detects a stated-vs-behavioral mismatch, always resolves to the safer interpretation |
| 9.4 Decision readiness | `decisionReadyProfile` + `missingForDecisionReady` (human-readable missing-field labels) |
| 9.5 User vs. asset unknown | Already fixed by Phase 1 of this run (the risk-fit cleanup) |
| 9.6 Capital context | `DeployableCapitalContext` (KNOWN/PARTIAL/UNKNOWN/STALE) already kept structurally separate from `capitalContext` (the privacy-band range) on `DecisionUserProfile` |

Per "Do not rebuild working systems unnecessarily," this phase's real work was auditing what exists, closing the two genuine gaps found, and wiring two previously-inert fields into real downstream logic (9.7) — not re-implementing an already-solid system.

## 9.3 — the one real gap: conflicts were flagged but never explained

`riskProfileConflict: boolean` existed, but nothing exposed *why*. Added `conflictReason: string | null` to `deriveEffectiveRiskProfile()`'s result (and threaded it through `PersonalInvestmentProfile.riskProfileConflictReason`) — e.g. *"You said aggressive, but your other answers imply a more conservative tolerance — Wavjor used the safer interpretation."* Purely additive: the derivation logic itself (which profile wins on conflict) is byte-identical; only the explanation is new.

## 9.7 — the other real gap: two profile fields were collected but never read

Audited every consumer of `concentrationTolerance` and `liquidityConstraint` (`DecisionUserProfile`'s own fields):
- `concentrationTolerance` **was** already wired into `human-action-engine/policy-thresholds.ts`'s `CONCENTRATION_CEILING_BY_COMFORT` (12%/20%/35% by comfort level) for the core policy layer — but Phase 7's Position Sizing (built this run) had used a separate hardcoded 20% instead of reading this same personalized value. **Fixed**: `position-sizing/context.ts` now calls the exact same `derivePolicyThresholds()` the policy layer uses, so "already too concentrated" means the same weight% everywhere in the app.
- `liquidityConstraint` had **zero production consumers** anywhere in the codebase (only test fixtures referenced it). Semantics are clear enough to wire safely without inventing new policy: a stated `SOON` liquidity need now downgrades a Buy/Add sizing band by one tier in Position Sizing (*"you said you may need this cash soon"*) — `POSSIBLY`/`LONGER_TERM`/unstated never downgrade, per the explicit "do not invent policy for an unspecified preference" instruction.

Both changes are scoped to Position Sizing (a new, non-core module this run built) — neither touches Human Action policy itself, avoiding the "core policy change" blocker category.

## 9.9 Profile observability

New `diagnostics.ts`'s `buildProfileDiagnostics()` — a single bundled, read-only view (RAW / NORMALIZED / EFFECTIVE_RISK / CONFLICTS+reason / COMPLETENESS / DECISION_READINESS) for internal inspection. Every field is a direct pass-through of an already-computed value — no new derivation, satisfying 9.9 with minimal code since the individual pieces already existed.

## 9.8 Asset preferences

Audited: `assetPreferences.preferred`/`excluded` already flow onto `DecisionUserProfile` from `user_settings.investment_interests` (real data). No consumer currently reads them for ranking/relevance yet — documented as an open gap rather than wiring a ranking change this phase (would touch Opportunities' scope, already covered/closed in Phase 2).

## Tests

New/updated: `risk.test.ts` (+2 — conflict reason present when a conflict is flagged, `null` otherwise), `diagnostics.test.ts` (2 — bundles real computed values, never re-derives a conflict), `position-sizing/service.test.ts` (+4 — personalized concentration ceiling both directions, liquidity downgrade, non-SOON never downgrades).

## Safety

```
PROFILE_EXPLAINABILITY: PASS (pre-existing, confirmed)
PROFILE_CONFIDENCE: PASS (pre-existing, confirmed)
PROFILE_CONFLICTS: PASS (reason now exposed — the one real fix)
DECISION_READINESS: PASS (pre-existing, confirmed)
USER_VS_ASSET_UNKNOWN: PASS (Phase 1)
CAPITAL_CONTEXT: PASS (pre-existing, confirmed)
PREFERENCE_WIRING: PARTIAL — concentrationTolerance/liquidityConstraint newly wired into Position Sizing; assetPreferences still unconsumed (documented gap)
CORE_POLICY_CHANGED: NO — policy-thresholds.ts itself untouched; Position Sizing now reads its existing output instead of a separate hardcoded number
MIGRATION: NO
NEW_PROVIDER_CALLS: 0
NEW_LLM_CALLS: 0
```

## Known remaining gaps

- `assetPreferences` (preferred/excluded asset classes) still has no downstream consumer — a ranking/relevance change to wire it in would extend Opportunities' scope (Phase 2, already closed this run); left for a future phase rather than reopening that surface.
- No UI wiring — per this run's Absolute No-Design Rule, the onboarding/settings surfaces that already collect this data are untouched.
