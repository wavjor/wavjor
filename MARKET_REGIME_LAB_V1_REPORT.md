# Market Regime Lab V1 — Phase 27 Report

## Audit

Checked for an existing market-regime classification to slice `OutcomeEvaluation` records by (bull/bear/high-volatility, etc.). `evidence-engine/adapters/market-regime-evidence.ts` exists but only builds live evidence from a real-time `EnvironmentSignal[]` snapshot — it has no historical/persisted regime label, and nothing in `OutcomeEvaluation` records what regime was in effect when a thesis was anchored.

## Why this wasn't built

Two ways to get real regime data, both non-trivial for this phase:
1. **A new persisted field** on `OutcomeEvaluation` (or a sibling table) recording the regime classification at anchor time, going forward — requires a schema migration, and every migration this run has proposed is already pending your approval for the `db push` step (see Phase 12's checkpoint).
2. **Retroactive computation** — fetching historical closes for a market-wide index (not just the evaluated symbol) around each evaluation's `anchorAt` date and classifying regime after the fact. Feasible in principle, but a real, honest regime classifier (not a rough proxy dressed up to look more rigorous than it is) is more work than remaining scope allows to do carefully in this run.

Building a weak proxy just to have *something* under this phase's name would be manufactured busywork, not real research infrastructure — worse than an honest deferral.

## Status: DEFERRED — audited, no code changes; needs either a schema decision or dedicated follow-up work for real historical regime classification.
