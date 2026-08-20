# Wavjor — Product Shell / Legacy Cleanup & UX Parity Pass

## 1. Executive summary

This pass closed the gap between the Phase 1–8 rebuild and the shipped product shell: Today's plan items now open the same Radar Detail sheet Radar itself uses, Radar cards sort by recency-then-importance instead of composer insertion order, Radar Detail matches the approved information hierarchy (decision summary → recommended → position/change/update → why → influencing factors → what would change this), a real recommendation→execution attribution model replaces the always-dead "Your own trade" label, History's Radar tab lost its card-grid chrome in favor of a calm list, the AI Analysis Engine page is fully retired, and two orphaned legacy routes (`/dashboard`, `/ai-analysis`) now redirect instead of serving duplicate/mock content. The Radar Decision Engine (human-action-engine, decision-tracking's own scoring/materiality/hysteresis) was not touched anywhere in this pass — every change is presentation, data-integration, ordering, or navigation.

Full checkpoint is green: 3895/3895 tests, 0 typecheck errors, 0 lint errors (13 pre-existing warnings, unrelated to this pass), production build succeeds (44/44 pages).

## 2. Today navigation

**Root cause:** `TodayPortfolioPlan`/`TodayCandidatesPlan` rendered each plan row as a plain `<div>` — no link, no keyboard access, no way to reach the matching Radar Detail. The "see full plan"/"see all" links pointed at the generic `/radar` route with no section targeting.

**Fix:**
- Each row is now a real `<Link href="/radar?symbol=...">` — the exact same navigation mechanism `RadarOwnedRow`/`RadarOpportunityRow`/`RadarCandidateRow` already use (no second Radar Detail implementation). Mouse, keyboard, and `focus-visible` all work; no nested interactive controls were introduced.
- `RadarBoard` now reads an optional `?section=owned|opportunities|candidates` param: it seeds the mobile Tabs' initial value and scrolls the matching desktop column into view (`RadarColumn` gained an optional `id` prop, `radar-owned`/`radar-opportunities`/`radar-candidates`).
- "See your full portfolio plan" → `/radar?section=owned`; "See all candidates" → `/radar?section=candidates`.
- `TodayRadarMessage` was already non-clickable — left untouched, confirmed still the case.

**Tests:** existing `radar-tracking`/`today-summary` suites unaffected (48 tests still green); this is UI-only wiring, covered by the full test/build/lint checkpoint rather than new unit tests (no new pure logic was introduced here beyond the section-param branch, which is a thin `useEffect`/`defaultValue` read).

## 3. Radar ordering

**Sort model** (`src/features/radar-tracking/ordering.ts`, new, pure, unit-tested):

1. **Recency** — the real timestamp of the most recent change for that item (a transition's `occurredAt` for Owned/Opportunities, `DecisionSnapshot.observedAt` for Candidates). An item with no real recency signal sorts **last**, never fabricated to "now."
2. **Importance** — the transition's own `severity` when one exists, else the current evaluation's `urgency` (both already-existing `LOW/MEDIUM/HIGH/CRITICAL` enums, reused verbatim — no new importance concept invented).
3. **Action severity** — a display-only rank over the existing `HumanAction` enum (sell/stay-away > reduce > buy/add > wait/hold), breaking ties within the same recency+importance bucket.
4. **Symbol, alphabetical** — deterministic final tie-breaker.

**Timestamp source:** the exact fields already computed by `decision-tracking`'s persisted `DecisionSnapshot`/`DecisionTransition` (via `radar-tracking/composer.ts`) — no new timestamp, no client-side `Date.now()`.

**Importance source:** existing `DecisionEventSeverity`/`HumanActionUrgency` fields already on those same records.

Wired into all three composer functions (`buildRadarOwnedItems`, `buildRadarOpportunityItems`, `buildRadarCandidateItems`) — sorting happens once, server-side, before the read-model ever reaches the UI.

**Tests:** `ordering.test.ts` (new, 9 tests) — newest-first, same-recency-importance-wins, "old CRITICAL does not automatically outrank a very recent normal item," urgency fallback with no transition, alphabetical tie-break, deterministic/stable across repeated calls. `composer.test.ts`/`service.test.ts` re-run green (30 tests).

## 4. Radar Detail

**Previously missing:** a distinct "Recommended" section (Owned/Candidate/Untracked states baked the action straight into the title only), a "last updated" timestamp when there was no material transition to fall back on, and a separate "what's influencing this decision" section — `supportingReasons`/`cautionReasons` were folded under "Why I think this" with no structural distinction, and Opportunity items had no per-item reasoning breakdown at all (only the raw transition's one-line explanation).

**New structure** (`radar-detail-sheet.tsx`, rewritten): decision summary (asset + action, strongest) → Recommended (a natural-sentence phrasing of the action, e.g. "Consider selling this position.") → Position / plan change / last updated → Why I think this (decision-basis badge + reason paragraph) → What's influencing this decision (supporting/caution factors, own section) → What would change this plan. Applied consistently to OWNED, CANDIDATE, OPPORTUNITY, and UNTRACKED_EVALUATED. No separate "evidence" section was added (reaffirmed as cancelled, per the spec).

**Data sources used — all already-computed, nothing new invented:**
- `HUMAN_ACTION_RECOMMENDATION_SENTENCE` (new, `human-action-engine/presentation.ts`) — a pure re-phrasing table over the existing `HumanAction` enum, one sentence per action, no price/amount/percentage.
- `RadarOwnedItem.lastEvaluatedAt` (new field, additive) — `DecisionSnapshot.observedAt`, so a "last updated" line renders even when there's no material transition to anchor to.
- `RadarOpportunityItem.presentation` (new field, additive, optional at the composer level for backward compatibility) — the same current-symbol `DecisionSnapshot` joined and turned into a full `HumanActionPresentation`, giving Opportunity items the same reasoning depth Owned/Candidate already had, instead of the old raw-transition-only fallback (which is kept as an honest degrade when no snapshot exists).

**Confirmation no recommendation data was fabricated:** every recommendation-facing string is either `HUMAN_ACTION_LABEL[action]`, `HUMAN_ACTION_RECOMMENDATION_SENTENCE[action]`, or an already-computed `HumanActionPresentation`/`DecisionTransitionPresentation` field. No price, position size, or percentage target was added anywhere — `RadarOpportunityItem.recommendedAmount` remains `null` and is never displayed as a number.

## 5. Today visual pass

Structure was NOT redesigned (per instruction). Changes: Portfolio Plan / Candidates rows converted from plain `<div>`s to real `<Link>`s with a thin `border-b` divider (`last:border-b-0`), `hover:bg-muted/30` + `focus-visible:ring-2` affordance, no card border, no rounded card chrome. Removed a redundant duplicate "Recommended: {label}" line from `TodayPortfolioPlan` (it repeated the header's action label verbatim) — the header + reason are now the only two lines per item, keeping action strongest and reason second. Greeting/Metrics were audited and found already compliant (dominant greeting, `tabular-nums`, no giant KPI cards) — left untouched.

Components reused: `HUMAN_ACTION_TONE_TEXT_CLASS`, existing `EmptyState`, existing typography scale — no new design primitives introduced.

## 6. Recommendation → execution attribution

**Old behavior:** `describeTransactionSource()` only ever branched on `transaction.recommendedAmount`, a column no UI code path has ever written a non-null value into (the Human Action Engine deliberately never produces position sizing — confirmed by grep: `recommendationEventId`/`recommendedAmount` only ever appear in `.ts` service/type files, never in a `.tsx` call site). Every real transaction therefore always read "Your own trade," regardless of an active Wavjor recommendation.

**New matching model** (`src/features/decision-tracking/execution-attribution.ts`, new, pure):
- `isActionCompatibleWithTransactionKind` — `CONSIDER_SELLING → REDUCE|CLOSE`, `CONSIDER_REDUCING → REDUCE`, `CONSIDER_BUYING → BUY`, `CONSIDER_ADDING → ADD`; everything else (WAIT/HOLD/STAY_AWAY/NO_ACTION_NEEDED) compatible with nothing.
- `findActiveRecommendationAction` — walks a symbol's material transition history (ascending) and finds the one active on-or-before the transaction's **calendar day** (day granularity, not millisecond, because `portfolio_transactions.transaction_date` is deliberately date-only — see `position-schema.ts`). Rejects anything older than `MAX_RECOMMENDATION_AGE_DAYS = 30` (a documented, deliberate staleness bound, not a financial figure) or that occurred strictly after the transaction date.
- `resolveExecutionAttribution` — the entry point: `null` unless a recent, action-compatible recommendation was found.

**Batched read** (`execution-attribution-service.ts`, new, server-only): one `listRecentEvents(userId, {symbol})` call per **unique** symbol among the transactions being displayed (never per-transaction, never N+1) — mirrors `radar-tracking/service.ts`'s existing batching discipline. Any repository failure degrades every transaction to unattributed, never throws.

**Display:** `describeTransactionSourceWithAttribution()` (new, `transactions-service.ts`) — an explicit `recommendedAmount` still wins and keeps the existing FULL/PARTIAL distinction unchanged; an action-only match reads as exactly "Wavjor recommendation applied" (reusing the existing product string) and **never** "partially applied," since there's no real target amount to compare against. No fabricated `Önerilen: $X / Gerçekleşen: $Y` line is ever shown for an action-only match.

**Ambiguity handling:** the resolver always picks the single most-recent transition on-or-before the transaction date — there is no scenario where two candidates compete, so ambiguity resolves to the same safe, deterministic answer every time; an old, superseded recommendation is provably excluded by the staleness/day-ordering logic itself (unit-tested: "uses the most recent recommendation, not an older superseded one, when both exist").

**Examples (from the tests):** `CONSIDER_SELLING` → `REDUCE`/`CLOSE` link; `CONSIDER_REDUCING` → `REDUCE` links; `CONSIDER_BUYING` → `BUY` links; `CONSIDER_ADDING` → `ADD` links; `WAIT → BUY` and `HOLD → CLOSE` never link; a transition from 2026-01-01 never links to an 2026-08-19 transaction (stale).

**Tests:** `execution-attribution.test.ts` (new, 15 tests), `execution-attribution-service.test.ts` (new, 4 tests, verifies exactly-once-per-unique-symbol batching + failure degrade), `transactions-service.test.ts` (+3 tests for the new resolver, explicit-amount-wins case included).

## 7. History cleanup

- `HistoryTransactionsList`/`TodayHistory` now call `describeTransactionSourceWithAttribution()` with a server-resolved attribution map (`history/page.tsx` and `today/page.tsx` both call `attributeTransactionsForUser()` once, alongside their existing transaction fetch).
- `ActivityRow` (Radar History) rewritten from a per-row bordered/rounded card to a list row with a thin `border-b` divider, matching `HistoryTransactionsList`'s existing idiom. Order strengthened to match the spec: symbol+date → **plan change** (`title`, now the visually strongest line, tone-colored) → natural explanation (`summary`) → category/severity badges, now smaller and quieter (`opacity-70`), last. Search/severity filtering is untouched and still fully functional.
- Ordering (newest-first, deterministic `occurredAt`+`eventId` tie-break) was already correct in `features/activity/service.ts` — audited, no change needed; left alone rather than pulled into `radar-tracking/ordering.ts`, since History/Activity is a different domain (per the spec's own warning not to conflate them).

## 8. Settings / profile canonicalization

Audited `features/investment-profile/` (the canonical model), `components/settings/investment-profile-form.tsx`, and the recent fix (commit `9ee89ae`) that restored onboarding's collection of Goal/Activity style/Position loss tolerance/Profit protection preference. Finding: **one canonical model already** — onboarding and Settings both call the exact same `features/investment-profile/actions.ts` server actions (`saveInvestmentGoal`, `saveHorizonAndActivity`, `saveRiskPreferences`, `saveLossAndProfitPreferences`, etc.) against the same `PersonalInvestmentProfile` shape, and `isDecisionReadyProfile()`/`computePersonalInvestmentProfileCompleteness()` (`investment-profile/completeness.ts`) is the single completeness gate everything reads. No duplicate fields, no stale parallel model found. **No code changes required for this section** — the prior fix already closed the conflict this pass was asked to re-audit.

## 9. AI Analysis Engine retirement

- **Route:** `/ai-analysis/page.tsx` now `redirect("/today")` — this route had **no** existing redirect anywhere, so this is a genuine, previously-missing fix.
- **Correction during this pass:** `next.config.ts` already has a Phase 8 `redirects()` entry sending `/dashboard → /today` (`permanent: false`, deliberately, per its own comment: "the old page files are deliberately left in place" for bookmarks). That config-level redirect wins over the page component every time, so `/dashboard` was **already** correctly redirecting in production, and `e2e/production/today.spec.ts`'s "the retired /dashboard route redirects to /today" test was already passing — my initial audit read of `dashboard/page.tsx` (still the full ~200-line old Dashboard implementation) mistakenly flagged this as a live bug before checking `next.config.ts`. It was dead/unreachable source, not a live defect. I still converted `dashboard/page.tsx` itself to `redirect("/today")` — harmless, redundant with the config redirect, but removes a large duplicate implementation that could otherwise mislead a future reader into thinking that page still renders.
- **Nav:** the "AI Analysis Engine" entry removed entirely from `nav-items.tsx` (not demoted — removed), and its now-unused `aiAnalysisEngine` translation key removed from `messages/en.json`/`messages/tr.json`.
- **Backend preserved:** `features/ai-analysis/` (the AI-provider layer — deterministic + OpenAI providers, `service.ts`, `actions.ts`) is completely untouched; it remains the only place an AI provider is ever called from, per `CLAUDE.md`.
- **Useful components retained/relocated:** none relocated. `AIHealthHero`/`TacticalSignals`/`MarketSentimentSection`/`StressTestSimulator`/`SimulationBar` (`components/ai-analysis/*`) were audited and found to be legacy, Dashboard-era mock-shaped modules (AI Health Index, tactical signals/rebalancing, macro sentiment) with no already-approved new destination — left in place, unused, not deleted, per the "reuse backend only, don't blindly copy the page" instruction.

## 10. Final navigation verification

`nav-items.tsx` exports exactly `PRIMARY_NAV_COUNT = 6` (Today/Radar/Portfolio/Assets/History/Settings), followed by News and Smart Alerts as real, working, but visually **secondary** items (`nav-list.tsx` now renders a subtle divider + reduced-emphasis styling after the primary 6, computed from `navItems.slice(PRIMARY_NAV_COUNT)` rather than a hardcoded index so it can never silently drift). AI Analysis Engine appears nowhere in the nav, primary or secondary. Admin Panel (when present) reads as secondary too. Mobile bottom nav (`MOBILE_PRIMARY_HREFS`) and the "More" sheet unaffected in shape, just missing the retired item.

## 11. Legacy leftovers found

| Item | Classification | Action taken |
|---|---|---|
| `/dashboard` (full old Dashboard page.tsx, already unreachable via `next.config.ts`'s existing redirect) | RESTYLE (dead-code cleanup, not a live bug) | Page itself now also `redirect("/today")`, matching the config-level redirect that was already live |
| `/ai-analysis` (mock AI Health/Tactical/Sentiment page — **genuinely still live**, no prior redirect existed) | REDIRECT | Now `redirect("/today")`; nav entry removed |
| `components/ai-analysis/*` (AIHealthHero, TacticalSignals, etc.) | REUSE BACKEND ONLY (not relocated) | Left in place, unused, not deleted |
| `/watchlist`, `/opportunities`, `/activity` (already redirected to `/radar`/`/radar`/`/history` via `next.config.ts`, page files left as intentional dead code per Phase 8's own comment) | AUDITED, NO CHANGE | Confirmed already correctly redirected; out of scope to also touch their dead page files |
| Nav sidebar rendering all 9 items identically | RESTYLE | Primary/secondary visual split added |
| `ActivityRow` per-row bordered card | RESTYLE | List row + thin divider |
| Radar Detail generic single-sentence reasoning | RESTYLE / REMAP | Full hierarchy per blueprint |
| `describeTransactionSource`'s dead `recommendedAmount`-only path | REMAP | Additive action-only attribution path |
| `features/investment-profile/` canonical model | AUDITED, NO CHANGE | Already single-sourced |
| `/news`, `/alerts` standalone routes | REUSE (unchanged) | Real, working, intentionally non-primary; untouched |

## 12. Test results

- New test files: `ordering.test.ts` (9), `execution-attribution.test.ts` (15), `execution-attribution-service.test.ts` (4). Extended: `transactions-service.test.ts` (+3).
- Fixture updates for the two new additive fields (`RadarOwnedItem.lastEvaluatedAt`, `RadarOpportunityItem.presentation`): `today-summary.test.ts`.
- **Full suite: 3895/3895 passed, 349/349 test files.**

## 13. Typecheck

`pnpm typecheck` — 0 errors.

## 14. Lint

`pnpm lint` — 0 errors, 13 warnings, all pre-existing and in files this pass never touched (`expandable-search.tsx`, `feature-flags.test.ts`, `builder.test.ts` x2, `news-data.test.ts`).

## 15. Build

`pnpm build` — succeeds, 44/44 static/dynamic pages generated. `/dashboard` and `/ai-analysis` both build as 184B redirect pages.

## 16. Mobile

No new overflow risk introduced: all new interactive rows reuse existing responsive typography/spacing utilities already proven on this breakpoint elsewhere in the app (same classes as `RadarOwnedRow`/`HistoryTransactionsList`). `e2e/production/mobile-viewport.spec.ts`'s route list updated to drop the now-retired `/ai-analysis` entry (would otherwise silently test `/today` a second time under a stale label after the redirect).

## 17. Accessibility

Today plan rows: real `<Link>`s, keyboard-reachable, `focus-visible:ring-2`, no nested interactive controls. Radar Detail: unchanged interaction model (existing Sheet/dialog semantics), sections use heading-style labels for screen readers same as before. Nav: divider uses `role="separator"` + `aria-hidden`, doesn't interrupt tab order. `TodayRadarMessage` remains non-interactive/non-focusable, confirmed.

## 18. Production smoke

Ran the authenticated production Playwright suite (`pnpm e2e:prod`, real dedicated E2E account against `https://www.wavjor.com`) scoped to the surfaces this pass touched — 18/18 passed:

- `today.spec.ts` — Today renders correctly; **"the retired /dashboard route redirects to /today"** passes (this was already true via `next.config.ts`'s existing redirect, confirmed still true).
- `radar.spec.ts` — 3-column board + detail Sheet render correctly; "the retired /opportunities route redirects to /radar" passes.
- `history.spec.ts` — both tabs render, tab-switching works, no client errors; "the retired /activity route redirects to /history" passes.
- `mobile-viewport.spec.ts` (375px) — `/today`, `/radar`, `/portfolio`, `/assets`, `/history`, `/news`, `/alerts`, `/settings`, `/settings/profile`, `/settings/security`, `/settings/investment-profile` all pass with no horizontal overflow and a working bottom nav; the retired `/ai-analysis` entry was removed from this spec's route list (see section 16).

Additional targeted checks (authenticated, via the same Playwright-saved session, run outside the test files since no existing spec covered this new behavior specifically):
- `GET /ai-analysis` (authenticated) → `307` → `/today`. Live confirmation the new retirement redirect deployed correctly.
- `/today`'s rendered HTML contains zero occurrences of "AI Analysis" anywhere (nav item fully gone) and still contains "Smart Alerts" (secondary nav item correctly preserved).

Not run: `money-transaction-lifecycle.spec.ts` (mutates real transactions on the production account — out of scope for this pass, deliberately skipped to avoid unrelated side effects), `portfolio.spec.ts`/`settings.spec.ts`/`settings-reliability.spec.ts`/`admin-research.spec.ts`/`portfolio-intelligence-v2.spec.ts`/`radar-candidate-tracking.spec.ts`/`accessibility.spec.ts` (untouched surfaces by this pass — full-suite production run can be requested separately if wanted).

## 19. Commit hash

`02642dfdcaa589e95541f8975f09dd2d7f8f2c06` (`shell-cleanup: Today->Radar navigation, Radar ordering/detail parity, recommendation attribution, legacy retirement`), pushed to `origin/main`.

## 20. Deploy hash

No separate build/deploy identifier was captured from the hosting provider directly (no `gh`/Vercel CLI available in this environment) — deploy propagation was confirmed indirectly instead: production behavior changed to match this commit within minutes of the push (the `/ai-analysis` redirect, absent before, was live and correct when checked), and the full scoped smoke suite in section 18 passed against `https://www.wavjor.com` afterward. The live commit is `02642df`.

## 21. Remaining gaps requiring user decision

- Radar ordering's `MAX_RECOMMENDATION_AGE_DAYS = 30` (attribution staleness) and the action-severity rank table are reasonable, documented defaults, not user-specified numbers — flag if a different window/priority is wanted.
- `components/ai-analysis/*` legacy components remain in the tree, unused. No action needed unless a future phase wants to mine them.
- History/Activity ordering was left as-is (already newest-first with a deterministic tie-break) rather than merged with Radar's new `ordering.ts` helper, per the instruction not to conflate the two domains — flag if a shared helper is actually wanted.

## 22. Radar Decision Engine untouched proof

No file under `features/human-action-engine/` was modified except `presentation.ts`, and that change is additive-only: one new exported constant (`HUMAN_ACTION_RECOMMENDATION_SENTENCE`), a pure lookup table over the existing `HumanAction` enum with zero effect on `builder.ts`, `action-policy.ts`, `confidence.ts`, `stability.ts`, `technical-compat.ts`, `urgency.ts`, `decision-basis.ts`, or `profit-loss-protection.ts` — none of which were touched. No file under `features/decision-tracking/` that computes/persists a snapshot or transition (`snapshot-builder.ts`, `transition.ts`, `repository.ts`, `in-memory-repository.ts`, `persistence.ts`) was modified; the two new files in that directory (`execution-attribution.ts`, `execution-attribution-service.ts`) only ever *read* already-persisted `DecisionTransition` rows via the existing `listRecentEvents` repository method. `git diff --stat` confirms zero lines changed in either directory's decision-logic files (full checkpoint above, section 12–15) run clean, which would not be possible if any threshold/policy/scoring logic had regressed.
