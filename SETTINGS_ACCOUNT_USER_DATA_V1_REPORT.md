# Settings / Account / User Data V1 — Phase 14 Report

## Delivered

### 1. Language preference UI (Phase 12.7's own follow-up, per its own doc comment)

`settings/profile/page.tsx` now resolves the request's current locale and passes it to `ProfileForm`, which gained a "Language" `Select` next to the existing "Time zone" one. Calls the `updateLocalePreference()` action built in Phase 12, then `router.refresh()` so the whole tree re-renders under the new locale immediately. On failure, reverts the control to the previous value and shows the real error rather than pretending it saved.

**Dependency carried over from Phase 12, still open:** this control will show an honest save error until `20260815010000_locale_preference.sql` is applied to production — the `supabase db push` for it remains blocked pending your go-ahead (see Phase 12 report / P0 investigation message). The UI itself is correct and tested; only the underlying column is missing.

### 2. Data export ("your data" / data portability)

Audited for existing account-management functionality first: found none — no data export, no account deletion, anywhere in the app. Built:
- `features/settings/export.ts` — `buildUserDataExport()`, a read-only aggregate of every user-scoped table (profile, `user_settings`, portfolios, portfolio_holdings, watchlist_items, alert_rules, notifications), each read verbatim (no reshaping) so the export is a faithful copy of what Wavjor actually stores.
- `exportUserData()` action (`settings/actions.ts`) — re-derives the user server-side, same discipline as every other action in this codebase.
- `DataExportCard` — a "Download my data" button on the Profile settings page; builds the JSON client-side into a downloadable file, no extra network round trip beyond the one action call.

### DEFERRED — full account deletion

Audited and scoped, but not built: an actual account-deletion flow requires either (a) a new DB column to track a deletion request (same live-migration-approval blocker as the locale column — compounding a second pending migration didn't seem worth doing before you've responded to the first), or (b) directly calling `supabase.auth.admin.deleteUser()`, an immediately irreversible action whose retention/grace-period policy (how long before data is actually destroyed, whether portfolios are anonymized vs. hard-deleted, whether there's a cooling-off period) is a genuine product/legal policy decision, not an engineering one.

**STOP_CONDITION: CORE_POLICY_CHANGE_REQUIRED / DESTRUCTIVE_CHANGE_REQUIRED.** Marked DEFERRED rather than guessed at a retention policy or built an irreversible delete path unprompted.

## Tests

+3 (`export.test.ts`): full aggregate shape, empty-portfolios short-circuit (no holdings query issued), and full-empty-account degrade (every field a real empty value, never fabricated).

## Gates

- `tsc --noEmit`: clean.
- `eslint`: 0 new errors/warnings (13 pre-existing, unrelated files).
- `vitest run`: 3410/3410 passed.
- `next build`: succeeds, all 33 routes generated.

## Status: PASS (account-deletion sub-item DEFERRED — policy decision required)
