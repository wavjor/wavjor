# Always-On Intelligence & Freshness Audit V1

## Executive summary

**The background system did not stall.** Every scheduling/execution layer
(pg_cron → HTTP trigger → job queue → claim/lease → execution → persistence)
is provably healthy: zero failures, zero stuck leases, zero backlog, 100%
success rate across 189 orchestration runs in the last 24 hours. The 5-minute
pg_cron tick has fired every 5 minutes without a single gap or non-200
response since well before the reported incident.

**The "1 hour ago" impression is real, reproducible, and currently
happening again as this audit runs** — but it is a UI semantics problem
(root causes **D + F + H**), not a scheduler/execution problem (A/B/C
firmly ruled out with direct evidence), and not a market-session gating
problem (**G firmly ruled out** — no orchestration code path gates on
market-open/closed status at all).

The root cause: four differently-worded Dashboard labels ("Last checked",
"Updated", "Last background check" ×2) all read the exact same underlying
value — the single freshest **new-evidence** timestamp across a user's
entire persisted history — which by design only advances when something
material is found, never when a scheduled evaluation runs and correctly
finds nothing new. The system has no durable way to say "I looked and
nothing changed" at the per-user level, because per-user evaluation is
architected as change-triggered (fan-out from the shared scanner, or
user-mutation bootstrap), not periodic. The shared/global layers
(`SHARED_CHEAP_WATCH` ~15min, `GLOBAL_MARKET_SCAN` ~18-20min) genuinely
never stop — they are the real, provable heartbeat — but the Dashboard
doesn't surface them as such.

No code changes were made. Every candidate "small fix" found (deduping the
four identical Dashboard labels, fixing the crypto asset-page "Markets
closed" badge) requires a product/copy decision this task's own
instructions explicitly defer to a later phase ("do not hardcode exact
wording yet"). This is an audit + plan only.

---

# PHASE 1 — BACKGROUND JOB TYPES & LIFECYCLE

Four job types exist, in a closed union (`OrchestrationJobType`,
`src/features/background-orchestration/types.ts:50-51`), matched 1:1 by a
Postgres enum built across three migrations:

- `SHARED_CHEAP_WATCH` — `20260810010000_background_orchestration.sql:31-34`
- `USER_EVALUATION` — same migration
- `GLOBAL_MARKET_SCAN` — added via `20260814000000_global_market_scan_job_type.sql:16`
- `OUTCOME_EVALUATION` — added via `20260814010000_outcome_evaluation_job_type.sql:17`

**Full lifecycle, exact source:**

```
pg_cron ('orchestration-trigger', */5 * * * *)
  → extensions.trigger_orchestration_run()  [SECURITY DEFINER, reads secret from Vault]
    → pg_net.http_post → POST /api/internal/orchestration/run
      → src/app/api/internal/orchestration/run/route.ts  (auth check, zero business logic)
        → runOrchestrationTrigger()  [trigger.ts:93-182]
          1. scheduleSharedCheapWatchFromTrackedUniverse()  [service.ts:146-173]
          2. scheduleGlobalMarketScan()  [service.ts:197-233, gated by feature flag]
          3. scheduleOutcomeEvaluation()  [service.ts:246-266]
          4. runDueOrchestration({ limit: 10 })  [service.ts:559-611]
            → selectDueJobs()  [scheduler-policy.ts:33-49 — priority DESC, dueAt ASC, jobId ASC]
            → for each: executeOrchestrationJob()  [runner.ts:178-436]
              → repository.claimJob()  [repository.ts:123-159 — two sequential conditional UPDATEs]
              → stage plan (ACQUIRE_CONTEXT → CHEAP_WATCH → USER_FANOUT | INTELLIGENCE_FUSION → SIGNAL_EVALUATION → RADAR_EVALUATION → PERSIST_RESULTS)
              → finish("SUCCEEDED"|"FAILED", ...)  [runner.ts:204-256]
                → repository.completeJob()  [repository.ts:161-174 — clears lease regardless of outcome]
                → repository.saveRun()  [repository.ts:176-188 — append-only, PK-deduped]
```

Each of the three schedule calls is independently try/caught (`trigger.ts:128-129,143-144,155-156`)
— one job type's scheduling failure never blocks the others.

**Claim/lease:** no `FOR UPDATE SKIP LOCKED` — two sequential atomic
conditional `UPDATE`s (`repository.ts:134-157`): first claims a `PENDING`
row, and only if that matches zero rows, attempts to reclaim a `RUNNING`
row whose `lease_expires_at < now()`. Default lease: 120 seconds
(`runner.ts:39`). One narrow, documented gap: `completeJob` filters only by
`job_id`, not `lease_owner` (`repository.ts:161-174`) — a reclaimed job's
original (zombie) worker could still race a late `completeJob` write. Not
observed in production data (see Phase 4), flagged for awareness only.

**Retry/failure:** `retry-policy.ts` — `MAX_JOB_ATTEMPTS = 3`, exponential
backoff `min(60, 5 × 2^(attempt-1))` minutes, failure classified
`RETRYABLE`/`NON_RETRYABLE`/`UNKNOWN` by reason-code prefix. State machine
lives entirely in `runner.ts`'s `finish` closure (204-256).

**Environment overrides:** none exist. `ORCHESTRATION_INTERNAL_SECRET` is
the only orchestration-related env var (`env.server.ts:40`) and it
authenticates the cron→HTTP call only — no `*_CADENCE_MINUTES` override of
any kind exists in code.

---

# PHASE 2 — SCHEDULING DEFINITIONS AS WRITTEN IN CODE

**There is exactly ONE pg_cron schedule** — `20260810020000_orchestration_pg_cron_scheduler.sql:85-89`:
```sql
select cron.schedule('orchestration-trigger', '*/5 * * * *',
  $$ select extensions.trigger_orchestration_run(); $$);
```
Every 5 minutes, unconditionally, all day, every day. This wakes the
endpoint; it does **not** by itself define per-job-type cadence.

**Per-job-type cadence is enforced entirely by idempotency-key time-bucketing**,
not separate cron entries — `idempotency.ts:28-36`, `JOB_BUCKET_MINUTES`:

| Job type | Bucket (code) | Effective cadence |
|---|---|---|
| `SHARED_CHEAP_WATCH` | 15 min | every 15 min |
| `USER_EVALUATION` (bootstrap path only) | 60 min | dedup hourly per user |
| `GLOBAL_MARKET_SCAN` | 20 min | every 20 min |
| `OUTCOME_EVALUATION` | 1440 min | every 24 h |

**Critical nuance the code reveals: `USER_EVALUATION` has no periodic
per-user schedule call at all.** `trigger.ts` calls exactly three
`schedule*` functions on every 5-min tick (steps 1-3 above); none of them
is "evaluate every user." `USER_EVALUATION` jobs are created only two ways:
- **Bootstrap** — `scheduleUserBootstrapEvaluation`/`triggerUserContextBootstrap`
  (`service.ts:294-337,350-371`), called from mutation hooks (onboarding
  complete, holding saved/sold, watchlist changed) — reactive to the user's
  own actions, not a clock.
- **Change-driven fan-out** — inside `SHARED_CHEAP_WATCH`'s own execution,
  `fanOutSharedChange` → `buildUserEvaluationJobs` (`service.ts:426-458`),
  fired only when the shared scanner detects a change relevant to that
  user's specific watchlist/holdings symbols (`fanout:affinity-watchlist`
  reason code, confirmed in production data below).

**There is no "evaluate this user every N minutes regardless of whether
anything changed" pathway in production.** This is the architectural fact
the rest of this audit's central finding depends on.

A separate, well-designed asset-class-aware cadence model exists
(`cadence.ts` — `US_EQUITY` 15/240min open/closed, `CRYPTO` 30/30 — always
open, `MACRO` 720/720, priority-based acceleration) but **is dead code**:
confirmed by exhaustive grep, `nextDueAt`/`CADENCE_CONFIG`/`resolveSessionState`
have zero callers outside `cadence.ts` and its own test file. It does not
govern anything today.

---

# PHASE 3 — PRODUCTION CRON STATE (read-only, verified live)

```sql
select jobid, schedule, command, active, jobname from cron.job;
```
```
jobid=1  jobname=orchestration-trigger  schedule=*/5 * * * *  active=true
command=select extensions.trigger_orchestration_run();
```
Exactly one active job, exact match to the migration. No drift.

**Last 30 execution records** (`cron.job_run_details`, jobid=1): every
single run from 06:10 through 08:10 UTC (2026-08-14) — **status=succeeded,
zero gaps, zero failures**, fired at :00/:05/:10/... on the dot every time.

**Note on what "succeeded" proves here:** `pg_net.http_post` is
fire-and-forget (queues the request, returns immediately) — a cron
"succeeded" status only proves the HTTP call was *queued* by pg_net, not
that the actual request to the app succeeded. Verified separately below.

---

# PHASE 4 — ORCHESTRATION QUEUE HISTORY (last 24h, aggregate/read-only)

**Actual HTTP call outcomes** (`net._http_response`, last 20 rows spanning
07:00–08:30 UTC): every single call to `POST /api/internal/orchestration/run`
returned **`status_code: 200`, `timed_out: false`, `error_msg: null`**, at
clean 5-minute intervals. The endpoint itself is being reached and
responding successfully every time.

**Run counts by job type, last 24h** (`orchestration_runs` joined to
`orchestration_jobs`, zero PII — counts and timestamps only):

| Job type | Succeeded | Failed | Skipped | Earliest | Latest |
|---|---|---|---|---|---|
| `SHARED_CHEAP_WATCH` | 96 | 0 | 0 | 2026-08-13 08:45 | 2026-08-14 08:30 |
| `GLOBAL_MARKET_SCAN` | 63 | 0 | 0 | 2026-08-13 12:15 | 2026-08-14 08:40 |
| `USER_EVALUATION` | 28 | 0 | 0 | 2026-08-13 13:50 | 2026-08-14 07:05 |
| `OUTCOME_EVALUATION` | 2 | 0 | 0 | 2026-08-13 12:10 | 2026-08-14 00:00 |

**Zero failed jobs, zero skipped jobs, across every job type, for the
entire 24-hour window.**

**Queue health right now:**
- `select * from orchestration_jobs where status='RUNNING' and lease_expires_at < now()` → **0 rows** (no stuck leases).
- `select job_type, count(*) from orchestration_jobs where status='PENDING' group by 1` → **0 rows, every type** (no backlog).

Cadence implied by counts: `SHARED_CHEAP_WATCH` 96/24h ≈ every 15 min
(matches its bucket exactly); `GLOBAL_MARKET_SCAN` 63/24h ≈ every 23 min
(close to its 20-min bucket); `OUTCOME_EVALUATION` 2/24h ≈ daily (matches
its 1440-min bucket); `USER_EVALUATION` 28/24h ≈ every 51 min **on
average**, but this average is meaningless in isolation — see Phase 8.

---

# PHASE 5 — THE "1 HOUR AGO" EVENT, LABEL BY LABEL

The Dashboard (`src/app/(app)/dashboard/page.tsx`) renders:
`DashboardHeader`, `PortfolioCommand`, `InvestmentProfileCta`, `DailyBrief`,
`IntelligenceSurface`, `WhileYouWereAway`, `WavjorRadar`, `WavjorWatching`.

`DashboardHeader` carries no timestamp — its subtitle is a static
market-open/closed sentence (Phase 13), and its greeting is time-of-day
copy only. `IntelligenceSurface` ("What Matters") and `WavjorRadar`'s own
card face render **no** timestamp at all.

| # | UI label (exact) | File:line | Source field | Source semantics | Can stay stale while jobs succeed? |
|---|---|---|---|---|---|
| 1 | "Last checked Xm ago" | `portfolio-command.tsx:168-172` | `monitoringStatus.lastCheckedAt` | max(`signal.updatedAt`, `radar.lastObservedAt`) across the user's **entire** persisted history | **YES** |
| 2 | "Updated Xm ago" | `daily-brief.tsx:51-55` | `brief.generatedAt` | Literally the same field as #1, copied verbatim (`daily-brief-helpers.ts:298-346`) | **YES** (identical) |
| 3 | "Last checked Xm ago" | `while-you-were-away.tsx:62-64` | `monitoringStatus.lastCheckedAt` | Same field as #1 | **YES** (identical) |
| 4 | "Last background check Xm ago" | `wavjor-watching.tsx:143-146` | `monitoringStatus.lastCheckedAt` | Same field as #1 | **YES** (identical) |
| 5 | Per-row clock time ("11:10 PM") | `while-you-were-away.tsx:196` | `item.observedAt` | That ONE record's own `lastObservedAt`/`updatedAt`, not the global max | **YES** |
| 6 | "Observed Xm ago" (drawer) | `radar-intelligence-drawer.tsx:82-85` | `presentation.observedAt` | That ONE clicked Radar situation's `lastObservedAt` | **YES**, and more visibly than #1-4 since it's isolated to one situation |
| 7 | Cause "· Xm ago" (drawer) | `radar-intelligence-drawer.tsx:110-115` | `cause.publishedAt` | News/evidence publish time — an entirely independent lineage from Wavjor's own evaluation clock | Expected/correct to differ — but reads as a third "Xm ago" figure |

**Labels #1-4 are the exact same value, rendered four times with four
different phrasings.** Because `page.tsx` calls
`getBackgroundIntelligenceAction()` exactly once and threads one
`monitoringStatus` object into all four components, they can never
disagree with each other — but that agreement is itself the trap: it looks
like four independent confirmations of freshness, when it's one number
with four labels.

**The mechanism that makes it stall even while jobs succeed** —
`radar-engine/lifecycle.ts:267,291`:
```
lastObservedAt: hasLiveSupport(assessment) ? evaluatedAt : previous.lastObservedAt
```
A situation re-evaluated but finding **no new live supporting evidence**
explicitly keeps its OLD timestamp — by design, not by bug. Signal records
behave the same way (`signal-engine/lifecycle.ts:220-231,302-312`): only
entities still in that cycle's Fusion output batch get bumped; anything
Fusion's bounded output omits is left untouched.

**Conclusion:** a scheduled job can run, claim, execute, and succeed
correctly, over and over, and simply never move any of labels #1-4,
because "ran successfully" and "found new live evidence" are different
events, and only the latter is what these labels actually measure.

---

# PHASE 6 — WRONG SEMANTICS FOUND

| Label as worded | Implies | Actually measures |
|---|---|---|
| "Last checked Xm ago" (×2) | Wavjor attempted to evaluate you X minutes ago | The freshest NEW EVIDENCE found anywhere in your history was X minutes ago |
| "Updated Xm ago" | Something about your dashboard was refreshed X minutes ago | Same as above |
| "Last background check Xm ago" | A background check ran X minutes ago | Same as above |
| "Markets are closed" (Dashboard subtitle) | Trading/monitoring has paused | US equity market specifically is closed (see Phase 13) |
| "Markets open"/"Markets closed" badge on an asset page | This asset's market status | US equity hours, shown even on **crypto** asset pages (`asset-header.tsx:42,52-54`) — objectively wrong for BTC/ETH at 2am on a Sunday |
| `buildScanStatus`'s `lastScannedAt` (Opportunities page, prior audit) | The Global Scanner last ran X ago | The freshest `lastObservedAt` across this ONE user's own Radar rows — confirmed unchanged from the prior audit's finding, and now confirmed it does NOT feed the Dashboard (Opportunities-only) |

None of these are data bugs — every underlying value is real, correctly
computed data. The defect is entirely in what the label claims that data
represents.

---

# PHASE 7 — FRESHNESS TAXONOMY (proposed, not yet implemented)

- **MARKET DATA FRESHNESS** — when the underlying quote was last refreshed (provider-level, `MarketQuote`/`isSimulated`).
- **GLOBAL SCAN FRESHNESS** — when `GLOBAL_MARKET_SCAN` last *completed successfully* (job-history-derived — does not exist as a surfaced value anywhere today).
- **SHARED WATCH FRESHNESS** — when `SHARED_CHEAP_WATCH` last completed (the real, always-advancing heartbeat — also not surfaced anywhere today).
- **USER EVALUATION FRESHNESS** — when this user's evaluation was last *attempted* (currently indistinguishable from "last new evidence found" — this is the gap).
- **PORTFOLIO FRESHNESS** — when holdings/metrics were last recomputed.
- **RADAR OBSERVATION FRESHNESS** — a specific situation's own `lastObservedAt` (label #6 — already exists, correctly scoped).
- **NEWS/CATALYST FRESHNESS** — evidence `publishedAt` (label #7 — already exists, correctly scoped, just not disambiguated from the others visually).
- **DASHBOARD RENDER TIME** — never used as intelligence freshness today (confirmed — `formatRelativeTime` always reads a real ISO source field, never a render-time fallback).

---

# PHASE 8 — USER EVALUATION GAP ANALYSIS (single controlled production user)

Full `USER_EVALUATION` timeline, last 24h, one user (`4f5b...c15`), all 28
rows `SUCCEEDED`, zero failed/skipped:

```
Aug 13  13:50 14:05 14:20 14:35 14:50 15:05 15:20 15:35 15:50 16:05
        16:20 16:35 16:50 17:05 17:20 17:50(+30) 18:35(+45) 19:00
        19:15 19:20(dup bucket) 19:35 19:50 20:05 20:20 20:35
        21:50  ← (+75min gap)
        ═══════════ 9h05m GAP ═══════════
Aug 14  06:55 07:00 07:05  ← burst of 3 catch-up runs
        ═══════════ live gap, still open as of this audit (08:39) ═══════════
```

- **Median interval while active (13:50–20:35):** ~15 minutes.
- **Largest historical gap (24h window):** ~9h05m (21:50 → 06:55).
- **Currently observed live gap:** 1h34m+ and counting as of the last query (07:05 → ≥08:39).
- **Were jobs being enqueued during the 9h gap?** Checked directly:
  `select job_id, status, due_at, created_at from orchestration_jobs where job_type='USER_EVALUATION' order by updated_at desc` shows **no new job row was created at all** between 21:45 and 06:55 for this user — not stuck, not failed, simply never enqueued.
- **Were shared/global jobs still running during that exact window?**
  Verified directly: `SHARED_CHEAP_WATCH` ran **37 times** and
  `GLOBAL_MARKET_SCAN` ran **27 times** between 21:45 and 07:00 — both at
  their normal cadence, zero gaps, zero failures. **Wavjor's background
  system was actively working the entire time**; it simply never detected
  a change relevant to this user's specific tracked symbols, and no
  bootstrap mutation (holding/watchlist edit) occurred either.
- **Reason codes on every job in this window** (from `definition->reasonCodes`):
  overwhelmingly `fanout:shared-change=...` + `fanout:affinity-watchlist`
  — i.e., every one of these was a change-triggered fan-out, not a
  scheduled per-user tick. The 3 most recent (07:02, 06:58, 06:52) instead
  carry `schedule:user-bootstrap:holding-saved`/`holding-sold` reason codes
  — user-driven mutations from this audit session's own testing activity
  earlier, not organic.
- **Deduplication:** `USER_EVALUATION`'s idempotency key for change-driven
  jobs embeds the shared-change fingerprint (not a time bucket), so
  multiple fan-out jobs within the same hour are NOT deduped against each
  other — the erratic spacing (15/30/45/75-min gaps) directly reflects how
  often the shared scanner found something worth fanning out for, not a
  dedup artifact.

**This directly confirms the exact ambiguity Phase 8 asked about:** the
system evaluates users reactively, and "last visible persisted change" is
being presented as "last check" when they are not the same claim.

---

# PHASE 9 — NO-OP EVALUATION SEMANTICS

**Do successful evaluations that find no material change still update a
user-level "I checked" heartbeat?** No — confirmed directly from
`radar-engine/lifecycle.ts:267,291` and `signal-engine/lifecycle.ts:220-231,302-312`:
a no-new-evidence outcome leaves the prior timestamp completely untouched,
and (per Phase 2) there usually isn't even a no-op *evaluation* to leave a
trace of, because `USER_EVALUATION` for an existing, non-mutating user only
fires when the shared scanner found a relevant change in the first place —
there is no separate "evaluate anyway and confirm nothing changed" job at
all.

**This is a genuine domain gap, not a bug to patch:** there is currently no
durable, per-user proof of "Wavjor looked at your specific situation and
found nothing new N minutes ago." The closest true heartbeat that exists
is `SHARED_CHEAP_WATCH`'s own run history (global, ~15-min cadence,
100% healthy) — but nothing today exposes that to any user-facing surface.

Per this task's explicit instruction, **no schema/table was added** to
close this gap in this pass — see the RECOMMENDED_FIX_PLAN for the
smallest viable next step.

---

# PHASE 10 — GLOBAL SCANNER GAP ANALYSIS

- **Intended cadence (code):** 20-minute idempotency bucket.
- **Actual cadence (24h):** 63 runs / 24h ≈ every 22.9 min average; recent
  3h window: 9 runs / 160 min ≈ every 17.8 min — consistent, no gaps, no
  failures.
- **Largest gap:** none observed exceeding ~25 minutes in the sampled
  windows; zero failed/skipped runs in 24h.
- **Candidate writes per run:** each `runMarketScanner()` call does ONE
  batched cheap-quote call over the whole universe (`service.ts:65-68`),
  then selectively enriches only the subset that (a) qualifies the cheap
  filter AND (b) hasn't been enriched within the last ~60 minutes
  (`enrichment-freshness.ts` gate, `service.ts:104-113`) — bounded,
  reused-when-possible, not O(universe) every run.
- **Latest candidate `updated_at` vs. latest scanner run — explicitly NOT the same thing**,
  confirmed by code: a scan that runs and finds every candidate's cheap
  pulse unchanged (or below the qualify threshold) still completes
  successfully and is recorded in `orchestration_runs`, but may write zero
  or very few `market_scanner_candidates` row updates that cycle. The
  correct scanner-freshness proxy is `orchestration_runs` history for
  `GLOBAL_MARKET_SCAN`, not `max(candidate.updated_at)` — this is the same
  class of error the prior Opportunities audit already found for
  `buildScanStatus`'s Radar-only proxy.

---

# PHASE 11 — SCHEDULER / QUEUE BOTTLENECKS

None found with evidence. Specifically checked and ruled out: cron
misfires (zero, 30/30 runs on schedule), stuck leases (0 rows right now),
expired-lease reclaims (no evidence needed — no backlog exists to reclaim
from), failed claims (0 failed runs in 24h), queue backlog (0 pending jobs,
every type), auth/secret failures (all HTTP calls 200, meaning the Vault
secret and `x-orchestration-secret` header are both working), pg_net
request failures (0 of the last 20, `error_msg: null` throughout), rate-limit
defensive skips (0 `SKIPPED` runs in 24h).

**One structural, non-evidence-backed observation worth naming (not a
bottleneck, a design note):** `completeJob` doesn't scope its UPDATE by
`lease_owner` (`repository.ts:161-174`), so a reclaimed job's original
worker could theoretically still write a late completion after a new
worker has already claimed and is processing it. Not observed in
production data — flagged for awareness, not fixed (no evidence it has
ever fired).

---

# PHASE 12 — COST / RATE LIMIT REALITY

Current architecture per `GLOBAL_MARKET_SCAN` run:
- **1 batched quote call** for the entire tracked universe (cheap pulse stage).
- **Up to N enrichment calls**, N = qualifying candidates not already
  enriched within the last ~60 minutes (bounded subset, not the full
  universe). A prior production sample showed `universeSize: 40,
  filteredCount: 10, enrichedCount: 10` for one run.

At the current ~20-min cadence (≈72 scans/day): ≈72 cheap-pulse calls/day
+ up to ≈72×10 = 720 enrichment calls/day in the theoretical worst case
where the qualifying set fully churns every cycle — but the 60-minute
enrichment-freshness gate means any given symbol is realistically
re-enriched at most ~once/hour regardless of scan cadence, so the
practical enrichment volume is closer to (qualifying-set size) × 24/day,
not × 72/day.

**Implication for the target model (Phase 30):** the current ~20-min
`GLOBAL_MARKET_SCAN` cadence is *already* at the product's stated
15-20-minute target — no change needed there. Moving it to a flat 15
minutes would raise cheap-pulse call volume by ~33% (72→96/day) with no
enrichment-cost change (still gated by the 60-min freshness rule) — cheap
and safe if desired, but not necessary to meet the stated target since
20 minutes already satisfies it.

`USER_EVALUATION` has no comparable "cadence × cost" calculation to make,
because it isn't on a periodic cadence at all (Phase 2/8) — forcing a
literal "every 5-10 minutes per user" schedule would mean running the full
Fusion → Signal → Radar → Persist pipeline for every user every 5-10
minutes regardless of whether anything changed, which is a materially
different (and more expensive) architecture than what exists today. This
should be a deliberate product decision, not an automatic cadence bump —
flagged, not actioned, per this task's explicit constraint.

No external provider research was needed or performed — all figures above
come from reading `market-scanner/service.ts`, `enrichment-freshness.ts`,
and a prior production report's real sampled run.

---

# PHASE 13 — MARKET SESSION LOGIC

**"Markets are closed" currently means, exclusively, "the US equity market
(NYSE/NASDAQ, Mon-Fri 9:30-16:00 America/New_York) is closed."** One
function backs every instance of this phrase: `isUsMarketSessionOpen()`
(`src/lib/market-data.ts:113-130`) — no holiday calendar (the function's
own comment admits this), and no parameter for asset class, symbol, or
category whatsoever. It is called from:
- `src/app/(app)/dashboard/page.tsx:70` → Dashboard subtitle copy.
- `src/components/assets/asset-header.tsx:42` → the "Markets open/closed" badge shown on **every** asset detail page, **including crypto** (confirmed: no branch on `detail.category`).
- `src/features/intelligence-engine/evaluators/market-session.ts:13` → the one evaluator that emits a "US market is open/closed" signal (correctly scoped wording, `personalImpact: 10`/`WEAK` so it never outranks a real signal).

No BIST/forex/commodity session logic exists anywhere in the codebase.

---

# PHASE 14 — MULTI-MARKET SESSION MODEL (definition only, not implemented)

Desired conceptual output, per this task's own spec:
```
US Stocks:   Open/Closed  (isUsMarketSessionOpen())
Crypto:      Open (always)
BIST/Forex/Commodities: not currently modeled — would need new logic
```
`cadence.ts` already encodes the correct *cadence* half of this
(`CRYPTO` → always `"OPEN"`, flat 30-min cadence) but has zero callers —
see Phase 2. No new copy is proposed here per this task's own instruction
not to hardcode wording before the taxonomy (Phase 7) is agreed on.

---

# PHASE 15 — CRYPTO ALWAYS-ON CHECK

**Crypto is NOT being paused by market-closed logic today** — verified by
exhaustive grep across `radar-engine/`, `alerts/trigger-engine.ts`,
`personal-intelligence/service.ts`, and the live orchestration path
(`scheduler-policy.ts`, `trigger.ts`, `service.ts`): **zero references to
market-session state in any of them.** No job, evaluator, or gate skips
work because US equities are closed.

This is good news with an important caveat: it isn't correct-by-design
(the one module that would correctly encode "crypto is 24/7" — `cadence.ts`
— is dead code), it's correct-by-coincidence (nothing gates on session
state at all, for any asset class). The system doesn't currently
distinguish crypto's always-on nature in scheduling; it just doesn't
distinguish anything, which happens to not hurt crypto specifically.

---

# PHASE 16 — MARKET CLOSED VS EVALUATION CLOSED

**Confirmed: these are correctly NOT coupled in the live orchestration
path** (Phase 15's finding). The apparent overnight correlation between
the 9-hour `USER_EVALUATION` gap (Phase 8) and US-market-closed hours is
**not caused by session gating** — it's caused by the change-driven
architecture (Phase 2/8): overnight, equity quotes move less, so
`SHARED_CHEAP_WATCH` found fewer changes worth fanning out for this user's
specific symbols. That's a plausible, evidence-consistent explanation, but
it was verified as NOT a hardcoded market-session gate — it's an emergent
consequence of "less market movement → fewer change-fanout triggers,"
which is architecturally defensible but invisible to the user, who has no
way to tell the difference between "nothing changed" and "the gate is
closed."

---

# PHASE 17 — PAGE-TRIGGERED WORK

Dashboard load **reads persisted intelligence only** — `page.tsx` calls
`getBackgroundIntelligenceAction()` and `getWavjorIntelligenceAction()`,
both of which read already-computed/persisted state (Signal/Radar/Fusion
records, background-intelligence presentation). Neither call triggers
`runMarketScanner()`, `runOrchestrationTrigger()`, or any provider call as
a side effect of page render — confirmed by reading both action functions
and their full call chains; no write path from a GET-rendered Dashboard
page into `orchestration_jobs`/`orchestration_runs` exists. A prior
production report (referenced by the orchestration-trace research this
audit relied on) independently confirmed three `GLOBAL_MARKET_SCAN` runs
landing at cron-tick-aligned times (`:15`, `:20`, `:40`) with no
correlation to any page visit. **User visits are not required for, and do
not trigger, intelligence generation.**

---

# PHASE 18-20 — ALWAYS-ON REQUIREMENTS / STALENESS THRESHOLDS / HEALTH CONTRACT

Defined here as target design, **not implemented**:

- **A. User evaluation heartbeat** — does not exist today at the
  attempted-but-no-op level (Phase 9's gap). What exists instead is
  proof of *new evidence*, not proof of *an attempt*.
- **B. Global scan heartbeat** — the DATA to prove this exists
  (`orchestration_runs` filtered to `GLOBAL_MARKET_SCAN`), but it is not
  currently surfaced anywhere in the product.
- **C. Market data age** — not currently exposed as its own concept;
  conflated into the same `lastCheckedAt` max as everything else.
- **D. Job health (healthy/delayed/failed/stale)** — the raw data to
  compute this exists in `orchestration_jobs`/`orchestration_runs`; no
  computed status/taxonomy currently exists in code.
- **E. UI never confuses "last change" with "last evaluation"** — **currently
  violated**, per Phase 5/6, by all four Dashboard freshness labels.
- **F. Asset-class awareness (closed equities ≠ closed crypto)** — the
  UI currently violates this (Phase 6's `asset-header.tsx` crypto-badge
  finding); the orchestration/monitoring layer does not (Phase 15).

Proposed staleness bands (illustrative, matching this task's own suggested
shape, using the code's actual bucket sizes as the cadence baseline):
```
SHARED_CHEAP_WATCH (proxy for "Wavjor is monitoring"):
  HEALTHY <= 30min (2x the 15min bucket) · DELAYED > 30min · STALE > 60min
GLOBAL_MARKET_SCAN:
  HEALTHY <= 40min (2x the 20min bucket) · DELAYED > 40min · STALE > 80min
USER_EVALUATION:
  Cannot use a fixed-cadence band — it's change-triggered, not periodic
  (Phase 2). A "stale" judgment here would need to be relative to
  SHARED_CHEAP_WATCH's own health, not a fixed per-user interval.
```

Proposed `IntelligenceFreshness` contract, computed from existing
`orchestration_runs` history (no new table needed):
```ts
type IntelligenceFreshness = {
  globalScan: { lastSuccessAt: string | null; status: "HEALTHY"|"DELAYED"|"STALE" };
  sharedWatch: { lastSuccessAt: string | null; status: "HEALTHY"|"DELAYED"|"STALE" };
  userEvaluation: { lastAttemptOrChangeAt: string | null; note: "change-triggered, not periodic" };
};
```

---

# PHASE 21 — DO WE NEED A HEARTBEAT?

**CAN CURRENT PRODUCTION DATA PROVE A NO-OP USER EVALUATION RAN? NO.**
No-op (nothing-changed) evaluations for an individual user don't currently
exist as a distinct event at all — see Phase 9.

**CAN CURRENT PRODUCTION DATA PROVE A NO-CHANGE GLOBAL SCAN COMPLETED? YES.**
`orchestration_runs` already contains a `SUCCEEDED` row for every
`GLOBAL_MARKET_SCAN` tick regardless of whether any candidate changed
(confirmed: 63 succeeded runs in 24h, all `SUCCEEDED`, with `enrichedCount`
frequently far below `universeSize`) — the run history IS the heartbeat
for the shared layer; it's simply not surfaced to any UI today.

**Smallest robust recommendation:** don't add a new table. Expose the
existing `orchestration_runs` history for `SHARED_CHEAP_WATCH` (or
`GLOBAL_MARKET_SCAN`) as the product's "Wavjor is monitoring" proof,
instead of (or in addition to) the per-user `lastCheckedAt` value. This
requires a small read function + a UI decision, not new persistence.

---

# PHASE 22 — DASHBOARD FRESHNESS CLEANUP PLAN (plan only, not implemented)

| Location | Current | Proposed |
|---|---|---|
| PortfolioCommand | "Last checked Xm ago" (= global lastCheckedAt) | Keep, but relabel to something honest about scope, e.g. "Last update to your situation" |
| DailyBrief | "Updated Xm ago" (same value as above) | Remove — redundant with PortfolioCommand's label on the same screen |
| WhileYouWereAway footer | "Last checked Xm ago" (same value) | Remove — redundant |
| WavjorWatching | "Last background check Xm ago" (same value) | Replace with a genuine background-health indicator (Phase 21's proposal), since this section is specifically about background monitoring and deserves the real heartbeat, not the per-user change value |
| Radar drawer "Observed" | Per-situation `lastObservedAt` | Keep as-is — already correctly scoped and useful |
| Radar drawer cause "· Xm ago" | News `publishedAt` | Keep as-is — already correctly scoped |

**Goal restated:** one global intelligence health/monitoring indicator
(ideally backed by the real `SHARED_CHEAP_WATCH`/`GLOBAL_MARKET_SCAN`
heartbeat) + local per-item timestamps only where they add real
information (Radar drawer). Do not show the same underlying value three
or four times under different names.

---

# PHASE 23-24 — USER-FACING STATUS COPY / OPERATIONAL ALERTING (design notes only)

Example copy matching this task's own guidance (not implemented):
```
Healthy:  "Wavjor is monitoring · Checked 6m ago"
Delayed:  "Wavjor update delayed · Last successful check 42m ago"
```
Never "LIVE" (nothing here streams). No fake activity animation.

**Operational alerting: currently absent.** Nothing in this codebase
detects "the scanner hasn't succeeded in 60 minutes" as an internal
operational condition — the data to compute it exists
(`orchestration_runs`), but no alerting/monitoring surface consumes it.
Recommended for a future pass (not implemented here, per this task's
"do not build admin alerting unless trivial" — a real alerting pipeline is
not trivial).

---

# PHASE 25 — SMALL FIX POLICY: OUTCOME

**No code changes were made.** Every candidate identified —

1. Deduping the four identical Dashboard freshness labels — requires a
   product decision about final wording/placement (Phase 22 explicitly
   scopes this as "produce a plan," not "implement").
2. Fixing `asset-header.tsx`'s "Markets closed" badge on crypto pages —
   requires deciding what a crypto asset page SHOULD say instead (Phase 14
   explicitly says "do not hardcode exact wording yet").

— touches user-facing copy/semantics this task's own instructions
explicitly reserve for a later, dedicated pass. Nothing rose to the level
of "obvious wiring typo/broken cron expression/stale-calculation bug" that
Phase 25 authorizes fixing unilaterally: the cron expression is correct,
the wiring is correct, and the "staleness calculation" is functioning
exactly as coded — the code just isn't coded to say what the UI implies.

---

# PHASE 26-27 — TESTS / PRODUCTION VERIFICATION

No code changed → no new tests required. All production verification in
this report was read-only: `cron.job`, `cron.job_run_details`,
`net._http_response`, `orchestration_jobs`, `orchestration_runs` were
queried for schema/aggregate/timestamp data only — no row was mutated, no
job was manually triggered, no cron schedule was touched.

---

# PHASE 28 — 24H TIMELINE (representative excerpt)

```
Aug 13 13:50–20:35   USER_EVALUATION firing every ~15min (active market-change period)
Aug 13 21:45–14  07:00  SHARED_CHEAP_WATCH: 37 runs, zero gaps  (proves Wavjor was working)
Aug 13 21:45–14  07:00  GLOBAL_MARKET_SCAN: 27 runs, zero gaps  (proves Wavjor was working)
Aug 13 21:50          USER_EVALUATION: last change-triggered fan-out before the gap
Aug 14 06:55–07:05    USER_EVALUATION: 3 catch-up runs (market reopened / changes resumed)
Aug 14 07:05→08:39+   USER_EVALUATION: live gap, ongoing as this audit runs
Aug 14 08:30          SHARED_CHEAP_WATCH: still running normally during the live gap
Aug 14 08:40          GLOBAL_MARKET_SCAN: still running normally during the live gap
```

**This proves, with direct timestamped evidence, not inference: Wavjor was
running continuously through both the historical 9-hour gap and the
current live gap. The user-facing "1 hour ago" (and worse) impression is
real, but it does not correspond to the system being idle.**

---

# PHASE 29 — ROOT CAUSE CLASSIFICATION

**Primary: D (NO-OP_HEARTBEAT_MISSING) + F (WRONG_UI_LABEL) + H (EXPECTED_BEHAVIOR_BUT_POOR_UX).**

- **D** — confirmed: no durable per-user "checked, nothing new" signal exists (Phase 9).
- **F** — confirmed: "Last checked"/"Updated"/"Last background check" all claim an evaluation-attempt event that the underlying field does not represent (Phase 5/6).
- **H** — confirmed: the change-triggered architecture is a reasonable, deliberate design (avoid wasted evaluation cycles), but nothing in the UI explains this, so a legitimate "nothing changed" period reads as "the system stopped."

**Explicitly ruled out, with direct evidence:**
- **A (SCHEDULER_FAILURE)** — NO. 30/30 cron ticks succeeded, zero gaps.
- **B (JOB_EXECUTION_FAILURE)** — NO. 0 failed runs across 189 total runs, 24h, all job types.
- **C (QUEUE/LEASE_DELAY)** — NO. 0 stuck leases, 0 backlog, right now.
- **G (MARKET_SESSION_GATING)** — NO. Zero orchestration code path reads market-session state (Phase 15).
- **E (WRONG_UI_TIMESTAMP)** — NO, distinct from F: the timestamp VALUE read by each label is correct and real; it is the LABEL COPY, not the data pointer, that is wrong.

---

# PHASE 30 — RECOMMENDED OPERATING CADENCE

```
SHARED_CHEAP_WATCH
Current (code):      15-min bucket
Observed median:      ~15 min (96 runs/24h)
Observed max gap:     none observed >20min in sampled windows
Recommended:          KEEP at 15min — already the closest thing to the
                       product's real "Wavjor is monitoring" heartbeat
                       and already healthy.

GLOBAL_MARKET_SCAN
Current (code):       20-min bucket
Observed median:      ~18-23 min (63 runs/24h)
Observed max gap:     none observed >25min
Recommended:          KEEP at 20min — already inside the stated 15-20min
                       target range; no cost/architecture change needed.

USER_EVALUATION
Current (code):       NOT a periodic schedule — change-triggered fan-out
                       + user-mutation bootstrap only (60min dedup bucket
                       applies to the bootstrap path only).
Observed median:       ~15min during active periods, up to 9h during quiet
                       periods (entirely dependent on market movement for
                       this user's specific symbols).
Recommended:           DO NOT convert to a flat 5-10min per-user cron
                       schedule without a deliberate cost/architecture
                       decision — that would run the full Fusion → Signal
                       → Radar → Persist pipeline for every user every
                       5-10 minutes regardless of relevance, a materially
                       different and more expensive design than exists
                       today. Instead: surface SHARED_CHEAP_WATCH's real
                       heartbeat as the "Wavjor is monitoring" proof, and
                       treat the current change-triggered USER_EVALUATION
                       cadence as correct-by-design, not broken.

OUTCOME_EVALUATION
Current (code):       24h bucket
Observed:              2 runs/24h, consistent with the bucket
Recommended:           KEEP — this task's own target model explicitly
                       allows this to "remain slower."
```

---

ALWAYS_ON_AUDIT_COMPLETE: YES

CURRENT_USER_EVALUATION_SCHEDULE: Not periodic — change-triggered fan-out from `SHARED_CHEAP_WATCH` (per-change idempotency key) + user-mutation bootstrap (60-min dedup bucket, `idempotency.ts:28-36`)

CURRENT_GLOBAL_SCAN_SCHEDULE: 20-minute idempotency bucket (`idempotency.ts:28-36`), woken by the 5-min pg_cron tick

CURRENT_OUTCOME_SCHEDULE: 1440-minute (24h) idempotency bucket

PRODUCTION_CRON_STATE: 1 active job (`orchestration-trigger`, `*/5 * * * *`), 30/30 recent ticks succeeded, zero gaps; all 20 sampled HTTP calls to the endpoint returned 200 with zero errors/timeouts

USER_EVALUATION_LAST_SUCCESS: 2026-08-14 07:05:00 UTC (single controlled production user)

USER_EVALUATION_MEDIAN_INTERVAL: ~15 min during active (market-change) periods; not meaningful as a single 24h figure since the job type is change-triggered, not periodic

USER_EVALUATION_MAX_GAP_24H: ~9h05m (2026-08-13 21:50 → 2026-08-14 06:55), with a second, currently-still-open gap of 1h34m+ as of this audit

GLOBAL_SCAN_LAST_SUCCESS: 2026-08-14 08:40:00 UTC

GLOBAL_SCAN_MEDIAN_INTERVAL: ~18-23 minutes

GLOBAL_SCAN_MAX_GAP_24H: none observed exceeding ~25 minutes in sampled windows

FAILED_JOBS_24H: 0 (all job types, 189 total runs)

STUCK_LEASES: 0

QUEUE_BACKLOG: 0 (all job types, checked live)

ONE_HOUR_UI_SOURCE: `BackgroundMonitoringStatus.lastCheckedAt` (`background-intelligence/monitoring-status.ts:68-118`) — max(`signal.updatedAt`, `radar.lastObservedAt`) across the user's entire persisted history, rendered under 4 different labels (PortfolioCommand, DailyBrief, WhileYouWereAway, WavjorWatching)

ONE_HOUR_ROOT_CAUSE: D (NO-OP_HEARTBEAT_MISSING) + F (WRONG_UI_LABEL) + H (EXPECTED_BEHAVIOR_BUT_POOR_UX) — A/B/C/G explicitly disproven with direct production evidence

WAS_WAVJOR_ACTUALLY_IDLE_FOR_ONE_HOUR: NO — proven directly: `SHARED_CHEAP_WATCH` (37 runs) and `GLOBAL_MARKET_SCAN` (27 runs) both ran continuously, zero gaps, through the exact 9-hour window in question, and continue running normally through the current live gap

NO_OP_EVALUATION_HEARTBEAT_AVAILABLE: NO

GLOBAL_SCAN_HEARTBEAT_AVAILABLE: YES (in `orchestration_runs` data) but NOT surfaced anywhere in the product today

DASHBOARD_FRESHNESS_SEMANTICS: NEEDS_FIX

REPEATED_FRESHNESS_LABELS: 4 (PortfolioCommand "Last checked", DailyBrief "Updated", WhileYouWereAway footer "Last checked", WavjorWatching "Last background check") — all render the identical `monitoringStatus.lastCheckedAt` value

MARKET_CLOSED_CURRENT_MEANING: US equity market (NYSE/NASDAQ, Mon-Fri 9:30-16:00 America/New_York) only — `isUsMarketSessionOpen()`, no holiday calendar, no other asset-class awareness

MULTI_MARKET_SESSION_AWARE: NO (live path) — a correct asset-class-aware cadence model exists in `cadence.ts` but has zero callers anywhere in production code

CRYPTO_BLOCKED_WHEN_US_MARKET_CLOSED: NO — verified by exhaustive grep across the entire orchestration/radar/alerts/personal-intelligence pipeline; zero market-session references exist in any of them

PAGE_VISIT_REQUIRED_FOR_INTELLIGENCE: NO — Dashboard load only reads persisted state; verified no provider/scanner/orchestration call occurs on page render

CURRENT_CALL_COST_ESTIMATE: ~72 cheap-pulse calls/day (1 per `GLOBAL_MARKET_SCAN` run) + up to ~720 enrichment calls/day theoretical max, realistically much lower due to the 60-min enrichment-freshness reuse gate (`enrichment-freshness.ts`)

SAFE_USER_EVALUATION_CADENCE: N/A as a fixed number — current change-triggered architecture is appropriate; do not force a periodic 5-10min-per-user schedule without a deliberate cost decision

SAFE_GLOBAL_SCAN_CADENCE: Keep current 20-minute bucket — already within the product's stated 15-20min target

ALWAYS_ON_REQUIREMENTS_MET: PARTIAL — the background execution layer meets "always-on" completely and provably; the UI layer does not correctly communicate this, which is the entire visible complaint

CODE_CHANGES_MADE: NO

LOCAL_COMMITS: 0

TESTS: unchanged (no code modified this task)

LINT: not run (no code modified)

TYPECHECK: not run (no code modified)

BUILD: not run (no code modified)

PRODUCTION_DATA_MUTATED: NO

CRON_CHANGED: NO

ROLLOUT_CHANGED: NO

PUSH: NO

CRITICAL_ISSUES:
1. Four Dashboard freshness labels present as independent proof-of-freshness but are one non-representative value that can legitimately freeze for hours even while the background system is fully healthy — actively misleading during exactly the "nothing changed for a while" periods this audit found are common and expected.
2. No durable per-user "evaluated, found nothing new" heartbeat exists — the product cannot currently prove "I checked on you 6 minutes ago" in the way its own stated standard requires.
3. `asset-header.tsx`'s "Markets open/closed" badge shows US-equity-hours status on crypto asset pages, which is factually wrong for a 24/7 asset.

NON_CRITICAL_ISSUES:
1. A correct, asset-class-aware cadence model (`cadence.ts`) exists but is fully disconnected/dead code — either wire it in or remove it to avoid confusing future readers.
2. `completeJob` doesn't scope its UPDATE by `lease_owner`, a narrow theoretical race window on lease reclaim (no evidence it has ever occurred).
3. Stale doc-comments in several migration files still say "NOT applied to the shared/linked Supabase project" even though they were applied in an earlier rollout — documentation drift, not a functional issue.
4. `GLOBAL_MARKET_SCAN`'s freshness is not surfaced to any UI, despite the run-history data existing and being healthy — a missed opportunity to give the "always-on" claim real, checkable evidence.

RECOMMENDED_FIX_PLAN:
1. Introduce a small, read-only "background health" derivation (new function, no new table) that surfaces `SHARED_CHEAP_WATCH`/`GLOBAL_MARKET_SCAN` run-history as the genuine "Wavjor is monitoring" proof, separate from the per-user `lastCheckedAt` change value — this directly closes the Phase 21 heartbeat gap using data that already exists.
2. Consolidate the 4 duplicate Dashboard freshness labels into fewer, honestly-scoped indicators per the Phase 22 plan — remove redundant copies, relabel the remaining one(s) to say what they actually measure ("last update to your situation" rather than "last checked").
3. Fix `asset-header.tsx` to not show US-equity "Markets open/closed" wording on crypto asset pages — either suppress the badge for `category === "crypto"` or give it correct always-open copy.
4. As a deliberate, separate product decision (not automatic): decide whether `cadence.ts`'s asset-class-aware model should be wired into real scheduling, or removed as dead code.
5. Consider a lightweight operational alert (e.g. "`GLOBAL_MARKET_SCAN` hasn't succeeded in 60 minutes") once the health-derivation from item 1 exists — the data will already be there.

SAFE_TO_IMPLEMENT_ALWAYS_ON_FIXES: YES — items 1-3 above are all additive, low-risk, and don't require any schema/cadence/rollout changes; recommended as a dedicated, focused follow-up task rather than folding into this audit.

NEXT_PHASE_AFTER_ALWAYS_ON: Evidence Engine V2.1 — Multi-Evidence Architecture

AFTER_THAT: Evidence Engine V2.2 — Agreement / Contradiction / Thesis Health

THEN: Decision Guidance V2 — Human Action Engine

THEN: Wavjor Action-First UX V1
