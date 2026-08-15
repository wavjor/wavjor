# Mobile / Accessibility / Trust V1 — Phase 13 Report

## Audit findings

Mobile navigation, focus trapping (Radix/base-ui `Sheet`/`Select`), reduced-motion support (`globals.css`), the WCAG-relevant subset of `eslint-plugin-jsx-a11y` (bundled via `next/core-web-vitals`, already enforced with zero violations), the "not financial advice" disclaimer discipline in every AI output, and the non-disabled pinch-zoom viewport were all already mature — no gap. Two real, previously-unaddressed gaps found and closed:

### 1. No "skip to main content" link (WCAG 2.4.1 Bypass Blocks)

Neither the authenticated app shell (`(app)/layout.tsx`) nor the marketing shell (`(marketing)/layout.tsx`) had a way for a keyboard user to jump past the sidebar/topbar or header nav straight to page content — every route required tabbing through the full nav on every page load. Added a standard visually-hidden-until-focused skip link in both layouts, targeting a new `id="main-content"` on each `<main>`.

### 2. Simulated market prices rendered with no indication they're simulated

`lib/market-data.ts`'s `MarketQuote.isSimulated` flag (true on missing/invalid FMP key, quota exhaustion, network failure, or an unrecognized symbol — confirmed actually triggering in production during this session's own build, e.g. `XU100.IS`/`^NDX` returning `402 plan-restricted`) was read by zero UI components. A user could be shown a jittered, fabricated price with no way to know it wasn't real — a direct violation of this codebase's own stated "never fabricate a fact silently" discipline (already enforced everywhere else: Research Engine provenance gating, AI-analysis's mandatory warnings, Radar's `isSimulated` badges). Added a small "sim" indicator (title-attribute tooltip) next to the price in the two components that render a raw `MarketQuote` directly to the user: `watchlist-table.tsx` (`/watchlist`) and `dashboard-watchlist-card.tsx` (Dashboard). `market-shifts.tsx` was left untouched — it consumes the same quotes only after they're translated through `buildEnvironmentSignals()`, a function shared with `intelligence-surface.tsx`'s headline finding; threading `isSimulated` through that shared function would be a larger, separate change than this phase's scope, not a same-shape additive fix like the other two.

## Gates

- `tsc --noEmit`: clean.
- `eslint`: 0 new errors/warnings (12 pre-existing, unrelated files).
- `vitest run`: 3407/3407 passed (no new tests added — both changes are presentational JSX with no new branchable logic; existing coverage of the components touched was unaffected).
- `next build`: succeeds, all 33 routes generated.

## Status: PASS
