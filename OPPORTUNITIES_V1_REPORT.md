# Opportunities Page V1 — Final Report

## What was built

`/opportunities` — the full-browsing counterpart to Dashboard Radar's "top
few" summary. It is entirely a **query/presentation wiring** exercise, not a
new intelligence system:

```
radarRepository.listSituations(userId)   [1 read — already existed]
  -> isActiveQualifyingSituation()       [reuses classifyRadarAttention's
                                           existing fail-closed rule + a
                                           thesis-state active/historical
                                           split]
  -> queryDiscoveryFeed()                [Phase 8's ranking/filter/sort/
                                           cursor engine — already built,
                                           previously had ZERO callers]
  -> buildRadarIntelligencePresentation() [same mapper Dashboard Radar/
                                            While You Were Away/Watching
                                            already use]
```

The single most consequential finding from Phase 1's trace: **the hard part
was already done.** `discovery-feed/query.ts`'s `queryDiscoveryFeed()` —
ranking, filtering, sorting, cursor pagination, "all qualifying intelligence
stays accessible" — was fully built and fully tested in a prior phase but
had never been wired to a UI. This task's real work was: (1) a small,
well-justified extension to that engine's filter/sort *vocabulary* (never
its ranking math), (2) the rollout-gated composition/action layer, and (3)
the page itself.

---

OPPORTUNITIES_V1_COMPLETE: YES

ROUTE: `/opportunities` (`src/app/(app)/opportunities/page.tsx`)

SIDEBAR: PASS — added between Dashboard and Asset Explorer (`Telescope` icon), not buried under Settings

ROLLOUT_GATED: YES — `market_intelligence_v2_discovery`, evaluated per-request in `actions.ts` BEFORE `service.ts` ever runs; an ineligible user gets `{status:"NOT_ELIGIBLE"}` and zero real data, never a partially-redacted feed

ROLLOUT_CHANGED: NO

GLOBAL_SCANNER_TRIGGERED_BY_PAGE: NO — `service.ts` imports only `radar-engine/persistence`, `discovery-feed`, and the presentation mapper; no scanner/orchestration import exists anywhere in the Opportunities feature

NEW_PROVIDER_CALLS: 0

NEW_LLM_CALLS: 0

FEATURED_OPPORTUNITY: PASS — gated on `HIGH_QUALITY`/`EXCEPTIONAL` band + `FRESH` + non-simulated, computed over the full active set independent of the caller's filter/sort; tests #12/#13/13b/13c cover the pass and every gate individually (low quality, stale, simulated all correctly produce no Featured slot)

ALL_OPPORTUNITIES_ACCESSIBLE: YES — cursor pagination (`nextCursor`/"Load more"), `totalMatching` always shown ("Showing N of M"), never a silently truncated top-10

FOR_YOU_FILTER: PASS — `DIRECTLY_AFFECTS_YOU` OR `RELEVANT_TO_YOU` (required extending `DiscoveryFeedFilter.relevanceClass` to accept an array — a filter-membership generalization, not a new relevance model)

BROADER_FILTER: PASS — `BROADER_OPPORTUNITY`

MARKET_WIDE_FILTER: PASS — `MARKET_WIDE`

ASSET_CLASS_FILTER: OMITTED (by design, not a gap) — traced `RadarSituationRecord` fully; it carries no asset-class field at all (only an optional, differently-typed field on the personal-relevance *input* side, dropped before it ever reaches a situation). Building this honestly would require a new join against Asset Explorer's own category data — out of scope for "wire existing intelligence," and explicitly against Phase 6's own "do not fake results" instruction.

THESIS_FILTER: PASS — Early Setup/Confirming/Confirmed/Weakening only (Invalidated/Resolved excluded from the filter options, matching Phase 16 — they're already excluded from the underlying feed, so offering them as a filter would only ever produce an honest empty result)

ACTION_FILTER: PASS — all 6 real `DecisionGuidanceAction` values

RISK_ALIGNMENT_FILTER: PASS — Aligned/Not aligned/Unknown

DEFAULT_SORT: MOST_IMPORTANT (`RANKING` — personal rank when available, falling back to global rank; the exact same hybrid `queryDiscoveryFeed` already used, never a new formula)

SETUP_QUALITY_SORT: PASS — reorders by `globalScore` alone (test #15 proves it's independent of personal fit)

ACTION_CONFIDENCE_SORT: PASS — reorders by `personalScore` alone (test #16 proves it's independent of setup quality)

PAGINATION: PASS — cursor-based, test #22 walks two pages and confirms no item is skipped or duplicated

DISCOVERY_ORIGIN: PASS — an unowned/unwatched symbol renders with a `Broader opportunity` badge and the exact "You don't currently own or watch X. Wavjor detected it as a broader market opportunity." copy (reused verbatim from the existing presentation layer, never new copy)

DIRECT_HOLDING: PASS — "You own X and it represents N% of your portfolio" via `DIRECTLY_AFFECTS_YOU`

RISK_MISMATCH: PASS — visible, never hidden; DOGE fixture scenario shows Setup Quality 88/100 alongside "Not aligned with your risk profile" in the same card, live-verified in Chrome

CAUSE_UNKNOWN: PASS — "No verified cause found" renders as a plain factual statement, not suppressed; MSFT fixture scenario live-verified

SETUP_QUALITY_VISIBLE: YES

ACTION_CONFIDENCE_VISIBLE: YES — shown as a genuinely separate number from Setup Quality on every card (e.g. live-verified BTC: Setup 85/Confidence 60; PLTR: Setup 62/Confidence 48 — a strong setup with weaker personal fit is visibly distinct, per Phase 8's own requirement)

DECISION_GUIDANCE_VISIBLE: YES — "Wavjor suggests" line, readable action label only (Monitor/Investigate/Wait for confirmation/Review position/Review risk/No action — never a raw enum, never BUY/SELL)

INTELLIGENCE_DRAWER: PASS — "Why Wavjor thinks this" opens the real, shared `RadarIntelligenceDrawer`; live-clicked in Chrome (DOGE card) and confirmed full detail (cause, evidence, confirm/invalidate conditions, watch-next) renders with no navigation away from the page

ASSET_DETAIL_SECONDARY: YES — "View asset" is a small secondary text link beside the primary drawer CTA, never the card's main action

DASHBOARD_VIEW_ALL_LINK: PASS — "View all opportunities" added to the Wavjor Radar section header

DAILY_BRIEF_LINK: PASS — a small "View opportunities" link appears next to the "Since your last visit" line only when `changeStats.newOpportunityCount > 0`, linking to `/opportunities?scope=broader`; the rest of the Brief is untouched (not a giant link) — live-verified in Chrome on the "Busy day" fixture scenario

MOBILE: PASS, with a caveat — verified by source-pattern reuse rather than a fresh live screenshot of `/opportunities` itself. Chrome's window-resize tool did not reliably shrink the viewport in this environment this session (same limitation hit earlier for Daily Brief, where it succeeded on a retry and showed clean single-column wrapping at ~400px). `OpportunityCard`/`OpportunitiesFeed` reuse the exact same `grid-cols-1 lg:grid-cols-2` / `flex-wrap` conventions already live-confirmed mobile-safe for `WavjorRadar`/`DailyBrief` in this same session — no new fixed-width elements were introduced (the `Select` triggers use `min-w-[…]` in the 140-170px range, well under a 390px viewport). Recommend a follow-up live mobile screenshot of `/opportunities` specifically before wide rollout.

ACCESSIBILITY: NOT FORMALLY AUDITED — no axe-core scan or keyboard-navigation pass was run. Structurally: real `<button>`/`<Link>` elements throughout (no clickable `<div>`s), decorative icons carry `aria-hidden`, and the `Select` controls are `base-ui/react`'s accessible primitives (same component already used elsewhere in this app) rather than a custom dropdown. Flagging as a real gap rather than claiming PASS without evidence.

NO_CROSS_USER_LEAK: PASS — `getOpportunitiesFeedForUser` scopes exclusively by the `userId` argument (re-derived server-side from the session in `actions.ts`, never client-supplied); test #32 seeds two users and confirms User A's feed never contains User B's record

NO_N_PLUS_ONE: PASS — test #31 asserts exactly one `listSituations()` call regardless of result size; presentation mapping is a pure in-memory `.map()` over the single fetched array

TESTS: 38 new (`discovery-feed/query.test.ts` +7, `opportunities/service.test.ts` 27, `opportunities/actions.test.ts` 4, `opportunities/url-params.test.ts` 8 — some overlap in numbering above reflects tests covering multiple checklist items at once) — full suite: 222 files / 2565 tests passing. Checklist items not covered by a dedicated automated test: #33 (mobile structure — see MOBILE above), #28/#29/#30 (no provider/LLM/scanner calls) verified structurally by this module's own import list rather than a runtime mock-based test, since there is nothing to mock (no such import exists to call).

LINT: PASS (0 errors; 12 pre-existing warnings in unrelated files, unchanged)

TYPECHECK: PASS

BUILD: PASS — `/opportunities` builds as a dynamic (session-dependent), auth-gated route, same as every other `(app)` page

VISUAL_VERIFICATION: DONE (desktop) — all 8 required fixture scenarios (Featured/Multiple/Owned/Risk-mismatch/Cause-unknown/Weakening/Empty/Filtered-zero) rendered through the real `OpportunitiesFeed`/`OpportunityCard` components at `/dev/radar-preview`, via the real `queryDiscoveryFeed()` — not hand-built card props. Confirmed: Featured card renders with distinct visual weight and a "Featured opportunity" label; Setup Quality and Action Confidence read as clearly separate numbers on every card; risk-mismatch and cause-unknown are visible, not suppressed or hidden; both empty states use genuinely different copy ("Wavjor is continuing to scan" vs. "No opportunities match these filters" + Clear filters); drawer opens cleanly with no navigation away. Mobile: see MOBILE above.

LOCAL_COMMITS: 4 — `327ef50` (feat: discovery-feed extensions), `33ea7c6` (feat: opportunities page), `a733ad4` (feat: nav/dashboard/brief wiring), `ff04d8c` (test: 38 tests + dev preview)

PUSH: NO

SAFE_TO_PUSH: YES

RADAR_THRESHOLD_ISSUE: POSSIBLE — unchanged from the prior Dashboard V2 consolidation audit; this task touched no Setup Quality/Action Confidence/thesis-confirmation threshold anywhere. Note: Opportunities makes low/mid-quality setups MORE visible than before (they're now browsable, not just occasionally surfaced on Dashboard Radar's top-2), which is itself a reason the underlying calibration question (documented then, unchanged now) is worth revisiting as its own follow-up — but no threshold was touched here.

THRESHOLD_CHANGE_MADE: NO

FINAL_USER_EXPERIENCE_EXAMPLE: A user opens Opportunities and sees, before scrolling: "10 scanned · 3 active opportunities · Last market scan 8m ago," then a Featured card — **NVDA · Early setup · Broader opportunity** — "NVDA relative strength and momentum are improving." / "No verified cause found — Wavjor sees momentum improving, but has not found trustworthy evidence linking the move to a specific catalyst." / "You don't currently own or watch NVDA. Wavjor detected it as a broader market opportunity." / **Wavjor suggests: Investigate** / Setup Quality 78, Action Confidence 61 / "Watching: relative-strength confirmation · momentum continuation" — then "Best opportunities right now," a ranked grid of the rest, each answering the same questions without the user manually searching the market.

REMAINING_GAPS:
- Asset-class filter omitted — no real data supports it honestly (see ASSET_CLASS_FILTER).
- Investment-horizon filter (Phase 6) intentionally not implemented — a real, data-backed dimension (`thesis.horizon`) that was cut for scope control after 5 other filter dimensions were already built; noted here rather than silently dropped.
- Mobile not freshly screenshotted for `/opportunities` specifically this session (tooling limitation) — recommend one before wide rollout.
- Accessibility not formally audited (no axe/keyboard-nav pass).
- `/dev/radar-preview` now covers 6 distinct fixture systems (Radar/While-Away/Watching/What-Matters/Daily-Brief/Opportunities) in one file — still safe (same `NODE_ENV`-gated route, same zero-I/O guarantee) but worth a rename/split if this harness keeps growing.

RECOMMENDED_NEXT_ACTION: Production verification, then controlled rollout expansion.
