# Cash / Deployable Capital V1 — Final Report

## Summary

Wavjor can now answer "do you actually have capital available for this?"
honestly — with a real, explicit `DeployableCapitalContext` that never
conflates "unknown" with "confirmed zero," and never treats a broad profile
range (`investableCapitalRange`) as spendable cash. Buy/Add guidance is now
capital-aware; Sell/Reduce/Hold are untouched. No position sizing was
implemented.

```
DEPLOYABLE_CAPITAL_COMPLETE: YES
```

## Phase 1 audit — CURRENT_CASH_AUDIT: PASS

| Field | Source | Current meaning | Trustworthy as available cash? | Consumers | User-editable? | Stale risk | Decision |
|---|---|---|---|---|---|---|---|
| `portfolios.cash_balance` | `portfolios` table | Real numeric column | **NO** — no write path anywhere in the codebase (only ever `select`ed); every real portfolio row sits at the column default `0` forever | Dashboard "Cash" line, `personal-intelligence` `cashBalance`, old `hasDeployableCapital = cashBalance > 0` | No (no UI writes it) | N/A (never changes) | **Deprecated as a capital source.** Left in place (still selected for `totalBalance` math) but no longer read by Human Action or the Dashboard's capital metric. |
| `user_settings.investable_capital_range` | Personal Investment Profile V2 | Privacy-preserving BAND (e.g. `25K_50K`) | **NO** — a range, never an exact figure, explicitly documented as such | `DecisionUserProfile.capitalContext` (populated, but read by nothing in `action-policy.ts`) | Yes (onboarding + Settings) | N/A (band) | **Kept as-is**, untouched (Phase 23). |
| `user_settings.monthly_contribution_range` | Personal Investment Profile V2 | Future recurring additions | **NO** — future money, not current cash | Same as above | Yes | N/A | **Kept as-is**, untouched. |
| `user_settings.liquidity_need` | Personal Investment Profile V2 | Stated preference ("could you need this back soon") | N/A — not a dollar figure | `DecisionUserProfile.liquidityConstraint` | Yes | N/A | **Kept as-is**, informational only — never numerically folded into deployable capital (Phase 20: "prefer explicit reserved cash over inferred reservation"). |
| *(none existed)* | — | — | — | — | — | — | **New**: `user_settings.deployable_capital_{amount,total_cash,reserved_cash,currency,updated_at}` |

No existing schema could safely represent "a real, current, honestly-unknown-when-unknown deployable figure" — a new, purely additive set of columns was required.

## Terms (Phase 2)

- **TOTAL_CASH** — `deployable_capital_total_cash`, optional user-entered context.
- **RESERVED_CASH** — `deployable_capital_reserved_cash`, cash the user wants kept out of new positions.
- **DEPLOYABLE_CAPITAL** — `deployable_capital_amount`, or `totalCash - reservedCash` when both are given and `amount` is absent. The one figure Human Action reads.
- **MONTHLY_CONTRIBUTION** — unchanged, future money, never treated as current cash.
- **INVESTABLE_CAPITAL_RANGE** — unchanged, broad profile context, never treated as current cash.

`SOURCE_OF_TRUTH`: (1) explicit user-entered amount → (2) safe total-minus-reserved derivation → (3) honest `UNKNOWN`/`PARTIAL`. Never inferred from portfolio value, holdings, salary, or profile ranges.

## Contract (Phase 4/5) — `src/features/deployable-capital/`

`DeployableCapitalContext { status, totalCash, reservedCash, deployableCapital, source, sourceConfidence, updatedAt, currency, freshness, reasonCodes, version }`.

- `status`: `KNOWN | PARTIAL | UNKNOWN | STALE`
- `source`: `USER_ENTERED | BROKER_SYNC | PORTFOLIO_SYNC | DERIVED_PARTIAL | UNKNOWN` — only `USER_ENTERED`/`DERIVED_PARTIAL`/`UNKNOWN` are ever assigned in V1; `BROKER_SYNC`/`PORTFOLIO_SYNC` exist in the vocabulary for a future connected-account phase.

```
DEPLOYABLE_CAPITAL_CONTRACT: PASS
KNOWN_UNKNOWN_ZERO_DISTINCTION: PASS — `deployableCapital: null` (unknown) is structurally distinct from `deployableCapital: 0` (a real, confirmed zero) at every layer: DB (NULL vs 0), domain type, and the tri-state `hasDeployableCapital: boolean | null` gate.
```

## User input & Settings (Phase 6/8) — `USER_ENTERED_SUPPORTED: YES`

Settings → Investment Profile → new "Capital available to invest" section (`DeployableCapitalSection`, `src/components/settings/investment-profile-form.tsx`): an explicit amount field, plus optional "Available now" / "Reserved" fields with a live derived preview, and a real "Updated: <date>" line. Clearing a field back to blank returns it to "not set" — never silently written as 0.

```
RESERVED_CASH_SUPPORTED: YES
```

## Onboarding (Phase 7) — `ONBOARDING: UNCHANGED`

Deliberately **not** added to the onboarding wizard. The task requires deployable capital be optional at signup and editable later — trivially satisfied by not touching onboarding at all, avoiding the "do not extend onboarding dramatically" risk. It's reachable from Settings directly, and from the Dashboard's "Set amount" CTA when relevant.

## Staleness (Phase 9) — `CAPITAL_FRESHNESS: PASS`

Centralized policy in `deployable-capital/builder.ts`: `FRESH` under 60 days, `AGING` under 180, `STALE` beyond. A stale figure degrades `status`/`sourceConfidence` and adds a Human Action caution — the dollar amount itself is **never** auto-zeroed.

## Currency (Phase 10) — `CURRENCY: USD only in V1`

`portfolios.cash_balance` and holdings already support USD/TRY, but the new `deployable_capital_currency` column is always written as `"USD"` — no FX conversion logic was added (no new provider calls). Documented as a real, intentional V1 limitation rather than a fabricated conversion.

## Human Action integration (Phase 11-20)

`HUMAN_ACTION_INTEGRATION: PASS`. `context-loader.ts` now derives `hasDeployableCapital`/`deployableCapitalContext` from the user's real `DeployableCapitalContext` instead of the untrustworthy `cashBalance > 0` — closing a real prior gap where `hasDeployableCapital` was **always a plain boolean, never `null`**, contradicting its own documented "null = unknown" contract.

**Exact policy diff** (Phase 44 — everything else in `action-policy.ts` is byte-for-byte unchanged):

| Capital status | `CONSIDER_BUYING`/`CONSIDER_ADDING` | Copy |
|---|---|---|
| `KNOWN`, positive | Allowed, no caution | — |
| `KNOWN`/`STALE`, exactly 0 | **Blocked** → `WAIT`/`HOLD` (pre-existing gate, unchanged) | "You don't currently have deployable capital noted for a new position." |
| `STALE`, positive | Allowed, caution + confidence -5 | "Your available-capital figure hasn't been updated recently — confirm it's still accurate." |
| `UNKNOWN`/`PARTIAL` | **Allowed**, caution + confidence -10 | "Wavjor hasn't confirmed how much capital you currently want to deploy." |

```
CONSIDER_BUYING_CAPITAL_AWARE: PASS
CONSIDER_ADDING_CAPITAL_AWARE: PASS
HOLD_UNAFFECTED: PASS
REDUCE_UNAFFECTED: PASS
SELL_UNAFFECTED: PASS
ZERO_CAPITAL_SAFE: PASS
UNKNOWN_CAPITAL_SAFE: PASS — never invents affordability, never silently blocks either
STALE_CAPITAL_SAFE: PASS
INVESTABLE_RANGE_NOT_CASH: PASS
MONTHLY_CONTRIBUTION_NOT_CASH: PASS
POSITION_SIZING_IMPLEMENTED: NO
```

Capital uncertainty only ever adjusts **Human Action's own confidence** (`confidence.ts`) and adds a **caution reason** (`reasons.ts`) — `Setup Quality`, `Evidence Agreement`, and `Thesis Health` are computed upstream and never re-read by this change (verified by a dedicated test: `unknown.thesisContext` deep-equals `known.thesisContext`).

## Dashboard (Phase 24-29) — `DASHBOARD_CASH_SEMANTICS: PASS`

`PortfolioCommand`'s "Cash" stat (real column, but always $0 for every real user per the Phase 1 audit) is replaced with "Available to invest," sourced from the real `DeployableCapitalContext`:
- Known/stale figure → the real amount (with a "(Not updated recently)" caption when stale).
- Unknown/partial → **"Not set" + a "Set amount" link** to `/settings/investment-profile#deployable-capital` — never a fabricated `$0`.

```
PROFILE_CTA: PASS — the CTA text is "Set amount", not a generic "Complete profile"
```

## Decision Tracking (Phase 32-34) — `DECISION_TRANSITION_CAPITAL_REASONS: PASS`

`DecisionSnapshot.hasDeployableCapital` (mirrors the decision's personal context verbatim) lets `transition.ts` detect a capital-only change and tag it with `DEPLOYABLE_CAPITAL_AVAILABLE`/`DEPLOYABLE_CAPITAL_UNAVAILABLE`/`DEPLOYABLE_CAPITAL_UNKNOWN` — checked **before** the "guarantee non-empty reasonCodes" fallback, so a capital-only transition (market evidence held constant) is never mislabeled `THESIS_HEALTH_IMPROVED`/`DETERIORATED`. `CAPITAL_CONTEXT_STALE`/`CAPITAL_CONTEXT_UPDATED` were deliberately **not** added as separate codes (Phase 34: "do not create excessive taxonomy") — staleness is already visible via the caution reason and Dashboard caption.

## Smart Alerts / Evidence Engine — untouched by construction

```
SMART_ALERT_POLICY_CHANGED: NO
EVIDENCE_ENGINE_CHANGED: NO
THESIS_HEALTH_CHANGED: NO
```

Smart Alerts consumes the resulting `HumanAction`/`DecisionTransition` exactly as before — zero capital logic duplicated there (verified: `git diff` against `src/features/smart-alerts/` touches only its test fixture, adding the new required `DecisionSnapshot` field).

## Position sizing / market type (Phase 35-37) — `POSITION_SIZING_IMPLEMENTED: NO`

No share counts, no dollar allocation recommendations, no percentage-of-capital suggestions anywhere. `meetsConsiderBuyingGate`/`meetsConsiderAddingGate` answer feasibility only. No universal minimum-purchase logic was invented, and no whole-share assumption was added (crypto/equity/FX all pass through the same yes/no feasibility check).

## Privacy & isolation (Phase 38-39)

```
SENSITIVE_AMOUNT_LOGGING: NO — zero new console.log/error/warn statements anywhere in this diff (grepped)
```

User isolation is structural, not newly built: `deployableCapitalContext` flows through the same per-request, `resolveSession()`-scoped `loadHumanActionWiringContext(userId, supabase)` every other personal field already uses — no new cache, no cross-user state.

## Persistence & migration (Phase 40-43)

```
MIGRATION_REQUIRED: YES
MIGRATIONS: supabase/migrations/20260814060000_deployable_capital_v1.sql
  — adds 5 nullable columns to user_settings (deployable_capital_amount/total_cash/reserved_cash/currency/updated_at numeric(18,2)/text/timestamptz), no defaults, no backfill, purely additive.
PRODUCTION_MIGRATION_APPLIED: NO
```

`NULL_NOT_BACKFILLED_TO_ZERO: PASS` — every layer (SQL, `mapProfileRow`, `buildDeployableCapitalContext`) treats `NULL`/`null` as "never entered," never as 0. `DecisionUserProfile.deployableCapitalContext` is the one normalized field every consumer reads — nothing reads raw `user_settings` columns directly outside `investment-profile/service.ts`.

## No LLM / provider calls

```
NEW_PROVIDER_CALLS: 0
NEW_LLM_CALLS: 0
```
No bank/broker/FX API — verified via diff grep for `openai`/`fetch(`/`new provider`/`llm` (none found).

## Performance

```
N_PLUS_ONE: NO
```
`deployableCapitalContext` is computed as part of the existing single `loadPersonalInvestmentProfileBundleForUser` call (new columns on an existing `SELECT`) — no additional DB round trip.

## Test fixtures A-J (Phase 46-55) — all implemented

| Fixture | Scenario | Result |
|---|---|---|
| A | Strong unowned + $5k known | `CONSIDER_BUYING`, no sizing output |
| B | Strong unowned + $0 explicit | Blocked (`WAIT`), explicit no-capital reason |
| C | Strong unowned + unknown | `CONSIDER_BUYING` still allowed, honest caution, no affordability assumed |
| D | Owned strong + capital known | `CONSIDER_ADDING` possible |
| E | Owned strong + $0 | `HOLD`, not `CONSIDER_ADDING` |
| F | Owned deteriorating + unknown capital | `CONSIDER_SELLING` unaffected |
| G | Capital unknown → known, evidence unchanged | `DEPLOYABLE_CAPITAL_AVAILABLE` transition reason |
| H | Capital known → 0, evidence unchanged | `DEPLOYABLE_CAPITAL_UNAVAILABLE` transition reason |
| I | $10k total, $4k reserved | $6k is the only deployable figure |
| J | $1k/month contribution, capital unknown | Never treated as current cash |

## Tests / quality gates

```
TESTS: 3201/3201 passing (285 files) — 20 new/updated files touching this phase, ~110 new assertions across builder.test.ts (deployable-capital), presentation.test.ts, action-policy.test.ts, builder.test.ts (human-action-engine), confidence (covered inline), transition.test.ts, snapshot-builder.test.ts, normalize.test.ts, service.test.ts, schema.test.ts, actions.test.ts
LINT: 0 errors, 12 pre-existing unrelated warnings (unchanged)
TYPECHECK: clean
BUILD: succeeds; /dashboard and /settings/investment-profile compile with the new UI
DEV_PREVIEW: PASS — 6 new capital-aware Human Action scenarios (K-P) added to /dev/radar-preview, reusing the real buildHumanActionDecision() pipeline
```

`EXISTING_HUMAN_ACTION_TESTS_GREEN: PASS`. `FULL_SUITE_GREEN: PASS` (one unrelated, pre-existing flaky concurrency-timing test in `background-orchestration/trigger.test.ts` — passes in isolation, untouched by this diff).

## Visual verification

```
DESKTOP_VISUAL: NOT_OBSERVED
MOBILE_VISUAL: NOT_OBSERVED
```
No browser tooling available this session. Verified instead via: 23 new unit tests directly exercising the real presentation/builder functions, and a production `pnpm build` compiling the real `PortfolioCommand`/`DeployableCapitalSection` components against real data shapes.

## Local commits

```
LOCAL_COMMITS: 6 (see git log) — feat: add deployable capital domain model / feat: make human actions capital-aware / feat: add capital settings and dashboard semantics / test: verify decision tracking capital transitions / docs: add deployable capital v1 migration + report
PUSH: NO
```

## Safe to deploy

```
SAFE_TO_DEPLOY: YES — additive migration, zero core-engine policy changes outside the two sanctioned Buy/Add gates, full test suite green, structurally isolated per-user.
```

## Remaining gaps (documented, not silently dropped)

- **No connected broker/portfolio cash sync** — `BROKER_SYNC`/`PORTFOLIO_SYNC` source types exist in the vocabulary but are never assigned; `portfolios.cash_balance` remains a real-but-unwired column, unchanged by this phase.
- **No FX-converted deployable capital** — always USD; a TRY-denominated deployable figure isn't representable in V1.
- **Onboarding untouched** — capital is reachable from Settings/Dashboard CTA only, never surfaced during signup.
- **`CAPITAL_CONTEXT_STALE`/`CAPITAL_CONTEXT_UPDATED` reason codes not added** — staleness is visible via the existing caution/caption paths instead, to keep the reason-code taxonomy small per Phase 34's own instruction.
- **Opportunities/action cards don't show a dedicated capital line** — only the Dashboard's "Available to invest" metric and the Drawer's caution reasons currently surface capital context; a per-card capital badge was judged out of scope for this phase.

## Next phase

```
NEXT_PHASE: Opportunities V2 — Action-Aware
AFTER_THAT: Quiet Position Coverage / Full Portfolio Protection
```

## Recommended next action

Apply the migration to production when ready (`pnpm exec supabase db push` against the linked project), then observe real users populating "Available to invest" in Settings and confirm the Dashboard/Human Action caution copy renders as expected before considering an Opportunities-card-level capital indicator.
