# Dashboard Daily Brief V1 — Final Report

## What was built

"Today's Brief" — a new Dashboard section between Portfolio Right Now and
What Matters to You Today. It is a pure **composition/presentation layer**:
`buildDailyBrief(whatMattersFindings, backgroundIntelligence)`
(`src/components/dashboard/daily-brief-helpers.ts`) consumes the exact same
already-computed `IntelligenceFinding[]` and `BackgroundIntelligenceForDashboard`
that "What Matters," "While You Were Away," "Wavjor Radar," and "Wavjor Is
Watching" already read in `page.tsx` — no new engine, no new fetch, no new
provider/LLM call.

Selection is a fixed, documented priority tier (highest first): direct owned
invalidation → direct owned weakening → direct portfolio risk (What Matters
PORTFOLIO RISK/STRESS) → thesis confirmation → other real transitions →
strong relevant opportunity → broader opportunity → generic What Matters
item → other background item. Within a tier, candidates keep the order their
source array already ranked them in — nothing is re-scored. Capped at 3
highlights. A radar-origin highlight opens the existing
`RadarIntelligenceDrawer`; a What-Matters-origin highlight links to its own
`href` (e.g. `/portfolio`) when one exists.

---

DAILY_BRIEF_COMPLETE: YES

DASHBOARD_ORDER: Portfolio Right Now → Today's Brief → What Matters → While Away → Radar → Watching (verified in `src/app/(app)/dashboard/page.tsx`)

DETERMINISTIC: YES — every field is a pure function of its inputs; `daily-brief-helpers.test.ts`'s "#12 deterministic lead" test asserts byte-identical output across repeated calls with the same input

NEW_LLM_CALLS: 0

NEW_PROVIDER_CALLS: 0

LEAD_SUMMARY: PASS — one real, complete sentence per state, built from the top-ranked highlight's own text plus at most one counts-based clause (e.g. "BTC is 42% of your portfolio — concentration risk is elevated, while two setups strengthened.")

PORTFOLIO_CONTEXT: PASS — a PORTFOLIO RISK/STRESS What Matters finding is tier-boosted (tier 2) and its own concise `description` is reused verbatim, never recomputed or duplicated as a longer paragraph

THESIS_CHANGES: PASS — real `previousThesisState !== thesisState` transitions only, translated via the existing `THESIS_STATE_LABEL` vocabulary ("SMCI strengthened to Confirming.", "TSLA weakened.", "X's setup was invalidated.")

NEW_OPPORTUNITIES: PASS — counted from `relevanceClass === "BROADER_OPPORTUNITY"` items across `whileYouWereAway`/`radarHighlights`, deduped by id

DECISION_GUIDANCE: PARTIAL — the "Wavjor is watching" trailing line reuses `RadarIntelligencePresentation.watchNext` (same composed sentence `wavjor-watching-helpers.ts` already builds); a dedicated "Wavjor suggests {action}, because {reason}" clause (Phase 8's exact example) was intentionally not added as a *second* copy of the drawer's own Decision Guidance section — the brief already links straight into that real detail via the drawer, so the highlight text stays short (Phase 19's "don't duplicate full paragraphs" rule) and the actionable guidance is one click away rather than restated twice.

SINCE_LAST_VISIT: PASS — "N strengthened · N weakened · N invalidated · N new opportunities," omitted entirely when every count is zero

QUIET_DAY: PASS — "No major changes today. Your portfolio remains broadly stable and Wavjor is continuing to watch." (no manufactured excitement, no highlights)

NO_DATA_STATE: PASS — "Today's brief is not available yet. Wavjor is continuing to collect the latest intelligence." — distinct string from the quiet-day lead, mirroring `WhileYouWereAwayDisplayState`'s honesty discipline (never dresses up "couldn't check" as "checked and found nothing")

NEW_USER_STATE: PASS (via the normal path, not a special case) — a user with zero What Matters/While-Away history but a real broader-opportunity `radarHighlights` item reaches the standard "brief" state through that opportunity itself (e.g. "NVDA — a new broader opportunity Wavjor flagged."), rather than a separate bespoke "scanning the market" template. See "Design note" below for why the originally-planned separate discovery-lead branch was removed as dead/unreachable code.

SIGNAL_RADAR_DEDUP: PASS — reuses the Dashboard's existing `dedupeCrossEngineBySymbol()` indirectly (the brief's inputs — `whileYouWereAway`/`radarHighlights` — already passed through that dedup in `service.ts` before reaching `page.tsx`) AND additionally dedupes by item id itself when building its own candidate list (`buildDailyBrief-helpers.test.ts`'s "#7 duplicate signal/radar semantic event" test), so an item appearing in both `whileYouWereAway` and `radarHighlights` never produces two highlights or a doubled count

MAX_HIGHLIGHTS: 3 (`MAX_DAILY_BRIEF_HIGHLIGHTS`)

FRESHNESS: PASS — `generatedAt` is `BackgroundMonitoringStatus.lastCheckedAt` (the same "freshest observed timestamp across every persisted item" field the rest of the Dashboard already trusts) — never a live `Date.now()` read; `null` when there's no history to be fresh about

MOBILE: PASS — verified live at a ~400px viewport in Chrome: single column, no horizontal overflow, highlight rows wrap naturally, compact change-stats/watch-next lines stay readable

NO_RAW_ENUMS: PASS — all thesis/relevance/action vocabulary is translated through the existing `THESIS_STATE_LABEL`/`DECISION_ACTION_LABEL` maps or hand-written templates; `daily-brief-helpers.test.ts`'s "#10 no raw enums" test asserts no `SCREAMING_SNAKE_CASE` internal identifier ever appears in `lead`/highlight text

PAGE_TRIGGERED_SCANNER: NO

OPENAI_CALLS: 0

FMP_CALLS: 0

TESTS: 23 new (`daily-brief-helpers.test.ts`) — priority ranking (#1-4), max highlights (#11), change-stat classification (#5-6), cross-source dedup (#7), quiet/unavailable/starting states (#8-9), new-user routing (#20), no-raw-enums (#10), determinism (#12), freshness (#16), drawer-link wiring (#18), portfolio-level routing (#19), since-last-visit/watch-next composition. Full suite: 219 files / 2517 tests passing. Phase 28 items #13/#14/#15 (no provider/OpenAI/scanner calls) are true by construction — `daily-brief-helpers.ts` imports no provider/engine/orchestration module, verifiable by its import list alone, so no dedicated mock-based test was needed. Item #17 (mobile component structure) follows this codebase's established convention of visual verification over jsdom/RTL component tests (see CLAUDE.md's Testing conventions) — covered under VISUAL_VERIFICATION below, not a unit test.

LINT: PASS (0 errors; 12 pre-existing warnings in unrelated files, unchanged)

TYPECHECK: PASS

BUILD: PASS

VISUAL_VERIFICATION: DONE — all 5 scenarios (Busy/Quiet/Risk/Discovery/No-data) rendered via the real `buildDailyBrief()`/`DailyBrief` component at `/dev/radar-preview`, checked at desktop and ~400px mobile width in Chrome. Confirmed: within seconds of opening the section, the story is legible without reading any card below it; a highlight click opens the real `RadarIntelligenceDrawer` with full thesis/cause/evidence detail; each of the 5 states reads with genuinely different, non-generic copy.

LOCAL_COMMITS: 2 — `d176428` (feat: daily brief), `6eb862f` (test: composition + dev preview scenarios)

PUSH: NO

SAFE_TO_PUSH: YES

---

## EXAMPLE_BUSY_DAY_BRIEF

> **Today's Brief**
> BTC is 42% of your portfolio — concentration risk is elevated, while two setups strengthened.
> - BTC is 42% of your portfolio — concentration risk is elevated. →
> - BTC strengthened to Confirmed. →
> - SMCI strengthened to Confirming. →
>
> **Since your last visit**
> 2 strengthened · 3 new opportunities

## EXAMPLE_QUIET_DAY_BRIEF

> **Today's Brief**
> No major changes today. Your portfolio remains broadly stable and Wavjor is continuing to watch.

(No highlights, no since-last-visit line, no watch-next line — the calm state renders as a single sentence, nothing manufactured.)

---

## Design note — the Phase 12 "new user / discovery" lead was simplified away

The spec's Phase 12 sketches a dedicated "Wavjor is scanning the market. N
broader opportunities currently stand out." lead for a portfolio-less user.
While implementing this as a separate branch inside the quiet/no-highlights
path, I found it was structurally unreachable with real counts: any real
broader-opportunity item is *also* a valid highlight candidate in the normal
selection pass, so as soon as one exists, `highlights.length > 0` and the
brief takes the standard "brief" path (with that opportunity as its lead)
before ever reaching the quiet-state branch. The quiet-state discovery
template could therefore only ever fire with a count of zero — identical in
substance to the ordinary quiet message. I removed the dead branch rather
than ship unreachable code, and verified the "empty portfolio, real
opportunity" case is still satisfied end-to-end through the Discovery Day
dev-preview scenario (lead: "NVDA — a new broader opportunity Wavjor
flagged."). This is documented here rather than silently diverging from the
spec's illustrative wording.

## REMAINING_GAPS

- Decision Guidance's readable action ("Review risk", "Wait for
  confirmation") is only reachable one click away via the drawer, not
  restated as its own brief clause — a deliberate anti-duplication choice
  (see DECISION_GUIDANCE above), flagged in case product wants the literal
  Phase 8 phrasing surfaced inline instead.
- `wavjorIsWatching` (the "Wavjor Is Watching" bucket) is not itself a brief
  candidate source — only its watch-next text is borrowed for the trailing
  line from whichever highlight already has a presentation. This matches
  Phase 24's implicit priority (owned risk/transitions/opportunities before
  generic watching rows) but means a portfolio/category-level monitoring
  item (e.g. "Crypto allocation elevated") never becomes a brief highlight
  on its own.

## RECOMMENDED_NEXT_ACTION

Implement Opportunities page.
