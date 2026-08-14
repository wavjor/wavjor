# Personal Investment Profile V2 — Final Report

## What was built

A decision-oriented user profile foundation for the future Human Action
Engine. No buy/sell/add/reduce guidance is produced anywhere in this phase
— every piece here answers "who is this user and what can they tolerate,"
never "what should they do."

1. **Audit** confirmed only two real preference fields existed
   (`risk_profile`/`investment_horizon` on `user_settings`, Market
   Intelligence V2 Phase 5) — and that the only writer of them
   (`updateRiskProfile`) had zero UI callers; every real user was silently
   stuck on the `BALANCED`/`MEDIUM_TERM` default forever. Everything else
   (goal, activity style, capital, loss tolerance, profit protection,
   concentration comfort, liquidity need, experience level) had no column
   at all. `investment_interests` existed but was explicitly disconnected
   from the intelligence layer.
2. **One additive migration** (`20260814030000_personal_investment_profile_v2.sql`)
   adds 15 nullable columns to `user_settings` (goal, stated risk label,
   both behavioral risk signals, activity style, experience level, capital/
   contribution ranges, position loss tolerance, profit protection
   preference, concentration comfort, liquidity need, excluded asset
   classes, profile-completed timestamp, profile version) and one boolean
   to `portfolio_holdings` (`cost_basis_estimated`). Every column is
   nullable or has an inert default — zero impact on existing rows.
   `risk_profile`/`investment_horizon` are reused, never duplicated.
3. **`src/features/investment-profile/`** — the new domain: `types.ts`
   (the full `PersonalInvestmentProfile` + normalized `DecisionUserProfile`
   contracts), `risk.ts` (deterministic behavioral risk derivation with
   conflict detection — always resolves to the SAFER interpretation on
   disagreement), `completeness.ts` (`MINIMUM_PROFILE`/
   `DECISION_READY_PROFILE`/`positionGuidanceReady`, each an explicit,
   auditable field list, never an arbitrary score), `normalize.ts` (the one
   place a raw profile becomes the engine-facing `DecisionUserProfile`),
   `service.ts` (reads, never throws, always re-derives risk from raw
   columns rather than trusting a stale stored value), `actions.ts` (one
   server action per onboarding/settings step, always writing to the
   session's own `user_id`), `schema.ts` (zod validation), `labels.ts`
   (plain-language copy, shared by onboarding and Settings).
4. **Onboarding grew from 6 to 12 steps** — Goal, Risk (self-label +
   two real behavioral questions + concentration comfort), Horizon &
   Activity (+ experience level), Capital (+ liquidity need), Loss &
   Profit Protection, then the existing Interests/Portfolio/Watchlist
   steps (Interests extended with an "excluded markets" list; Portfolio
   extended to open the real Add Position modal), and a new Review step
   before Finish. Every step commits directly to `user_settings` on
   Continue — a refresh never loses a completed step.
5. **"I don't know my average cost"** — added to the real Add Position
   modal (not duplicated in onboarding): checking it uses the live quote
   the modal already fetches as a neutral placeholder and sets
   `cost_basis_estimated`, so a future P/L-aware engine knows not to trust
   that position's unrealized P/L as ground truth.
6. **Settings > Investment Profile** — a new tab with every section
   independently editable/save-able (same pattern as Settings > Security's
   multiple small forms), plus a human-readable summary card with
   completeness status and a "Confirm profile" action.
7. **Dashboard** — one subtle, reusable CTA ("Complete your investment
   profile for clearer Wavjor decisions.") that renders nothing once the
   profile is decision-ready. No existing Dashboard section, hierarchy, or
   animation timing was touched.

---

PERSONAL_INVESTMENT_PROFILE_V2_COMPLETE: YES

CURRENT_PROFILE_AUDITED: YES

MIGRATION_REQUIRED: YES

MIGRATIONS: `20260814030000_personal_investment_profile_v2.sql` — additive only (15 nullable `user_settings` columns + 1 boolean `portfolio_holdings` column), no data migration needed, not yet applied to the linked Supabase project (created locally only, per "do not push").

NON_DESTRUCTIVE: YES

EXISTING_USERS_PRESERVED: YES — every new column is nullable or defaults inertly; `risk_profile`/`investment_horizon` are read/written exactly as before for any code path that doesn't go through the new onboarding/settings UI.

PRIMARY_GOAL: PASS

BEHAVIORAL_RISK: PASS — two real behavioral questions (10%-decline reaction, max tolerable decline band) combined with the self-label; `risk.test.ts` covers agreement, one-signal-only, and conflict cases.

EFFECTIVE_RISK_PROFILE: PASS — always resolvable, written into the pre-existing `risk_profile` column so the classifier/decision-guidance engines pick it up with zero code changes on their end.

RISK_CONFLICT_DETECTION: PASS — any stated-vs-behavioral disagreement is flagged (`riskProfileConflict: true`) and resolved to the safer (more conservative) side; surfaced in both the Review step and Settings.

INVESTMENT_HORIZON: PASS — same pre-existing column, exposed via real UI for the first time.

ACTIVITY_STYLE: PASS

CAPITAL_CONTEXT: PASS — privacy-friendly ranges only, never an exact figure.

MONTHLY_CONTRIBUTION: PASS

LOSS_TOLERANCE: PASS — stored as a stated preference, explicitly never wired to an automatic stop-loss rule anywhere in this phase.

PROFIT_PROTECTION: PASS

CONCENTRATION_PREFERENCE: PASS

LIQUIDITY_NEED: PASS

EXPERIENCE: PASS — used only for future explanation-depth purposes, never read by any ranking/decision logic in this phase.

ASSET_PREFERENCES: PASS — `investment_interests` (preferred) reused as-is, `excluded_asset_classes` added net-new; both flow into the normalized `DecisionUserProfile`.

CURRENT_HOLDINGS: PASS — reused existing `portfolio_holdings` entirely; onboarding's Portfolio step now opens the real Add Position modal instead of a duplicate form.

AVERAGE_COST: EXISTING (already modeled) + PASS ("unknown cost" support net-new via `cost_basis_estimated`, reusing the modal's already-fetched live quote — zero new provider calls).

WATCHLIST: PASS — unchanged, confirmed still structurally distinct from holdings.

PROFILE_COMPLETENESS: PASS — `MINIMUM_PROFILE`/`DECISION_READY_PROFILE`, each an explicit field list, not an arbitrary score.

DECISION_READY_PROFILE: PASS

DERIVED_DECISION_PROFILE: PASS — `toDecisionUserProfile()` is the one place a raw profile becomes the engine-facing contract.

PERSONAL_RELEVANCE_COMPATIBLE: YES — `personal-relevance/types.ts` and `profile-service.ts` were not modified; a regression test confirms `DEFAULT_PERSONAL_RELEVANCE_PROFILE` still has exactly its original two fields.

SETTINGS_EDITABLE: YES

ONBOARDING_RESUMABLE: YES — same pattern as before (each step commits on Continue; the page re-fetches saved state on load).

MOBILE: NOT_OBSERVED — Chrome browser extension would not connect this session (3 attempts); every new step/section reuses the existing `ChoiceGrid`/Card-based layouts already used elsewhere in this app (2-3 column responsive grids, no dense forms), a source-level judgment rather than a fresh screenshot.

ACCESSIBILITY: PASS (structural) — every choice button has `aria-pressed`; every section has a real heading; nothing is color-only. Not run through an automated audit tool.

RLS: PASS — every new column lives on `user_settings`/`portfolio_holdings`, which already carry `auth.uid() = user_id` (direct) / ownership-subquery (indirect) RLS policies; no new policy was needed or added.

CROSS_USER_PROTECTION: PASS — every action writes to `user.id` from the resolved session, never a client-supplied id; verified explicitly in `actions.test.ts`.

NEW_LLM_CALLS: 0

NEW_PROVIDER_CALLS: 0

PAGE_TRIGGERED_SCANNER: NO

RANKING_MATH_CHANGED: NO — `personal-relevance/classifier.ts` and `decision-guidance/decision.ts` were not touched.

TESTS: 2636 tests / 229 files passing (up from 2574/222 before this phase — 62 new tests: risk derivation, completeness, normalization, service degradation/defensive-parsing, actions cross-user/validation, schema validation, and Decision-Guidance-V2-readiness composition).

LINT: PASS (0 errors; 12 pre-existing unrelated warnings, unchanged)

TYPECHECK: PASS

BUILD: PASS — `/onboarding` and `/settings/investment-profile` both compile and are included in the production route manifest.

LOCAL_COMMITS: 3 — `9111b6e` (feat: personal investment profile v2 domain), `e3edeb3` (feat: extend onboarding for decision-ready profile), `161d968` (feat: add investment profile settings).

PUSH: NO

SAFE_TO_PUSH: YES

NEXT_PHASE_READY: YES

NEXT_PHASE: Decision Guidance V2 — Human Action Engine

AFTER_THAT: Wavjor Action-First UX V1

REMAINING_GAPS:
- Visual/mobile verification wasn't possible this session (Chrome extension connectivity); source-level review is the only evidence for layout correctness on small viewports. Confirmed via dev-preview + SSR content extraction that both `/settings/investment-profile` and the Dashboard CTA render the correct real data end-to-end (goal/risk/horizon/completeness all computed correctly for a fresh profile).
- The onboarding wizard itself couldn't be visually walked through live (dev-preview always redirects away from `/onboarding` by design, and the browser tool wasn't available) — verified via build success, typecheck, and the full onboarding step logic being exercised indirectly through the `investment-profile` action/service test suite instead.
- Migration file created but not applied to the linked Supabase project (consistent with "do not push" — will need `supabase db push` in the eventual push/deploy phase).
- Accessibility checked structurally only, no automated audit tool run.

RECOMMENDED_NEXT_ACTION: Push this phase, apply the migration, do a live mobile + full-wizard walkthrough on the real deployed onboarding flow, then begin Decision Guidance V2 consuming `DecisionUserProfile` (already contract-ready) alongside ownership/average-cost/thesis-health/Setup-Quality/Action-Confidence to produce the first real human actions.
