import { hashString } from "@/features/research-engine/hash";
import type { SourceProvenanceStatus } from "@/features/research-engine/types";
import type {
  AssetCatalyst,
  AssetConflict,
  AssetCounterfactual,
  AssetIdentity,
  CatalystState,
  FundamentalThesis,
  MomentumQuality,
  PriceStructure,
  RelativeStrength,
  SectorThemeAlignment,
  SetupArchetype,
  TrendDNA,
  VolatilityProfile,
  VolumeIntelligence,
} from "@/features/master-brain/asset-intelligence/types";

/**
 * Master Brain Phase 5 §5.25 — deterministic semantic-identity hash for
 * `AssetState`, mirroring `market-state-hash.ts`'s exact discipline (same
 * `hashString()`, no second hashing algorithm).
 *
 * Hashes only classified/discrete fields — never raw percentages/prices/
 * RSI values, never `evaluatedAt`, persistence IDs, or evidence/catalyst
 * ordering (catalysts are sorted by id before fingerprinting). Two
 * evaluations with identical structural readings but slightly different
 * underlying numbers must hash identically — hash equality is
 * necessary-but-not-sufficient shorthand for "definitely no change",
 * `asset-state-material-change.ts` owns the actual materiality policy (the
 * hash is explicitly NOT that policy, tested directly in §5.25's own test).
 */
type AssetStateSemanticInput = {
  identity: Pick<AssetIdentity, "symbol" | "assetClass">;
  trendDNA: Pick<TrendDNA, "alignment" | "maturity" | "acceleration"> & {
    shortTerm: { direction: string };
    mediumTerm: { direction: string };
    longTerm: { direction: string };
  };
  priceStructure: Pick<PriceStructure, "swingStructure" | "rangeBehavior" | "structuralEvent">;
  momentumQuality: Pick<
    MomentumQuality,
    "state" | "direction" | "acceleration" | "exhaustionSignal"
  >;
  volumeIntelligence: Pick<VolumeIntelligence, "state">;
  volatilityProfile: Pick<VolatilityProfile, "band" | "direction">;
  relativeStrength: {
    vsMarket: Pick<RelativeStrength["vsMarket"], "state">;
    vsSector: Pick<RelativeStrength["vsMarket"], "state"> | null;
  };
  sectorThemeAlignment: Pick<SectorThemeAlignment, "fit" | "sectorRotationLabel">;
  fundamentalThesis: Pick<FundamentalThesis, "direction" | "health" | "relationToSetup">;
  catalysts: Pick<CatalystState, "catalysts">;
  setupArchetype: Pick<SetupArchetype, "label" | "confidence">;
  conflicts: Pick<AssetConflict, "type" | "severity">[];
  counterfactual: Pick<AssetCounterfactual, "status">;
  provenance: SourceProvenanceStatus;
};

function catalystFingerprint(catalysts: AssetCatalyst[]): string {
  return [...catalysts]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((c) => `${c.id}=${c.direction}:${c.materiality}`)
    .join(",");
}

export function computeAssetStateHash(input: AssetStateSemanticInput): string {
  const conflictFingerprint = [...input.conflicts]
    .sort((a, b) => a.type.localeCompare(b.type))
    .map((c) => `${c.type}=${c.severity}`)
    .join(",");

  const semanticString = [
    `symbol=${input.identity.symbol}`,
    `assetClass=${input.identity.assetClass}`,
    `trend.short=${input.trendDNA.shortTerm.direction}`,
    `trend.medium=${input.trendDNA.mediumTerm.direction}`,
    `trend.long=${input.trendDNA.longTerm.direction}`,
    `trend.alignment=${input.trendDNA.alignment}`,
    `trend.maturity=${input.trendDNA.maturity}`,
    `trend.acceleration=${input.trendDNA.acceleration}`,
    `structure.swing=${input.priceStructure.swingStructure}`,
    `structure.range=${input.priceStructure.rangeBehavior}`,
    `structure.event=${input.priceStructure.structuralEvent}`,
    `momentum.state=${input.momentumQuality.state}`,
    `momentum.direction=${input.momentumQuality.direction}`,
    `momentum.acceleration=${input.momentumQuality.acceleration}`,
    `momentum.exhaustion=${input.momentumQuality.exhaustionSignal}`,
    `volume=${input.volumeIntelligence.state}`,
    `volatility.band=${input.volatilityProfile.band}`,
    `volatility.direction=${input.volatilityProfile.direction}`,
    `relativeStrength.vsMarket=${input.relativeStrength.vsMarket.state}`,
    `relativeStrength.vsSector=${input.relativeStrength.vsSector?.state ?? "∅"}`,
    `sector.fit=${input.sectorThemeAlignment.fit}`,
    `sector.rotation=${input.sectorThemeAlignment.sectorRotationLabel ?? "∅"}`,
    `fundamental.direction=${input.fundamentalThesis.direction}`,
    `fundamental.health=${input.fundamentalThesis.health}`,
    `fundamental.relation=${input.fundamentalThesis.relationToSetup}`,
    `catalysts=${catalystFingerprint(input.catalysts.catalysts)}`,
    `archetype=${input.setupArchetype.label}:${input.setupArchetype.confidence}`,
    `conflicts=${conflictFingerprint}`,
    `counterfactualStatus=${input.counterfactual.status}`,
    `provenance=${input.provenance}`,
  ].join("::");

  return hashString(semanticString);
}
