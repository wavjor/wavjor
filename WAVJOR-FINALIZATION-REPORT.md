# Wavjor — Finalization Report

**Date:** 2026-08-19
**Scope:** Post-rebuild finalization — onboarding blueprint parity, legacy Playwright spec migration, pending migration safety review, full regression gate, final blueprint parity audit, production release readiness.
**Status: DONE**, subject to the release prerequisites in Section 17 (both pending migrations must be applied before any of this session's onboarding/portfolio-import work is live-testable end to end).

---

## 1. Executive summary

This pass closed the three gaps the Full Product Rebuild report (`WAVJOR-FULL-IMPLEMENTATION-REPORT.md`) left open: the onboarding wizard is now exactly the approved 5 steps (down from 12), all 5 legacy Playwright specs test real behavior on their new pages instead of stale old-page assertions, and both pending migrations were fully safety-reviewed and verified — via a live, read-only check against the linked production project, not just by reading the file comments — to still be unapplied and safe to apply. A final blueprint parity sweep also found and fixed one real deviation: `/portfolio` was still rendering its full pre-rebuild "Portfolio Page Redesign" layout instead of the approved 3-section (Summary / Money / Positions) page.

The most consequential thing found this pass: reusing the real Portfolio `AddPositionModal` for onboarding's "add your existing positions" step (as Phase 7 had done) would have been a **real correctness bug** once exercised — it calls the ledger-backed `openPosition` RPC, which debits `cash_balance` and inserts a fabricated `BUY` transaction dated today for a position the user has actually held for a while. This was caught during the audit (never actually shipped/exercised in production) and fixed by building onboarding's position-entry step around the older, cash-neutral `savePosition` action instead.

Radar Decision Engine internals remained untouched throughout (verified, Section 6). No production migration was applied and nothing was pushed.

---

## 2. Onboarding

### 2.1 Old 12-step audit → new 5-step mapping

| # | Old step | Data collected | Where it lives now |
|---|---|---|---|
| 1 | Welcome | none (static copy) | Dropped — folded into Step 1's own intro copy |
| 2 | Personal Preferences | `fullName`, `timezone`, `preferredCurrency` | Dropped from onboarding. `full_name` is already set at signup via `handle_new_user()`'s trigger (copies `raw_user_meta_data->>'full_name'`); `preferred_currency` defaults `NOT NULL DEFAULT 'USD'`; `timezone` is nullable and safe absent. Both remain editable in Settings > Profile (`profile-form.tsx` already has its own timezone field). |
| 3 | Goal | `goal`, `secondaryGoal` | Dropped from onboarding. Still real, nullable, editable in Settings > Investment Preferences (`GoalSection`). |
| 4 | Risk | `statedRiskLabel`, `behavioralRiskReaction`, `portfolioDeclineTolerance`, `concentrationComfort` | `statedRiskLabel` → **new Step 1**. The 3 deeper behavioral questions dropped from onboarding, still editable in Settings (`RiskSection`). |
| 5 | Horizon & Activity | `investmentHorizon`, `activityStyle`, `experienceLevel` | `investmentHorizon` + `experienceLevel` → **new Step 1**. `activityStyle` dropped from onboarding, editable in Settings (`HorizonActivitySection`). |
| 6 | Capital (skippable) | `investableCapitalRange`, `monthlyContributionRange`, `liquidityNeed` | Dropped from onboarding entirely. Editable in Settings (`CapitalSection`). |
| 7 | Loss & Profit Protection | `positionLossTolerance`, `profitProtectionPreference` | Dropped from onboarding. Editable in Settings (`LossProtectionSection`). |
| 8 | Investment Interests (skippable) | `preferredAssetClasses`, `excludedAssetClasses` | `preferredAssetClasses` (narrowed to Stocks/Crypto/ETF in the UI, per the approved Step 1 field list) → **new Step 1**. `excludedAssetClasses` dropped from onboarding, editable in Settings (`MarketsSection`). |
| — | *(no old step — new field)* | `maxSinglePositionWeightPercent`, `targetPositionCount` | **New Step 1** (these existed in Settings since Phase 7 but had no onboarding home). |
| 9 | Portfolio (skippable) | Portfolio name + holdings via `AddPositionModal`/`openPosition` | **New Step 3**, rebuilt around `savePosition`/`removePosition` instead — see 2.3. Portfolio creation itself moved to **new Step 2** (`setupPortfolio`, silently, with a default name — Step 3 no longer asks for a portfolio name at all). |
| 10 | Watchlist | `watchlist_items` via `addWatchlistSymbol`/`removeWatchlistSymbol` | **New Step 4**, reused verbatim — already correct, real, optional. |
| 11 | Review | Read-only summary + `completeInvestmentProfileReview()` | Folded into **new Step 5** (no visible summary screen; the completion write still fires). |
| 12 | Finish | Read-only checklist + `completeOnboarding()` | **New Step 5**. |
| — | *(no old step — new field)* | Cash / reserved cash / deployable (derived) | **New Step 2** — this data had NO onboarding home before (the old wizard never asked for real cash at all; `openPosition`'s cash checks would have silently failed against a $0 balance). |

### 2.2 New 5-step wizard

1. **`InvestmentSnapshotStep`** ("Let's get to know you") — experience, risk level, horizon, preferred asset types (multi-select), max position weight, target position count. Not individually required; each save call only fires for the fields that have real data (`saveRiskPreferences` is skipped entirely if no risk label was chosen, since its schema requires at least one risk-adjacent answer and this step only collects one of the three that could satisfy it).
2. **`MoneySnapshotStep`** ("Let's get to know your money") — cash, reserved cash, deployable cash (derived, read-only). Same architecture as Portfolio's Money Settings and Settings > Money: `portfolios.cash_balance` / `user_settings.portfolio_reserved_cash` via `updateMoneySettings`. Silently creates the user's portfolio row first (via the pre-existing `setupPortfolio`) if one doesn't exist yet.
3. **`PortfolioImportStep`** ("Add your portfolio") — see 2.3.
4. **`WatchlistStep`** ("What do you want to track") — unchanged from the old wizard.
5. **`ReadyStep`** ("You're all set") — no inputs; runs `completeInvestmentProfileReview()` then `completeOnboarding()`, shows a preparing → ready two-phase reveal, then a "Go to Today" CTA (matches the blueprint's explicit two-phase wording rather than the old wizard's immediate auto-redirect).

`ONBOARDING_TOTAL_STEPS` is now `5`; the progress indicator reads 1/5 → 5/5.

### 2.3 The position-import correctness fix (the most important change in this pass)

**The bug this audit was specifically asked to check for, confirmed real:** the old Step 9 (Portfolio) opened the real `AddPositionModal`, which calls `openPosition` — a security-definer RPC that (a) unconditionally decrements `portfolios.cash_balance` by `quantity × price`, rejecting with `INSUFFICIENT_DEPLOYABLE_CASH` if that exceeds what's deployable, and (b) inserts a `BUY` row into the immutable `portfolio_transactions` ledger. A position entered during onboarding represents the user's **current existing holding** — not a trade happening today. Using `openPosition` here would have: double-counted cash (the real current cash entered in the new Step 2 already excludes whatever was spent acquiring these positions in the past), very likely rejected the entry outright for any user importing a real-sized portfolio against modest current cash, and fabricated a same-day BUY transaction for a position possibly held for months or years.

**Existing-mechanism check (per this pass's own instruction):** the old, legacy `savePosition`/`removePosition` actions (`features/portfolio/actions.ts`) already predate the Phase 1 ledger, are still exported and untouched, and are a plain `portfolio_holdings` upsert/delete with **no** `cash_balance` write and **no** `portfolio_transactions` insert — exactly the "initial-state import" mechanism this pass told me to look for and reuse if it existed. It did.

**Fix:** `PortfolioImportStep` calls `savePosition` (mode `"buy"` for a new entry, `"edit"` for Edit) and `removePosition` (Delete), never `openPosition`/`AddPositionModal`. `savePositionSchema` gained one new optional field, `openedAt` (date only), and `savePosition`'s upsert only ever includes `opened_at` in the payload when the caller supplies it — every other existing caller omits the key entirely, so Postgres's upsert leaves an already-set value untouched rather than nulling it out. `portfolio_holdings.current_price` is still populated from a live quote fetch (for accurate valuation elsewhere), but that fetched price is never used to overwrite or suggest the user's own entered average cost — "don't invent user history" applies to price too, not just the transaction record.

**Test coverage added** (`features/portfolio/actions.test.ts`): a new test drives `savePosition` through a table-name-tracking Supabase mock and asserts directly that `portfolios` is touched only for the read-only ownership check (never an update/upsert), that no RPC is ever reached, and that the upsert payload has no `cash_balance` key. A second test confirms `openedAt` is omitted from the upsert entirely when not provided.

### 2.4 UX / persistence

- Exactly 5 visible steps, `OnboardingProgress` labels updated (`About you` / `Your money` / `Your portfolio` / `What to track` / `All set`).
- Back/forward navigation and per-step server persistence-on-Continue preserved exactly as the old wizard's pattern (no client-only authoritative state for anything persisted).
- Step 3's skip option ("I don't have a position right now") only shows while the list is empty, matching the existing skip convention used elsewhere in this wizard.
- Login/signup/email verification remain outside this wizard, unchanged — never counted as onboarding investment steps.
- Accessibility/mobile: no new interaction patterns were introduced beyond what the old wizard's shared primitives (`ChoiceGrid`, `OnboardingStepShell`) already provided; those weren't touched.

### 2.5 Tests

- `stores/onboarding-store.test.ts` (new): `ONBOARDING_TOTAL_STEPS === 5`, forward/back navigation, clamping below 1 and above 5, `reset()`.
- `features/portfolio/actions.test.ts`: the two new `savePosition`/`openedAt` tests described in 2.3.
- The 11 old step components (and their now-dead `features/onboarding/actions.ts` actions `savePersonalPreferences`/`saveInvestmentInterests`, which had zero test coverage to begin with) were deleted, not just orphaned — nothing else in the app referenced them (verified by grep before deleting).
- No component/jsdom tests were added or removed beyond what's listed — this repo has none, by convention (`CLAUDE.md`); step component wiring is verified by `pnpm build` + typecheck + the code-path review in this section, not a rendered-component test.

---

## 3. Playwright migration

All 5 specs reported as stale were found and migrated; see `e2e/production/`:

| Old spec (deleted/renamed) | Old URL | New spec | New destination | What's newly asserted |
|---|---|---|---|---|
| `dashboard.spec.ts` + `dashboard-portfolio-summary.spec.ts` | `/dashboard` | `today.spec.ts` | `/today` | Greeting text, the 4 integrated money metrics (Total money / Deployable cash / Today's P&L / Total P&L), "Your Portfolio Plan" + "Candidates worth a look" sections, absence of "Radar Active"/scan-count technical text, absence of deep Portfolio Intelligence text, 1 targeted redirect assertion. |
| `activity.spec.ts` | `/activity` | `history.spec.ts` | `/history` | Both real tabs render (`role="tab"`), Transactions is selected by default (`aria-selected`), clicking Radar History actually flips the selected tab and renders real panel content (or its own honest error state) — not just that two tab labels exist, 1 targeted redirect assertion. |
| `opportunities.spec.ts` | `/opportunities` | `radar.spec.ts` | `/radar` | The 3 approved column titles render, the search bar renders, a real click on an actual Opportunities row (identified by its own fixed "Recommended:" line, not DOM position) opens the detail Sheet with real heading + "Why I think this" content, 1 targeted redirect assertion. |
| `watchlist-personal-radar.spec.ts` | `/watchlist` | `radar-candidate-tracking.spec.ts` | `/radar` | The same add → persist → remove contract as before, now driven through Radar's real search → detail Sheet → "Add to candidates"/"Remove from candidates" flow, confirming the symbol lands in the Candidates column and survives a fresh navigation, 1 targeted redirect assertion. |

**One honest scope note, stated in `radar.spec.ts`'s own comment:** the old `opportunities.spec.ts` asserted a rich presentation layer specific to the old page (a `data-banner-kind` status banner with 3 defined kinds, a featured card, per-row freshness pills, a `radar-intelligence-drawer` test id). Radar's board (`radar-board.tsx`/`radar-opportunity-row.tsx`/`radar-detail-sheet.tsx`) genuinely has no equivalent — it shows the same underlying facts in a plainer list + Sheet, with no separate staleness/banner presentation system. This is a real, intentional product simplification from Phase 4, not something this pass introduced or should paper over with a fabricated assertion — the migrated spec validates what's actually there (real content, real click interaction, no crash) rather than re-inventing banner semantics that don't exist in the new UI.

None of the migrated specs weakened to a generic "page loaded" or "URL contains" check — every one asserts specific, real page content or a real state transition (tab switching, Sheet opening via genuine click).

Also fixed as a mechanical byproduct while confirming the migration was complete: nothing further was needed beyond what Phase 8 already fixed (`auth.setup.ts`, `admin-research.spec.ts`, `mobile-viewport.spec.ts`, `settings-reliability.spec.ts`) — those were the *mechanical* fallout of Phase 8's redirect changes and were already corrected in that phase's own commit.

---

## 4. Pending migrations — full safety review

**Live verification method:** `pnpm exec supabase migration list` — a read-only network call against the linked production project (no Docker required, no local database involved). Confirmed directly from production, not inferred from file comments: **every migration up to and including `20260816210000` has both a `local` and a matching `remote` timestamp** (applied, no drift). **`20260819000000` and `20260819010000` both show an empty `remote` field** — confirmed still unapplied, exactly matching what their own file comments claim. No schema drift found; nothing in production diverges from what these two files assume.

### 4.1 `20260819000000_position_transaction_ledger_v1.sql`

- **Purpose:** the first real, atomic, cash-affecting transaction ledger for user-owned positions.
- **Tables affected:** `portfolio_holdings` (existing, altered), `user_settings` (existing, altered), `portfolios` (existing, referenced/written by the 5 new functions — no column changes). **New tables:** `portfolio_transactions`, `position_corrections`.
- **Columns added:** `portfolio_holdings.opened_at date` (nullable, no default); `user_settings.portfolio_reserved_cash numeric(18,2)` (nullable, no default).
- **New enum:** `portfolio_transaction_kind` (`'BUY'`, `'ADD'`, `'REDUCE'`, `'CLOSE'`) — a documented, deliberate invariant: every kind in this enum genuinely moves cash. `CORRECTION` is intentionally a separate table (`position_corrections`), not a filtered kind, specifically so this invariant can never be violated by a future addition.
- **Indexes:** `portfolio_transactions_user_date_idx (user_id, transaction_date desc)`, `portfolio_transactions_portfolio_symbol_idx (portfolio_id, symbol)`, `position_corrections_user_created_idx (user_id, created_at desc)`.
- **Constraints:** `quantity > 0`, `execution_price >= 0`, `gross_amount >= 0` on `portfolio_transactions`; `corrected_quantity >= 0`, `corrected_purchase_price >= 0` on `position_corrections`.
- **RLS/policies:** both new tables have RLS enabled with a `select`-own policy only — **no** insert/update/delete policy for `anon`/`authenticated` on either table. The only write path is the 5 `security definer` functions below, each deriving identity exclusively from `auth.uid()` (never a parameter) — a client can never insert an arbitrary ledger row.
- **Functions/RPC:** `open_position`, `add_to_position`, `reduce_position`, `close_position`, `correct_position`. All 5: `security definer`, `set search_path = public`, `select ... for update` on every row about to be mutated (real row-level locking against concurrent double-submits), return a `success: false, error_code: '...'` row for every expected failure mode rather than raising (the only exception is `auth.uid() is null`, which should never happen from real app code).
- **Backfill behavior:** none. Existing `portfolio_holdings` rows (from the pre-existing `savePosition` path) simply get `opened_at = NULL` — explicitly documented as intentional, never inferred or fabricated.
- **Locking risk:** low. Each function locks only the specific portfolio row and/or holding row it's mutating (`for update`), for the duration of one short function call — no table-wide or long-held locks.
- **Destructive operations:** none. Every statement is additive (`alter table add column`, `create table`, `create type`, `create function`). No `drop`, no `alter column type`, no `delete`/`update` against existing data.
- **Data overwrite risk:** none for existing data — the two new columns are nullable with no default, so every pre-existing row is unaffected until a user explicitly acts through one of the 5 new functions.
- **Rollback/recovery:** straightforward — a rollback migration could `drop function` (5x), `drop table` (2x), `drop type`, and drop the 2 new columns; since nothing writes to the new objects until the app itself calls them, a rollback before any real usage is fully clean. After real usage, the 2 new tables hold real transaction/correction history that a rollback would need to either archive or accept losing — a normal consideration for any ledger table, not specific to this migration's design.
- **Known, documented, accepted limitation** (from the migration's own comments, not a new finding): `open_position`'s check-then-insert has a narrow theoretical TOCTOU race under true concurrent double-submits of a brand-new symbol. The `portfolio_id, symbol` unique index (pre-existing, from an earlier already-applied migration) still prevents a duplicate holding from ever being committed — the losing request would surface as a raw DB uniqueness error instead of a clean `success: false`. Documented as a known V1 limitation, not silently claimed solved.
- **Compatibility with current production schema:** confirmed compatible — `portfolio_holdings`/`portfolios`/`user_settings` all have the columns this migration's functions assume (verified against the already-applied migration history, not just assumed).
- **Safe additive:** yes.
- **Required before deploy:** yes — every position action added in the Full Rebuild (`openPosition`/`addToPosition`/`reducePosition`/`closePosition`/`correctPosition`) and this finalization pass's own `savePosition.openedAt` field depend on it. Without it, those calls fail cleanly (`{ error }`, never a crash) but are non-functional.

### 4.2 `20260819010000_position_sizing_preferences_v1.sql`

- **Purpose:** the 2 Investment Preferences fields (max single position weight %, target position count) that had no home in the existing Personal Investment Profile V2 schema.
- **Tables affected:** `user_settings` (existing, altered only).
- **Columns added:** `max_single_position_weight_percent numeric(5,2)`, `target_position_count integer` — both nullable, no default.
- **Indexes/constraints:** none beyond the column type's own storage range (`numeric(5,2)` allows up to 999.99; the app's own zod schema, `savePositionSizingSchema`, independently enforces 0–100 — a normal division of labor between storage type and business-rule validation, not a gap).
- **RLS/policies:** none needed — `user_settings` already has RLS with owner-scoped policies from an earlier, already-applied migration; this migration only adds columns to an existing, already-protected table.
- **Functions/RPC:** none.
- **Backfill behavior:** none — existing rows get `NULL` for both new columns, correctly read as "never set" everywhere they're consumed (`PersonalInvestmentProfile`'s own doc comment: "no field is ever silently defaulted to a fabricated strong opinion").
- **Locking risk:** negligible — a single `alter table add column` with no default acquires only a brief metadata lock.
- **Destructive operations / data overwrite risk:** none.
- **Rollback/recovery:** trivial — drop the 2 columns.
- **Compatibility with current production schema:** confirmed compatible.
- **Safe additive:** yes.
- **Required before deploy:** yes for the 2 fields to actually persist — `savePositionSizingPreferences` (Settings and the new onboarding Step 1) currently returns a clean `{ error }` against production without it, never a crash.

### 4.3 Cash architecture — explicitly re-verified

- **`portfolios.cash_balance` remains the single source of truth** for real, ledger-backed cash. Confirmed: no other column anywhere holds a competing "current cash" value that any of the 5 RPCs or `applyMoneySettingsUpdate` reads from or writes to.
- **There is no `user_settings.total_cash` column in this schema at all** (verified: no migration ever creates one). The Cash / Deployable Capital V1 system (a completely separate, pre-existing, untouched feature feeding Human Action Engine's confidence gates) uses differently-named columns — `deployable_capital_amount`, `deployable_capital_total_cash`, `deployable_capital_reserved_cash` — and neither this migration nor any code this pass touched reads, writes, or dual-writes any of them. They are not dropped, not touched, not conflated with the new ledger's `portfolio_reserved_cash`.
- **`user_settings.portfolio_reserved_cash`** is the reserve preference for the new ledger — confirmed distinct by name and by every consumer (`position-service.ts`'s `getPortfolioCashContext`, the 5 RPCs' own `v_reserved` lookups) from `deployable_capital_reserved_cash`.
- **Deployable cash is always derived**, never its own stored column: `computeDeployableCash(cashBalance, reservedCash) = max(cashBalance - reservedCash, 0)`, applied identically in `position-math.ts` (client/server shared), every RPC's own `v_deployable` calculation, and the new onboarding Step 2's preview.
- **Backfill for existing users:** `portfolio_reserved_cash` is nullable with no default; every consumer already treats `NULL` as `0` ("nothing reserved"), so existing users are unaffected until they explicitly set a reserve.
- **No overwrite risk:** since no `total_cash`-named column exists to confuse with, there is no code path in this migration or this pass's changes that could overwrite a valid `cash_balance` with a legacy value — this specific risk the prompt asked about does not exist in this schema.

### 4.4 Transaction architecture — explicitly re-verified

- `portfolio_transactions`: immutable, append-only, RLS-protected select-only for the owner, written exclusively by the 5 security-definer functions (Section 4.1).
- `opened_at`: date-only (no time), on `portfolio_holdings`, set by `open_position()`/`correct_position()`/(this pass's) `savePosition()` — never inferred.
- Realized P/L: only ever set on `REDUCE`/`CLOSE` rows, `NULL` (never a fabricated `0`) on `BUY`/`ADD`.
- Recommendation → execution foundation: `recommendation_event_id`/`recommended_amount`, loose text reference (no FK, matching the existing `ai_chat_credit_transactions` pattern), only ever set when a caller explicitly supplies it — nothing in this pass or the Full Rebuild infers or guesses a match.
- Correction/audit approach: `position_corrections`, a separate table (Section 4.1's enum-invariant reasoning), RLS select-own, written only by `correct_position()`.
- **No production data destruction anywhere in either migration** — every operation is additive.

---

## 5. Final blueprint parity audit

### 5.1 Today — PASS
Greeting, integrated (non-boxed-grid) money metrics, dynamic non-clickable Radar message with no scan-count/"Radar Active" text, "Your Portfolio Plan" (max 3, priority rules from Phase 5's `selectTodayPortfolioPlan`), "Candidates worth a look" (max 3, `selectTodayCandidates`), Today→Radar links, Today→History preview. Verified via `today.spec.ts` (Section 3) and dev-preview content checks (Section 14).

### 5.2 Radar — PASS, with one documented, non-blocking GAP
Centered search, 3 side-by-side desktop columns with the approved titles, portfolio assets excluded from the Opportunities column by construction (Phase 3's composer), "Add to candidates"/detail Sheet with 5 variants and no separate evidence section, Decision Engine internals untouched (Section 6). **GAP:** the blueprint asks for mobile *swipe* between columns; the actual implementation uses accessible Tabs (Base UI, real keyboard/screen-reader semantics) instead — a deliberate Phase 4 decision, documented in that phase's own code comment, made because this app has no swipe/carousel library. Implementing real swipe gestures would mean adding a new dependency, which requires explicit approval this pass doesn't have and which "no new product feature" also cautions against — not attempted. Functionally equivalent (every column is reachable and usable on mobile), just not gesture-driven.

### 5.3 Portfolio — GAP found and FIXED this pass
See Section 5.6 below (folded in since the fix is the finding).

### 5.4 Assets — PASS
Categories match (Popular/Stocks(us-stock)/BIST/Crypto/ETF/Commodity/Recently viewed — a superset of the blueprint's 4 named categories, not a violation since the blueprint doesn't say "only these"). Table columns, Asset Detail (price chart/market metrics/AI sentiment/summary/quick actions), and AI Sentiment never resolving to a BUY/SELL/HOLD instruction were all already verified during Phase 6's own audit and re-spot-checked this pass.

### 5.5 History — PASS
Exactly 2 tabs (Transactions / Radar History), verified via `history.spec.ts` (Section 3) to actually swap content on tab switch, not just render 2 labels. Recommendation-relation display and partial-execution display were built in Phase 1/5 and untouched this pass.

### 5.6 Portfolio — was GAP, now PASS (fixed this pass)
Before this pass: rendered `PortfolioOverview` (Health), `NeedsAttentionSection`, `HoldingsTable`, `PortfolioIntelligenceSection`, `AllocationBar` (distribution chart), and `PortfolioAssessment` (AI) — the full pre-finalization "Portfolio Page Redesign" layout. Now: exactly `PortfolioMoneySummary` (Portfolio Summary + Money Settings trigger, together) and `HoldingsTable` (Positions) — matching "only: Portfolio Summary, Money Settings, Positions" exactly. Fix detailed in commit `cb65ba0`. **Orphaned but preserved, not deleted** (same convention as Phase 8's retired routes): `PortfolioOverview`, `NeedsAttentionSection`, `PortfolioIntelligenceSection`, `AllocationBar`, `PortfolioAssessment`. `PortfolioAssessment` in particular wraps a real `AiProvider` call (`analyzePortfolioAction`) that is now completely unreachable from any page — flagged in Section 16 as something the product should either give a new home (e.g. `/ai-analysis`) or formally retire, not left silently orphaned indefinitely.

### 5.7 Settings — PASS
Exactly 4 groups (Profile / Investment Preferences / Money Settings / Notifications), confirmed unchanged since Phase 7. Risk/horizon/asset types/max position weight/target position count all present in Settings > Investment Preferences. Money Settings reuses `MoneySettingsDialog`, the same component/action Portfolio and the new onboarding Step 2 use.

### 5.8 Navigation — PASS
Desktop + mobile order exactly Today/Radar/Portfolio/Assets/History/Settings (Phase 8, re-verified this pass via dev-preview, Section 14). All 4 legacy redirects (`/dashboard`, `/watchlist`, `/opportunities`, `/activity`) confirmed still firing. No broken internal links found in this pass's own changes (typecheck + build both clean).

### 5.9 Visual parity — PASS
No new visual redesign was initiated this pass, per instruction — every change was either a page-composition removal (Portfolio) or new form/step content built with this app's existing primitives (`OnboardingStepShell`, `ChoiceGrid`, shadcn/Base UI components, existing Tailwind tokens). No new colors, fonts, or card-grid patterns were introduced.

### 5.10 Money / Transactions — PASS
Fully covered in Section 4.3/4.4.

---

## 6. Radar Decision Engine — untouched, re-verified

Same verification method as the Full Rebuild report, re-run for this pass's own commits: `git diff --stat 267e267..cb65ba0 -- src/features/human-action-engine/ src/features/signal-engine/ src/features/radar-engine/` (comparing the state right after the Full Rebuild report's commit to this pass's final commit) returns **empty output**. Zero lines changed in any of those three directories during this entire finalization pass.

---

## 7. Full test results

`pnpm test` (Vitest): **3855 / 3855 passing**, 346 test files, 0 failures (up from 3848/345 at the end of the Full Rebuild — +7 tests, +1 file, all from this pass's new coverage: 5 in `onboarding-store.test.ts`, 2 in `portfolio/actions.test.ts`).

---

## 8. Typecheck

`tsc --noEmit`: **clean**, re-run after every meaningful change in this pass (onboarding rewrite, Playwright migration, Portfolio simplification).

---

## 9. Lint

`pnpm lint` (ESLint): **0 errors**, **13 warnings** — the exact same pre-existing baseline as the Full Rebuild report (`expandable-search.tsx`, `feature-flags.test.ts`, `decision-guidance/builder.test.ts`, `personal-relevance/builder.test.ts`, `news-data.test.ts`), none of which this pass touched. One transient warning this pass introduced (an unused `z` import left behind after deleting `onboarding/schema.ts`'s two now-dead schemas) was found and fixed before the final count.

---

## 10. Build

`pnpm build`: **succeeds**, all 44 routes compile. `/onboarding`'s bundle shrank from 15.3 kB (Phase 7) to 11.3 kB (12 steps → 5). `/portfolio`'s bundle shrank from 8.96 kB to 5.64 kB (Section 5.6's simplification).

---

## 11. Accessibility

No new automated axe scan was run — this repo has no jsdom/component-test harness (by convention) and no browser tool was connected this session, the same limitation every prior phase of this rebuild operated under. What was verified: every new interactive element (the new onboarding steps' buttons/inputs/labels) reuses this app's existing accessible primitives (`Label`+`Input` pairs, `ChoiceGrid`'s `aria-pressed` buttons, `OnboardingStepShell`'s existing heading/description structure) rather than introducing new unlabeled controls. No new accessibility regression is introduced by code inspection, but a real axe/browser pass is a genuine prerequisite before release (Section 17).

---

## 12. Mobile

`mobile-viewport.spec.ts` (fixed in Phase 8, unchanged this pass) already covers the 6 primary routes + Settings sub-pages at 375px. This pass's new onboarding step components use the same responsive primitives (`grid-cols-1 sm:grid-cols-2/3`) as every other step in the wizard — no new mobile-specific layout was introduced. Not re-run live this pass (requires the live Playwright suite against a real deployment — same prerequisite as Section 3/17).

---

## 13. RLS / security

Covered in depth in Section 4 for both pending migrations — every new table has RLS enabled with an owner-scoped `select`-own policy and no client insert/update/delete path; every new/changed RPC and `savePosition`'s extended schema derive the caller's identity exclusively from `auth.uid()`/`resolveSession()`, never a client-supplied user id. No RLS or auth-boundary code was modified this pass — `savePosition`'s new `openedAt` field is validated by the existing zod schema and written through the existing `verifyPortfolioOwnership` + RLS-scoped client path, unchanged.

---

## 14. Dev-preview verification

Ran `NEXT_PUBLIC_DEV_PREVIEW=true pnpm dev`, confirmed via curl:

- All 6 primary routes (`/today`, `/radar`, `/portfolio`, `/assets`, `/history`, `/settings`) return 200.
- All 4 legacy redirects (`/dashboard`→`/today`, `/watchlist`→`/radar`, `/opportunities`→`/radar`, `/activity`→`/history`) fire correctly.
- `/portfolio`'s simplified content confirmed via HTML grep: "Portfolio Summary" and "Edit money settings" present; "Needs Attention"/"Portfolio structure"/"Allocation"/"Portfolio Assessment" absent as *rendered* content (an initial false-positive grep hit on the string "Portfolio Health" turned out to be the page's embedded next-intl translation-dictionary JSON, present on every page regardless of what's rendered — confirmed not actually in the DOM via a tag-scoped re-check).
- `/radar`, `/history`, `/today` content spot-checked for their key real strings (Section headings, tab labels, metric labels) — all present.
- No server errors in the dev log during any of the above.

**Not verified via dev-preview: the onboarding wizard's actual click-through behavior.** `/onboarding` redirects dev-preview sessions straight to `/today` (pre-existing behavior, unchanged by this pass — dev-preview has no real `profiles`/`portfolios` rows to onboard). This means the new 5-step flow's interactive behavior (Continue/Back, the money-settings math preview, the position add/edit/delete list) was verified by typecheck + full test suite + build + careful code-path review during construction, but not by an actual rendered click-through in this session. A deliberate choice not to force this: exercising it for real would need either (a) a real, throwaway signup against production — a real production write this pass wasn't authorized to make, especially since Step 3's `savePosition.openedAt` write would currently fail against production anyway (the required migration, Section 4.1, isn't applied yet), or (b) bypassing the dev-preview guard in a way this pass judged too invasive for a "verify, don't redesign" pass. This is the single largest verification gap this pass leaves open — see Section 17, item 1.

---

## 15. Git commits

Working tree clean at time of writing (only the two pre-existing, deliberately-excluded untracked files remain). Branch `main`, nothing pushed.

```
cb65ba0 chore: final blueprint parity -- Portfolio page reduced to Summary/Money/Positions
994d35d test: migrate legacy production specs to their new-page equivalents
71d48f6 finalize: consolidate onboarding to five steps
267e267 docs: Full Product Rebuild final implementation report
841689f phase8: navigation migration and legacy route cleanup
```

(One minor, harmless git-history note: the 4 renamed Playwright spec files were staged as pure renames — via `git mv`, before their content was rewritten — inside commit `71d48f6`, so that commit's diff shows them as identical renames; their real content changes are fully captured in `994d35d`. No content is lost or misattributed, just split slightly differently across the two commits than a from-scratch staging would have produced.)

---

## 16. Remaining known issues

1. **Onboarding click-through was not verified live** — Section 14's gap. Needs real browser verification once a deployment exists and the pending migrations are applied.
2. **5 orphaned Portfolio components** (`PortfolioOverview`, `NeedsAttentionSection`, `PortfolioIntelligenceSection`, `AllocationBar`, `PortfolioAssessment`) — real, working, tested code with no reachable UI entry point anymore. `PortfolioAssessment` specifically wraps a real AI provider call with nowhere to run. Needs a product decision: give one or more of these a new home (e.g., `PortfolioAssessment` on `/ai-analysis`), or formally delete them in a follow-up cleanup commit.
3. **Radar mobile swipe** (Section 5.2) — blueprint asks for swipe, implementation uses accessible tabs. Would need a new dependency (requires approval) to close for real; functionally equivalent today.
4. **The 4 retired route directories** (`/dashboard`, `/watchlist`, `/opportunities`, `/activity`) — still not deleted, per the Full Rebuild report's own Section 6 deferral, unchanged this pass.
5. A full Content-Security-Policy remains a pre-existing, out-of-scope gap (noted in `next.config.ts`'s own comment, carried forward from the Full Rebuild report).

---

## 17. Exact production release prerequisites

In order:

1. **Apply both pending migrations** to the linked production project (`tirgsclrmsififkhbtso`): `pnpm exec supabase db push`, after one more human read of both files. Until this runs, every position action from the Full Rebuild AND this pass's `savePosition.openedAt`/onboarding Step 2/3 writes fail cleanly (`{ error }`) against real data rather than working.
2. **Real browser verification of the onboarding wizard**, end to end, against a staging/preview deployment with the migrations applied — Section 14's gap. Specifically confirm: Step 2 correctly creates a portfolio silently on first save, Step 3's position entries never move `cash_balance` and never appear in `/history`'s Transactions tab as a fabricated same-day BUY, and Step 5's completion sequencing (`completeInvestmentProfileReview` → `completeOnboarding` → redirect) works under real network latency, not just in isolated unit tests.
3. **Deploy this branch and run the real production Playwright suite** — both the 5 migrated specs (Section 3) and the existing suite — for real, not by inspection.
4. **Resolve or accept the 2 orphaned-feature findings** (Section 16, items 2–3) as an explicit product decision before or shortly after release, so `PortfolioAssessment` in particular doesn't sit invisibly dead indefinitely.
5. Once the above are green, **delete the 4 retired route directories** in a small follow-up cleanup commit, per the Full Rebuild report's own next-steps list.
