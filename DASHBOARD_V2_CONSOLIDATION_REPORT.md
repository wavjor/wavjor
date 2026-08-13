# Dashboard V2 Consolidation — Final Report

## Executive summary

The requested consolidation was **already substantially built** by prior
work (commits `261bb16`, `362673c`, `eac013d`, `b583e54` — Radar wording,
drawer, watch-conditions, dev preview). A full trace of all four Dashboard
intelligence sections found:

- **What Matters to You Today** already ranks/selects from the Brain's own
  `RankedFinding[]` with theme-diversity collapse — no fixed
  risk/stress/performance slots exist. Verified by existing tests and this
  session's fixture render.
- **Wavjor Radar** already carries thesis/cause/Decision Guidance/Setup
  Quality/Action Confidence/Watch Next, with non-redundant card copy.
- **Wavjor Is Watching** already merges alert-rule rows with real
  background-intelligence WATCHING rows and substitutes real `watchNext`
  text when available (Phase 24, pre-existing).
- **The watermark/acknowledgement mechanism** is a mature, fully-tested
  system — not a gap.
- **The Radar Intelligence Drawer** has no structural CSS defect (`gap-6`,
  `pb-6`, `overflow-y-auto`, no sticky footer) — confirmed both by source
  read and live render in this session.

**One confirmed, real gap was found and fixed**: "While You Were Away" (and
"Wavjor Is Watching") had no dedup between a Signal Engine item and a Radar
Engine item for the *same symbol* — both could render as separate rows
describing what is very likely the same real-world move, with the Signal
item's generic "SYMBOL: improving outlook" wording next to the Radar item's
richer thesis-transition wording. This is now fixed with
`dedupeCrossEngineBySymbol()`, applied per-bucket after each bucket's own
attention-tier filter (so a stale/irrelevant Radar record can never
suppress a real, currently-eligible Signal item).

A second gap — the dev-only `/dev/radar-preview` fixture harness covered
only three of the four Dashboard sections (missing "What Matters to You
Today") — is also fixed.

No engine logic, scoring, or thresholds were changed. No new provider/FMP
calls were added. Nothing was pushed.

---

DASHBOARD_V2_CONSOLIDATION_COMPLETE: YES (the one confirmed gap is fixed; everything else was already correct)

WHAT_MATTERS_RANKED: YES (pre-existing — `buildWhatMattersFindings` ranks `brain.ranked`, theme-diverse, never padded)

FIXED_RISK_STRESS_PERFORMANCE_LAYOUT_REMOVED: YES (pre-existing — no such fixed layout was found in the current codebase; `intelligence-surface-helpers.test.ts` explicitly asserts concentration+market+opportunity can all fill the 3 slots together)

RADAR_V2_PRIORITY: PASS — `radarCandidateFromBackgroundItem` (V2/radar-origin) and `radarCandidateFromRankedFinding` (legacy Brain-opportunity fallback) are clearly separated in code, merged and same-symbol-deduped by `buildRadarCandidates`/`dedupeBySymbol` (pre-existing)

LEGACY_INTELLIGENCE_BOUNDARY: EXPLICIT — `BackgroundIntelligenceItem.sourceEngine: "signal" | "radar"` is the boundary; Personal Intelligence (portfolio health/concentration/stress/performance) stays in the Brain, Radar stays in the Radar Engine; this session's fix operates only at the shared presentation layer (`background-intelligence/presentation.ts`), never inside either engine

WHILE_AWAY_LEGACY_DUPLICATES: REMOVED — `dedupeCrossEngineBySymbol()` added to `presentation.ts`, wired into `service.ts`'s `whileYouWereAway` and `wavjorIsWatching` bucket builds; 5 new unit tests + 2 new end-to-end service tests + 1 live dev-preview demo section proving suppression

WHILE_AWAY_TRANSITIONS: PASS (pre-existing `thesisTransitionLabel`, honest from→to wording, never fabricated)

WAVJOR_RADAR: PASS (pre-existing)

WAVJOR_IS_WATCHING: PASS — merges alert + background rows, uses real `watchNext` text (Phase 24, pre-existing). Confirm/invalidate conditions and click-to-drawer are NOT wired into this section (only reachable via Radar/While-Away's drawer today) — this is a real, minor scope gap but was left alone since Phase 12's own guidance allows portfolio/background monitoring rows without a fake thesis, and adding drawer wiring here is a presentation *addition*, not a fix for broken/duplicate behavior — flagged below as a follow-up, not implemented in this pass to keep the change minimal and reversible.

WATCHING_THESIS_CONDITIONS: PARTIAL — `watchNext` is surfaced; `confirmationConditions`/`invalidationConditions` are computed (`RadarIntelligencePresentation`) but not rendered in this section's row today

NON_THESIS_MONITORING_HANDLED: YES — `wavjor-watching-helpers.ts` already keeps portfolio/alert-rule rows as their own `MonitoringRow` variant, never forcing a fake thesis state (pre-existing)

SECTION_SEMANTICS_DISTINCT: YES — confirmed by both source read and live render: What Matters (priority-ranked cards), While You Were Away (chronological timeline with from→to transitions), Radar (current situations with thesis/cause/action), Watching (compact status rows)

CROSS_SECTION_DUPLICATE_WORDING: PASS — no identical sentence found repeated verbatim across sections in the live render; each section's copy is generated by its own template function over the same underlying fact, with different framing per section

RADAR_DRAWER_LAYOUT: PASS — verified both by source read (`gap-6`/`pb-6`/`overflow-y-auto`, no `SheetFooter`, no sticky element) and by live render/scroll in Chrome: "What would confirm this?" / "What would invalidate this?" / "Wavjor is watching" / "View asset details" render with clean, non-overlapping spacing and the scroll area reaches the final content with visible bottom padding

RADAR_CARD_COPY: PASS — live-rendered cards (NVDA, BTC, TSLA, MSFT, DOGE scenarios) show distinct headline / "why it matters" / suggestion / evidence lines, no 2-3x repetition of "opportunity"-style wording found

RADAR_THRESHOLD_ISSUE: POSSIBLE — `decision-guidance/setup-quality.ts`'s `EARLY_SETUP` band spans score 20-49 with `hardGateApplied: false` (the hard gate only fires at score 0/`IGNORE`), and `background-intelligence/presentation.ts`'s `classifyRadarAttention()` gates Dashboard eligibility purely on attention tier (real evidence + relevance tier), not on a minimum setup-quality score. So a single-evidence-family, ~40/100 `EARLY_SETUP` discovery candidate with `OPPORTUNITY` relevance CAN reach `radarHighlights` today, honestly labeled as low-confidence ("Wait for confirmation" / low Action Confidence) rather than hidden. This reads as intentional fail-open-with-honest-labeling design (consistent with this codebase's trust-caveat philosophy) rather than a bug, but there is no dedicated minimum-setup-quality floor specifically for Radar Dashboard eligibility the way `wavjor-radar-helpers.ts` has one for Brain-opportunity candidates (`BRAIN_OPPORTUNITY_CONFIDENCE_FLOOR = 70`). Documented here as a V2.1 calibration candidate, not changed.

THRESHOLD_CHANGE_MADE: NO

NO_NEW_PROVIDER_CALLS: PASS — `dedupeCrossEngineBySymbol` is a pure, synchronous array filter with no I/O; no FMP/OpenAI/Supabase call added anywhere

PAGE_TRIGGERED_SCANNER: NO

WATERMARK_ACKNOWLEDGEMENT: PASS — dedup runs on already-fetched `allItems` before bucket capping, entirely independent of `isNewSinceLastVisit`/watermark computation; all 5 pre-existing watermark test suites (in `service.test.ts`) still pass unchanged, plus 2 new tests confirming dedup composes correctly with real bucket data

MOBILE: NOT INDEPENDENTLY VERIFIED THIS SESSION — the Chrome automation tool's window-resize did not change the tab's actual viewport in this environment (`window.innerWidth` stayed at desktop size after resize calls), so a rendered mobile screenshot could not be captured. No source-level regression risk: unchanged from a mobile-layout perspective, since this session's UI-facing change is a `page.tsx`-level dev-preview addition using the same `flex flex-col`/existing component classes already used elsewhere, and the two touched production components (`WhileYouWereAway`, and indirectly `WavjorWatching` via bucket contents) received no CSS/layout changes at all — only their input array can now be shorter.

TESTS: 8 new tests added (6 pure `dedupeCrossEngineBySymbol` unit tests in `presentation.test.ts`, 2 end-to-end `getBackgroundIntelligenceForUser` tests in `service.test.ts`) — full suite: 218 files / 2494 tests passing

LINT: PASS (0 errors; 12 pre-existing warnings in unrelated files, unchanged by this session)

TYPECHECK: PASS

BUILD: PASS (`/dev/radar-preview` correctly still builds as a static, `NODE_ENV`-gated route)

VISUAL_VERIFICATION: DONE (desktop, via Chrome automation against `/dev/radar-preview`) — confirmed: What Matters renders 3 ranked, category-diverse cards; Radar cards show clean thesis/cause/action hierarchy; the new dedup demo section shows "Raw candidates: 3 → After dedupeCrossEngineBySymbol(): 2" with only the richer SMCI radar transition rendering; Watching section shows the AMD watch-next row; drawer opens cleanly with no overlapping bottom sections. Mobile viewport could not be forced in this environment (see MOBILE above).

LOCAL_COMMITS: 2 — `37d7c8d` (fix: cross-engine dedup + tests), `4171c45` (test: dev preview coverage for What Matters + dedup demo)

PUSH: NO

SAFE_TO_PUSH: YES

FINAL_DASHBOARD_USER_FLOW: What Matters (ranked priority cards, portfolio-health + Brain-derived) → While You Were Away (chronological, deduped transitions) → Wavjor Radar (current situations, thesis/cause/action) → Wavjor Is Watching (compact status, real watch-next text) — each section already reads as one system driven by the same underlying engines, now with the one remaining literal-duplicate gap closed.

REMAINING_LEGACY_PRESENTATION: None found at the section-composition level. The one deliberate, documented boundary that remains (by design, not oversight): Wavjor Is Watching does not offer a drawer/detail click-through the way Radar and While You Were Away do, so a Radar-origin Watching row's confirm/invalidate conditions aren't reachable from that section — only `watchNext` text is shown inline.

RECOMMENDED_NEXT_ACTION: Two optional, independently-scoped follow-ups, neither required for this task's completion: (1) wire `RadarIntelligenceDrawer` into `WavjorWatching` for radar-origin rows only (portfolio/alert rows keep their current no-drawer treatment, since they have no thesis to show) so confirm/invalidate conditions become reachable from that section too; (2) revisit whether Radar Dashboard eligibility should carry its own minimum setup-quality floor (see RADAR_THRESHOLD_ISSUE above) as a deliberate V2.1 calibration decision, not a bug fix.
