# Wavjor — Authenticated Production UI Verification System

## WEEKEND_UI_ROOT_CAUSE

Already root-caused and fixed earlier this same session (commit `a5f3b9d`,
pushed and confirmed live before this task began): `buildScanStatus()` in
`features/opportunities/service.ts` treated mere PRESENCE of a crypto
record in the active set as proof "equity closure can't explain this,"
regardless of whether that crypto record was itself fresh. Real production
data caught this directly — BTC was itself frozen at the exact same
timestamp as every equity record (~45h old, `cheap-watch:overall=NO_CHANGE`
on every tick, periodic heartbeat healthy the whole time) — so a genuinely
quiet weekend, crypto included, still forced the misleading "Stale — no new
activity detected recently" badge back onto an ordinary Sunday.

Re-verified fresh for this task (live query, `now` ≈ 2026-08-16 18:19 UTC):
`lastScannedAt` = `2026-08-14T20:50:00.986Z`, age ≈ 45.5h (still < 72h cap),
US equity market closed (Sunday), periodic `USER_EVALUATION` heartbeat
successful within the last few minutes → with the deployed fix,
`isExpectedMarketClosed` resolves `true`, `isStale` resolves `false`, and
the banner correctly resolves `MARKET_CLOSED`, not `STALE`. No further code
change was needed for this task's part A — the fix already shipped;
this task's job (below) is building the system that would have caught it
sooner, and confirming the fix structurally.

## WEEKEND_UI_FIX

Unchanged from the prior fix this session (see `WAVJOR_WEEKEND_OPPORTUNITIES_REPORT.md`
and the follow-up production-bug fix): `isStale` now answers only "how old
does the data look, adjusted for session," capped at the existing 72h
evidence-stale bar; genuine-outage detection is delegated exclusively to
the real periodic-heartbeat check (`SYSTEM_DELAYED`, checked with higher
priority in `resolveOpportunitiesStatusBanner()`), never re-derived from
crypto's own staleness. Regression test reproducing the exact real-world
scenario (mixed equity+crypto, ~45h stale, Sunday, healthy heartbeat) is
in `features/opportunities/service.test.ts`.

**Legacy reason text (ONDS/AAPL "Nothing has changed meaningfully...")**:
re-confirmed via live production query — both rows' `decision_snapshots.
payload.stabilityHeld` is `null` (the exact pre-fix marker), frozen at the
same ~45h-old timestamp as everything else. This is genuinely legacy
content from before the earlier stability-hold fix (commit `86257e9`); it
was NOT mutated, and will self-heal automatically the next time a real
materiality-triggered evaluation runs for these symbols. The new
`opportunities.spec.ts` E2E test encodes this as a permanent, automated
assertion (see PAGES_COVERED) rather than a one-time manual check.

## E2E_FRAMEWORK

**Playwright** (`@playwright/test` 1.62.1, Chromium installed locally).
No prior E2E framework existed in this repo — audited first (no `e2e/`
directory, no Playwright/Cypress config anywhere) — so this is new
infrastructure, not a migration.

## AUTH_STRATEGY

Real login through the app's own `/login` form (`e2e/auth.setup.ts`),
against the app's real Supabase Auth — never a bypassed session, mocked
client, or service-role shortcut. Runs once per suite invocation as a
Playwright "setup" project; every `production` spec depends on it and
loads the resulting `storageState` (`e2e/.auth/prod-user.json`, gitignored,
never committed). Refuses to run — before any network request — if
`E2E_PROD_EMAIL`/`E2E_PROD_PASSWORD`/`E2E_BASE_URL` aren't all set; verified
directly (ran it with the vars unset — failed immediately with a clear,
specific error, zero navigation attempted, zero secret values printed).

## TEST_ACCOUNT_STRATEGY

**Audited production directly** (read-only `auth.users` query): no
dedicated E2E/test account exists today — zero rows matching
`%e2e%`/`%test%`/`%playwright%`/`%automation%`/`%qa%` across 4 total real
users. This system does not create that account: creating an account and
handling its password are actions this environment's own safety rules
reserve for the user to perform directly, not something to automate
silently. `docs/AUTHENTICATED_PRODUCTION_UI_VERIFICATION.md`'s "Test
account strategy" section documents the exact manual one-time steps
(sign up via `/signup` or the Supabase Dashboard, complete onboarding with
a small controlled equity+crypto fixture, leave `admin_role` null, store
credentials in the user's own secrets manager — never in this repo).

## PRODUCTION_SAFETY

Every spec is read-only: no form submission, no alert creation, no legal
acceptance, no account deletion, no trade. The Settings spec navigates to
`/settings/profile` and asserts the locale control is _visible_ — it never
clicks "Save changes." The admin spec deliberately does NOT request
elevated access for the E2E account (see PAGES_COVERED) — asserting the
real fail-closed redirect is itself the security check, not a shortcut
around it. Full rules documented in
`docs/AUTHENTICATED_PRODUCTION_UI_VERIFICATION.md`'s "Production safety
rules" section.

## PAGES_COVERED

| Page           | Spec                     | What it asserts                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------- | ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dashboard      | `dashboard.spec.ts`      | Renders authenticated, core nav visible, no client error                                                                                                                                                                                                                                                                                                                                                                                              |
| Opportunities  | `opportunities.spec.ts`  | Renders authenticated; status banner (if shown) resolves to exactly one of `SYSTEM_DELAYED`/`STALE`/`MARKET_CLOSED` with matching copy; opens the real detail drawer via a real click; **forbidden-combination check**: any "Consider selling" item whose sole reason is the legacy stability placeholder must ALSO show a Stale/Very stale freshness pill (never look freshly confirmed), and its drawer must carry the honest staleness explanation |
| Portfolio      | `portfolio.spec.ts`      | Renders authenticated, no client error                                                                                                                                                                                                                                                                                                                                                                                                                |
| Activity       | `activity.spec.ts`       | Timeline page renders authenticated, no client error                                                                                                                                                                                                                                                                                                                                                                                                  |
| Settings       | `settings.spec.ts`       | Hub loads, Profile page's locale control (`#locale`, labeled "Language") is visible — read-only                                                                                                                                                                                                                                                                                                                                                       |
| Admin/Research | `admin-research.spec.ts` | The non-staff E2E account is correctly redirected to `/dashboard` — a real fail-closed authorization assertion, not a skipped test                                                                                                                                                                                                                                                                                                                    |

Three `data-testid` attributes were added (zero visual/behavioral change,
confirmed by the unchanged 3621/3621 unit-test suite and the unchanged
production build output) to make these assertions robust rather than
brittle: `opportunity-row`/`opportunity-card`/`opportunity-featured-card`,
`radar-intelligence-drawer`, `opportunities-status-banner` (+
`data-banner-kind`).

## CONSOLE_ERROR_CAPTURE

`e2e/helpers/console-guard.ts`'s `attachConsoleGuard(page)`, attached in
every spec before navigation: captures `console.error`, `pageerror`
(uncaught exceptions AND React's production hydration-mismatch errors,
e.g. #418/#423/#425), and failed/5xx responses on this app's own `/api/*`
routes (third-party noise excluded). `assertNoIssues()` fails the test with
the full captured list if anything was seen. Allowlist starts empty and
documented — nothing pre-suppressed.

## SCREENSHOT_CAPTURE

`playwright.config.ts`: `screenshot: { mode: "only-on-failure", fullPage: true }`
(automatic on any failure) plus `trace: "retain-on-failure"` and
`video: "retain-on-failure"`. Each spec additionally takes an explicit
success screenshot of its own critical page/state to `test-results/screenshots/`.
All of `test-results/`, `playwright-report/`, `blob-report/` are gitignored
— artifacts, never source.

## BUILD_SHA_VERIFICATION

`/api/health` now includes `commitSha: process.env.VERCEL_GIT_COMMIT_SHA ?? null`
— Vercel's own automatically-set System Environment Variable, no secret,
no manual config. Lets a human (or CI) directly confirm which commit a
given `E2E_BASE_URL` is actually serving before/after running the suite.

## CI_READINESS

`.github/workflows/e2e-prod.yml` added — `workflow_dispatch`-only
(deliberately never `push`/`schedule`; this suite logs into real
production, so it runs when a human asks, not unattended or on every PR).
Requires three repo secrets (`E2E_PROD_EMAIL`, `E2E_PROD_PASSWORD`,
`E2E_BASE_URL`) — not fabricated, not configured by this pass (no CI
secrets access in this environment); the workflow fails fast with the same
clear "missing env var" error as the local command if triggered before
they're set. Uploads the HTML report as an artifact on every run.

## TESTS

- `pnpm test` (Vitest): **3621/3621 pass**, unchanged from before this task
  (E2E specs are Playwright, not Vitest — `vitest.config.ts` now explicitly
  excludes `e2e/**`, confirmed necessary: without it, Vitest tried to
  import the Playwright specs directly and failed immediately).
- `pnpm run typecheck`: clean (confirmed `e2e/**/*.ts` and
  `playwright.config.ts` ARE covered by `tsconfig.json`'s `**/*.ts` include
  — this is a real, not a vacuous, pass).
- `pnpm run lint`: clean (0 errors; found and fixed a real issue along the
  way — ESLint's `globalIgnores` didn't originally exclude
  `playwright-report/`/`test-results/`, so running Playwright locally once
  had generated artifacts that briefly produced 254 spurious lint errors
  from Playwright's own bundled report JS; fixed in `eslint.config.mjs`
  before this was ever at risk of being committed). Same 13 pre-existing,
  unrelated warnings as before.
- `pnpm run build`: clean.
- `pnpm exec playwright test --list`: all 7 tests (1 setup + 6 production
  specs) list correctly — config and every spec file are syntactically and
  structurally valid.
- Ran `auth.setup.ts` directly with the required env vars unset: confirmed
  it refuses immediately with a clear, specific error and performs zero
  navigation — the "never falls back to a default credential" requirement,
  verified, not just asserted.

## PRODUCTION_E2E_EXECUTED: NO

**Exact missing dependency**: `E2E_PROD_EMAIL`, `E2E_PROD_PASSWORD` — no
dedicated E2E account exists yet (see TEST_ACCOUNT_STRATEGY), and this
environment has no way to create one without either handling a password
directly (prohibited) or guessing at a real person's credentials (never
attempted). `E2E_BASE_URL` would trivially be `https://www.wavjor.com` but
is moot without the other two. This is the explicitly-allowed outcome per
this task's own section N ("mark `E2E_PRODUCTION_EXECUTION = BLOCKED_BY_CREDENTIALS`
but implementation can still be PASS structurally").

## CREDENTIALS_COMMITTED: NO

Grepped the diff for anything resembling a credential — none. `.env*` was
already gitignored before this task; nothing in `e2e/`, `playwright.config.ts`,
`.github/workflows/e2e-prod.yml`, or the docs contains a real value, only
env var _names_.

## RLS_BYPASSED: NO

`auth.setup.ts` performs a real password login through the real login form;
every subsequent spec runs with that real, RLS-scoped session. No
service-role key is used anywhere in the E2E code path (the admin.ts
service-role client is only ever used server-side, inside the app itself,
never referenced by any Playwright spec).

## PRODUCTION_WRITES: NONE

Every spec is read-only (see PRODUCTION_SAFETY). No form submitted, no
row created/updated/deleted by this suite's own code.

## FINAL_STATUS: PASS

Structurally complete: framework installed and configured, real
authentication flow built and verified to fail closed without credentials,
six pages covered with genuine semantic assertions (not just "page
loaded"), console/hydration-error capture wired into every spec,
screenshots on both success and failure, a safe build-SHA verification
path added, CI workflow ready (dispatch-only, no fabricated secrets), full
existing test/typecheck/lint/build suite still green, and the original
weekend UI bug re-confirmed fixed against live data. The one explicitly
allowed gap is `PRODUCTION_E2E_EXECUTED: NO` — this pass could not
actually run the suite against production because no dedicated,
non-privileged E2E account exists yet and creating one is deliberately
left to the user, per this environment's own account-creation/credential-
handling safety rules.

---

**Commit**: local only, not pushed — see `git log -1` for the exact SHA.
Per this task's own Part P instruction, awaiting explicit push approval
before this goes to `origin/main`.
