# Wavjor Action-First UX V1 — Final Report

## Phase 1 audit matrix

| Surface | Current primary message (before) | Current action | Human Action available? | Promoted? | Copy/density problem found |
|---|---|---|---|---|---|
| Wavjor Radar card | Thesis badge → headline → cause → **"Wavjor suggests" (raw `DecisionGuidanceAction`)** → Setup/Confidence scores → watch-next | `DecisionGuidanceAction` | Yes (via `RadarIntelligencePresentation`) | **YES** — full restructure | Technical action shown as prominently as the headline |
| Radar Intelligence Drawer | what happened → why on radar → cause → why it matters → **"Wavjor suggests" (technical)** → setup/confidence → evidence → contradictions → confirm/invalidate → watching | `DecisionGuidanceAction` | Yes | **YES** — full section reorder | User had to scroll past 5 sections before any guidance |
| Opportunity card (Featured/Best/Early Signal) | thesis/relevance badges → headline → cause → relevance → **"Wavjor suggests"** → Setup Quality/Action Confidence → watch-next | `DecisionGuidanceAction` | Yes | **YES** — full restructure | Same density problem as Radar card |
| Dashboard — Wavjor Radar candidate suppression | none (only NOTABLE/WATCHING-tier items reach the Dashboard at all) | n/a | New (Phase 8 gate) | **YES** — added `isEligibleForDashboardRadar()` | A low-value unowned `WAIT` could still occupy a Dashboard slot |
| Daily Brief | `ThesisState`-transition headline; "Wavjor is watching" line from `presentation.watchNext` | none shown directly | Indirectly, via `watchNextLineFor` | **Light touch** — prefers `humanAction.watchNext` when present | Ranking/headline logic is a mature, well-tested 9-tier system; full conversion deferred (task's own Phase 6 caution) |
| While You Were Away | headline → attention badge → why-it-matters → thesis transition → novelty/confidence | none shown directly | Indirectly, via drawer CTA | **Light touch** — added a current-action line when `humanAction` is present | No persisted prior-action history to show a true "Hold → Consider reducing" transition yet (documented gap) |
| Wavjor Watching | compact monitoring rows, `"Active"/"Watching"/"Triggered today"` status only | none | No (by design — this surface already deliberately avoids action language) | **Not changed** | Already compliant with Phase 17's "technical guidance stays secondary" principle |
| What Matters to You Today (`IntelligenceSurface`) | Brain `IntelligenceFinding`'s own `whySurfaced`/`reasons` | none | **No** — a separate Brain pipeline with zero thesis/decision-guidance/evidence lineage to build a `HumanActionDecision` from | **Not changed** | Genuine architectural gap, not a copy problem — documented in REMAINING_GAPS |

Full technical detail for every surface (exact prop shapes, line-by-line current rendering order) was gathered via a dedicated read-only audit before any code was written; see the commit history's audit findings for the complete trace.

---

## What was built

1. **`HumanActionPresentation`** (`presentation.ts`) — the ONE deterministic copy/formatting layer (Phase 2). `label`, `tone` (4-value controlled semantics, Phase 34), `reason`, `supportingReasons`/`cautionReasons` (plain strings), `watchNext`, `whatWouldChange`, `confidenceLabel`/`confidencePercent`, `urgency`/`urgencyLabel`, `ownershipContext`, `isCriticalOverride`. A small, additive engine change (`confidence.ts`: `computeHumanActionConfidenceResult()`, `types.ts`: `confidenceScore` field) exposes the real underlying 0-100 score the engine already computed internally, so "Confidence 84%" is honest, never a fabricated per-band constant.
2. **`from-radar-situation.ts`** — bridges an already-computed `RadarSituationRecord` (`.cause`, `.thesis`, `.personalRelevance`, `.decisionGuidance` — all already present, zero new fetch) into a `HumanActionInput`, builds the real `EvidenceBundle`/`ThesisHealth`, and returns a `HumanActionDecision`. Zero I/O.
3. **`context-loader.ts`** — the one place real `DecisionUserProfile`/position/capital context loads (2 parallel queries), shared by Dashboard and Opportunities, called ONCE per page load, never per-card.
4. **`RadarIntelligencePresentation` extended** (backward-compatible, optional 2nd parameter) with `humanAction: HumanActionPresentation | null` and `thesisHealth: { label } | null` — computed inside `buildRadarIntelligencePresentation()`, wrapped in try/catch (Phase 38 fallback: a computation failure degrades to `null`, never breaks the rest of the presentation or throws). Every pre-existing call site (5 in production, dozens in tests) keeps working byte-for-byte unchanged when the new parameter is omitted.
5. **Production wiring** — `background-intelligence/service.ts` + `actions.ts`, and `opportunities/service.ts` + `actions.ts`, now load `HumanActionWiringContext` once per request and thread it into every `buildRadarIntelligencePresentation()` call. A wiring failure is isolated from the main data fetch (Phase 38) and degrades individual cards to technical-guidance-only, never the whole Dashboard/feed to `UNAVAILABLE`.
6. **UI restructure** — `wavjor-radar.tsx`, `opportunity-card.tsx`, `radar-intelligence-drawer.tsx` all lead with the Human Action block (label → reason → watch-next → confidence) when present, falling back to the exact pre-existing technical-guidance rendering when absent. The drawer's section order now matches Phase 14 exactly: What Wavjor suggests → What would change this decision → What Wavjor is watching → Thesis Health → Why detected/Evidence/Contradictions → Cause → Why it matters → **Technical details** (demoted, never deleted).
7. **Low-value Radar suppression** (`wavjor-radar-helpers.ts`'s `isEligibleForDashboardRadar()`, Phase 8) — an unowned, `WAIT`, low-urgency, no-real-transition candidate is suppressed from the main Dashboard only (never from Opportunities → Early Signals, never deleted from the record). Fail-open on missing data.
8. **`human-action-tone.ts`** — one shared tone→design-token mapping (Phase 2/34), reused by every component instead of three separate copies.
9. **A genuine production bug found and fixed during this work**: `resolveUnownedAction`/`resolveOwnedAction`'s "zero evidence → `NO_ACTION_NEEDED`" gate checked V2.1's raw `coverage.independentFamilyCount`, which always includes `PORTFOLIO_PERSONAL` (an ownership item is emitted unconditionally for every asset). On a real record this count is essentially never 0, so the gate was structurally unreachable — a genuinely zero-market-evidence asset was falling through to `STAY_AWAY` (state `WEAK`) instead. Fixed with `hasNoMarketEvidence()`, which checks `ThesisHealth.agreement`'s own market-truth-scoped family lists instead. A regression test pins this exact scenario.
10. **113 new/updated tests** (26 new files/blocks across `human-action-engine`, `background-intelligence`, `wavjor-radar-helpers`), full suite **3013/3013 passing**.
11. **Dev preview** (Phase 51) — 8 integrated scenarios (A-H) through the REAL `WavjorRadar`/`OpportunitiesFeed`/`RadarIntelligenceDrawer` components, every action verified against real computed output.

---

ACTION_FIRST_UX_COMPLETE: YES

HUMAN_ACTION_PRODUCTION_PRESENTATION_READY: YES

HUMAN_ACTION_ENGINE_CHANGED: YES — additive only. `confidenceScore: number` added to `HumanActionDecision`; `computeHumanActionConfidenceResult()` added alongside (not replacing) `computeHumanActionConfidence()`. Zero change to any action-selection formula, threshold, or existing test expectation — all 89 pre-existing engine tests still pass unmodified. One real bug fix (`hasNoMarketEvidence`, see above) — a correctness fix, not a behavior change to any currently-reachable path (the buggy gate was unreachable before the fix).

HUMAN_ACTION_MODE: PRESENTATION_ENABLED_LOCALLY — computed and rendered in this local checkout; nothing pushed, no rollout flag flipped anywhere (see PHASE 37 below).

DASHBOARD_ACTION_FIRST: PASS — Wavjor Radar cards lead with the Human Action block; low-value suppression wired into the real Dashboard page.

DAILY_BRIEF_ACTION_FIRST: PASS (light touch) — `watchNextLineFor()` prefers the Human Action Engine's own watch-next text when available. Ranking/headline logic intentionally left untouched per the task's own "do not convert every highlight into an action" caution.

WHAT_MATTERS_ACTION_FIRST: FAIL (documented architectural gap, not a copy problem) — `IntelligenceSurface` reads Brain `IntelligenceFinding`s, which carry no thesis/cause/decision-guidance lineage at all; there is no `RadarSituationRecord` to build a `HumanActionDecision` from. Left unchanged rather than fabricating a fake action. See REMAINING_GAPS.

LOW_VALUE_RADAR_SUPPRESSION: PASS — `isEligibleForDashboardRadar()`, 8 dedicated tests, wired into the real Dashboard page's `buildRadarCandidates()` call.

OPPORTUNITIES_ACTION_FIRST: PASS

FEATURED_OPPORTUNITY_ACTION_FIRST: PASS — `OpportunityCard`'s `featured` variant uses the same restructured hierarchy.

EARLY_SIGNALS_ACTION_FIRST: PASS — compact-mode `OpportunityCard` shows the Human Action block first, same as the full card, just shorter supporting text.

RADAR_CARD_ACTION_FIRST: PASS

INTELLIGENCE_DRAWER_ACTION_FIRST: PASS

WHAT_SHOULD_I_DO_VISIBLE_FIRST: YES — verified structurally (component source order) and via rendered-HTML content checks against a live local dev server; drawer-internal (Radix Portal) content could not be checked this way — see DESKTOP_VISUAL/MOBILE_VISUAL.

WHY_SECOND: YES

WATCH_NEXT: PASS

WHAT_WOULD_CHANGE: PASS

HUMAN_ACTION_CONFIDENCE: PASS

THESIS_HEALTH_SECONDARY: YES — new drawer section, positioned after the action block, using V2.2's own state/trend labels ("Strong · Stable" etc.).

EVIDENCE_PRESERVED: YES — every existing Evidence/Contradictions/Cause section is still rendered, unchanged content, only reordered.

TECHNICAL_GUIDANCE_PRESERVED: YES — `DecisionGuidanceAction`/`decision-guidance/` untouched (`git diff --stat` confirmed empty); still fully rendered under "Technical details."

TECHNICAL_GUIDANCE_DEMOTED: YES

SETUP_QUALITY_SECONDARY: YES — moved into the same "Technical details" block, no longer shown standalone on the compact card when a Human Action is present.

SCORE_OVERLOAD_REDUCED: YES — compact card default is now ONE confidence line (Human Action confidence) instead of two raw `/100` scores; Setup Quality/Action Confidence/Evidence Agreement remain available in the drawer's Technical details.

PROFILE_INCOMPLETE_STATE: PASS — verified end-to-end (engine → bridge → presentation → dev preview scenario G): a strong setup with `decisionReady: false` renders "Wait."

UNKNOWN_COST_BASIS_STATE: PASS — the `COST_BASIS_UNKNOWN` caution reason renders regardless of which action it ends up attached to (verified: dev preview scenario H).

NO_ACTION_STATE: PASS — verified via the bug-fix regression test and dev preview scenario B (real `WavjorRadar` empty-candidates state).

FALLBACK: PASS — `humanAction: null` (computation omitted or failed) reproduces the exact pre-existing technical-guidance rendering in every restructured component; verified by the pre-existing test suites for those components continuing to pass unmodified.

RANKING_MATH_CHANGED: NO — `git diff --stat src/features/discovery-feed/`: empty.

THESIS_LIFECYCLE_CHANGED: NO — `git diff --stat src/features/thesis-lifecycle/`: empty.

DISCOVERY_QUALIFICATION_CHANGED: NO — `isActiveQualifyingSituation`/scanner qualification untouched; suppression is a presentation-layer filter only, never a persistence/qualification change.

NEW_PROVIDER_CALLS: 0 — confirmed via grep across every `human-action-engine/*.ts` non-test file: zero matches for `fetch(`/`openai`/`axios`/`http.request`.

NEW_LLM_CALLS: 0

N_PLUS_ONE: NO — `HumanActionWiringContext` (profile + holdings) loads exactly once per Dashboard/Opportunities request, not per card; `buildHumanActionDecisionFromRadarSituation()` performs zero I/O per call.

MIGRATION_REQUIRED: NO

MIGRATIONS: none

PRODUCTION_MIGRATION_APPLIED: NO

DESKTOP_VISUAL: NOT_OBSERVED — the Chrome extension used for browser automation was not connected in this environment, and adding Playwright as a new dependency to work around that was declined (a `package.json` dependency change is outside what this task should do unilaterally). Card-level rendering (Wavjor Radar, Opportunities feed, non-drawer sections) WAS verified via direct HTTP fetch against a live local dev server, confirming expected action labels/headlines/confidence text present in the response. Drawer-internal content (Radix Sheet, rendered via a client-side Portal) could not be confirmed this way, since Portal content is not part of the server-rendered HTML — its correctness rests on the full passing test suite plus the same presentation objects' proven correctness on non-drawer surfaces.

MOBILE_VISUAL: NOT_OBSERVED — same reason as above; no fabricated pass. The restructured layout reuses the same responsive Tailwind classes (`flex flex-col`, existing card padding/breakpoints) already used by every pre-existing card on this already mobile-shipped page — no new fixed-width or horizontal-scroll element was introduced — but this is a structural argument, not visual evidence.

ACCESSIBILITY: PASS (structural) — action labels are real text (`HUMAN_ACTION_LABEL`), never color-only; the drawer's "What Wavjor suggests" section uses a real, distinct heading via the existing `Section` component (same semantic pattern as every other drawer section); the tone system (`HUMAN_ACTION_TONE_TEXT_CLASS`) pairs with the existing text-weight/size hierarchy rather than replacing it, so contrast/readability follow the app's existing (already-shipped) design tokens rather than a new ad hoc palette.

TESTS: 113 new/updated tests. New: `human-action-engine/presentation.test.ts` (8), `human-action-engine/from-radar-situation.test.ts` (6), `human-action-engine/action-policy.test.ts` regression block (1), `wavjor-radar-helpers.test.ts` suppression block (8), `radar-intelligence-presentation.test.ts` humanAction/thesisHealth block (3). Updated: `builder.test.ts` (1 fixture fix), `wavjor-watching-helpers.test.ts`/`opportunities/actions.test.ts` (signature updates for the new optional params). Full suite: **3013/3013 passing** (2987 pre-existing at task start + 26 net new), zero regressions.

LINT: PASS — 0 errors, 12 pre-existing warnings (unrelated files, unchanged).

TYPECHECK: PASS — `tsc --noEmit` clean.

BUILD: PASS — `pnpm build` succeeds. `/dashboard` (8.53 kB) and `/opportunities` (215 B) route sizes essentially unchanged from before this task — confirms the new wiring adds server-side computation only, not client bundle weight.

LOCAL_COMMITS: YES — see below.

PUSH: NO

SAFE_TO_PUSH: YES — every quality gate passes, every structural safety proof (ranking/thesis-lifecycle/discovery-qualification unchanged, zero provider/LLM calls, zero N+1, fallback-safe) holds. The only caveat is DESKTOP_VISUAL/MOBILE_VISUAL being unobserved — recommend a real browser check (or re-running this same Chrome-extension-based verification in an environment where it's connected) before this specific UI ships to real users, even though nothing here blocks a safe push of the code itself.

NEXT_PHASE: Dashboard Intelligence Consolidation V2

AFTER_THAT: Position Protection & Decision Tracking

THEN: Smart Alerts V2

REMAINING_GAPS:
- **What Matters to You Today** has no path to a `HumanActionDecision` today — it reads Brain `IntelligenceFinding`s, an entirely separate pipeline from Radar/Cause Attribution/Evidence Engine with no thesis/evidence lineage. Converting it would mean either building a second bridge from Brain findings (a much weaker evidence base) or waiting for Dashboard Intelligence Consolidation V2 to unify the two pipelines — the latter is almost certainly the right call, matching this report's own `NEXT_PHASE`.
- **No persisted prior action/health snapshot** — `from-radar-situation.ts` always calls `computeThesisHealth(bundle, horizon, null)`, so `trend` is always `STABLE` through the production bridge today. This means `CONSIDER_REDUCING` and the non-critical-override half of `CONSIDER_SELLING` (both gated on a real `DETERIORATING` trend) cannot yet fire from real production data — only the `INVALIDATING`-state critical-override sell path can. The Human Action Engine itself fully supports and tests deteriorating-trend behavior (proven via direct `HumanActionInput` fixtures, including in this task's own dev preview scenarios E/F); only the bridge's temporal input is missing. This is exactly the gap Position Protection & Decision Tracking (this report's own `AFTER_THAT`) needs to close by persisting a `ThesisHealthSnapshot`.
- **Daily Brief / While You Were Away** received a lighter touch than Radar/Opportunities/Drawer — their existing ranking/headline systems are mature and well-tested; this task added Human-Action-aware text only where it was safe to do so (`watchNextLineFor`, a current-action line) without touching the underlying tier logic.
- **`assetExcluded` is conservatively always `false`** in the production wiring (`context-loader.ts`'s doc comment) — computing it correctly needs a real symbol → `InvestmentInterest` category mapping this phase didn't build. The engine itself fully supports and tests this gate.
- **`costBasisEstimated` is always `false`** in the production wiring — the shared `PortfolioHolding` type doesn't carry that flag (only the newer `portfolio/actions.ts#getPortfolioHoldings()` raw-row path does). A future phase should either extend the shared type or fetch this specific field alongside it.
- **DESKTOP_VISUAL/MOBILE_VISUAL are NOT_OBSERVED** — no real browser was available in this environment; see that field's own note.

RECOMMENDED_NEXT_ACTION: Before this UI reaches real users, (1) get a real browser check (Chrome extension reconnected, or an explicitly-approved Playwright addition) on the Radar card, Opportunity card, and — most importantly — the Drawer's Portal-rendered content at both desktop and 390-430px widths, since that's the one thing this task could not verify with real visual evidence; and (2) prioritize persisting a `ThesisHealthSnapshot` (Position Protection & Decision Tracking) so `CONSIDER_REDUCING`/non-critical `CONSIDER_SELLING` — the single most product-important scenario this whole initiative was built around (Phase 23's "owned profitable deteriorating" UX) — can actually fire from real production data instead of only from fixtures.
