import type { EvidenceItem } from "@/features/evidence-engine/types";

/**
 * Evidence Engine V2.1 Phase 19/42 — `HISTORICAL_BEHAVIOR` architectural
 * stub. This family is intentionally supported in the contract (it's a
 * real, useful concept: "how has this asset historically behaved after
 * similar setups") but has no real backing data source in this codebase
 * today — Historical Volatility (`intelligence-engine/evaluators/
 * historical-volatility.ts`) computes rolling annualized volatility and a
 * percentile rank, which is genuinely `VOLATILITY` family evidence, not a
 * "similar historical setup outcome" study.
 *
 * Always returns an empty array — the collector treats `HISTORICAL_BEHAVIOR`
 * as `UNAVAILABLE` in every bundle (Phase 35's "missing data is not negative
 * evidence": absence here is never presented as a contradictory or weak
 * signal, only as "not yet built"). A future phase can replace this stub's
 * body without touching any caller — the contract slot already exists.
 */
export function fromHistoricalBehavior(): EvidenceItem[] {
  return [];
}
