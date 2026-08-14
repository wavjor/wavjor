# Portfolio Intelligence V1 — Report

Scope: Phase 8 of the autonomous core build. Understand the portfolio as a system, not just individual positions. Extends existing architecture (`portfolio-metrics.ts`'s concentration/diversification, `historical-volatility.ts`'s evaluator) rather than rebuilding it.

## 8.1 Concentration intelligence

Already real and unchanged: `portfolio-metrics.ts`'s `ConcentrationInsight[]` (single-name) and `diversificationIndex` (weight-distribution HHI, `(1 - HHI) * 100` — already NOT a naive holding-count metric, satisfying 8.2 without any change needed). This phase adds the two dimensions that didn't exist: asset-class concentration (8.1/8.5) and correlation (8.3).

## 8.2 Diversification

Confirmed already correct — `diversificationIndex` is weight-distribution-based, not count-based. No change made; documented rather than rebuilt (per "Do not rebuild working systems unnecessarily").

## 8.3 Correlation engine

New `portfolio-intelligence/correlation.ts` — `computePortfolioCorrelation()`. Real pairwise Pearson correlation over the SAME `AssetChartPoint[]` daily-close history already fetched once per holding for the Historical Volatility evaluator (`fact-builder.ts`) — zero new provider calls. Requirements met exactly as specified:
- **Minimum observation threshold**: 60 genuinely overlapping trading days (mirrors `evaluators/shared.ts`'s own `computeVolatilityStats` default, so "enough history" means the same thing everywhere).
- **Freshness**: inherits the same already-fetched, already-fresh price history the volatility evaluator uses — no separate freshness concept invented.
- **Missing-data handling**: pairs are aligned by real calendar date (not array position — two holdings' histories don't necessarily start the same day); a pair with fewer than 60 overlapping dates, or a shifted/non-overlapping range, returns no pair for that combination rather than a fabricated number — proven with a dedicated test.
- **Stable window**: whole available overlapping history, not a rolling window (correlation, unlike volatility, doesn't need a "current vs. historical" comparison — the phase asks for one number per pair).
- **No N+1**: one function call per orchestration/request over already-in-memory holding data; provider calls are unaffected (reuses fact-builder's existing per-request fetch).

## 8.4 Hidden overlap

`hiddenOverlapPairs` — pairs at `|r| >= 0.7` (documented default, not a statistical law). Presentation-ready framing test asserts the "may behave similarly during market stress" phrasing stays non-causal (no code claims one asset *causes* another's movement).

## 8.5 Sector / exposure

New `exposure.ts` — `computeAssetClassExposure()`: real, honest asset-class (equity/crypto/commodity/cash) concentration by weight, since `assetType` is real per-holding data. **Sector/industry exposure deliberately returns `sectorStatus: "UNKNOWN"`** — audited `PortfolioHolding` and confirmed no sector/industry field exists anywhere in this codebase. Per the global "never fabricate evidence" principle, this phase does not invent a sector taxonomy; it honestly reports the gap instead.

## 8.6 Portfolio risk model

New `risk-model.ts` — `computePortfolioRiskModel()`: a deterministic `LOW/MODERATE/ELEVATED/HIGH` band composed from three already-real components (existing concentration `riskRating`, new hidden-overlap count, count of holdings already carrying an active `historical-volatility` finding — read, never recomputed). Explicitly **not** a VaR/scientific figure — this app has no options-pricing-grade dataset to honestly back one, matching the phase's own instruction. Every band transition has a named reason in `reasons[]`.

## 8.7 Position contribution

New `contribution.ts` — `computePositionContributions()`. Value/P&L contribution already exists (`PortfolioIntelligence.topContributors`/`topDetractors`) and was deliberately **not** duplicated. This module adds the two dimensions that didn't exist: concentration contribution (transparently — a holding's own weight, since a portfolio's total concentration literally is the distribution of its weights, no hidden second formula) and risk contribution (named, real reasons only: `high-portfolio-weight` / `elevated-volatility` / `correlated-with:X,Y` — never a synthesized score with nothing behind it).

## 8.8 Opportunity portfolio fit

New `opportunity-fit.ts` — `assessOpportunityPortfolioFit()`: the third, previously-missing fit dimension alongside the two that already exist (`SetupQualityBand` = OBJECTIVE_QUALITY, `RiskAlignment` = PERSONAL_RISK_FIT). `PortfolioFitStatus` (`GOOD_FIT | INCREASES_CONCENTRATION | HIGHLY_CORRELATED_WITH_HOLDINGS | UNKNOWN`) never touches or reads the candidate's objective Setup Quality — proven with a test asserting the returned object carries no `setupQualityBand` field at all.

## 8.9 Contract

All four modules are pure, zero I/O, independently importable — a future Portfolio/Dashboard redesign can compose them without this phase making any UI decision (Absolute No-Design Rule).

## Tests

30 new: `correlation.test.ts` (7 — lockstep/inverse correlation, single/empty portfolio, thin-history and non-overlapping-date rejection, case-insensitive pairing), `exposure.test.ts` (3), `risk-model.test.ts` (6 — every band transition, zero-holdings safety, no fabricated VaR field), `contribution.test.ts` (3), `opportunity-fit.test.ts` (4 — active concentration always wins, no-holdings-to-compare, real correlation detection, insufficient-data honesty).

## Safety

```
CONCENTRATION: PASS (existing, extended with asset-class)
DIVERSIFICATION: PASS (existing, confirmed already weight-based)
CORRELATION: PASS
SECTOR_EXPOSURE: PARTIAL — asset-class real; sector honestly UNKNOWN (no real metadata exists)
PORTFOLIO_RISK: PASS
POSITION_CONTRIBUTION: PASS
OPPORTUNITY_PORTFOLIO_FIT: PASS
CORE_POLICY_CHANGED: NO
MIGRATION: NO
NEW_PROVIDER_CALLS: 0 — correlation reuses fact-builder's already-fetched historical prices
NEW_LLM_CALLS: 0
```

## Known remaining gaps

- Sector/industry exposure has no real data source in this codebase — `sectorStatus: "UNKNOWN"` is the honest, permanent state until a real metadata source is added (out of this phase's scope to invent one).
- No live wiring into Dashboard/Portfolio UI yet — per this run's Absolute No-Design Rule, these are composable domain modules for the design phase to surface, not built into a page this session.
- The 0.7 hidden-overlap threshold and the risk-band scoring weights are documented defaults, not statistically back-tested against real portfolio outcomes — consistent with this run's "V1, not final production tuning" framing elsewhere (e.g. `cadence.ts`).
