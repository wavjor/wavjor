# Position Sizing V1 — Report

Scope: Phase 7 of the autonomous core build. Moves from "should I consider this?" toward "how large should this reasonably be?" — qualitative bands only, never false dollar/share precision.

## 7.1 Input audit

| Input | Classification | Source |
|---|---|---|
| Deployable capital (status + amount) | RELIABLE | `deployable-capital/types.ts`'s `DeployableCapitalContext` — already the canonical, honest KNOWN/PARTIAL/UNKNOWN/STALE contract |
| Current position weight | RELIABLE (owned) | `DecisionSnapshot.positionWeightPercent` |
| Human Action + confidence + urgency | RELIABLE | `DecisionSnapshot` — canonical, already-computed |
| Objective setup quality | RELIABLE | `decision-guidance`'s `SetupQualityBand` |
| Personal risk fit | RELIABLE | `personal-relevance`'s `RiskAlignment` (post Phase 1 fix) |
| Portfolio concentration (active finding) | RELIABLE | `intelligence-engine/evaluators/concentration.ts` signal, read via the same `evaluator/status/direction` pattern `radar-engine/relevance.ts`/`priority.ts` already use |
| Asset volatility | PARTIAL | `historical-volatility.ts` signal — real when present, but "no signal" is genuinely ambiguous between NORMAL and insufficient-observation-data (the evaluator's own doc: "NORMAL readings are intentionally not emitted... any holding with fewer than the required observations produces no signal"). Treated as `null` (unavailable) rather than guessed — see 7.7. |
| Horizon / liquidity constraint | NOT_SAFE_TO_USE yet | No normalized, downstream-wired source exists before Phase 9 (Personalization V3) builds one — not read this phase, not fabricated. |

## 7.2–7.3 Eligibility + output bands

`computeSizingGuidance()` (`position-sizing/service.ts`), pure, zero I/O:
- `CONSIDER_BUYING`/`CONSIDER_ADDING` → `DO_NOT_INCREASE | SMALL | MODERATE | MEANINGFUL`.
- `CONSIDER_REDUCING` → `SMALL_REDUCTION | MODERATE_REDUCTION | MEANINGFUL_REDUCTION`.
- `WAIT`/`HOLD`/`STAY_AWAY`/`CONSIDER_SELLING`/`NO_ACTION_NEEDED` → `NOT_APPLICABLE_FOR_ACTION` (no positive allocation guidance; `CONSIDER_SELLING` is treated as a potential full exit per existing policy, never turned into an invented percentage-reduction scale — per the phase's own explicit instruction).

No numeric dollar/share field exists anywhere in the `SizingGuidance` type — verified with a dedicated test (`service.test.ts`'s "no false precision" suite).

## 7.4–7.7 Input principles, capital states, concentration guard, volatility

- **Capital**: `KNOWN` + positive → normal computation. `KNOWN` + explicit `0` → `DO_NOT_INCREASE` (never positive allocation on zero capital). `UNKNOWN`/`PARTIAL`/`STALE` → `UNAVAILABLE_CAPITAL_UNKNOWN` (STALE deliberately grouped with UNKNOWN per the roadmap's own "same principle" instruction, distinguished only in `reasons` for observability). `CONSIDER_REDUCING` never reads capital at all (global principle #14, enforced structurally — `sizeDecrease()` doesn't even accept a capital field in its logic path).
- **Concentration guard**: checked FIRST, before quality/confidence — an active `concentration` evaluator finding OR the position already at/above `HIGH_EXPOSURE_POSITION_WEIGHT_PERCENT` (reused verbatim from `radar-engine/relevance.ts`, not reinvented) forces `DO_NOT_INCREASE` outright, regardless of how strong the setup is. Never touches the objective Setup Quality score itself — only the sizing band.
- **Volatility**: `HIGH`/`ELEVATED` (the real evaluator's own vocabulary, imported directly rather than a parallel scale) each downgrade the band by one tier; missing volatility data never fabricates a downgrade.

## 7.8 Owned vs. unowned

`owned`/`currentPositionWeightPercent` distinguish entry sizing (unowned, Buy) from add/reduce context (owned) — read directly from the canonical `DecisionSnapshot`, never conflated.

## 7.9 Explainability

`position-sizing/presentation.ts`'s `presentSizingGuidance()` — deterministic English, no LLM, e.g. *"Small because the setup is still early or confidence is low, and this doesn't fit your stated risk profile."* / *"Unavailable because your deployable capital isn't currently set."* Every reason code maps to one real, plain-language clause; multiple reasons join into one readable sentence.

## 7.10 No Human Action policy rewrite

`computeSizingGuidance()` only ever *reads* `input.action` to decide whether sizing applies — it never returns an action, never mutates the caller's Human Action, and lives in its own feature directory with zero import from `human-action-engine`'s decision-building internals (only its published `HumanAction`/`HumanActionConfidenceBand`/`HumanActionUrgency` types).

## Wiring note (intentional, not an oversight)

No new server action was added this phase. Assembling `SizingInput` needs `IntelligenceSignal[]` (for concentration/volatility), and CLAUDE.md's own architecture rule is explicit: **"there is deliberately only ever one Intelligence Engine/Brain run per request."** A standalone Position Sizing action would need its own `buildWavjorIntelligenceContext()` call, which would violate that rule and add real compute cost. Instead, `position-sizing/context.ts`'s `buildSizingInputFromSnapshot()` is a pure composer meant to be called by a request that's *already* built one Intelligence Engine context (e.g. an Opportunities/Dashboard card render) — genuine UI wiring into those surfaces is minimal-only per this run's own Absolute No-Design Rule, and was left to the owner-led design phase rather than bolted on hastily.

## Tests

43 new: `service.test.ts` (19 — eligibility, all 4 capital states, concentration guard both paths, risk/volatility downgrades and compounding, reduce urgency mapping, no-false-precision assertion), `presentation.test.ts` (5 — null for N/A, capital-unavailable copy, concentration copy, multi-reason joining, reduce vs. increase label distinction).

## Safety

```
SIZING_MODEL: qualitative bands (DO_NOT_INCREASE/SMALL/MODERATE/MEANINGFUL; SMALL/MODERATE/MEANINGFUL_REDUCTION)
CAPITAL_AWARE: PASS
CONCENTRATION_AWARE: PASS
VOLATILITY_AWARE: PASS
RISK_FIT_AWARE: PASS
FALSE_PRECISION: ABSENT
ACTION_POLICY_CHANGED: NO
CORE_POLICY_CHANGED: NO
MIGRATION: NO
NEW_PROVIDER_CALLS: 0
NEW_LLM_CALLS: 0
```

## Known remaining gaps

- Horizon and liquidity-constraint inputs not yet wired (no normalized source exists before Phase 9).
- Volatility's "no signal" ambiguity (NORMAL vs. insufficient data) documented, not resolved — resolving it would require reading the evaluator's raw `stats` rather than its emitted signals, a larger change than this phase's blast radius.
- No live UI surface yet (by design — see Wiring note above).
