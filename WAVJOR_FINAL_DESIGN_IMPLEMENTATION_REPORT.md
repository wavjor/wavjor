# Wavjor — Final Design Implementation Pass — Report

Commit: `77f743d` (pushed to `origin/main`)

## DESIGN_SYSTEM

- **Theme**: dark charcoal (`--background` ≈ `#1a1a1c`, not pure black), subtle radial-gradient vignette depth on Dashboard, no glassmorphism/gradient-heavy surfaces.
- **Primary accent**: champagne/muted gold, merged into a single `--primary` token (previously `--gold` and `--primary` were two separate near-duplicate blues/golds — now one value, documented in `globals.css`). Used only for CTAs, selected-nav state, focus rings, and premium accents (badges, dividers) — never for action semantics.
- **Action colors** (structurally separate from the primary accent): `--action-buy` (deep emerald), `--action-sell` (deep coral), `--action-wait` (deep amber), `--action-hold` (slate/blue-gray), mapped via `HUMAN_ACTION_TONE_TEXT_CLASS`. `HumanActionTone` bucket assignment was adjusted so `WAIT` → `caution` (amber) and `CONSIDER_REDUCING` → `negative` (coral), matching the spec's 4-color grouping exactly (presentation-only; see `PRODUCT_LOGIC_CHANGED`).
- **Radius**: bumped to `0.75rem` — rounded-rectangle CTAs (not pill); badges use the existing pill (`rounded-4xl`) shape, unchanged.
- **Motion**: Dashboard's old 3-blob breathing background replaced with one static vignette; existing hover treatment across cards/rows is border-glow + slight lift, not scale.

## TYPOGRAPHY

Serif fully removed: `Instrument_Serif` import, the `instrumentSerif` font variable, and `--font-serif` were deleted from `src/app/layout.tsx` and `globals.css`. Confirmed via grep, before removal, that no component anywhere referenced `font-serif` — it was already dead weight, so removal was zero-risk. All headings/numbers now render in the existing sans-serif stack. `tabular-nums` is applied to every financial number surface touched this pass (Portfolio holdings table, Watchlist table, Asset Explorer table, Opportunities rows/filters, Activity timestamps) plus the pre-existing `StatCard`/Dashboard numbers, which already had it.

## PAGES_UPDATED

1. **App shell** — collapsible sidebar (existing, retained), new `BottomNav` (mobile, 4 primary destinations + More), `MobileNav` sheet simplified to just the controlled overflow sheet, centered `max-w-6xl` content container.
2. **Dashboard** — balanced 2-column grid (Portfolio Right Now + Smart Alerts), Today section, Important Opportunities, WAVJOR STATUS now conditionally rendered only when `needsAttentionCount > 0`. "While You Were Away" module removed in favor of the new `/activity` page.
3. **Opportunities** — old 5-select advanced filter toolbar (Sort/Thesis/Action/Risk/Setup quality) replaced with a compact Action/Owned/Freshness + search quick-filter bar operating client-side over the already-fetched feed. Card grid replaced with compact `OpportunityRow`s dynamically grouped into Needs Attention / Watch / Other (Other collapsed by default). Multi-signal-per-symbol collapsing via `collapseBySymbol`. Flat list (no grouping) when a search/quick filter is active.
4. **Decision Drawer** (`RadarIntelligenceDrawer`) — restructured into the spec's 4 blocks: Decision, What Wavjor Is Watching, Your Position, Details (collapsed by default, toggle). Your Position is promoted ahead of Watching for owned positions, demoted after for unowned ones. Desktop width changed to ~38vw (min 420px, max `xl`) from the previous fixed `sm:max-w-md`; mobile remains full-screen (unchanged, already correct). Freshness now rendered via the new `FreshnessBadge` primitive with an honest stale-state sentence.
5. **Portfolio** — `PortfolioIntelligenceInsights` (risk/concentration observations) moved above the raw `HoldingsTable`, so risk surfaces before the value list. Table already was list/table-hybrid (not cards) — no structural change needed there, only `tabular-nums` additions.
6. **Asset Detail** — Overview tab reordered so `AssetAiAnalysis` leads and the price chart follows, instead of opening with a giant chart.
7. **Activity** (new route, `/activity`) — wires the previously-unused `features/activity/` read layer (`getRecentActivityAction`) into a day-grouped chronological timeline with symbol search + severity filter and cursor-based "Load more." Absorbs the Dashboard's removed "While You Were Away" content into one place.
8. **Settings** — new `/settings` category-card home (Profile / Investment Profile / Billing & Plans / Security & Notifications); the existing tab bar now only renders once inside a category, not on the home screen. Main nav's Settings link now points at `/settings` instead of `/settings/profile`.
9. **Onboarding** — reviewed against the spec (12-step wizard, "Skip for now" already present on Capital/Interests/Portfolio). Did not add skip affordances to Goal/Risk/Horizon/Loss-Protection steps — those feed `decisionReadyProfile` completeness, a real product-readiness gate, and adding skip there would be a policy change outside this pass's authority. No changes made.
10. **Admin/Research** — reviewed; already framed honestly ("over real, already-persisted evaluation data"), no edge/profitability/significance language found, restrained `SectionHeader`-based layout. No changes made.

## COMPONENTS_CREATED_OR_REFACTORED

New: `ActionBadge`, `ConfidenceLabel`, `FreshnessBadge`/`FreshnessPill`, `OpportunityRow`, `OpportunityQuickFilters`, `SmartAlertsSummaryCard`, `BottomNav`, `ActivityRow`, `ActivityTimeline` (+ `activity-timeline-helpers.ts`, `activity-copy.ts`), Settings category-card home.
Refactored: `RadarIntelligenceDrawer`, `OpportunitiesFeed` (+ `opportunities-feed-helpers.ts` grouping/filtering functions), `DashboardAmbient`, `MobileNav`, `NavList`, `PageHeader`.

## RESPONSIVE_VERIFICATION

Verified via `pnpm build` (all 40 routes compile, including the two new ones) and code review of every touched layout for responsive classes (`sm:`/`md:`/`lg:` breakpoints, `hidden md:table-cell` patterns already established in tables, Sheet's existing full-width-mobile/capped-desktop behavior). Did not perform a live browser/viewport walkthrough this pass (no dev server session was run) — this is the one item from the validation checklist not empirically exercised; the responsive classes follow the same patterns already verified working elsewhere in the codebase (Watchlist/Portfolio tables, existing Sheet-based drawers).

## ACCESSIBILITY

All new interactive controls carry `aria-label`s (quick-filter selects, search inputs, Details/Other expanders via `aria-expanded`). `OpportunityRow` and `ActivityRow` are real `<button>`/`<Link>` elements (keyboard-focusable, no div-with-onClick). No color-only signaling was introduced — action tone always pairs with a text label.

## PRODUCT_LOGIC_CHANGED

**NO.** Every page reuses existing server actions, existing computed fields, and existing data. The one adjustment worth naming explicitly: `TONE_BY_ACTION`'s bucket assignment for `WAIT` and `CONSIDER_REDUCING` changed which of the 4 *presentation* color buckets they render in (to satisfy the spec's explicit BUY/SELL/WAIT/HOLD color grouping) — the underlying `HumanAction` decision, its reason, and its persistence are completely unchanged; this is a `presentation.ts` label mapping, not a decision-engine change. Opportunities' NEEDS_ATTENTION/WATCH/OTHER grouping and quick filters are pure client-side reshuffling of the same server-ranked array — the server's scope/sort/filter query contract (`features/opportunities/service.ts`, `url-params.ts`) was not touched.

## KNOWN_LIMITATIONS

- No live browser/device verification was performed this pass (see `RESPONSIVE_VERIFICATION`).
- Onboarding's step count/skip policy was reviewed but intentionally left unchanged — shortening it further would require a product decision about which profile fields are truly optional, which is out of scope for a design-only pass.
- The old `opportunity-filters.tsx` (5-select toolbar) and `opportunity-card.tsx` (card grid) components remain in the codebase, still used by the internal `/dev/radar-preview` fixture-browsing page — not deleted, since they're not dead code.
- The `tabular-nums` sweep covered every high-traffic financial-number surface (Portfolio, Watchlist, Asset Explorer, Asset Detail, Opportunities, Activity, Dashboard); a few lower-traffic surfaces (modals: add/sell position, create alert, stress-test simulator) were not individually audited.

## TESTS

- `pnpm exec vitest run` — 325 test files, **3548 tests passed**, 0 failed.
- New/changed test coverage this pass: `opportunities-feed.test.ts` (14 tests covering `classifyOpportunityGroup`/`collapseBySymbol`), `activity-timeline-helpers.test.ts` (7 tests, new), `human-action-engine/presentation.test.ts` (updated for the tone-bucket reassignment).

## DEPLOYMENT

- `pnpm typecheck` — clean.
- `pnpm lint` — 0 errors, 13 pre-existing unrelated warnings (unused vars in unrelated test files).
- `pnpm build` — succeeds, all 40 routes compiled and statically analyzed.
- Committed as `77f743d` and pushed to `origin/main`. `.overnight/` and `claude-watchdog.ps1` were excluded from staging per standing instruction (confirmed untracked before and after commit).

## FINAL_STATUS: PASS
