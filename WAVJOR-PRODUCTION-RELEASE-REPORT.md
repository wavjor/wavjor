# Wavjor — Production Release Report

**Date:** 2026-08-19
**Production URL:** https://www.wavjor.com
**Final deployed commit:** `67a8026` (`67a80266eba28628c4cb8322367a840403ffeeb7`)

---

## 1. Release summary

Applied both pending migrations to the linked production Supabase project, verified the resulting schema live (not just by reading file comments), ran the full local regression gate, pushed 15 commits to `origin/main` (13 from the finalization pass + 2 test fixes found during this release pass itself), and ran the production Playwright suite against `https://www.wavjor.com` — ending at **31/31 passing**, including a new money/transaction lifecycle test written and executed for real during this release. Along the way, two real gaps were found and fixed before being declared green: a stale Playwright spec testing the Portfolio layout the finalization pass had removed, and the Portfolio page's own missing "AMZN" test coverage revealing the E2E account's cash-funding precondition needed for a live money smoke test.

One gate was **not** completed by me directly: the 5-step onboarding wizard's real-browser click-through. Creating a fresh signup account is explicitly prohibited by my own operating rules regardless of authorization (account creation is always a human's action to take, never mine) — this is also already documented as a standing policy in this repo's own `docs/AUTHENTICATED_PRODUCTION_UI_VERIFICATION.md`. Per the user's explicit instruction, this gate is being completed by the user manually rather than deferred indefinitely, and this report marks it **MANUAL VERIFICATION REQUIRED** rather than PASS.

---

## 2. Production commit hash

`67a80266eba28628c4cb8322367a840403ffeeb7` (`67a8026`), pushed to `origin/main`. Full commit list this release pass (on top of the finalization pass's `7fd9382`):

```
67a8026 test: add production money/transaction lifecycle smoke test
b8fa8f0 test: fix portfolio-intelligence-v2.spec.ts for the simplified Portfolio page
```

Deploy trigger: `git push origin main` against a GitHub→Vercel auto-deploy integration (confirmed by the user; this environment has no Vercel CLI/API access to independently monitor build status — the production Playwright suite passing against the live URL after each push is the confirmation that each deploy actually took effect).

---

## 3. Migration status

| File | Purpose | Applied |
|---|---|---|
| `20260819000000_position_transaction_ledger_v1.sql` | Real, atomic, cash-affecting transaction ledger: `portfolio_transactions`, `position_corrections`, `portfolio_holdings.opened_at`, `user_settings.portfolio_reserved_cash`, 5 security-definer RPCs (`open_position`/`add_to_position`/`reduce_position`/`close_position`/`correct_position`) | **Yes** |
| `20260819010000_position_sizing_preferences_v1.sql` | `user_settings.max_single_position_weight_percent`, `user_settings.target_position_count` | **Yes** |

**Result:** `pnpm exec supabase db push` — both migrations applied successfully in one run, no errors, no manual SQL. Immediately re-verified via `pnpm exec supabase migration list`: every migration (36 total, including these 2) now shows matching `local`/`remote` timestamps — zero schema drift, exact match to what was reviewed in `WAVJOR-FINALIZATION-REPORT.md` §4.

---

## 4. Schema verification

Two independent, live, read-only verification methods against the real production database (service-role client, no writes):

1. **Column/table existence probes** — `select ... limit(1)` against `portfolio_transactions`, `position_corrections`, `portfolio_holdings.opened_at`, `user_settings.{portfolio_reserved_cash, max_single_position_weight_percent, target_position_count}`, `portfolios.cash_balance` — every query succeeded with no error.
2. **`supabase gen types typescript --linked`** — a fresh, independent codegen pass against the now-migrated live schema, cross-checked against the hand-authored `src/types/database.types.ts`: all 7 new schema pieces (`portfolio_transaction_kind`, `portfolio_transactions`, `position_corrections`, `opened_at`, `portfolio_reserved_cash`, `max_single_position_weight_percent`, `target_position_count`) present and matching. Types file was **not** replaced with the generated output — this repo's established convention (per its own header comment and `CLAUDE.md`) is hand-authored types; the generated file was used purely as a cross-check, not committed.
3. **RPC callability probe** — `open_position`/`correct_position` called directly via service-role RPC with a bogus portfolio id: both correctly returned "Not authenticated" (service-role calls have no `auth.uid()`, so the RPCs' own identity check correctly rejects them) — confirms the functions exist, are callable, and enforce their security boundary exactly as designed, without ever touching real data.
4. **RLS sanity** — an anon-key (unauthenticated) client querying `portfolio_transactions` returned 0 rows with no error, confirming RLS silently scopes to nothing rather than leaking or crashing.

No schema drift found anywhere. No generated-type diff needed committing.

---

## 5. Cash model verification

Live-confirmed on the real E2E account across the money/transaction lifecycle test (Section 6):

- `portfolios.cash_balance` is the sole authoritative cash figure — every OPEN/ADD/REDUCE/CLOSE delta observed matched exactly what the RPCs' own logic predicts, with no other column or code path influencing it.
- There is **no `user_settings.total_cash` column in this schema at all** (re-confirmed this pass, same finding as the finalization report) — the legacy-sounding concern in the release prompt doesn't apply to this codebase; the actually-separate Cash/Deployable Capital V1 system uses differently-named columns (`deployable_capital_*`) untouched by anything in this release.
- `user_settings.portfolio_reserved_cash` behaved exactly as a reserve preference should: setting it (and cash) via the real Money Settings dialog, then restoring both to their original values in a `finally` block, was proven to round-trip perfectly via direct database inspection after the test run.
- Deployable cash = `max(cash_balance - reserved_cash, 0)` held in the UI preview at every step of the live test.
- **Real, notable finding**: the E2E account's actual `cash_balance` was $0 (not just fully reserved) — this required the test to fund it temporarily via the real UI before any OPEN/ADD could succeed, and correctly threw `INSUFFICIENT_DEPLOYABLE_CASH` (silently, as a toast, no crash) on the first attempt before that funding step was added. This is exactly the RPC's designed rejection behavior working correctly under a real edge case, not a bug.

---

## 6. Transaction ledger verification

Live, direct database read after the full money/transaction lifecycle test:

```json
[
  { "symbol": "AMZN", "kind": "BUY",    "quantity": 1, "execution_price": 1, "gross_amount": 1, "realized_pnl": null },
  { "symbol": "AMZN", "kind": "ADD",    "quantity": 1, "execution_price": 1, "gross_amount": 1, "realized_pnl": null },
  { "symbol": "AMZN", "kind": "REDUCE", "quantity": 1, "execution_price": 1, "gross_amount": 1, "realized_pnl": 0 },
  { "symbol": "AMZN", "kind": "CLOSE",  "quantity": 1, "execution_price": 1, "gross_amount": 1, "realized_pnl": 0 }
]
```

Plus one `position_corrections` row (`AMZN`, `previous_quantity: 2 -> corrected_quantity: 2`) — confirmed to exist **only** in `position_corrections`, never appearing in `portfolio_transactions`, proving the ledger/correction separation invariant holds in real production, not just in the migration's own design comment.

`realized_pnl` is correctly `null` (never a fabricated `0`) for BUY/ADD, and correctly `0` for REDUCE/CLOSE (execution price equaled average cost, by design of this test's tiny fixed-price sequence). The holding disappeared from `portfolio_holdings` after CLOSE. `cash_balance` and `portfolio_reserved_cash` were both back to their exact original values ($0/$0) after the test's cleanup — verified by a fresh read, not just trusted from the test's own assertions.

These 4 transaction rows and 1 correction row are permanent, accepted test data on the dedicated E2E account (see Section 23).

---

## 7. Onboarding browser verification

**Status: MANUAL VERIFICATION REQUIRED — not completed by me.**

Per explicit user instruction, this gate was skipped rather than blocked on indefinitely. Reasoning, for the record:

- The existing dedicated E2E account already has `onboarding_complete = true` (required for every other authenticated production spec to work), so it cannot be used to exercise the onboarding wizard.
- Creating a new signup account is prohibited by my own operating rules ("Creating accounts... entering passwords to authenticate" — prohibited regardless of authorization, state the rule and ask the user to perform the action themselves), independently confirmed as this repo's own already-documented policy in `docs/AUTHENTICATED_PRODUCTION_UI_VERIFICATION.md` ("Creating an authenticated account and handling its password are actions Claude Code's own safety rules treat as the user's to perform, not something to automate silently").
- The user has taken ownership of this specific verification step themselves.

**What was verified instead**, as partial mitigation:
- The 5-step wizard's full implementation was built and reviewed in the finalization pass, with the real position-import correctness bug (would have double-debited cash) found and fixed *before* this release, backed by real Vitest coverage (`onboarding-store.test.ts`, `portfolio/actions.test.ts`'s `savePosition`/`openedAt` tests proving no cash/ledger effect).
- `pnpm build` compiles `/onboarding` successfully against the now-migrated production schema shape (via the hand-authored types, cross-checked in Section 4).
- The account-creation and onboarding-completion **redirect targets** (`/today`) are exercised indirectly by every other Playwright spec's own login flow (`auth.setup.ts` asserts landing on `/today` post-login), though that account itself skips the wizard since it's already complete.

**What is NOT verified**: the actual real-browser click-through of all 5 steps with real form interactions, particularly Step 3's cash-neutral position-import behavior end-to-end in a live browser (only proven via targeted unit tests + the existing account's own separate money-lifecycle test in Section 6, not via the onboarding wizard itself). This is the one open item before RELEASED can be declared without qualification.

---

## 8. Main route verification

All 6 primary routes verified live against `https://www.wavjor.com`:

- Unauthenticated: `/today`, `/radar`, `/portfolio`, `/assets`, `/history`, `/settings` all correctly 307-redirect to `/login?redirectTo=...` (no 404s, no crashes, no leaking protected content) — confirmed via direct `curl` against the live production URL.
- Authenticated (via the production Playwright suite, `auth.setup.ts` real login through the real form): all 6 render real content — confirmed by `today.spec.ts`, `radar.spec.ts`, `portfolio-intelligence-v2.spec.ts`, `history.spec.ts`, `settings.spec.ts`, and the mobile-viewport sweep across all of them plus `/news`/`/alerts`/`/ai-analysis`/3 Settings sub-pages.

---

## 9. Legacy redirect verification

Verified twice this pass — once via the Playwright suite (each migrated spec keeps one targeted redirect assertion) and once via direct `curl` against the live production URL:

| Old route | Redirects to | Verified |
|---|---|---|
| `/dashboard` | `/today` | Yes (curl 307 + `today.spec.ts`) |
| `/watchlist` | `/radar` | Yes (curl 307 + `radar-candidate-tracking.spec.ts`) |
| `/opportunities` | `/radar` | Yes (curl 307 + `radar.spec.ts`) |
| `/activity` | `/history` | Yes (curl 307 + `history.spec.ts`) |

---

## 10. Today verification

`today.spec.ts`, production, passing: greeting text, the 4 integrated money metrics (Total money / Deployable cash / Today's P&L / Total P&L), "Your Portfolio Plan" and "Candidates worth a look" sections, confirmed absence of "Radar Active"/scan-count technical text and of deep Portfolio Intelligence text, correct primary nav links present. Screenshot captured (`test-results/screenshots/today.png`, gitignored, not committed).

---

## 11. Radar verification

`radar.spec.ts`, production, passing: the exact 3 approved column titles ("Owned" / "Notable Changes & Opportunities" / "Candidates"), the centered search bar, a real click on a genuine Opportunities row (identified by its own "Recommended:" line) opening the detail Sheet with real "Why I think this" content and no separate evidence section — matching the Radar Experience V1 design exactly.

`radar-candidate-tracking.spec.ts`, production, passing: search for an untracked asset, view its detail without it auto-tracking, explicit "Add to candidates" click, confirmed persistence into the Candidates column across a fresh navigation, then "Remove from candidates" restores fixture state — the full Değerlendirebileceklerine-ekle contract, live.

Radar Decision Engine internals were only ever *observed* through these tests (real `HumanActionPresentation` output rendered in the UI) — never called or modified directly; see Section 21.

---

## 12. Portfolio verification

`portfolio-intelligence-v2.spec.ts` (rewritten this pass) + `portfolio.spec.ts` + `money-transaction-lifecycle.spec.ts`, all production, all passing: Portfolio Summary + Money Settings render (always), the Holdings/Positions table's real columns render when holdings exist, and — critically — explicit absence checks confirm the removed deep-intelligence sections (Portfolio Overview, Needs Attention, Portfolio Intelligence, Portfolio Assessment) do not reappear. The full money lifecycle (Section 6) additionally proves Open/Add/Correct/Reduce/Close all work correctly through the real Positions quick-action buttons.

---

## 13. Assets verification

Not covered by a dedicated production Playwright spec (none existed before this release, and none was added — Assets code was untouched by this entire release cycle). Verified indirectly: `mobile-viewport.spec.ts`'s `/assets` case passes (no crash, no horizontal overflow, working bottom nav) at 375px in production. Categories/table columns/Asset Detail/AI Sentiment framing were thoroughly audited during the Full Rebuild's Phase 6 and not touched since — out of this release's blast radius.

---

## 14. History verification

`history.spec.ts` (migrated this pass), production, passing: both real tabs render (`role="tab"`), Transactions is selected by default, switching to Radar History actually flips `aria-selected` and swaps rendered content (or its own honest error state) — not just two static labels. The 4 real AMZN transactions from Section 6 are now genuinely present in this account's Transactions tab as real, correctly-formatted history.

---

## 15. Settings verification

`settings.spec.ts` + `settings-reliability.spec.ts`, production, passing: settings hub renders with no client errors, language switch actually changes rendered UI and survives both a refresh and a fresh navigation, Smart Alert triggers show only the real backend-honored categories, and profile photo upload/replace/persist all work against real Supabase Storage. Exactly 4 sections confirmed unchanged since the Full Rebuild's Phase 7.

---

## 16. Production Playwright — exact results

Full suite, `pnpm e2e:prod` against `https://www.wavjor.com`, final run:

```
31 passed (3.2m)
```

31/31, 0 failed, 0 skipped. Breakdown: 1 setup (real login) + 2 accessibility + 1 admin-authorization + 2 history + 12 mobile-viewport + 1 money-transaction-lifecycle (new) + 1 portfolio-intelligence-v2 (fixed) + 1 portfolio + 2 radar-candidate-tracking + 2 radar + 3 settings-reliability + 1 settings + 2 today.

Two real issues were found and fixed during this pass before reaching this result (Sections 12, 6) — not silently skipped or weakened.

---

## 17. Mobile

`mobile-viewport.spec.ts`, 12/12 passing at 375px against production: `/today`, `/radar`, `/portfolio`, `/assets`, `/history`, `/news`, `/alerts`, `/settings`, `/settings/profile`, `/settings/security`, `/settings/investment-profile`, `/ai-analysis` — no horizontal overflow, working bottom nav with an adequate tap target on every route. Onboarding's mobile layout was not verified live this pass (folds into Section 7's open item).

---

## 18. Accessibility

`accessibility.spec.ts`, 2/2 passing against production: the Delete Account dialog is reachable via keyboard, Escape closes it, and focus correctly returns to the trigger; the language `<select>` is reachable and fully operable via keyboard alone. No full automated axe scan was run this pass (no axe integration exists in this repo's Playwright config) — the existing suite's 2 targeted keyboard-interaction specs are what "accessibility" coverage means in this codebase today, unchanged and still green.

---

## 19. RLS / security

Verified live this pass (Section 4): anon-key access to `portfolio_transactions` returns empty, not an error or a leak. Service-role RPC calls correctly rejected as "Not authenticated" (no `auth.uid()` in that context). `admin-research.spec.ts` re-confirmed the non-staff E2E account is still correctly redirected away from `/admin/research`. No RLS policy, auth boundary, or security-definer function was modified by this release — every check this pass ran was against code already shipped and reviewed in the finalization pass.

---

## 20. Console / client errors

Every Playwright spec in this suite uses `attachConsoleGuard()`/`assertNoIssues()` (asserts zero unexpected console errors per test) — all 31 passing tests, including the new money-lifecycle test's 7-step real UI flow, confirm zero client-side console errors or exceptions across the routes and interactions this pass touched.

---

## 21. Radar Decision Engine untouched — proof

`git diff --stat 7fd9382..HEAD -- src/features/human-action-engine/ src/features/signal-engine/ src/features/radar-engine/` — comparing the finalization pass's own final commit to this release's final commit (`67a8026`) — returns **empty output**. The only 2 commits in this release pass (`b8fa8f0`, `67a8026`) are both new/modified Playwright spec files under `e2e/production/`; zero application code changed, let alone Decision Engine code.

---

## 22. Known production issues

1. **Onboarding click-through unverified by automation** (Section 7) — the one open release gate, being completed manually by the user.
2. **No dedicated Assets production spec** (Section 13) — pre-existing gap, not introduced by this release.
3. **The 5 components orphaned by the Portfolio blueprint-parity fix** (`PortfolioOverview`, `NeedsAttentionSection`, `PortfolioIntelligenceSection`, `AllocationBar`, `PortfolioAssessment`) remain real, working, but unreachable code in production — carried over from the finalization report, unresolved by this release (a product decision, not a release blocker).
4. **The 4 retired route directories** (`/dashboard`, `/watchlist`, `/opportunities`, `/activity` page files) still exist on disk, redirected but not deleted — carried over from the Full Rebuild report, unresolved by this release.

---

## 23. Test data created/cleanup

- **Permanent, accepted**: 4 real rows in `portfolio_transactions` (AMZN BUY/ADD/REDUCE/CLOSE, $1/share) and 1 row in `position_corrections`, on the dedicated E2E account — explicitly approved before `money-transaction-lifecycle.spec.ts` was written (Section 6). No cleanup workflow exists for this immutable ledger, and none was attempted — consistent with "do not ad-hoc delete production data."
- **Fully self-cleaned, verified**: the E2E account's `cash_balance` and `portfolio_reserved_cash` were both restored to their exact original values ($0/$0) after the money-lifecycle test, confirmed by a direct post-test database read (not just trusted from the test's own assertions). The `radar-candidate-tracking.spec.ts` MSFT add/remove cycle is symmetric and leaves no residue (pre-existing, unchanged behavior).
- **No fresh signup account was created** by me, per Section 7 — none to clean up.
- **No ad-hoc production data edits** were made outside the app's own real UI/actions at any point in this release.

---

## 24. Final release status

## BLOCKED

**Blocker:** Step 10 (onboarding 5-step click-through) has not been completed — by design, per explicit user instruction, since I cannot create the fresh signup account it requires. This is a genuine open item, not a formality: it's the one part of this release that has real code changes (the finalization pass's onboarding consolidation and the position-import cash-neutrality fix) with no live-browser confirmation yet.

**Everything else meets the release bar in Section "Definition of Released":** both migrations applied and schema-verified, full local gate green, correct commit pushed and deployed, all 6 main routes and all 4 legacy redirects work, money/transaction invariants verified live (including the specific cash-neutral-correction and net-zero-cycle proofs), Radar/Today production smoke passes, the full production Playwright suite passes (31/31), mobile has no overflow regression, the existing accessibility checks pass, RLS/security verified, and the Radar Decision Engine is confirmed untouched.

**Required next action:** the user completes the manual 5-step onboarding verification against `https://www.wavjor.com` (a fresh signup, all 5 steps, paying particular attention to Step 3's cash-neutrality — cash should not move and no fabricated same-day BUY should appear for an imported existing position) and confirms the result. Once confirmed, this release can be marked **RELEASED** without further changes — no code, migration, or deploy action is pending on my side.
