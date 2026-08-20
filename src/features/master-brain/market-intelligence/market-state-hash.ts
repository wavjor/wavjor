import { hashString } from "@/features/research-engine/hash";
import type { SourceProvenanceStatus } from "@/features/research-engine/types";
import type {
  MarketAnomaly,
  MarketBreadth,
  MarketCounterfactual,
  MarketRegime,
  RegimeTransition,
  RiskAppetite,
  SectorRotation,
  TrendStructure,
  LiquidityParticipation,
  VolatilityRegimeState,
} from "@/features/master-brain/market-intelligence/types";

/**
 * Master Brain Phase 4 — deterministic semantic-identity hash for
 * `MarketState`, mirroring `setup-state-hash.ts`'s own discipline (reuses
 * the same `hashString()` — no second hashing algorithm).
 *
 * Deliberately hashes only CLASSIFIED/discrete fields (directions, bands,
 * states, labels) — never raw percentages/returns. Two evaluations with
 * identical structural readings but slightly different underlying numbers
 * (market noise within the same band) must hash identically, so
 * `evaluatedAt`-only or tiny-numerical-drift differences are non-material
 * by construction (§4.15), not by a separate numeric-delta check the way
 * `SetupState`'s hash needs one for `strengthScore`. `memory`/
 * `regime.persistenceTicks`/`regime.labelSince`/`regime.confidence` are
 * excluded — those are historical bookkeeping about how long the current
 * reading has held, not part of what the reading currently IS.
 */
type MarketStateSemanticInput = {
  trendStructure: Pick<TrendStructure, "alignment" | "maturity" | "acceleration"> & {
    shortTerm: { direction: string };
    mediumTerm: { direction: string };
    longTerm: { direction: string };
  };
  breadth: Pick<MarketBreadth, "state" | "divergesFromIndex">;
  volatilityRegime: Pick<VolatilityRegimeState, "band" | "direction">;
  riskAppetite: Pick<RiskAppetite, "state">;
  liquidityParticipation: Pick<LiquidityParticipation, "state">;
  sectorRotation: Pick<SectorRotation, "leadershipConcentration"> & {
    sectors: { sector: string; label: string }[];
  };
  regime: Pick<MarketRegime, "label">;
  regimeTransition: Pick<RegimeTransition, "occurred" | "from" | "to">;
  anomalies: Pick<MarketAnomaly, "type" | "severity">[];
  counterfactual: Pick<MarketCounterfactual, "status">;
  provenance: SourceProvenanceStatus;
};

export function computeMarketStateHash(input: MarketStateSemanticInput): string {
  const sectorFingerprint = [...input.sectorRotation.sectors]
    .sort((a, b) => a.sector.localeCompare(b.sector))
    .map((s) => `${s.sector}=${s.label}`)
    .join(",");
  const anomalyFingerprint = [...input.anomalies]
    .sort((a, b) => a.type.localeCompare(b.type))
    .map((a) => `${a.type}=${a.severity}`)
    .join(",");

  const semanticString = [
    `trend.short=${input.trendStructure.shortTerm.direction}`,
    `trend.medium=${input.trendStructure.mediumTerm.direction}`,
    `trend.long=${input.trendStructure.longTerm.direction}`,
    `trend.alignment=${input.trendStructure.alignment}`,
    `trend.maturity=${input.trendStructure.maturity}`,
    `trend.acceleration=${input.trendStructure.acceleration}`,
    `breadth.state=${input.breadth.state}`,
    `breadth.diverges=${input.breadth.divergesFromIndex}`,
    `volatility.band=${input.volatilityRegime.band}`,
    `volatility.direction=${input.volatilityRegime.direction}`,
    `riskAppetite=${input.riskAppetite.state}`,
    `liquidity=${input.liquidityParticipation.state}`,
    `sectors=${sectorFingerprint}`,
    `leadershipConcentration=${input.sectorRotation.leadershipConcentration}`,
    `regime=${input.regime.label}`,
    `transition=${input.regimeTransition.occurred}:${input.regimeTransition.from ?? "∅"}->${input.regimeTransition.to ?? "∅"}`,
    `anomalies=${anomalyFingerprint}`,
    `counterfactualStatus=${input.counterfactual.status}`,
    `provenance=${input.provenance}`,
  ].join("::");

  return hashString(semanticString);
}
