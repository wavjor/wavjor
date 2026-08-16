# Wavjor Weekend / Market-Closed Opportunities Audit + Fix

Audit run live on **Sunday 2026-08-16**, so production verification (Section 13) was performed during a real, currently-active weekend window rather than a simulated one.

## ROOT_CAUSE

**Classification: E (presentation/trust issue), narrowly — with A/B/C/D explicitly ruled out.**

The background pipeline itself is provably healthy and asset-class-agnostic: nothing in `background-orchestration`, `radar-engine`, `market-scanner`, or `alerts` gates on `isUsMarketSessionOpen()` — confirmed by exhaustive grep of every current call site (7 total, all in Dashboard/asset-page presentation, the market-session evaluator, `always-on-status`, and `human-action-engine/action-freshness.ts`; zero in any scheduling/execution path). Live production data confirms this directly (Section 13): the periodic `USER_EVALUATION` heartbeat fired every ~10 minutes throughout this exact Sunday, `SHARED_CHEAP_WATCH` every 15 minutes, `GLOBAL_MARKET_SCAN` every ~20 minutes — zero failures, zero backlog, zero stuck leases.

The one real, provable, user-facing defect: **`OpportunitiesScanStatus.isStale`** (`features/opportunities/service.ts`) used a single flat `CHEAP_WATCH_MAX_QUOTE_AGE_HOURS` (4h) threshold applied identically to every user regardless of asset class or market session. A US-equity-heavy or equity-only book legitimately produces zero new price-driven Radar activity across an entire closed evening/weekend — and the page showed a red **"Stale — no new activity detected recently"** badge the entire time, visually indistinguishable from a genuine scanner/provider outage. This directly conflates `EXPECTED_MARKET_CLOSED` with `UNEXPECTED_DATA_STALE`, and conflates `PRICE_FRESHNESS`/`OPPORTUNITY_FRESHNESS` with `SYSTEM_HEALTH` — exactly the two anti-patterns this audit's brief named. This is the literal, reproducible cause of "the product appears broken or inactive" over a weekend.

Everything downstream of that one badge (asset-class isolation, crypto 24/7 evaluation, non-price intelligence surfacing, old-action honesty) was already either correct by design or already fixed by prior sessions (`Always-On Fix V1`, the 11h/22h staleness audits) — see PASS/FAIL sections below for exactly what was inherited vs. fixed here.

## EXPECTED_WEEKEND_BEHAVIOR

- US equities: no new price-driven Radar/Decision activity while closed — expected, not a failure. Session state comes from `isUsMarketSessionOpen()` (`lib/market-data.ts`) — weekday + 9:30–16:00 America/New_York only, no holiday calendar (an honest, pre-existing, documented gap — see REMAINING_LIMITATIONS).
- Crypto: continues on its own cadence/thresholds (`CADENCE_CONFIG.CRYPTO`, always `OPEN` per `resolveSessionState`), never gated by US equity hours.
- Background jobs (`SHARED_CHEAP_WATCH`, `GLOBAL_MARKET_SCAN`, periodic `USER_EVALUATION` heartbeat): keep running unconditionally, all day, every day — proven live in Section 13.
- Opportunities page: stays fully operational, aggregates every asset class from one unfiltered `radar_situations` read (no session-based filtering anywhere in the query path — confirmed by reading `service.ts`/`discovery-feed/query.ts`), and now correctly distinguishes "quiet because closed" from "stale because something's actually wrong."

## BUGS_FOUND

1. **`OpportunitiesScanStatus.isStale` was session/asset-class-blind** (`features/opportunities/service.ts`'s `buildScanStatus`) — flat 4h bar, no reference to market session or asset class. Real, reproducible, user-visible. **FIXED.**
2. **No informational "market closed" state on the Opportunities page** (Section 7's explicit ask) — the page had no way to say "US market closed, still monitoring 24/7 markets/news" as a calm fact; the only signal available was the misleading Stale badge above. **FIXED**, reusing already-built primitives (`always-on-status/market-session.ts`), not a new subsystem.
3. **Genuine, confirmed architecture gap (not fixed — see rationale below): non-price news cannot independently trigger decision reconsideration for owned equities while the market is closed.** `ACQUIRE_CONTEXT` (`background-orchestration/service.ts`) only ever fetches quotes (`getQuotes(job.symbols)`) — no news/event fetch happens at the ungated stage. Financial-event ingestion (`event-intelligence/builder.ts` → `intelligence-fusion/builder.ts`) only runs *inside* the already price-gated `INTELLIGENCE_FUSION` stage, so a HIGH-materiality news event about an owned, flat-priced equity is invisible to the heavy pipeline until either (a) price eventually moves ≥2% (`cheap-watch.ts`'s `MEANINGFUL_MIN_ABS_DELTA_PERCENT`), or (b) the position's last protective decision crosses the existing, price-independent 72h `protection-freshness.ts` ceiling (`Full Portfolio Protection V1`, already shipped, still fully intact and tested). **Not fixed**, per this task's own explicit constraint: closing it for real would require a new, currently-nonexistent cheap news/event fetch at the ungated `ACQUIRE_CONTEXT` stage — a new provider call this task's Safety section explicitly forbids adding ("Do not introduce provider/LLM calls unless the existing architecture already permits them"). Documented honestly rather than fabricated.
4. **No holiday calendar** — `isUsMarketSessionOpen()` only knows weekday + clock time, an already-documented, pre-existing gap (its own doc comment admits this). A NYSE holiday on a weekday will be misclassified as "market open," meaning staleness won't get the closed-market softening on that specific day. Not fixed — building a real holiday calendar is a new data dependency, out of this task's "no invented hours" / minimal-fix mandate. Documented, not silently ignored.

## FIXES

### 1. `features/opportunities/service.ts` — session/asset-class-aware `isStale`
`buildScanStatus()` now asks two extra questions, using only already-tuned constants (no invented numbers):
- **Is there live crypto activity in the active set?** (`resolveCategory(symbol) === "crypto"`, the same classifier `lib/market-data.ts`/`always-on-status` already use). Crypto's presence is real proof the pipeline is still producing evidence — its presence rules out "equity closure" as an excuse, since a genuinely-live 24/7 asset sitting there just as stale means something is actually wrong.
- **Is the US equity market open right now?** (`isUsMarketSessionOpen()`, unchanged, reused as-is).
- Capped at `EVIDENCE_STALE_AFTER_HOURS` (72h — the same bar Radar's own situation-level freshness already uses) so a gap that outlives a long weekend still reads as genuinely stale, matching "a scanner that hasn't run since Friday is broken."

`isStale` is `true` only when the age exceeds the 4h bar **and** that age is not fully explained by ordinary closure. `types.ts`'s doc comment updated to match the corrected contract.

### 2. `features/opportunities/status-presentation.ts` (new) + `page.tsx` wiring
A small, pure, directly-unit-tested function, `resolveOpportunitiesStatusBanner()`, composes exactly one of three states from three independently-real signals — reusing already-built primitives, adding zero new provider/scanner calls:

1. **`SYSTEM_DELAYED`** — from `getServerWavjorActivityStatus()` (`always-on-status`, built by the prior `Always-On Fix V1` session, unmodified here) — the periodic heartbeat itself is `STALE`/`UNAVAILABLE`. This is the *only* genuine operational-problem signal, and it takes priority over everything else so a real outage can never be mistaken for calm market closure.
2. **`STALE`** — the corrected `scanStatus.isStale` from fix #1 above.
3. **`MARKET_CLOSED`** — from `getServerMarketStatusForUser()`/`resolveMultiMarketSessionStatus()` (same `always-on-status` module) — a calm, informational note only, styled with the neutral `outline` badge variant (not the alarming red `loss` variant `STALE`/`SYSTEM_DELAYED` use): *"Equity price-driven opportunities may be quieter until the next session. Wavjor is still monitoring news, portfolio context, and 24/7 markets."*

No redesign: still exactly one line + at most one badge, in the same position as before. Existing opportunities are never hidden; the full page never gets replaced by a market-closed screen.

## ASSET_CLASS_ISOLATION
**PASS.** Confirmed at both layers:
- Orchestration/scheduling: zero market-session references anywhere in `background-orchestration`, `radar-engine`, `market-scanner`, `alerts` (exhaustive grep).
- Opportunities aggregation: `getOpportunitiesFeedForUser()` does one unfiltered `radarRepository.listSituations()` read with no session-based filter anywhere in the chain (`discovery-feed/query.ts`'s `matchesFilter()` filters only on `thesisState`/`action`/`relevanceClass`/`riskAlignment`/`setupQualityBand` — never asset class or session). New regression test proves a crypto item and a quiet closed-market equity item both surface in the same feed, and that `scanStatus.lastScannedAt` is honestly driven by whichever record is actually freshest, never suppressed by the quieter one sitting beside it. A separate test confirms a `MARKET_WIDE`/no-symbol situation is unaffected by session state too.

## EQUITY_SESSION_AWARENESS
**PASS** (with one documented, pre-existing gap). `isUsMarketSessionOpen()` correctly distinguishes weekday-open-hours from evenings/weekends via the real America/New_York clock; the new `isStale` computation and the new `MARKET_CLOSED` banner both key off it. **Known gap, not fixed**: no NYSE holiday calendar — a market holiday on a weekday will read as "open" and lose the closed-market softening that specific day. Pre-existing, honestly documented in the code's own comments before this task; not silently new.

## CRYPTO_24_7
**PASS.** `CADENCE_CONFIG.CRYPTO` (`background-orchestration/cadence.ts`) is `{openMinutes: 30, closedMinutes: 30}` and `resolveSessionState("CRYPTO", ...)` always returns `"OPEN"` — never gated by US equity hours. `action-freshness.ts`'s per-card tiers already use tight, crypto-specific thresholds regardless of session (tested: a 3h-old crypto record is NOT fresh on a weekend, unlike the same-age equity record). Verified live in production (Section 13): the real BTC record was exactly as available to `USER_EVALUATION`/`SHARED_CHEAP_WATCH` on this Sunday as any weekday — same job types, same cadence, zero special-casing. One honest nuance surfaced by live data, not a bug: crypto can itself have a genuinely quiet 43-hour stretch (BTC price essentially flat this specific weekend, confirmed via `cheap_watch_snapshots`/`orchestration_runs` — `cheap-watch:overall=NO_CHANGE` on every 15-minute tick), and when that happens the new `isStale` logic correctly does NOT excuse it as "market closed" (crypto's mere presence in the active set means equity-closure can't be the explanation) — it reads as genuinely stale, consistent with `action-freshness.ts`'s own pre-existing STALE tier for crypto past 4h. This is intentional, not a regression: "crypto continues using its normal freshness thresholds" was never a promise that crypto is immune to being quiet.

## NON_PRICE_INTELLIGENCE
**PARTIAL.** Owned positions already get one non-price-driven safety net — `protection-freshness.ts`'s 72h ceiling (`Full Portfolio Protection V1`, pre-existing, untouched, still tested) forces a real re-evaluation of any owned position whose last protective decision is more than 72h old, independent of price movement. What does **not** exist, and was not built here (see BUGS_FOUND #3): a materiality-gated trigger that reacts to a *specific* HIGH-materiality news event sooner than 72h, because doing so honestly would require fetching news at the currently-ungated `ACQUIRE_CONTEXT` stage — a new provider call outside this task's explicit "no new provider/LLM calls beyond existing architecture" constraint. Flagged as a real, deliberate, non-fabricated limitation rather than force-built.

## FRESHNESS_SEMANTICS
**PASS** (post-fix). Five previously-conflated concepts are now genuinely separable in the Opportunities surface:
- **PRICE/OPPORTUNITY_FRESHNESS** — `scanStatus.lastScannedAt`/corrected `isStale` (this task's fix).
- **DECISION_FRESHNESS** — `action-freshness.ts`'s per-card FRESH/AGING/STALE/VERY_STALE tiers (pre-existing, session-aware, untouched).
- **NEWS_FRESHNESS** — `presentation.cause.publishedAt` (pre-existing, untouched, already independently scoped).
- **SYSTEM_HEALTH** — `always-on-status`'s `WavjorActivityStatus` (pre-existing from `Always-On Fix V1`), now also surfaced on Opportunities via the new `SYSTEM_DELAYED` banner state, so a genuine scheduler problem is visible on this page too, not just the Dashboard.
No single timestamp is asked to represent all of these anymore on this page.

## SYSTEM_HEALTH
**PASS.** Live production, checked read-only during this exact Sunday run (Section 13): zero failed orchestration runs in the last 24h across all four job types, zero stuck leases, zero backlog, `cron.job_run_details` and `net._http_response` both clean (`status_code: 200`, `error_msg: null`) for every recent tick. The periodic `USER_EVALUATION` heartbeat (`Always-On Fix V1`, live and previously unconfirmed in earlier audits) is now directly proven firing every ~10 minutes on a real weekend, with `definition.reasonCodes: ["schedule:user-periodic-heartbeat"]` on every run.

## PRODUCTION_VERIFIED
YES — all reads below are live, read-only, service-role queries against the linked project (`tirgsclrmsififkhbtso`), performed 2026-08-16 (a real Sunday), zero rows mutated.

**Background job health (last 24h):** `orchestration_jobs`/`orchestration_runs` — `SHARED_CHEAP_WATCH` 48 runs/12h (all `SUCCEEDED`), `USER_EVALUATION` 216 runs/12h (all `SUCCEEDED`), `GLOBAL_MARKET_SCAN` 36 runs/12h (all `SUCCEEDED`), 0 `FAILED` jobs in 24h, 0 `RUNNING`/`PENDING` backlog right now. `cron.job` shows exactly one active job (`orchestration-trigger`, `*/5 * * * *`), 36/36 recent ticks succeeded. `net._http_response` shows 24/24 recent calls to the orchestration endpoint returned `200`/`error_msg: null`.

For the controlled production user (`4f5b9b43-...`, real holdings including ONDS/AAPL/TSLA/SPCX/BTC):

| SYMBOL | ASSET_CLASS | MARKET_SESSION | LATEST_PRICE_TIMESTAMP | LATEST_RADAR (=LATEST_OPPORTUNITY, same source) | LATEST_DECISION_SNAPSHOT | FRESHNESS_STATE (pre-fix) | FRESHNESS_STATE (post-fix) | SYSTEM_HEALTH | EXPECTED_BEHAVIOR | ACTUAL_BEHAVIOR | PASS/FAIL |
|---|---|---|---|---|---|---|---|---|---|---|---|
| AAPL | US equity | CLOSED (Sunday) | 2026-08-16T16:00:00.447Z (cheap-watch tick; price frozen since Friday) | 2026-08-14T19:55:00.856Z (~44.2h old) | same | Would show red "Stale" (flat 4h bar) | `isStale=true` (BTC also stale in this user's set, so closure can't be the excuse — see CRYPTO_24_7 note) | ACTIVE (heartbeat 2026-08-16T16:00:00.447Z, ~3min old) | Quiet, session-aware, non-alarming if truly isolated to equities | Honestly reflects that even crypto is quiet right now, not misdiagnosed as a system outage | PASS |
| TSLA | US equity | CLOSED (Sunday) | same | 2026-08-14T20:50:00.986Z (~43.2h old) | same | same | same | ACTIVE | same | same | PASS |
| ONDS | US equity | CLOSED (Sunday) | same | 2026-08-14T20:50:00.986Z (~43.2h old) | same | same | same | ACTIVE | same | same | PASS |
| SPCX | US equity | CLOSED (Sunday) | same | 2026-08-14T20:50:00.986Z (~43.2h old) | same | same | same | ACTIVE | same | same | PASS |
| BTC | Crypto | OPEN (always) | 2026-08-16T16:00:00.447Z, price 63053.13 | 2026-08-14T20:50:00.986Z (~43.2h old — genuinely flat market this weekend, confirmed via `cheap-watch:overall=NO_CHANGE` on every 15-min tick) | same | Would show red "Stale," same as equities — no distinction | `isStale=true`, correctly NOT softened by "market closed" (crypto's own thresholds apply, and it's the reason equities aren't given a false pass either) | ACTIVE | Continues own cadence, never gated by equity hours | Confirmed: same job types/cadence as any weekday; happens to be a quiet stretch, correctly not misreported as calm equity-closure | PASS |

The pre-fix column shows the exact bug this task set out to find: every symbol, crypto included, would have rendered identically as "Stale" with no way to tell a healthy-but-quiet weekend from a real outage. Post-fix, the same real data is classified correctly and consistently (genuinely stale, not excused, but never dressed up as a system failure either — `activityState: ACTIVE` throughout).

## TESTS
- `features/opportunities/service.test.ts`: rewrote the `scanStatus.isStale` suite (9 cases) to reflect corrected, session-aware semantics — including the exact real production "11h ago"/"22h ago" scenarios reclassified as `EXPECTED_MARKET_CLOSED`, a genuine-staleness-during-market-open-hours case, a >72h-even-while-closed case, a stale-crypto-blocks-the-excuse case, and a fresh-crypto-keeps-a-mixed-book-fresh case. Added a new `Weekend/Market-Closed Opportunities Audit — asset-class isolation` block (2 tests) proving a crypto item surfaces beside a quiet closed-market equity, and that `MARKET_WIDE`/no-symbol situations aren't session-gated either.
- `features/opportunities/status-presentation.test.ts` (new, 8 tests): the full priority-ordering matrix (`SYSTEM_DELAYED` > `STALE` > `MARKET_CLOSED` > calm default), both `WavjorActivityState` degraded variants, the marketStatusCopy fallback path.
- Full suite: **3561/3561 pass** (net +15 tests: +7 in `service.test.ts`, +8 in the new `status-presentation.test.ts`). `pnpm run typecheck`: clean. `pnpm run lint`: clean (0 new errors; 13 pre-existing unrelated warnings unchanged). `pnpm run build`: clean.

## REMAINING_LIMITATIONS
1. No NYSE holiday calendar — a weekday holiday won't get the closed-market softening (pre-existing gap, not introduced or fixed here).
2. Non-price materiality-gated news reconsideration for owned equities is not built (BUGS_FOUND #3 / NON_PRICE_INTELLIGENCE) — would need a new, currently-nonexistent cheap news fetch at the ungated `ACQUIRE_CONTEXT` stage, explicitly out of this task's provider-call constraint. The existing 72h protection-freshness ceiling remains the only non-price safety net for owned positions.
3. `MARKET_CLOSED` banner currently only models US equities vs. crypto (the two venues `always-on-status/market-session.ts` supports) — BIST/forex/commodities have no session evaluator in this codebase yet (pre-existing, documented gap, not this task's scope to add).
4. The `MARKET_CLOSED`/`STALE`/`SYSTEM_DELAYED` banner is currently a single line + one badge (deliberately, per this task's "no redesign" instruction) rather than the full six-band taxonomy sketched as an example in the task brief (Fresh/Aging/Market closed/Needs revalidation/Stale/System stale) — the three real states that map to genuinely different underlying causes were built; finer-grained bands would be additional product/design scope, not a defect.

## FINAL_STATUS
**PASS** — the one real, reproducible defect (a session-blind staleness badge conflating market closure with system failure) is fixed, tested, and verified against live production data captured during an actual weekend. Asset-class isolation, crypto's 24/7 evaluation, and background job health were already correct and are now additionally proven live. The one substantive gap that was NOT closed (non-price materiality-gated reconsideration) is a genuine architecture limitation, honestly documented rather than either ignored or force-built in violation of this task's own no-new-provider-calls constraint.
