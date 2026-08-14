# Opportunities Quality/UX V1 — Final Report

## What was built

A presentation/trust pass over the already-shipped `/opportunities` page,
driven entirely by real production observations. No engine, ranking
formula, or threshold was touched — every fix is either a dedup-by-stable-
identity fix, a presentation-tier split derived from an existing field, or
a copy/label correction.

1. **Featured duplication fixed** — a Featured item is now excluded from
   the regular feed by its stable `radarSituationId`, but only when it
   would actually render as Featured (a filtered/scoped view never
   silently drops a real match because of this).
2. **Two-tier presentation** — "Best Opportunities Right Now" (Setup
   Quality `HIGH_QUALITY`/`EXCEPTIONAL`, the exact same band boundary
   Featured's own gate already used) vs. "Early Signals Wavjor Is
   Watching" (everything else that still qualifies). Every qualifying item
   remains accessible in one section or the other — nothing hidden,
   nothing deleted.
3. **Filter labels fixed at the root cause** — traced the "RANKING | any |
   any | any | any" bug to `base-ui`'s `Select.Value` rendering the raw
   selected value by default (it does not look up the matching item's own
   label). Every control now has a visible caption and an explicit
   value→label render function.
4. **Scan-freshness diagnosed and relabeled** — traced exactly what "Last
   market scan Xm ago" measured (see PRODUCTION_9_HOUR_REASON below) and
   corrected the label to match reality rather than wiring in a privileged
   read path this page shouldn't have.
5. **Count mismatch resolved** by removing the second, redundant count
   rather than trying to reconcile two numbers that can legitimately
   diverge under a filter.
6. **Card copy compressed** for the Early Signals tier only — cause/
   relevance/watch-next lines shorten, while the drawer keeps full,
   uncompressed truth one click away. Primary-tier cards are unchanged.

---

OPPORTUNITIES_QUALITY_UX_COMPLETE: YES

FEATURED_DUPLICATION: FIXED — dedup by stable `radarSituationId`, verified with a dedicated test proving a distinct situation merely sharing the Featured item's symbol is NOT excluded (identity, not symbol, per Phase 2's explicit instruction)

FILTER_LABELS: PASS — every control now shows "SORT / Most important", "THESIS / Any thesis", "ACTION / Any action", "RISK FIT / Any", "SETUP QUALITY / Any" instead of an unlabeled "RANKING | any | any | any | any" row; live-verified via full page-text extraction and screenshot in Chrome

FILTER_ACCESSIBILITY: PASS (structural) — each `SelectTrigger` has `aria-labelledby` pointing at its own visible caption `<span id>`; not run through a formal automated a11y tool this pass

SCAN_STATUS_SOURCE: `scanStatus.lastScannedAt` = the freshest `lastObservedAt` across THIS USER's own persisted Radar situations (`service.ts`'s `buildScanStatus`) — a per-user, per-record timestamp derived from the same `listSituations()` read the whole page already makes. It has never queried the Global Market Scanner's own orchestration-run history.

PRODUCTION_9_HOUR_REASON: **D — mislabeled, not a scanner bug.** The value itself (freshest personal Radar observation) was real and correctly computed; the UI claimed it represented a "market scan," which is a global orchestration concept this field never measured. Traced `background-orchestration/persistence.ts`: real `GLOBAL_MARKET_SCAN` run history exists (`OrchestrationRepository.listRuns`/`saveRun` with `completedAt`), but `getOrchestrationRepository()` is documented as using ONLY the service-role admin client ("Orchestration state is internal engine coordination, so only the service-role client is ever constructed — no request-scoped RLS client exists for these tables at all"). Wiring that into a normal user-facing page would cross a privilege boundary this codebase deliberately reserves for `features/admin/actions.ts`-style privileged operations, which is out of scope for a presentation pass. Fixed the honest way instead: relabeled to "Opportunity data updated Xm ago," which is what the field actually proves.

REAL_SCAN_FRESHNESS: NOT_VERIFIABLE_LOCALLY — would require a production DB/orchestration read, which this task's own instructions say to avoid without a safe mechanism; not attempted.

SCAN_SCHEDULING_BUG: NOT_VERIFIED — the ~9hr figure may or may not reflect a genuinely stale scanner; this pass only proves the LABEL was wrong, not whether the underlying schedule is healthy.

SCANNER_CHANGE_MADE: NO

HEADER_COUNT_SEMANTICS: `scannedCount` = distinct symbols with any persisted Radar record for this user (active or not) — "how much of the market Wavjor has looked at for you." `totalMatching` = opportunities matching the user's CURRENT scope/filter selection — the same number "Showing N of totalMatching" already uses below. The previously-shown `activeCount` (all active-qualifying situations regardless of scope/filter) is computed still but no longer rendered in the header, since showing it beside a differently-scoped `totalMatching` was the source of the apparent contradiction.

COUNT_MISMATCH: FIXED — by removing the redundant, differently-scoped number rather than trying to reconcile two legitimately-different counts side by side. The header now shows exactly one "how many opportunities" figure, always consistent with the feed below it.

BEST_OPPORTUNITIES_TIER: PASS

EARLY_SIGNALS_TIER: PASS

CORE_THRESHOLD_CHANGED: NO

RANKING_MATH_CHANGED: NO — verified by a dedicated test (`#8`) asserting items stay in `queryDiscoveryFeed`'s own order after Featured exclusion/tiering

ALL_QUALIFYING_ITEMS_ACCESSIBLE: YES — a Featured item is still reachable via the `featured` field even when excluded from `items` (test `#7`); nothing is ever dropped, only re-labeled which section it belongs to

LOW_QUALITY_REFRAMED: YES — a Setup Quality 40 Early Setup item remains on the page, in "Early Signals," with honest "Wait for confirmation" / 40/44 scores, never hidden and never inflated

CAUSE_UNKNOWN_TRUTHFUL: YES — compact cards show "No verified cause found" (the same real label), full cards additionally show the real explanatory sentence; neither ever implies a catalyst exists

BROADER_COPY_REPETITION: IMPROVED — Early Signal cards use "Outside your portfolio and watchlist." instead of the full "You don't currently own or watch X..." sentence; Primary-tier cards keep the full sentence

FEATURED_LAYOUT: PASS — Featured card now spans the full container width (previously `max-w-2xl` left visible empty space beside it); live-verified in Chrome

PAGINATION_DEDUP: PASS — test `#2` walks a 5-record set across 2-item pages and confirms the Featured item never appears in any page and every other item appears exactly once

FILTER_BEHAVIOR: PASS — filters/scope apply server-side before tiering; tiering is a pure client-side split of whatever the server already returned, so a filter can legitimately empty one tier and fill the other (documented behavior, matches Phase 22's explicit "acceptable" example)

SORT_BEHAVIOR: PASS — documented semantics: sections are always tier-first (Best, then Early Signals), and within each section items keep the exact relative order the server's chosen sort already produced (a pure `Array.filter`, which preserves order) — never a second, independent sort

MOBILE: NOT_CHECKED — the Chrome viewport-resize tool was unreliable in this environment this session (consistent with the same limitation hit earlier for Daily Brief and Opportunities V1). Not skipped silently: `OpportunityCard`/`OpportunitiesFeed`/the new `OpportunityFilters` row all reuse the same `grid-cols-1 lg:grid-cols-2` / `flex flex-wrap` mobile-first patterns already live-verified elsewhere in this app, and the filter controls use modest 140-170px `min-w` values that fit comfortably within a 390px+ viewport (wrapping to multiple rows as needed) — but this is a source-level judgment, not a fresh screenshot. Recommend a live mobile check before wide rollout.

ACCESSIBILITY: PASS (structural, not tool-audited) — every `SelectTrigger` has a real accessible name via `aria-labelledby`; section titles are real `<h2>` elements (were plain styled `<p>` before); Setup Quality/Action Confidence/thesis state are always paired with real numeric/text values, never color-only; Featured is communicated by an explicit "Featured opportunity" text label, not border color alone; no interactive element had its focus style removed

NEW_PROVIDER_CALLS: 0

NEW_LLM_CALLS: 0

PAGE_TRIGGERED_SCANNER: NO

ROLLOUT_CHANGED: NO — zero writes to `feature_flags`, zero flag-key changes anywhere in this diff

TESTS: 222 files / 2574 tests passing. 13 new tests this pass (`service.test.ts`: presentation-tier classification #5/#6, Featured exclusion from the default feed #1, exclusion surviving pagination #2, exclusion NOT applying to a filtered view, stable-identity dedup #14, accessibility-of-total #7, ranking-order preservation #8) plus 3 pre-existing tests fixed (their single-record fixtures accidentally qualified for the new Featured slot by coincidence — fixed by decoupling their fixtures from the shared default score, not by weakening the assertions).

LINT: PASS (0 errors; 12 pre-existing unrelated warnings, unchanged)

TYPECHECK: PASS

BUILD: PASS

VISUAL_DESKTOP: PASS — live-verified in Chrome: the exact production-mirroring fixture (SPCX/TSLA strong, BQ/BTTC/CRWV/DFSC near-identical weak) renders with SPCX as Featured (full-width, not repeated below), TSLA alone in "Best Opportunities Right Now," and the four weak setups compact in "Early Signals Wavjor Is Watching" — the hierarchy is legible well within the "3 seconds" bar the task set. Filter row confirmed showing real labels, not raw enums. Drawer opens correctly from a compact card with full uncompressed detail.

VISUAL_MOBILE: NOT_CHECKED (see MOBILE above)

LOCAL_COMMITS: 4 — `396f0c6` (fix: hierarchy + featured dedup), `3228bf1` (fix: filters + scan status), `89f421e` (test: quality presentation), `5d75064` (test: dev preview quality-mix fixture)

PUSH: NO

SAFE_TO_PUSH: YES

SAFE_FOR_ROLLOUT_EXPANSION_AFTER_PUSH: NEEDS_PRODUCTION_RECHECK — the fixes themselves are safe and tested, but (1) mobile hasn't been freshly verified this pass, and (2) whether "Opportunity data updated" is sufficient honest copy, or whether product wants to invest in a real (privileged-read) Global Scanner timestamp, is a product decision this pass deliberately left open rather than making unilaterally.

REMAINING_GAPS:
- Mobile not freshly screenshotted this pass (tooling limitation, documented above).
- Real Global Market Scanner freshness is not wired in — would require a deliberate decision to extend a service-role-only read into a user-facing page, which is a bigger architectural call than this presentation pass should make alone.
- Accessibility verified structurally, not with an automated audit tool (axe, etc.).
- Asset-class and investment-horizon filters remain unimplemented (unchanged from the prior V1 report — no real data backs asset-class, and investment-horizon was cut for scope control).

RECOMMENDED_NEXT_ACTION: Push this pass, do a live mobile check on the real deployed page, then decide (as a product call, not an engineering default) whether the honest "Opportunity data updated" label is sufficient long-term or whether a real Global Scanner timestamp is worth the privileged-read investment — before expanding rollout beyond the controlled user.
