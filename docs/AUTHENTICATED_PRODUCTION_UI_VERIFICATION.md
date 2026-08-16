# Authenticated Production UI Verification System

## Purpose

Unit tests, `pnpm run build`, `/api/health`, and read-only database
inspection all provably passed on the two prior deploys this same session
made — and production still shipped a real, user-visible bug both times
(a `.length` crash reachable only through the real rendered React tree; a
misleading "Stale" badge whose root cause only became obvious from a real
screenshot). None of those checks ever mount the actual component tree in
a real browser as a real authenticated user. This system closes that gap:
a Playwright suite that logs into **real production** as a **real,
dedicated, non-privileged account** and asserts what a human would
actually see.

This is a smoke/verification suite, not a full E2E test framework for
every feature. It exists to catch the specific class of bug that survives
every other gate in this repo.

## Setup

```bash
pnpm install
pnpm exec playwright install chromium   # one-time, downloads the browser binary
```

## Required environment variables

| Variable            | Purpose                                                                        |
| ------------------- | ------------------------------------------------------------------------------ |
| `E2E_PROD_EMAIL`    | Login email for the dedicated E2E account (see "Test account strategy" below). |
| `E2E_PROD_PASSWORD` | Login password for that account.                                               |
| `E2E_BASE_URL`      | The production URL to test against (e.g. `https://www.wavjor.com`).            |

**None of these are ever committed.** `.env*` is already gitignored
(`!.env.example` is the only tracked exception, and it must never contain a
real value). Set them in your own shell, a local untracked `.env.local`, or
your CI secrets store. `auth.setup.ts` throws immediately, before any
network request, if any of the three are missing — there is no fallback
credential anywhere in this codebase.

**Values are never logged.** Playwright's own trace/video capture records
the browser session (DOM, network, screenshots) but the test code itself
never prints `E2E_PROD_EMAIL`/`E2E_PROD_PASSWORD` to any output.

## Test account strategy

**Audited before building this**: no dedicated E2E/test account exists in
production today (checked `auth.users` for anything matching
`%e2e%`/`%test%`/`%playwright%`/`%automation%`/`%qa%` — zero rows, 4 total
real users).

**This system does not create that account for you.** Creating an
authenticated account and handling its password are actions Claude Code's
own safety rules treat as the user's to perform, not something to automate
silently — so provisioning the account is a manual, one-time step:

1. Sign up a new account through the real `/signup` flow (or create one via
   the Supabase Dashboard → Authentication → Users → "Add user"), using an
   email address that's clearly identifiable as automation (e.g.
   `e2e-verification@<your-domain>` or a `+e2e` Gmail alias) — never a real
   person's inbox.
2. Complete onboarding once, manually, with a small **controlled** fixture:
   one equity holding and one crypto holding (e.g. a handful of shares of
   a stable large-cap, and a small BTC position) is enough for the
   "owned" / cross-asset-class specs to have something real to assert
   against, without needing exact-ticker assertions (see "Test data"
   below).
3. Leave `profiles.admin_role` as `null` (the default) — **do not** grant
   this account `admin`/`super_admin`. The admin spec (`admin-research.spec.ts`)
   deliberately tests that a non-staff account is correctly redirected
   away from `/admin/research`; that's a real security assertion, not a
   placeholder. Testing the actual authorized admin _view_ would need a
   second, separately-provisioned admin-scoped account and its own env
   vars (`E2E_ADMIN_EMAIL`/`E2E_ADMIN_PASSWORD`) — a deliberate future
   decision, not something this pass defaults into.
4. Store the resulting email/password in your own secrets manager (1Password,
   your CI's secret store, etc.) and export them as the three env vars
   above when you want to run this suite. Never write them into any file
   this repo tracks.

## How login works

`e2e/auth.setup.ts` is a real Playwright "setup" project
(`playwright.config.ts`'s `production` project `dependencies: ["setup"]`
on it). It:

1. Verifies all three required env vars are present — refuses immediately
   otherwise.
2. Navigates to `/login` and fills the REAL login form (`#email`/`#password`,
   `components/auth/login-form.tsx`) — the same form a human uses.
3. Clicks "Log in", which calls the app's real `signInWithPassword` server
   action against the app's real Supabase Auth.
4. Asserts the browser actually lands on `/dashboard` (the real
   post-login redirect) — a wrong/expired credential re-renders `/login`
   with an inline error instead, which this assertion catches directly
   rather than producing a confusing downstream failure in every other spec.

**RLS is never bypassed.** This is a real user session with a real,
RLS-scoped Supabase client — identical to what any real logged-in user's
browser gets. No service-role key, no injected/mocked auth state, no
client-side session forgery.

## How storageState works

After a successful login, `auth.setup.ts` saves the browser's cookies/local
storage to `e2e/.auth/prod-user.json` via
`page.context().storageState({ path })`. Every spec in the `production`
Playwright project is configured (`playwright.config.ts`) to load that same
file as its starting browser state — so the suite logs in **once** per run,
and every subsequent spec starts already authenticated. This file contains
a real, live session token; it is gitignored (`/e2e/.auth/`) and must never
be committed or shared.

## Production safety rules

- **Read-only by default.** No spec submits a form, creates an alert,
  accepts legal terms, deletes anything, or performs a trade. The Settings
  spec navigates to the profile page and asserts the locale control is
  _visible_ — it never clicks "Save changes."
- **No production data mutation.** Nothing in this suite writes to any
  table. (The dedicated E2E account's own portfolio/watchlist rows are
  the one controlled exception to "never touches user data" — because
  they belong to an account that exists FOR this purpose, per "Test account
  strategy" above — but this suite itself still never mutates them.)
- **No destructive actions.** No account deletion, no legal-acceptance
  changes, no alert creation, nothing in `lib/admin` privileged-write paths.
- **Authorization is never weakened to make a test pass.** The dedicated
  account stays a genuinely ordinary, non-staff user; the admin spec
  asserts the REAL fail-closed redirect, not a bypass.
- **If a future write test is ever truly necessary**, the rule (per this
  system's own design brief) is: use dedicated E2E-owned rows only, restore
  state afterward, isolate it clearly from the read-only suite, and prefer
  a preview/staging environment over production. None of that exists yet —
  every spec in this repo today is read-only.

## How screenshots are captured

- `playwright.config.ts` sets `screenshot: { mode: "only-on-failure", fullPage: true }` —
  every failing test automatically gets a full-page screenshot as a test
  artifact (in `test-results/`, gitignored).
- Each spec additionally takes an explicit screenshot of its own critical
  page on success (`test-results/screenshots/*.png`) — Dashboard,
  Opportunities (+ the detail drawer when it opens), Portfolio, Activity,
  Settings/Profile — so a human reviewing a run has a visual record even
  when nothing failed.
- Screenshots are **test artifacts, not source assets** — `test-results/`
  and `playwright-report/` are both gitignored; nothing here is meant to
  be committed.

## How browser console failures are captured

`e2e/helpers/console-guard.ts`'s `attachConsoleGuard(page)` is called at
the start of every spec, before navigation. It listens for:

- `console.error` (filtered through a documented, currently-empty
  allowlist — see the file's own comment for how/when to add an entry)
- `pageerror` (uncaught exceptions — this is also where React's production
  hydration-mismatch errors surface, e.g. error #418/#423/#425)
- Failed or 5xx responses specifically on this app's own `/api/*` routes
  (third-party beacon/font/analytics failures are excluded as noise this
  app doesn't control)

`assertNoIssues(issues, context)` is called at the end of each spec and
throws (failing the test) if anything was captured, with the full list of
what was seen. This is the mechanism this whole system exists to add: the
two real production bugs this session found were both invisible to every
other check and visible only in the browser console.

## How to run locally

```bash
export E2E_PROD_EMAIL="..."
export E2E_PROD_PASSWORD="..."
export E2E_BASE_URL="https://www.wavjor.com"

pnpm e2e:prod            # headless
pnpm e2e:prod:headed     # watch it click through the real app
pnpm e2e:report          # open the last HTML report
```

`pnpm e2e` (no `:prod` suffix) is currently equivalent — this suite has
exactly one real target (production) by design; there is no local/staging
project configured today. `pnpm e2e:prod` is the intended day-to-day
command; the alias exists to match the naming this doc's own brief asked
for.

## How to run after a deploy

1. Push/deploy as normal.
2. Confirm `/api/health` is healthy and `commitSha` in its response body
   matches the commit you just deployed (see "Build SHA verification"
   below).
3. Run `pnpm e2e:prod` (or trigger the `E2E Production Verification` GitHub
   Actions workflow via `workflow_dispatch`, once its three secrets are
   configured).
4. Review the HTML report (`pnpm e2e:report`) for any failure — each
   failure includes a full-page screenshot, video, and Playwright trace.

## Build SHA verification

`/api/health` now includes `commitSha`, sourced from Vercel's own
automatically-set `VERCEL_GIT_COMMIT_SHA` system environment variable —
no manual configuration, no secret (a git commit hash is already public
via this repo's own GitHub history). `null` outside Vercel (e.g. local
dev). This lets you directly confirm — the way the task that created this
system explicitly asked for, after this session shipped two hotfixes and
had no way to verify the deployed bundle without inference — that the page
Playwright is testing is running the commit you think it's running:

```bash
curl -s https://www.wavjor.com/api/health | jq .commitSha
```

## What is NOT tested in production

- **Any write path** — no trade, no alert creation, no settings change, no
  legal acceptance, no account deletion. See "Production safety rules."
- **The authorized admin/staff view** — only the (correct) rejection of a
  non-staff account is tested. A real admin-scoped verification would need
  a second, deliberately-provisioned admin E2E account (see "Test account
  strategy").
- **Exact investment outcomes** — no spec asserts a specific ticker must
  show a specific action ("ONDS must be SELL"); see "Test data" below.
- **Every page in the app** — this is a smoke suite for the six pages named
  in this session's brief (Dashboard, Opportunities, Portfolio, Activity,
  Settings, Admin/Research authorization), not full feature coverage.
- **Mobile viewports / cross-browser** — `playwright.config.ts` currently
  configures Desktop Chrome only.
- **Load/performance testing** — this is functional/visual verification,
  not a load test.

## Test data philosophy

Assertions tolerate legitimate market/portfolio changes over time. Instead
of "ONDS must always show CONSIDER_SELLING," specs assert things that are
true regardless of which way the market moved: the action shown is one of
the app's own defined `HumanAction` values, a reason renders, freshness/
confidence render without crashing, and (the one true structural
assertion) a `CONSIDER_SELLING` card whose sole visible reason is the
legacy stability-hold placeholder text must also show a `Stale`/`Very
stale` freshness indicator — never look freshly confirmed. See
`e2e/production/opportunities.spec.ts`'s own comments for the exact
reasoning.

## Admin testing strategy

See "Test account strategy" and "What is NOT tested in production" above —
short version: the default E2E account is deliberately non-staff, and
`admin-research.spec.ts` asserts the correct fail-closed redirect rather
than privileged content. A future, separate admin-scoped E2E account is
the documented path to actually verifying the admin view itself.

## CI readiness

`.github/workflows/e2e-prod.yml` is `workflow_dispatch`-only (never
`push`/`schedule` — this suite logs into real production; it should run
when a human asks for it, not unattended). It requires three repo secrets
with the exact names in "Required environment variables" above. If those
secrets aren't configured yet, the workflow can still be triggered — it
will simply fail fast in the same "missing env var" way the local command
does, never falling back to a placeholder credential.
