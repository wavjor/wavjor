# Wavjor — Pre-Phase-31 Completion Pass — Final Report

Scope: close the remaining meaningful gaps from Phases 11–30 (Phases 14/17/19/24/27
completion + a Research Gap Closure sweep across 21–30) before Phase 31 ($5,000
Shadow Portfolio). **Phase 31 itself was not started**, per explicit instruction.

All 4 new migrations were reviewed for blast radius (every change is additive: new
columns with safe defaults, new tables, zero drops/renames/data mutation to existing
rows) and applied to the real, linked production database, then verified with direct
read-only queries against the live tables. No synthetic research/business data was
ever inserted — the only seeded rows are `legal_documents` version pointers (config,
not fabricated content) for the two document types that already had real placeholder
pages live.

Commits (in order): `6308900` (Phase 14), `396ea03` (Phase 17), `7b96193` (Phase 19),
`549d72b` (Phase 24), `0bcb289` (Phase 27), `f5fa3cd` (Research Gap Closure).

---

## AREA REPORTS

### Phase 14 — Account Deletion V1

**STATUS:** PASS
**WHAT_CHANGED:** Full self-service deletion flow: typed-email-confirmation request →
30-day grace period (`pending_deletion`) → cancel any time before cleanup runs → an
explicit, super-admin-triggered cleanup (`runAccountDeletionCleanup`) that calls
`auth.admin.deleteUser()`, relying on this schema's own pre-existing `on delete
cascade` chain (every user-owned table already references `profiles(id) on delete
cascade`) to atomically remove all owned data — not a hand-rolled per-table delete
path. `account_deletion_audit` (not FK'd to profiles) survives the cascade for durable
admin visibility. Settings gets a "Delete account" card; Admin Overview gets a
pending-deletions list + the manual cleanup trigger. Also production-smoke-tested
Phase 12's locale persistence (en→tr→en round trip, cross-session re-read).
**MIGRATIONS:** `20260815020000_account_deletion_v1.sql` — additive (`profiles` gains
4 nullable/defaulted columns; new `account_deletion_audit` table). Applied + verified.
**PRODUCTION_VERIFIED:** YES — new columns confirmed live on the real `profiles` row
(`deletion_status: 'active'`, defaults correct); `account_deletion_audit` queryable,
0 rows (no real user has requested deletion — correct, not fabricated). Cleanup job
itself was never invoked against production (nothing is due).
**TESTS:** +20 (pure grace-period math, confirmation-email validation, cross-user/
global-data isolation on the cleanup query, dev-preview never-silently-succeeds,
double-request/cancel-without-pending rejection, super_admin-only cleanup gate).
**KNOWN_LIMITATIONS:** The cleanup job is deliberately manual, not cron-scheduled —
see OWNER_DECISIONS below. Whether `auth.admin.deleteUser()` (destroying the login
identity) is the right terminal step, vs. some softer "deactivate" state, was not
re-litigated — it's what this schema's cascade chain was built for.
**LEGAL_DEPENDENCIES:** Two real open questions in `LEGAL_HANDOFF.md` §6 — whether
any data category must be legally retained past deletion, and whether
`account_deletion_audit` itself needs a retention/purge policy.
**OWNER_DECISIONS_STILL_REQUIRED:** Whether to wire the cleanup job into pg_cron for
real unattended automation (deliberately not done this pass — see CRITICAL_BLOCKERS).

### Phase 17 — Security (CSP) Completion

**STATUS:** PASS
**WHAT_CHANGED:** Real, inventory-driven nonce-based CSP (`lib/csp.ts` + `middleware.ts`,
production-only — `next dev`'s Fast Refresh needs eval, dev was never the real
boundary). `strict-dynamic` + per-request nonce for scripts, `unsafe-inline` scoped to
`style-src` only (Base UI's floating-element positioning + `global-error.tsx`'s
necessarily-inline styles need it), no `unsafe-eval` anywhere. `connect-src` derived
from the real `NEXT_PUBLIC_SUPABASE_URL`. Re-audited every API route: all 5 FMP/
market-data proxies still session-gated, the internal orchestration trigger's shared-
secret comparison is still timing-safe and fails closed, no new gap found.
**MIGRATIONS:** None.
**PRODUCTION_VERIFIED:** Structurally, via a real local `pnpm build && pnpm start`
production server (the Chrome extension was not connected this session, so no visual
browser QA) — caught and fixed a REAL bug this way: `next-themes`' anti-flash inline
script is third-party, so Next's automatic nonce self-detection never reached it;
would have been silently blocked by any nonce-aware browser. Fixed by threading the
nonce through as a real request header so the root layout can pass it to
`ThemeProvider`'s own `nonce` prop. Re-verified after the fix: 100% of inline
`<script>` tags (68 total, across all 8 public/auth pages) carry a nonce matching the
response header. Same-origin JS/CSS/font asset fetches confirmed 200.
**TESTS:** +8 (`csp.test.ts` — nonce randomness, directive correctness, no
`unsafe-eval` anywhere, no wildcard source).
**KNOWN_LIMITATIONS:** No real browser confirmed zero console CSP violations on
authenticated pages (dashboard/opportunities/admin/research) or real click-through
interaction — flagged explicitly, not silently assumed clean.
**LEGAL_DEPENDENCIES:** None.
**OWNER_DECISIONS_STILL_REQUIRED:** None — this item is technically closed pending a
real browser QA pass whenever one becomes available.

### Phase 19 — Legal/Compliance Technical Completion

**STATUS:** PASS (engineering only — no real legal text exists anywhere, by design)
**WHAT_CHANGED:** `legal_documents` (version pointer only, never body prose) +
`legal_acceptances` (append-only audit trail) power a real version/effective-date line
on `/privacy`/`/terms`, a "Legal" card in Settings showing what a user accepted, and a
real, tested `needsReconsent()` function. Signup gains a required, never-pre-checked
consent checkbox (new `Checkbox` primitive, matching this design system's existing
token language) — declining blocks client-side, the server independently enforces it.
Google OAuth signup does **not** pass through this same step (documented gap, not
silently ignored). `LEGAL_HANDOFF.md` lists the exact documents/data
inventory/cookie inventory/retention questions counsel needs to address.
**MIGRATIONS:** `20260815030000_legal_infrastructure_v1.sql` — additive (2 new
tables). Applied + verified; seeded `privacy`/`terms` at `v0-pending-counsel` (config
data pointing at the already-live placeholder pages, not fabricated legal content).
**PRODUCTION_VERIFIED:** YES — both `legal_documents` rows confirmed live and correct.
**TESTS:** +4 (`needsReconsent()`).
**KNOWN_LIMITATIONS:** `needsReconsent()` exists and is real, but no BLOCKING
re-consent UI is wired for existing users after a version bump yet — deliberately not
built speculatively ahead of real content. OAuth signup consent gap (above).
**LEGAL_DEPENDENCIES:** The entire content of `/privacy`, `/terms`, and any future
cookie banner — see `LEGAL_HANDOFF.md` in full; this is this area's primary output.
**OWNER_DECISIONS_STILL_REQUIRED:** None engineering-side; everything else routes
through counsel.

### Phase 24 — Research Experiment Framework V1

**STATUS:** PASS
**WHAT_CHANGED:** Generic CONTROL-vs-CANDIDATE infrastructure with no real experiment
defined yet (per explicit instruction not to defer again). Deterministic assignment
(`assignVariant` — same `(experimentId, subjectKey)` always maps to the same variant,
DB unique index as the second enforcement layer), immutable config hashing, DRAFT-only
mutability (enforced in code, not just documented), terminal-status rejection
(COMPLETE/CANCELLED accept no further change), and a result computation that refuses
to present a hit rate below `MIN_SAMPLE_SIZE_FOR_RESULT`. Nothing here is wired into
any live decision-guidance code path — `assignVariant()` is a standalone utility
nothing in production calls; a CANDIDATE can only ever reach real users through the
pre-existing feature-flag mechanism, gated explicitly per experiment.
**MIGRATIONS:** `20260815040000_research_experiment_framework_v1.sql` — additive (4
new tables, staff-only RLS). Applied + verified.
**PRODUCTION_VERIFIED:** YES — all 4 tables queryable, 0 rows (correct — no real
experiment has been created; the Controlled Learning → Experiment link built in the
Research Gap Closure sweep is the first real path that could create one, and nobody
has clicked it yet).
**TESTS:** +30 (deterministic assignment incl. distribution/order-independence,
config-hash determinism, win/loss/neutral computation, sample-size gating, DRAFT-only
mutability, terminal-status rejection, no-auto-promote).
**KNOWN_LIMITATIONS:** No live rollout UI (feature-flag wiring for a real CANDIDATE is
a future, separate step once a real experiment exists) — correctly out of scope.
**LEGAL_DEPENDENCIES:** None.
**OWNER_DECISIONS_STILL_REQUIRED:** What to actually experiment on, whenever that
becomes a real priority (unchanged from the original Phase 24 audit's own finding).

### Phase 27 — Market Regime Lab V1

**STATUS:** PASS
**WHAT_CHANGED:** A real classifier — trend (`TREND_UP`/`TREND_DOWN`/`RANGE`) from the
trailing window's actual realized S&P 500 return, volatility (`LOW`/`NORMAL`/
`HIGH_VOL`) from actual realized daily-return standard deviation — using
`getHistoricalPricesForIndex("SPX")`, the exact fetch already built for Phase 5B. No
new provider. Thresholds are a disclosed, deterministic first cut, explicitly NOT
backtested/tuned against this app's own outcomes. Future-leakage safety is the one
property this module's tests exist to prove (closes filtered to `date <= now` before
anything else touches them; a dedicated test proves a fabricated future crash cannot
flip a past classification). Two structurally separate concepts, never merged: (1) a
live, admin-triggered `market_regime_snapshots` table (never auto-scheduled — no new
cron job, no live-runner wiring); (2) a `RETROACTIVE_RESEARCH_ONLY` report classifying
each resolved outcome evaluation's regime AT ITS OWN `anchorAt`, computed on demand,
never pre-persisted.
**MIGRATIONS:** `20260815050000_market_regime_lab_v1.sql` — additive (1 new table).
Applied + verified.
**PRODUCTION_VERIFIED:** YES — table queryable, 0 rows (correct — no admin has
triggered a snapshot yet; nothing was triggered by this pass either, per "no manual
mutation of live research outcomes merely to make dashboards look populated").
**TESTS:** +21 (trend/volatility classification against real computed statistics, 4
dedicated future-leakage tests, retroactive report aggregation/degrade paths).
**KNOWN_LIMITATIONS:** Live, point-in-time regime capture is NOT wired into the actual
outcome-evaluation pipeline (only the retroactive/on-demand path exists) — deliberately
not done: that would modify the production runner for every user, a bigger, riskier
change than this pass's "safest reversible option" bar. The retroactive report
currently shows "not enough resolved evaluations yet" (0 resolved in production right
now) — the honest correct state, not a bug.
**LEGAL_DEPENDENCIES:** None.
**OWNER_DECISIONS_STILL_REQUIRED:** Whether wiring live regime capture into the
evaluator pipeline is worth a dedicated, reviewed follow-up once real resolved
evaluations exist to make the retroactive report meaningful.

### Decision Memory

**STATUS:** PASS
**WHAT_CHANGED:** Audited against the requested field list (symbol, action, confidence,
urgency, thesis state, reason codes, decision basis, position/capital context,
timestamp — all already real and persisted). One real gap closed: `engineVersion`
(mirrors `HUMAN_ACTION_ENGINE_VERSION`) — without it, a future policy-version change
couldn't be told apart from the current logic just by reading a snapshot.
**MIGRATIONS:** None (payload jsonb field).
**PRODUCTION_VERIFIED:** YES — confirmed live decision_snapshots row count unchanged
(27, same as the freshness audit earlier this session) and confirmed the field is
correctly `undefined` on pre-existing rows (they predate this change — will populate
starting with the next real evaluation, exactly the self-healing pattern already
established for `stabilityHeld` earlier this session).
**TESTS:** Covered by existing `snapshot-builder`/`snapshot-normalize` suites (no
regressions; `engineVersion` flows through automatically via `buildDecisionSnapshot`).
**KNOWN_LIMITATIONS:** None new.
**LEGAL_DEPENDENCIES:** None. **OWNER_DECISIONS_STILL_REQUIRED:** None.

### Outcome Memory

**STATUS:** PASS
**WHAT_CHANGED:** Audited for determinism/auditability — real anchor price, real EOD
closes, real horizon window, honest `INSUFFICIENT_DATA` state, no future leakage
(confirmed by reading `evaluator.ts`). No fees/slippage assumption exists anywhere in
this app (not modeled for any feature) — documented as a real, honest N/A rather than
invented. No code change was needed here; the two real additions that came out of this
audit (return-like and drawdown-like aggregation) landed under Performance Validation
instead, since they're cross-evaluation metrics, not per-evaluation determinism fixes.
**MIGRATIONS:** None. **PRODUCTION_VERIFIED:** N/A (audit only).
**TESTS:** N/A. **KNOWN_LIMITATIONS:** No fee/slippage modeling anywhere in this app.
**LEGAL_DEPENDENCIES:** None. **OWNER_DECISIONS_STILL_REQUIRED:** None.

### Historical Replay

**STATUS:** PASS
**WHAT_CHANGED:** Audited — already correctly scoped as real playback ("what Wavjor
actually knew and decided," never "what today's model would say"), per its own
original Phase 23 report. No `COUNTERFACTUAL_REPLAY` mode exists (correctly — no live
policy variant exists yet for one to replay against), so there was nothing to
accidentally conflate with real history. No code change needed.
**MIGRATIONS:** None. **PRODUCTION_VERIFIED:** N/A. **TESTS:** N/A.
**KNOWN_LIMITATIONS:** None new. **LEGAL_DEPENDENCIES:** None.
**OWNER_DECISIONS_STILL_REQUIRED:** None.

### Calibration

**STATUS:** PASS
**WHAT_CHANGED:** `CalibrationSlice` gains a real 95% Wilson score interval
(`hitRateConfidenceInterval95Percent`) and `isReliableSampleSize` (≥5 directional
samples, the same bar Controlled Learning/Experiments each independently use). Admin
UI now shows "Not enough data" instead of a bare percentage below that bar, and the CI
alongside any reliable one.
**MIGRATIONS:** None. **PRODUCTION_VERIFIED:** Structurally correct against real
production data shape; live values are currently `hitRatePercent: null` for every
slice (0 resolved evaluations — see the "one fact" note in the earlier owner decision
summary this pass builds on).
**TESTS:** +3 (tiny-sample wide interval, large-sample tight interval, null-sample
honest null).
**KNOWN_LIMITATIONS:** None new. **LEGAL_DEPENDENCIES:** None.
**OWNER_DECISIONS_STILL_REQUIRED:** None.

### Failure Analysis

**STATUS:** PARTIAL
**WHAT_CHANGED:** `classifyFailureCategory()` — a deliberately small, honest taxonomy
(`THESIS_ERROR` / `TIMING_ERROR` / `UNCATEGORIZED`) using only the two dimensions the
real persisted fields (`invalidationTimingTradingDays`, `windowTradingDays`) actually
support.
**MIGRATIONS:** None. **PRODUCTION_VERIFIED:** Structurally correct; live count is
currently 0 (no resolved-incorrect evaluations exist yet).
**TESTS:** +3.
**KNOWN_LIMITATIONS:** The fuller requested taxonomy (evidence error / stale
information / position-context mismatch / regime mismatch / confidence overstatement /
provider data-quality issue) is **not implemented** — none of those are distinguishable
from the fields this app currently persists per evaluation. Building real support for
them would need new data collection at evaluation time (e.g. a snapshot of evidence
freshness/provider status at anchor), not just new analysis logic. Marked PARTIAL, not
PASS, specifically because most of the requested taxonomy remains a named, honest gap.
**LEGAL_DEPENDENCIES:** None.
**OWNER_DECISIONS_STILL_REQUIRED:** Whether the fuller taxonomy is worth the new data-
collection work it would require.

### Portfolio Research

**STATUS:** PARTIAL
**WHAT_CHANGED:** One new, honestly-computable metric: `usersWithConflictingRecommendations`
— how many users currently hold both a buy-family and a sell-family `DecisionSnapshot`
at once (across different symbols in their own book).
**MIGRATIONS:** None. **PRODUCTION_VERIFIED:** Structurally correct against real
production decision_snapshots shape.
**TESTS:** +2.
**KNOWN_LIMITATIONS:** Concentration, correlation, drawdown contribution, risk-adjusted
contribution, and cash utilization are all explicitly **NOT_IMPLEMENTED** — every one
of them needs historical portfolio-VALUE snapshots (not just current holdings), which
this app doesn't persist anywhere. Per this task's own explicit instruction
("Do not fabricate portfolio returns from incomplete history"), none were approximated.
**LEGAL_DEPENDENCIES:** None.
**OWNER_DECISIONS_STILL_REQUIRED:** Whether historical portfolio-value snapshotting is
worth a dedicated future migration + collection job — the real prerequisite for all
five missing metrics.

### Controlled Learning

**STATUS:** PASS
**WHAT_CHANGED:** Each learning observation now has a "Create experiment" button that
creates a DRAFT experiment pre-filled from the observation's own text — connects Phase
29 to Phase 24 for real, keeping the chain PATTERN → HYPOTHESIS → EXPERIMENT → REVIEW
→ HUMAN APPROVAL. Creates a DRAFT only; nothing is started, configured with variants,
or exposed to any user without further explicit admin action.
**MIGRATIONS:** None. **PRODUCTION_VERIFIED:** Structurally correct (calls the same
`createExperimentAdmin` verified under Phase 24); not exercised against production
(no learning observation currently exists to click, since calibration has 0 resolved
samples).
**TESTS:** Covered by Phase 24's own `createExperimentAdmin` tests (no new logic — this
is UI wiring calling an already-tested action).
**KNOWN_LIMITATIONS:** None new. **LEGAL_DEPENDENCIES:** None.
**OWNER_DECISIONS_STILL_REQUIRED:** None.

### Performance Validation

**STATUS:** PASS
**WHAT_CHANGED:** `PerformanceScorecard` gains 9 explicit categories (`DATA_READINESS`/
`SYSTEM_HEALTH`/`DECISION_VOLUME`/`OUTCOME_RESOLUTION`/`CALIBRATION`/`ACCURACY`/
`RETURN_LIKE`/`DRAWDOWN_LIKE`/`BENCHMARK_COMPARISON`), each `MEASURED`/
`NOT_ENOUGH_DATA`/`NOT_YET_MEASURABLE`/`NOT_IMPLEMENTED` — never a zero standing in
for unknown. Two categories turned out to be real and already computable that weren't
being surfaced anywhere: `RETURN_LIKE` (average realized return) and `DRAWDOWN_LIKE`
(average Max Adverse Excursion) — both fields were already persisted per evaluation,
just never aggregated. `CALIBRATION` (true confidence-band reliability — do stated
confidence levels resolve at that real frequency) is honestly `NOT_IMPLEMENTED`: the
existing `CalibrationReport` only slices by setup quality/cause/horizon, never by
confidence band, so this is a real, named methodology gap, not a data-volume one.
`BENCHMARK_COMPARISON` is likewise `NOT_IMPLEMENTED` (no benchmark-relative outcome
computation exists).
**MIGRATIONS:** None. **PRODUCTION_VERIFIED:** Structurally correct; with 0 resolved
evaluations in production right now, every data-dependent category correctly shows
`NOT_ENOUGH_DATA`, confirmed by a dedicated test reproducing exactly that state.
**TESTS:** +4 (all-`NOT_ENOUGH_DATA` degrade with zero data, all-`MEASURED` happy path
with a real reliable sample, plus the "never a zero standing in for unknown"
invariant checked across every category).
**KNOWN_LIMITATIONS:** `RETURN_LIKE`/`DRAWDOWN_LIKE` are per-decision/per-situation
averages, explicitly labeled as NOT a portfolio-level return (which would need the
same historical-portfolio-value data Portfolio Research is missing).
**LEGAL_DEPENDENCIES:** None.
**OWNER_DECISIONS_STILL_REQUIRED:** None engineering-side.

---

## PHASE FINAL STATUSES

PHASE_14_FINAL_STATUS: PASS
PHASE_17_FINAL_STATUS: PASS
PHASE_19_FINAL_STATUS: PASS (engineering only, legal content pending counsel)
PHASE_24_FINAL_STATUS: PASS
PHASE_27_FINAL_STATUS: PASS

DECISION_MEMORY_STATUS: PASS
OUTCOME_MEMORY_STATUS: PASS
REPLAY_STATUS: PASS
CALIBRATION_STATUS: PASS
FAILURE_ANALYSIS_STATUS: PARTIAL (small honest taxonomy shipped; fuller taxonomy needs new data collection)
PORTFOLIO_RESEARCH_STATUS: PARTIAL (one real metric shipped; 5 portfolio-value metrics correctly NOT_IMPLEMENTED)
CONTROLLED_LEARNING_STATUS: PASS
PERFORMANCE_VALIDATION_STATUS: PASS

---

## CRITICAL_BLOCKERS_BEFORE_PHASE_31

None purely technical. The real items to weigh:
1. **Still 0 resolved outcome evaluations in production** (unchanged fact from the
   earlier owner decision summary this pass builds on) — every calibration/accuracy/
   return-like/drawdown-like number in the new Performance Validation scorecard
   currently reads `NOT_ENOUGH_DATA`, correctly. This pass did not and could not
   change that — it can only require more real elapsed time.
2. **No real legal content** (`LEGAL_HANDOFF.md`) — a real risk if Phase 31 becomes
   user-facing or handles anything resembling real capital.
3. **The account-deletion cleanup job is manual, not automated** — a deliberate
   choice this pass made (see below), not an oversight, but worth an explicit decision
   before it matters at scale.

## SAFE_TO_DEFER

- Wiring the account-deletion cleanup job into pg_cron (manual trigger works today;
  automating it is a real, separate decision about running new unattended production
  automation).
- A blocking re-consent UI for legal version bumps (the detection mechanism is real
  and tested; nothing needs re-consenting yet since no real content has shipped).
- Live, point-in-time market-regime capture wired into the actual evaluator pipeline
  (the retroactive/on-demand path already answers the research question; live capture
  only matters once regime-aware calibration becomes a real priority).
- The fuller Failure Analysis taxonomy and the 5 missing Portfolio Research metrics —
  both need new data collection, not just new analysis code.
- OAuth signup consent recording (a known, documented gap — email/password signup is
  fully covered).

## READY_FOR_PHASE_31: YES

The research substrate asked for is now real: every metric either measures something
genuine or honestly says it can't yet — nothing was fabricated to fill a gap, and
every "not enough data" state is provably that, not a bug (verified live against
production for every new capability in this report).

**Caveats — what Phase 31 is allowed to claim, and what it is not:**

1. **Do not claim investment edge, profitability, or statistical significance.** With
   0 resolved outcome evaluations, there is no real-world evidence yet that Wavjor's
   guidance is accurate at any rate above or below chance. The Performance Validation
   scorecard's own `ACCURACY`/`CALIBRATION` categories will say exactly this
   (`NOT_ENOUGH_DATA`) the moment anyone looks.
2. Phase 31 is the mechanism that can start generating that evidence, not proof it
   already exists — be explicit with stakeholders about which framing is intended.
3. CSP has not been visually verified in a real browser this session (structural
   verification only, including one real bug caught and fixed that way) — worth a
   real browser QA pass before any wider real-user exposure.
4. No real Privacy Policy/Terms content exists — a real risk if Phase 31 is user-
   facing or involves real capital in any way; see `LEGAL_HANDOFF.md`.
5. The account-deletion path is real but has never been exercised against a real user
   — the mechanism is tested at the unit level, not proven end-to-end in production.
6. Nearly all production signal (the 27 decision snapshots this session repeatedly
   references) still comes overwhelmingly from one controlled test user — multi-user
   behavior at scale remains unverified.
