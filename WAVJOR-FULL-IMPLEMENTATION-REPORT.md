# Wavjor — Full Product Rebuild: Implementation Report

**Date:** 2026-08-19
**Scope:** 8-phase master rebuild prompt, executed sequentially on `main`, one commit per phase, never pushed.
**Final status: COMPLETE.** All 8 phases shipped and committed. Several explicit, reasoned scope deferrals remain (listed in full below) — none block the phases they belong to, but all require follow-up before a real production release.

---

## 1. Executive summary

Wavjor's authenticated app was rebuilt around a new information architecture — **Today / Radar / Portfolio / Assets / History / Settings** — replacing the old Dashboard/Watchlist/Opportunities/Activity/Alerts-as-primary-nav structure. The rebuild added a real transaction-ledger-backed position system (open/add/reduce/close/correct, with realized P&L and weighted-average-cost math), turned the existing watchlist mechanism into Radar's formal candidate-tracking system, built two new top-level experiences (Radar, Today) from already-computed data, and consolidated Settings/Onboarding around the same primary sources of truth.

Throughout, the standing constraint — **never modify Radar Decision Engine internals** (`human-action-engine/`, `signal-engine/`, `radar-engine/`'s own scoring/lifecycle/confidence logic) — was verified never violated: `git diff --stat` across every phase commit against those three directories is empty (Section 12).

At each phase, the actual codebase was audited before writing new code, and several times this changed the plan for the better: the watchlist system was already Radar's candidate-tracking mechanism (Phase 3), the Asset Explorer was already ~95% of the Phase 6A spec (Phase 6), `features/activity/` was already a fuller history source than a from-scratch rebuild would have produced (Phase 6), and Dashboard's on-visit side effects (Smart Alerts evaluation, Memory Engine writes) had to be explicitly ported into Today before Dashboard could be safely retired (Phase 8).

---

## 2. Phase-by-phase summary

### Phase 1 — Money & Transaction Foundation — `c68c06c` — COMPLETE
Added a real, immutable transaction ledger (`portfolio_transactions`, `position_corrections`) and 5 security-definer RPCs (`open_position`, `add_to_position`, `reduce_position`, `close_position`, `correct_position`). New `position-service.ts`/`position-schema.ts`/`position-types.ts` and 5 new server actions in `features/portfolio/actions.ts` (additive — old `savePosition`/`sellHolding`/`removePosition` left untouched). 51 new tests.

**Key decision (user-confirmed via the session's one clarifying question):** the new ledger-backed `portfolios.cash_balance` / `user_settings.portfolio_reserved_cash` is a second, separate cash system from the pre-existing Cash/Deployable Capital V1 (`user_settings.deployable_capital_*`, which feeds Human Action Engine confidence gates). Kept deliberately apart, not merged.

### Phase 2 — Portfolio Redesign — `76dfdf1` — COMPLETE
Extracted pure math (`position-math.ts`, no `server-only`) so client components share exact server logic. Built the one shared `MoneySettingsDialog` (later reused verbatim by Settings in Phase 7). Added Add-to-Position/Reduce/Close/Correct modals; rewired the existing Add Position modal onto the real `openPosition` action. New `PortfolioMoneySummary` section.

### Phase 3 — Radar Tracking Foundation — `2b0deaf` — COMPLETE
**Audit finding:** `watchlist_items` was already deeply wired into Signal/Radar Engine relevance — reused verbatim as Radar's candidate-tracking store rather than adding a new table. Built pure composers (`buildRadarOwnedItems`/`buildRadarOpportunityItems`/`buildRadarCandidateItems`) from already-computed portfolio/decision/watchlist data. Established the **Global Position Transition Rule**: opening a position deletes its watchlist row (`clearCandidateTrackingOnPositionOpened`). 22 new tests.

### Phase 4 — Radar Experience — `5f3e97e` — COMPLETE
New `/radar` route: search + 3-tier board (Owned / Notable Changes & Opportunities / Candidates) + URL-driven detail sheet (`?symbol=`). Reused `HUMAN_ACTION_LABEL`/`TONE_BY_ACTION`/`DECISION_BASIS_LABEL` verbatim — no new copy-generation logic, no Decision Engine calls. 15 new tests.

### Phase 5 — Today Experience — `c3cac3c` — COMPLETE
New `/today` landing page, composed entirely from already-real sources (Radar tracking data, the transaction ledger, decision-tracking transitions) — performs no decision-engine computation of its own. Deterministic greeting/message builders, portfolio-plan and candidate selection logic, all pure and tested. 33 new tests.

### Phase 6 — Assets & History — `e2fc209` — COMPLETE
**Audit finding:** Asset Explorer already matched ~95% of the spec; only added "Examine in Radar," an "in your portfolio" indicator, and a "Recently viewed" category. New `/history` route (Transactions tab + Radar History tab, the latter reusing `features/activity/` + `ActivityTimeline` verbatim rather than rebuilding a narrower view). **Real pre-existing bug found and fixed:** `features/activity/actions.ts` crashed in dev-preview (passed the literal string `"dev-preview"` into a uuid-typed query) — this affected the old `/activity` page too, not something Phase 6 introduced. 14 new tests.

### Phase 7 — Settings & Onboarding — `453f932` — COMPLETE
Settings reduced to exactly 4 tabs (Profile / Investment Preferences / Money Settings / Notifications); Billing dropped from nav (route left intact). Added 2 new position-sizing fields to the existing Personal Investment Profile V2 schema. New `/settings/money` reuses Phase 2's `MoneySettingsDialog` verbatim. Onboarding's finish redirect fixed (`/dashboard` → `/today`); its Portfolio/Watchlist steps were verified to already use the real `openPosition`/`addWatchlistSymbol` actions via earlier phases' work, needing no changes. 8 new tests.

**Deferred:** did not consolidate the real 12-step onboarding wizard to the master spec's 5 steps — it gates all new-user signup and this session had no browser/E2E tooling to verify a rewrite of a stateful multi-step flow. See Section 6.

### Phase 8 — Navigation Migration / Legacy Cleanup — `841689f` — COMPLETE
Final primary nav rewired to exactly **Today / Radar / Portfolio / Assets / History / Settings**, in that order, on desktop sidebar and mobile (bottom bar shows the first 4; "More" sheet holds the rest). Old `/dashboard`, `/watchlist`, `/opportunities`, `/activity` redirected (not deleted) to `/today`, `/radar`, `/radar`, `/history` respectively via `next.config.ts`. Every internal `redirect()`/`revalidatePath()` call targeting the old paths was updated. `/alerts` kept alive as a real standalone page (not superseded, has unique rule-management UI) with a new discoverability link from Settings > Notifications.

**Audit finding:** `/dashboard` ran two real on-visit side effects Today didn't have yet — Smart Alerts trigger-engine evaluation and the Intelligence Engine's Memory Engine write. Both were ported into `/today`'s page load before Dashboard was retired, so alert evaluation frequency doesn't silently regress now that Dashboard is no longer the mandatory landing page.

Also fixed the mechanical fallout in the production Playwright suite (4 spec files whose assertions targeted the old redirect destinations/nav labels this phase's own changes affected). See Section 6 for the 5 content-specific specs deliberately left untouched.

---

## 3. Final navigation structure (confirmed)

| Order | Label | Route | Status |
|---|---|---|---|
| 1 | Today | `/today` | New landing page (Phase 5) |
| 2 | Radar | `/radar` | New (Phase 4) |
| 3 | Portfolio | `/portfolio` | Redesigned (Phase 2) |
| 4 | Assets | `/assets` | Existing, extended (Phase 6) |
| 5 | History | `/history` | New (Phase 6) |
| 6 | Settings | `/settings` | Restructured (Phase 7) |

Secondary (real, working, reachable — just no longer primary nav items, per the spec's "exactly 6"): News (`/news`), AI Analysis Engine (`/ai-analysis`), Smart Alerts (`/alerts`).

Retired, redirecting (not deleted): `/dashboard` → `/today`, `/watchlist` → `/radar`, `/opportunities` → `/radar`, `/activity` → `/history`.

Verified live via dev-preview + curl during Phase 8: all 6 primary routes return 200; all 4 redirects fire correctly; `/alerts` still renders standalone; the Settings > Notifications "Manage individual alert rules" link renders.

---

## 4. Database / migration status

Exactly 2 new migration files were created this session, **neither applied to the linked production Supabase project** (ref `tirgsclrmsififkhbtso`):

1. `supabase/migrations/20260819000000_position_transaction_ledger_v1.sql` (Phase 1) — `portfolio_transactions`, `position_corrections` tables; `portfolio_holdings.opened_at`; `user_settings.portfolio_reserved_cash`; 5 security-definer RPCs (`open_position`, `add_to_position`, `reduce_position`, `close_position`, `correct_position`).
2. `supabase/migrations/20260819010000_position_sizing_preferences_v1.sql` (Phase 7) — `user_settings.max_single_position_weight_percent`, `user_settings.target_position_count`.

No `supabase db push` (or any other command that writes schema to the linked project) was run at any point in this session. Every new server action/RPC that depends on these migrations degrades gracefully (real Postgres errors surface as `{ error: ... }`, never silently succeed) until a human explicitly applies them. **Running `supabase db push` against the linked production project is the first required step before any of Phases 1, 2, 3, or 7's new functionality can work against real user data** — see Section 7.

---

## 5. Radar Decision Engine — untouched, verified

The standing constraint was: never modify `features/human-action-engine/`, `features/signal-engine/`, or `features/radar-engine/`'s own scoring/lifecycle/threshold/confidence logic.

Verification method: `git diff --stat c68c06c~1..841689f -- src/features/human-action-engine/ src/features/signal-engine/ src/features/radar-engine/` — run at the end of Phase 8, comparing the state immediately before Phase 1's commit to the final Phase 8 commit — returns **empty output**. Zero lines changed in any of those three directories across all 8 phases.

Every new module that needed Decision Engine output consumed only its already-computed, already-exported *presentation* layer — `HumanActionPresentation`, `DecisionTransitionPresentation`, `HUMAN_ACTION_LABEL`, `TONE_BY_ACTION`, `DECISION_BASIS_LABEL` — or read already-persisted `DecisionSnapshot`/`DecisionTransition` rows via `features/decision-tracking/`. No new module ever called into `action-policy.ts`, `confidence.ts`, or either engine's own `service.ts` scoring path directly.

---

## 6. All explicit deferrals (collected)

These are the only places this rebuild stopped short of the master spec's literal letter, each for a specific, reasoned, documented reason:

1. **Onboarding step-count consolidation (Phase 7B).** The master spec asks for exactly 5 onboarding steps; the real wizard currently has 12 (`ONBOARDING_TOTAL_STEPS = 12`, `stores/onboarding-store.ts`). Not consolidated — this wizard gates all new-user signup with real per-step Supabase writes, and this session had no browser/E2E tool to verify a rewrite of a stateful multi-step flow without real risk of silently breaking signup. **Next step:** redo this specific piece with real browser-based E2E testing available (Playwright, or the Claude-in-Chrome browser tool), ideally against a staging environment first.

2. **Production Playwright content-specific specs (Phase 8).** 5 specs in `e2e/production/` still test the *content* of pages that moved: `dashboard.spec.ts`, `dashboard-portfolio-summary.spec.ts`, `activity.spec.ts`, `opportunities.spec.ts`, `watchlist-personal-radar.spec.ts`. Their navigation targets (`/dashboard`, `/activity`, `/opportunities`, `/watchlist`) still work (they redirect), but their specific assertions (exact nav links, exact page content) describe the old pages, not where that functionality now lives (Today/Portfolio, History, Radar, Radar respectively). Not rewritten — mapping each assertion correctly needs a real browser against an actual deployment of this branch, which this session doesn't have. The 4 *mechanical* fallout specs (`auth.setup.ts`, `admin-research.spec.ts`, `mobile-viewport.spec.ts`, `settings-reliability.spec.ts` — all just asserting on a redirect target or nav label this phase itself changed) **were** fixed, since those required no content-mapping judgment. **Next step:** once this branch is deployed somewhere reachable, rewrite the 5 content specs' assertions against the new pages, with real Playwright runs to verify each one.

3. **`/dashboard`, `/watchlist`, `/opportunities`, `/activity` page files were not deleted.** They're unreachable in normal navigation (redirected before rendering) but still exist on disk. Left in place deliberately per the phase's own "prefer redirects over deletion, least destructive" instruction. **Next step:** once the team is confident nothing else depends on them (including the 5 deferred Playwright specs above) and a release has shipped with the redirects live for a reasonable window, delete the 4 old page directories and their now-orphaned components (`components/opportunities/`, `components/activity/` can stay — reused by History — but the old `/opportunities`/`/watchlist`/`/dashboard`/`/activity` route directories themselves can go).

4. **A full Content-Security-Policy was never added** (pre-existing deferral, not introduced by this rebuild — noted in `next.config.ts`'s own comment). Unrelated to this rebuild's scope but worth carrying forward as a known gap.

No other scope was cut. Every other line item in the master prompt's 8 phases was implemented as specified, or implemented via a documented, reasoned substitution (e.g., reusing `watchlist_items` instead of building a new candidate table).

---

## 7. Exact next steps before any production release

In order:

1. **Apply the 2 pending migrations to production**: `pnpm exec supabase db push` against the linked project (`tirgsclrmsififkhbtso`), after reviewing both SQL files one more time. Until this runs, every position action (`openPosition`/`addToPosition`/`reducePosition`/`closePosition`/`correctPosition`/`updateMoneySettings`) and the 2 new investment-profile fields will fail against real user data.
2. **Real browser-based QA on the onboarding wizard** (Deferral 1) — click through all 12 current steps against a staging/preview deployment, confirm the Portfolio step's `openPosition` call and the Watchlist step's `addWatchlistSymbol` call both work end-to-end with the now-applied migrations, before deciding whether/how to pursue the 5-step consolidation.
3. **Deploy this branch somewhere reachable** (staging or production) and rewrite the 5 deferred Playwright specs (Deferral 2) against the new pages, running them for real rather than by inspection.
4. **Manual smoke pass on the new nav** across both locales (English/Turkish) and both desktop/mobile breakpoints — this session verified via dev-preview + curl (no rendering/visual check), not a real browser.
5. Once the above are green and the team is confident, **delete the 4 retired route directories** (Deferral 3) in a small follow-up cleanup commit.

---

## 8. Test / build / lint status (as of the Phase 8 commit)

- `pnpm test` (Vitest): **3848/3848 passing**, 345 test files, 0 failures.
- `pnpm typecheck` (`tsc --noEmit`): **clean**.
- `pnpm lint` (ESLint): **0 errors**, 13 pre-existing warnings (unchanged from before this rebuild — all in files this rebuild never touched: `expandable-search.tsx`, `feature-flags.test.ts`, `decision-guidance/builder.test.ts`, `personal-relevance/builder.test.ts`, `news-data.test.ts`).
- `pnpm build` (production build): **succeeds**, all 44 routes compile, including the 3 new ones (`/radar`, `/today`, `/history`) and the 2 new Settings ones (`/settings/money`, restructured `/settings/*`).
- `pnpm exec prettier --check` on every touched file across all 8 phases: **clean** at each phase's commit point.

No component/jsdom tests exist anywhere in this repo (Vitest is `environment: "node"` only, per `CLAUDE.md`) — every phase's real logic worth testing was extracted into plain exported functions with real Vitest coverage; UI rendering itself was verified via `pnpm build` + dev-preview + curl/HTML-grep smoke tests each phase, since no browser tool was connected this session.

---

## 9. Git status

Working tree clean at the time of writing (only the two pre-existing, deliberately-excluded untracked files remain: `.overnight/`, `claude-watchdog.ps1`). Branch `main`, 9 commits ahead of `origin/main` (the 8 phase commits plus this report, once committed) — **nothing has been pushed**, per the master prompt's own instruction.

```
841689f phase8: navigation migration and legacy route cleanup
453f932 phase7: settings and onboarding
e2fc209 phase6: assets and history
c3cac3c phase5: today experience
5f3e97e phase4: radar experience
2b0deaf phase3: radar tracking foundation
76dfdf1 phase2: portfolio redesign
c68c06c phase1: money and transaction foundation
```
