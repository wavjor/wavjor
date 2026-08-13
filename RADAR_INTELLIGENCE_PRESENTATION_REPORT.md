# Radar Intelligence Presentation V2 — Report

RADAR_PRESENTATION_COMPLETE: YES

GENERIC_DEVELOPMENT_LABELS: REMOVED — `presentation.ts`'s `radarTitle()`
("SYMBOL: positive/negative/notable development") now delegates to
`buildRadarWhatHappened()` (`radar-intelligence-presentation.ts`), which
produces a specific, evidence-derived sentence (real supporting driver
types — momentum/relative strength/sector/volume/etc. — and honest thesis
transitions) or an explicit "evidence is not strong enough to explain it
yet" fallback when genuinely insufficient. Both "Wavjor Radar" and "While
You Were Away" read this same field, so one fix corrected both surfaces.

THESIS_STATE_VISIBLE: YES — promoted to a header badge on the Radar card
(`wavjor-radar.tsx`) and shown prominently in the drawer header, using the
existing `THESIS_STATE_LABEL` vocabulary (Early Setup / Confirming /
Confirmed / Weakening / Invalidated / Resolved) — never collapsed to
"positive"/"negative".

WHAT_HAPPENED_VISIBLE: YES — card headline + drawer `SheetTitle`.

WHY_ON_RADAR_VISIBLE: YES — drawer "Why Wavjor detected this" section
(`buildWhyOnRadar()`), derived from thesis-transition direction, portfolio
weight, discovery-origin relevance, and evidence-family count.

CAUSE_VISIBLE: YES — drawer "Cause" section + card's cause line.

CAUSE_UNKNOWN_HONEST: YES — renders as "No verified cause found" (never
"No data"/"Unknown error"), with the evidence Wavjor DOES have (e.g.
"Wavjor sees momentum and relative strength improving, but has not found
trustworthy evidence linking the move to a specific catalyst") shown
alongside it. Confidence score is explicitly `null` (never a fabricated
number) whenever the classification is `CAUSE_UNKNOWN`.

PERSONAL_RELEVANCE_VISIBLE: YES — drawer "Why it matters to you" +
card's relevance line, using real `isHeld`/`isWatchlisted`/
`portfolioWeightPercent`/relevance-class fields only.

RISK_ALIGNMENT_VISIBLE: YES — `RISK_MISMATCH_LABEL` shown whenever
`NOT_ALIGNED_WITH_YOUR_RISK_PROFILE`; the opportunity/position itself is
never hidden alongside it.

DECISION_GUIDANCE_VISIBLE: YES — "Wavjor suggests" is a dedicated,
prominent section on both the card and the drawer, with a real explanation
sentence per action (e.g. REVIEW_RISK on a large held position: "Market
evidence remains constructive, but your current exposure makes additional
risk the more important issue" — explicitly framed as exposure-vs-thesis,
never a contradiction). No BUY/SELL/STRONG_BUY/STRONG_SELL instruction is
ever emitted — the underlying `DecisionGuidanceAction` enum still has no
such value, unchanged.

SETUP_QUALITY_VISIBLE: YES — score + band, own line on the card, own
stat block in the drawer.

ACTION_CONFIDENCE_VISIBLE: YES — always rendered as a SEPARATE score/band
from Setup Quality, never combined (verified in a dedicated unit test with
Setup Quality 90 vs. Action Confidence 48 on the same situation).

WATCH_NEXT_VISIBLE: YES — compact "Watching: ..." line on the card, full
section in the drawer, and now also replaces the generic "Market activity
monitoring" label in "Wavjor Is Watching" when available.

CONFIRMATION_CONDITIONS_VISIBLE: YES — drawer section, derived from real
`cause.supportingDrivers` driver types (e.g. "momentum continuation",
"sector support"); a documented, honest generic fallback ("additional
supporting evidence appears") when no driver data exists. No numeric
price/percent levels are ever invented (asserted in tests).

INVALIDATION_CONDITIONS_VISIBLE: YES — same driver-type basis, phrased as
what would break the setup (e.g. "momentum reverses", "sector support
breaks down"); generic fallback ("a material contradiction emerges in the
evidence") when no driver data exists.

INTELLIGENCE_DETAIL_SURFACE: YES — new `RadarIntelligenceDrawer`
(`radar-intelligence-drawer.tsx`), a `Sheet`-based surface mirroring the
existing `IntelligenceSignalDrawer` pattern exactly. The user stays on
the Dashboard; "Details"/"Why Wavjor thinks this" opens it instead of
navigating to `/assets/[symbol]`.

ASSET_DETAIL_SECONDARY: YES — "View asset" is now a small secondary link
next to the primary drawer-opening action on the Radar card, and "View
{SYMBOL} asset details" is the last, clearly secondary item inside the
drawer itself.

WHILE_YOU_WERE_AWAY_TRANSITIONS: Unchanged and reused, not rebuilt — the
already-proven `previousThesisState`/`thesisTransitionLabel` mechanism
(`ThesisSnapshot.previousState`, Final Production Wiring Phase) continues
to drive the "Early Setup → Confirming" wording; this task additionally
wired the SAME transition data into the new drawer's header. No fabricated
transitions — `null` `previousState` still falls back to current-state-only
wording, unchanged.

WAVJOR_IS_WATCHING_CONDITIONS: Improved — `wavjor-watching-helpers.ts`'s
`monitoringRowFromBackgroundItem()` now prefers a real `watchNext`-derived
sentence ("Watching whether momentum continuation and relative-strength
confirmation continue to confirm the setup.") over the generic
`SOURCE_ENGINE_LABEL` ("Market activity monitoring"), whenever a
presentation is available for that item; falls back to the prior generic,
honest phrasing otherwise (never fabricated).

DISCOVERY_ORIGIN_PRESENTATION: PASS (unit-tested) — `BROADER_OPPORTUNITY`
relevance renders "You don't currently own or watch {SYMBOL}. Wavjor
detected it as a broader market opportunity." and never requires a
catalyst to be meaningful (a `CAUSE_UNKNOWN` discovery card still shows a
full What Happened / Why On Radar / Watch Next set).

OWNED_POSITION_PRESENTATION: PASS (unit-tested) — `DIRECTLY_AFFECTS_YOU`
with a real weight renders "You own {SYMBOL} and it represents {N}% of
your portfolio."; a bullish thesis + `REVIEW_RISK` decision renders the
exposure-vs-thesis explanation, never implied as a contradiction.

WEAKENING_PRESENTATION: PASS (unit-tested) — a `CONFIRMED → WEAKENING`
transition renders "{SYMBOL}'s supporting {evidence} weakened, reducing
support for the current thesis." — never "Negative development."

CAUSE_UNKNOWN_PRESENTATION: PASS (unit-tested) — see CAUSE_UNKNOWN_HONEST
above; confirmed distinct from every other classification's label and
never rendered as an error/empty state.

NO_NEW_PROVIDER_CALLS: PASS — `radar-intelligence-presentation.ts` is a
pure function over an already-persisted `RadarSituationRecord`; the new
`radarPresentations` map (`service.ts`) is built once, in-memory, from the
SAME `radarRecords` the Dashboard read already fetched — zero new
repository reads, zero calls to the Global Scanner, FMP, Cause Attribution,
Research Engine, or any AI provider. The drawer/card components only ever
render props already computed server-side in `page.tsx`.

MOBILE: NOT DIRECTLY VERIFIED — see VISUAL_VERIFICATION below. The new
markup reuses this codebase's existing responsive primitives verbatim
(`Sheet`'s own `sm:max-w-md`/`w-full` breakpoints, `flex-wrap` card
headers, no new fixed widths) with no new fixed-width elements introduced,
but no live viewport check was performed this session.

ACCESSIBILITY: PARTIAL — every new interactive element is a real
`<button type="button">` or `<Link>` (never a bare `<div onClick>`), badges
carry real text (never color-only), and the drawer reuses the existing
`Sheet` primitive's own built-in focus-trap/keyboard-close/`aria-hidden`
handling verbatim (no custom modal logic written). No live screen-reader
or keyboard-navigation pass was performed this session — see
VISUAL_VERIFICATION.

TESTS: PASS — 2486 total (up from 2459 baseline; +27 new): 20 in
`radar-intelligence-presentation.test.ts` (whatHappened specificity, every
ThesisState, CAUSE_UNKNOWN honesty, catalyst headline surfacing, every
RelevanceClass explanation, risk-mismatch visibility, REVIEW_RISK exposure
framing, Setup Quality vs. Action Confidence distinctness, watch/confirm/
invalidate conditions with no invented numeric levels, thesis-transition
labels, contradictions, asset-href honesty), 2 in `presentation.test.ts`
(title no longer generic; a specific driver produces specific wording), 2
in `service.test.ts` (radarPresentations wiring, empty when nothing
radar-origin qualifies), 2 in `wavjor-radar-helpers.test.ts`
(`presentationId` wiring), 1 in `wavjor-watching-helpers.test.ts`
(watchNext-aware label).

LINT: PASS — 0 errors, 12 pre-existing warnings unrelated to this work
(`expandable-search.tsx`, two `builder.test.ts` files, `news-data.test.ts`
— all present before this session).

TYPECHECK: PASS — `tsc --noEmit` clean.

BUILD: PASS — `next build` succeeds (compiles, lints, type-checks, and
generates all 30 routes, including `/dashboard`).

VISUAL_VERIFICATION: NOT PERFORMED IN A LIVE BROWSER — and that limitation
is being stated explicitly rather than glossed over. This repo's
`.env.local` has a REAL, already-linked-and-migrated production Supabase
project configured (`NEXT_PUBLIC_SUPABASE_URL` points at the same project
this session's prior tasks rolled out to and verified against). Enabling
`NEXT_PUBLIC_DEV_PREVIEW` to render the Dashboard as a signed-in user would
route dev-preview's fake user id through `page.tsx`'s real, unmocked
Server Actions on load — `runAlertCheckForSession()` /
`runPersonalAlertCheckForSession()` (both can WRITE alert-trigger state)
and the "While You Were Away" watermark-advance write path — against that
SAME real production database. This task's explicit instruction is "Do NOT
mutate production," and this codebase's own established testing convention
(`CLAUDE.md`: "no jsdom, no React Testing Library, no `*.test.tsx` files...
keep the logic in a plain, exported, testable function and test that
directly") specifically rules out standing up an alternative render-based
test harness as a substitute. Given both constraints, I did not start the
dev server against real data. What WAS verified instead: (1) `next build`'s
own full TSX compilation + type-check of every touched component,
succeeding; (2) exhaustive unit tests asserting the EXACT rendered strings
for every scenario in Phase 18-22 (discovery-origin, owned/concentrated,
weakening, invalidated, cause-unknown) directly against the pure
presentation functions the components render verbatim with no further
transformation. This is real evidence the CONTENT is correct; it is not a
substitute for an eyeballed browser render, which remains a genuine gap.

LOCAL_COMMITS: 3, in order —
`261bb16` feat: replace generic Radar wording with an evidence-derived presentation layer
`362673c` feat: add Radar intelligence detail drawer, redesign Radar card hierarchy
`eac013d` feat: surface real watch conditions in While You Were Away and Wavjor Is Watching

PUSH: NO

SAFE_TO_PUSH: YES, from a correctness standpoint (full checkpoint green,
zero new provider/AI calls, zero production writes performed or attempted
this session, no discovery-rollout/engine/eligibility logic touched) —
but per VISUAL_VERIFICATION above, a live-browser look before pushing is
still the responsible next step, not something this session substituted
for.

FINAL_USER_EXPERIENCE_EXAMPLE: A discovery-origin NVDA card in Wavjor Radar
now reads: header "NVDA" + "Early setup" badge → "NVDA relative strength
and momentum are improving." → cause line "No verified cause found" →
"You don't currently own or watch NVDA. Wavjor detected it as a broader
market opportunity." → "Wavjor suggests: Investigate" → "Setup 78/100 ·
Confidence 61/100" → "Watching: momentum continuation · relative-strength
confirmation" → primary action "Why Wavjor thinks this" (opens the drawer,
which adds the full evidence list, confirmation/invalidation conditions,
and provenance) with "View asset" as a small secondary link — all without
leaving the Dashboard.

REMAINING_PRESENTATION_GAPS:
- No live browser/mobile/accessibility pass (see VISUAL_VERIFICATION).
- `whatHappened`/`whyOnRadar`/cause-summary templates are a fixed,
  reasonably-covered set of branches (thesis-transition, 1-2 dominant
  driver types, insufficient-evidence fallback) — an unusual combination
  of many simultaneous driver types or a sector/macro situation with no
  `primarySymbol` will read a bit more generically than a single-driver
  case; still honest and non-fabricated, just less specific.
- "Wavjor Radar" is still capped at `MAX_RADAR_ITEMS` (2) — unchanged,
  out of this task's scope (a presentation-depth task, not a
  how-many-cards-show task).

RECOMMENDED_NEXT_ACTION: Open a scratch/staging environment (or a
non-production Supabase project) to do the live-browser + mobile +
accessibility pass this session couldn't safely perform against the
linked production database, then push.
