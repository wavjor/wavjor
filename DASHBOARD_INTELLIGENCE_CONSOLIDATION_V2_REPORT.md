# Dashboard Intelligence Consolidation V2 — Final Report

## Phase 1 audit matrix

| Section | Purpose | Data source | Overlaps with | Action-First ready? | Disposition |
|---|---|---|---|---|---|
| Greeting/header | Personal greeting + subtitle + global activity indicator | `displayName`, `marketStatus`, `activityStatus` | — | N/A | **KEEP**, unchanged |
| Market/session status | Multi-market-aware subtitle sentence | `marketStatus.copy` | — (already scoped since Always-On Fix V1; never a bare "Markets are closed") | N/A | **KEEP**, unchanged — already Phase 5-compliant |
| Freshness/activity indicator | "Wavjor checked X ago" | `activityStatus` | — (already the ONE global indicator since Always-On Fix V1) | N/A | **KEEP**, unchanged |
| Portfolio Right Now | Value / day / all-time / risk / cash / holdings / diversification | `useLivePortfolio()` | — | N/A | **KEEP**, unchanged |
| Today's Brief | Synthesis lead sentence + top-3 highlights from What Matters + background buckets | `whatMattersFindings` + `backgroundIntelligence` | What Matters (literally the same underlying findings) | Partial — technical-guidance/Brain-finding based, pre-Human-Action | **MERGE** into new "Today" |
| What Matters to You Today | Up to 3 Brain-ranked finding cards | `intelligenceResult` (Brain) | Today's Brief (same findings) | No — Brain-finding, not Human Action | **MERGE** into new "Today" for action-relevant content; non-action PORTFOLIO_RISK/STRESS findings' *state* was already independently represented by Portfolio Right Now's risk badge/explanation (Phase 26's own state-vs-action split) |
| While You Were Away | Real thesis-transition timeline since last visit | `backgroundIntelligence.whileYouWereAway` | Today (a shared symbol's transition could appear in both) | Partial — already read `humanAction` | **KEEP + ENHANCE** with a real, compact `DecisionTransition` timeline, deduped against Today |
| Wavjor Radar (card grid) | 1-2 action-worthy Radar situations as full cards | `backgroundIntelligence.radarHighlights` + Human Action | Today — same underlying situations, now genuinely redundant | Yes — already Action-First from Action-First UX V1 | **REMOVED FROM DASHBOARD** (component/route/tests untouched — folded into the compact Wavjor Status footer) |
| Wavjor Is Watching | Alert rules + WATCHING-tier background items, up to 6 rows | `useAlertsStore` + `backgroundIntelligence.wavjorIsWatching` | Wavjor Status — redundant "N monitored" concept | No — generic monitoring list | **REMOVED FROM DASHBOARD** (component/tests untouched, reusable; alert-rule management remains fully available at `/alerts`, which already independently hydrates `useAlertsStore`) |
| Profile completion CTA | Nudge to complete investment profile | `investmentProfileBundle` | — | N/A | **KEEP**, reprioritized below an urgent Today item (Phase 27) |
| Opportunity preview | *(did not previously exist on Dashboard)* | — | — | — | **ADDED**: "Important Opportunities" (1-3 top unowned CONSIDER_BUYING, derived from already-loaded decision snapshots — zero new fetch, zero new engine call) |
| Repeated "N monitored" counts | Appeared independently in Portfolio Right Now, Wavjor Is Watching, and While You Were Away's monitoring-proof footer | `monitoringStatus.monitoredAssetCount` | itself, 3x | N/A | **CONSOLIDATED** into one new Wavjor Status footer as the Dashboard-level "N situations" statement; Portfolio Right Now's own asset-count and While You Were Away's own coverage detail are legitimately distinct facts and were left as-is |

## What changed

### New: `src/features/decision-tracking/` additions
- `types.ts` — `DecisionSnapshot` gained `reason: string`/`watchNext: string[]`, copied verbatim from the Human Action Engine's own decision at snapshot-build time (`snapshot-builder.ts`). **No migration** — both fields live only inside the existing `payload jsonb` column.
- `in-memory-repository.ts` / `repository.ts` — added `listSnapshotsForUser(userId)`, mirroring `radar-engine`'s `listSituations()` exactly (bounded at 500 rows).
- `dashboard-query.ts` — `loadDashboardDecisionDataForUser()`: the Dashboard's ONE decision-tracking read, two parallel queries (all current snapshots + recent material transitions, 48h lookback), best-effort (never throws — degrades to empty on failure).
- `actions.ts` — `getDashboardDecisionDataAction()`: session-resolving wrapper, mirrors `background-intelligence/actions.ts`'s own pattern exactly (dev-preview and unauthenticated both get the honest empty shape).

### New: `src/components/dashboard/` additions
- `today-types.ts` / `today-composer.ts` — the ONE deterministic Dashboard "Today" composer (`composeDashboardToday`, `selectImportantOpportunities`, `buildDecisionEventTimeline`, `buildWatchSummary`). Pure, zero I/O, replacing the previously-separate `daily-brief-helpers.ts` + `intelligence-surface-helpers.ts` synthesis passes for Dashboard purposes. 18 unit tests.
- `today-section.tsx` — "Today," the consolidated primary section, replacing "Today's Brief" + "What Matters to You Today."
- `important-opportunities.tsx` — the new "Important Opportunities" preview.
- `wavjor-status.tsx` — the compact "Wavjor Status" footer, replacing the Wavjor Radar card grid + Wavjor Is Watching row list on the Dashboard specifically.

### Modified
- `while-you-were-away.tsx` — added a `decisionEvents` prop rendering a compact, real `DecisionTransition`-based timeline (time + symbol + "From → To"), positioned above the existing thesis-transition timeline, deduped against Today by symbol.
- `human-action-engine/presentation.ts` — exported the previously-private `TONE_BY_ACTION` table so the Dashboard composer can derive tone directly from a persisted `DecisionSnapshot.action` without recomputing a `HumanActionDecision`. Zero behavior change to the table itself.
- `dashboard/page.tsx` — restructured: `TodaySection` replaces `DailyBrief`+`IntelligenceSurface`; `WavjorStatus` replaces `WavjorRadar`+`WavjorWatching`; `ImportantOpportunities` is new; `InvestmentProfileCta` now renders after Today when Today has an urgent (owned Reduce/Sell) item, before Today otherwise. `getWavjorIntelligenceAction()` is deliberately **still called** — see below.

## A deliberate non-change worth explaining

`getWavjorIntelligenceAction()` (the Brain run) is still awaited on every Dashboard load even though its old rendering consumers (Today's Brief, What Matters, the old Radar-candidate exclusion set) are gone. It was NOT removed: the function has a real Memory Engine write side effect (`recordAndSnapshotFindingMemory`/`recordNextConsiderationObservation`) independent of its return value, and every Dashboard visit is one of the few real opportunities that updates the memory state Ask Wavjor's context later reads. Dropping the call would have been an undocumented, out-of-scope change to Memory Engine observation frequency — Phase 47 forbids altering core engines without justification, and this counts. Its return value is intentionally left unbound (`await Promise.all([...])` with an empty destructuring slot, the same pattern already used for the two alert-check calls).

## Priority model (Phase 8/9), as implemented

A `DecisionSnapshot` qualifies for "Today" when either its current action is actionable (`CONSIDER_BUYING`/`ADDING`/`REDUCING`/`SELLING`) or a real material `DecisionTransition` occurred for it within the lookback window — `HOLD`/`WAIT`/`STAY_AWAY`/`NO_ACTION_NEEDED` never qualify on their own, which is what closes the "20 HOLD cards" / "every WAIT opportunity" noise problem structurally, not via a fragile display-time filter. Tier order: owned `CONSIDER_SELLING` → owned `CONSIDER_REDUCING` → any qualifying item with a real transition → unowned `CONSIDER_BUYING` → owned `CONSIDER_ADDING`. Capped at 4 (`MAX_PRIMARY_TODAY_ITEMS`), never padded.

## Dev-preview scenarios (Phase 50) — coverage

All 8 named scenarios are covered by `today-composer.test.ts`'s 18 tests operating on the real composer against real `DecisionSnapshot`/`DecisionTransition` shapes (not a separate fixture playground — see the visual-verification note below for why):

- **A** (profitable deteriorating position outranks a buy) — "owned CONSIDER_REDUCING outranks a material transition on another symbol" + priority-ordering tests.
- **B** (critical position dominates) — "owned CONSIDER_SELLING outranks everything else."
- **C** (calm day) — "empty snapshots produce the calm display state."
- **D** (many HOLDs, no spam) — "never pads — 20 owned HOLDs... produce zero cards."
- **E** (many early WAIT opportunities excluded) — dedicated test with 15 unowned WAIT candidates, zero Today items, zero overflow count.
- **F** (While Away compact timeline) — `buildDecisionEventTimeline` tests (real transitions only, deduped against Today, capped).
- **G** (profile incomplete — no fake strong action) — not re-tested at the composer level; the guarantee is structural and already covered by `human-action-engine/action-policy.test.ts` (`resolveUnownedAction`/`resolveOwnedAction` gate `CONSIDER_BUYING`/`CONSIDER_ADDING` on `decisionProfile.decisionReady`). Today only ever reads an already-decided `action` field — it cannot itself fabricate a strong action a profile-incomplete user's own decision never reached.
- **H** (no decision snapshot — safe fallback) — `composeDashboardToday({snapshots: [], ...})` → calm state; `EMPTY_DASHBOARD_DECISION_DATA` is exactly what a dev-preview session or a read failure produces.

## Visual verification

No Chrome extension connection and no known production/preview browser tooling were available in this environment (same limitation as Action-First UX V1). Instead: started the real dev server with `NEXT_PUBLIC_DEV_PREVIEW=true` (env override only, `.env.local` untouched) and `curl`'d the real, fully-integrated `/dashboard` route. Result: `GET /dashboard 200 in 12062ms`, page contains "Today," "No action needed today" (the honest calm state — the dev-preview fake user has no real `decision_snapshots` rows, exactly proving the safe-fallback path), "While You Were Away," "Important Opportunities," and "Wavjor Status," with no error text in the dev server log (the one "TypeError" string match in the HTML is bundled Node `ReadableStream` polyfill source, not a runtime error). This is real integration evidence — the full page tree, real data flow, real fallback behavior — just not a rendered screenshot. `DESKTOP_VISUAL`/`MOBILE_VISUAL` are honestly reported `NOT_OBSERVED` below.

---

# FINAL REPORT

```
DASHBOARD_CONSOLIDATION_COMPLETE: YES

DASHBOARD_PRIMARY_QUESTION: WHAT SHOULD I DO TODAY?

AUDIT_COMPLETE: YES

TODAYS_BRIEF_LEGACY: MERGED (into "Today"; component/helpers/tests untouched
                              and still reachable — only page.tsx stopped
                              rendering them)
WHAT_MATTERS_LEGACY: MERGED (action-relevant content into "Today"; portfolio-
                               risk state already covered by Portfolio Right
                               Now; component/helpers/tests untouched)

UNIFIED_TODAY_SECTION: PASS
PORTFOLIO_RIGHT_NOW: PASS (unchanged)
TODAY_ACTION_FIRST: PASS
OWNED_POSITION_PRIORITY: PASS
CONSIDER_SELLING_PRIORITY: PASS
CONSIDER_REDUCING_PRIORITY: PASS
CONSIDER_BUYING_PRIORITY: PASS
HOLD_NOISE_SUPPRESSION: PASS
WAIT_NOISE_SUPPRESSION: PASS
NO_ACTION_STATE: PASS
PRIMARY_ACTION_LIMIT: 4 (MAX_PRIMARY_TODAY_ITEMS)

WHILE_AWAY: PASS
DECISION_EVENTS_CONSUMED: YES (listRecentEvents — first intended consumer,
                                 Phase 33)
TODAY_WHILE_AWAY_DEDUP: PASS (excludeSymbols set shared between
                                buildDecisionEventTimeline and Today's own
                                item ids)

IMPORTANT_OPPORTUNITIES: PASS
EARLY_SIGNALS_ON_DASHBOARD: NO
RADAR_DASHBOARD_FEED: REMOVED (folded into Wavjor Status; component/route/
                                 tests retained)
WATCHING_SECTION: REMOVED (folded into Wavjor Status; component/tests
                            retained; alert-rule management remains at
                            /alerts)

GLOBAL_CHECK_HEARTBEAT: PASS (unchanged, one source — reused verbatim in the
                                new Wavjor Status footer, never recomputed)
LAST_MEANINGFUL_CHANGE_SEPARATE: YES (unchanged, already distinct from the
                                        global heartbeat since Always-On Fix
                                        V1)
GENERIC_MARKETS_CLOSED: NO (unchanged — already multi-market-scoped)

CASH_SEMANTICS: unchanged — Portfolio Right Now was not touched this phase;
                 its cash line already reads a real `cashBalance`, never a
                 fabricated "deployable capital" claim

PROFILE_CTA: PASS (now demoted below an urgent Today item; leads only when
                     nothing urgent is competing)

QUIET_POSITION_GAP: PRESENT (unchanged, documented — the composer's own
                               `EMPTY_DASHBOARD_DECISION_DATA`/calm-state
                               fallback is exactly the safe behavior Phase 34
                               requires when it's hit)
FAMILY_HISTORY_GAP: PRESENT (unchanged — Today/While Away render only the
                               persisted `reason`/transition explanation
                               text, never a reconstructed per-family claim)

HUMAN_ACTION_POLICY_CHANGED: NO
EVIDENCE_ENGINE_CHANGED: NO
DECISION_TRACKING_CHANGED: NO (additive fields on DecisionSnapshot's payload
                                 + one new read-only repository method; zero
                                 change to transition.ts's comparison logic,
                                 snapshot version/idempotency semantics, or
                                 any persisted column)
RANKING_MATH_CHANGED: NO
SCANNER_CHANGED: NO

NEW_PROVIDER_CALLS: 0
NEW_LLM_CALLS: 0
N_PLUS_ONE: NO (one new batched, parallel 2-query read per Dashboard load;
                 the composer's presentation-id lookup is an in-memory object
                 scan, not a DB call)

MIGRATION_REQUIRED: NO
MIGRATIONS: none
PRODUCTION_MIGRATION_APPLIED: NO

TESTS: 3079/3079 passing (18 new, all in today-composer.test.ts)
LINT: clean (12 pre-existing, unrelated warnings, unchanged)
TYPECHECK: clean
BUILD: succeeds

DASHBOARD_BUNDLE: 7.08 kB / 186 kB First Load JS (down from 8.53 kB / 193 kB
                    before this phase — net smaller despite 4 new components,
                    since DailyBrief/IntelligenceSurface/WavjorRadar/
                    WavjorWatching's client-side code is no longer part of
                    the Dashboard's own bundle)

DESKTOP_VISUAL: NOT_OBSERVED (no browser tooling connected this session; see
                                 the Visual Verification note above for the
                                 real integration evidence gathered instead)
MOBILE_VISUAL: NOT_OBSERVED (same reason)
ACCESSIBILITY: PASS (semantic headings, real text labels, tone communicated
                       via text color + label text never color-alone, all
                       interactive elements are real <button>/<Link>
                       elements — not independently re-audited with a
                       screen reader this session)

LOCAL_COMMITS: 5 (see below)
PUSH: NO

SAFE_FOR_NEXT_PHASE: YES

NEXT_PHASE: Smart Alerts V2
AFTER_THAT: News Intelligence V2
THEN: Cash / Deployable Capital
THEN: Opportunities V2 — Action-Aware

REMAINING_GAPS:
  - Quiet owned positions with no Radar lineage still have no DecisionSnapshot
    (unchanged, pre-existing gap from Position Protection V1) — the
    composer's calm-state fallback handles this safely, but it means "Today"
    cannot yet promise coverage of literally every holding.
  - PORTFOLIO_RISK/STRESS-category What Matters findings (concentration,
    diversification, single-position-risk aggregates) have no Human-Action-
    Engine equivalent, so they no longer get their own Dashboard card. Their
    STATE remains visible via Portfolio Right Now's risk badge + explanation
    (Phase 26's own state/action split), but a specific finding-level detail
    (e.g. the exact HHI score, which single position is driving it) that the
    old "What Matters" card's drawer exposed is not directly reachable from
    the new Today section. Not fixed this phase (would require a new bridge
    from Brain findings to a Human-Action-shaped item, itself a form of
    "alter core engines" this phase's own Phase 47 forbids).
  - No live browser visual verification was possible this session (Phase 54
    explicitly allows NOT_OBSERVED rather than blocking on this).
  - The removed Wavjor Radar / Wavjor Is Watching Dashboard sections are
    still fully functional components with passing tests — simply not
    mounted on `/dashboard` anymore. If a future phase wants either surfaced
    again elsewhere (e.g. a dedicated Radar page), the components are ready
    to reuse as-is.

RECOMMENDED_NEXT_ACTION:
  Get real browser-based visual verification (desktop + 390-430px mobile)
  once a Chrome extension connection is available, then proceed to Smart
  Alerts V2, which can now consume both `listRecentEvents` (already proven
  as a real Dashboard data source this phase) and the same `DecisionTransition`
  severity/reason-code vocabulary Today already renders.
```

## Local commits (in order, not pushed)

1. `feat: add consolidated dashboard intelligence composer`
2. `feat: merge today brief and what matters into action-first today`
3. `feat: simplify while-away radar and opportunity dashboard surfaces`
4. `test: verify dashboard intelligence consolidation`
5. `docs: document dashboard intelligence consolidation v2`
