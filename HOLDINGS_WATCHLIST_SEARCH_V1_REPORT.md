# Holdings / Watchlist / Search V1 — Report

Scope: Phase 10 of the autonomous core build, the last of the 7 numbered phases. Complete the core asset-management journey at domain/functional level.

## 10.1–10.2 Holdings audit, add/update

Audited `features/portfolio/actions.ts` — already comprehensive and correct: weighted-average cost basis on repeat buys (`savePosition`'s "buy" mode merges into the existing position at the correct blended average, distinct from "edit" mode's direct overwrite), symbol uniqueness enforced at the DB level (`portfolio_holdings_portfolio_symbol_idx`, `onConflict: "portfolio_id,symbol"`), asset type preserved verbatim, every mutation re-verifies portfolio ownership before writing, and every mutation fires `triggerUserContextBootstrap()` so Full Portfolio Protection (Phase 5) and Decision Tracking pick up the change on the next tick. **No bugs found** — no changes made here.

## 10.3 Cost basis — real bug found and fixed

**Root cause**: `portfolio_holdings.cost_basis_estimated` is a real, already-migrated DB column, correctly read and written by `portfolio/actions.ts`. But the shared `PortfolioHolding` type (`lib/mock-portfolio-data.ts`) and its one canonical constructor (`buildHolding()`) never carried that flag — and `human-action-engine/context-loader.ts`'s `toPositionContext()` (the ONE place production position context is built for Human Action Engine, Decision Guidance, Position Sizing, and Smart Alerts — shared by `background-intelligence/service.ts` and `opportunities/service.ts`) **hardcoded `costBasisEstimated: false`** with a doc comment candidly flagging it as "a real limitation." This meant every downstream P/L-aware policy decision treated cost basis as always-known, even for a position the user explicitly marked "I don't know my real average cost" — a live violation of that same file's own documented rule ("never fabricate P/L-aware advice," Phase 35).

**Fix** (no migration needed — the column already existed):
1. `PortfolioHolding` gained a real `costBasisEstimated: boolean` field; `buildHolding()` accepts it as an optional param (default `false`) so every pre-existing call site keeps compiling unchanged.
2. `personal-intelligence/sessionless.ts`'s two `buildHolding()` calls (the ones that map real `portfolio_holdings` rows) now thread `row.cost_basis_estimated` through — this is the shared core `loadBackgroundUserContext` and `loadHumanActionWiringContext` both ultimately depend on.
3. `context-loader.ts`'s `toPositionContext()` now reads the real flag, and — per its own documented contract — nulls out `unrealizedPLPercent`/`unrealizedPLAbsolute` whenever cost basis is estimated, instead of presenting a number computed from a placeholder price as if it were real.

This directly satisfies 10.3's "Support truthful states: KNOWN | ESTIMATED. Do not display estimated as exact user-entered truth" — the exact gap the roadmap called out, found via code audit rather than assumed.

**Not fully three-state**: this codebase's data model has two real states (known-exact vs. user-flagged-unknown/estimated), not three — there's no separate "estimated" (a real but imprecise figure, e.g. a partial DRIP calculation) distinct from "unknown." Functionally equivalent for the "never treat a non-exact figure as exact" principle the roadmap cares about; documented as a naming simplification, not a behavior gap.

## 10.4 Holding removal

Audited `removePosition`/`sellHolding`: both delete only from `portfolio_holdings`, never touch `watchlist_items`, `decision_snapshots`, or `decision_events` — historical decisions and activity survive a removal by construction (separate tables, no cascading delete configured between them). A removed symbol that's also watchlisted stays watchlisted automatically. **No changes needed.**

## 10.5–10.6 Watchlist audit + intelligence

`features/watchlist/actions.ts` — simple, correct: dedup via `onConflict: "user_id,symbol"`, ownership scoped by `user_id` in every query, bootstrap triggered on both add and remove. Watchlist and holdings are structurally independent tables with no shared-action code path, so "watchlisted" never gets treated as "owned" anywhere in this codebase by construction — confirmed by inspection of both action files, not just by convention.

## 10.7–10.8 Search audit + result context

`useAssetSearch()`/`searchSymbols()` — debounced (300ms), shared between the Add Position modal and ⌘K global search, server-side merge of local catalog + live FMP results. `AssetSearchResult` itself carries only `{symbol, name, currency, category}` — **no owned/watchlisted/opportunity/Radar markers existed**, matching 10.8's anticipated gap exactly. New `features/search/context.ts`'s `enrichSearchResults()` — a pure, zero-I/O enrichment function taking already-loaded symbol sets (never a new query) and adding `owned`/`watchlisted`/`hasActiveOpportunity`/`hasActiveRadarSituation` flags. Deliberately not wired into the live `/api/market-data/search` route this session — that route currently has no user-context dependency at all, and threading one through touches caching/auth surface this run's "minimal UI wiring, not required" allowance doesn't obligate; the pure contract is ready for that wiring when the design phase adds it to the search UI.

## 10.9–10.10 Search → watch / holding flow

Confirmed by inspection: `addWatchlistSymbol()` never claims ownership; `savePosition()` never touches `watchlist_items`. A symbol found via search can be watchlisted or bought independently, and each path only writes to its own table — no shared mutation code to get this wrong.

## 10.11–10.12 Watch↔holding transitions

Both transitions already work correctly, for the same structural reason: `portfolio_holdings` and `watchlist_items` are independent tables with independent RLS policies and no FK/cascade relationship between them.
- **Watch → Holding**: buying a watchlisted symbol doesn't touch `watchlist_items` — the watch relationship persists exactly as before; current action semantics switch to owned purely because `positionsBySymbol`/`DecisionSnapshot.owned` now reflects the new holding.
- **Holding → Watch-only**: removing a holding doesn't touch `watchlist_items` — if the symbol was watchlisted, it stays watchlisted; owned-position protection (Phase 5) naturally stops since there's no more owned `DecisionSnapshot` to keep fresh.

## 10.13 Duplicate / symbol identity

Audited: both tables use a bare `text` symbol as identity (`(portfolio_id, symbol)` / `(user_id, symbol)` unique indexes) — no exchange/market disambiguation. Per the roadmap's own allowance ("if architecture cannot safely handle cross-market symbol collision: document gap clearly. Do not perform massive identity rewrite unless required"), this is documented, not rewritten: a genuine cross-market symbol collision (e.g. a ticker that means two different real companies on two exchanges) is not safely handled today. Rewriting identity to a canonical asset-id scheme would touch holdings/watchlist/search/Radar/Signal/decision-tracking simultaneously — far outside this phase's blast radius.

## 10.14 RLS / security

Audited both tables' migrations directly (not just the app-level `verifyPortfolioOwnership` checks): `portfolio_holdings` has full `select`/`insert`/`update`/`delete` RLS policies scoped through an `exists` subquery against the owning `portfolios.user_id = auth.uid()`; `watchlist_items` has full RLS scoped directly by `user_id = auth.uid()`. **Already correctly enforced at the database level** — a user cannot read/write another user's holdings or watchlist even if application-level checks were bypassed. No changes needed.

## Tests

New: `context-loader.test.ts` (3 — the cost-basis regression: known cost basis passes P/L through, estimated cost basis nulls it out, default backward-compatible), `search/context.test.ts` (3 — per-flag independence, no-relationship-is-all-false, original fields preserved). `sessionless.test.ts` (pre-existing) re-run and confirmed unaffected by the `buildHolding()` signature change.

## Safety

```
HOLDINGS: PASS
COST_BASIS: PASS (real bug fixed — see 10.3)
WATCHLIST: PASS
SEARCH: PASS (context contract added; route wiring deferred)
WATCH_TO_HOLDING: PASS
HOLDING_TO_WATCH_ONLY: PASS
ASSET_TYPE_PRESERVATION: PASS
PROTECTION_PICKUP: PASS (Phase 5 already reacts to bootstrap triggers on every holding mutation)
HISTORY_PRESERVATION: PASS
RLS: PASS (verified at the migration level, not just app-level)
CORE_POLICY_CHANGED: NO — costBasisEstimated now flows correctly into the EXISTING documented policy (never fabricate P/L when cost basis is unknown); the policy rule itself is unchanged, only now actually honored
MIGRATION: NO
NEW_PROVIDER_CALLS: 0
NEW_LLM_CALLS: 0
```

## Known remaining gaps

- Cost basis is two-state (known vs. estimated/unknown), not the roadmap's three-state KNOWN/ESTIMATED/UNKNOWN vocabulary — functionally equivalent for the "never present a fabricated exact figure" principle, but a naming simplification inherited from the existing data model.
- `features/alerts/trigger-engine.ts` has the same `buildHolding()` pattern without threading `cost_basis_estimated` through — lower-impact (feeds portfolio-level concentration/risk alert candidates, not a P/L-specific protective decision) and left as a documented follow-up rather than fixed this session.
- Search result context (`enrichSearchResults()`) is a ready domain contract, not yet wired into the live search route/UI — deferred to the design phase per this run's own scope rules.
- Symbol identity remains bare-ticker (no cross-market disambiguation) — documented, not rewritten, per the roadmap's own explicit allowance.
