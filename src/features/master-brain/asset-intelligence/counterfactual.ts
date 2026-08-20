import type {
  AssetCounterfactual,
  AssetCounterfactualCondition,
  AssetCounterfactualStatus,
  CatalystState,
  FundamentalThesis,
  PriceStructure,
  RelativeStrength,
  SectorThemeAlignment,
  SetupArchetypeLabel,
  TrendDNA,
} from "@/features/master-brain/asset-intelligence/types";

/**
 * Master Brain Phase 5 §5.14 — the Asset Counterfactual engine. Answers "if
 * our interpretation of this asset's setup archetype is wrong, what would
 * we expect to observe?" Conditions are genuine disconfirming evidence
 * (§5.14's own worked examples: failed breakout closing back inside prior
 * structure, deteriorating relative strength, reversing sector leadership,
 * weakening fundamental thesis, invalidated catalyst) — never a bare
 * negation of the archetype label. `status` is computed by checking each
 * condition against THIS run's own real dimension readings, mirroring
 * `market-intelligence/counterfactual.ts`'s exact discipline.
 */

type ConditionWithCheck = AssetCounterfactualCondition & { satisfied: boolean };

function conditionsFor(
  label: SetupArchetypeLabel,
  trendDNA: TrendDNA,
  priceStructure: PriceStructure,
  relativeStrength: RelativeStrength,
  sectorThemeAlignment: SectorThemeAlignment,
  fundamentalThesis: FundamentalThesis,
  catalysts: CatalystState,
): ConditionWithCheck[] {
  const relativeStrengthWeak =
    relativeStrength.vsMarket.state === "WEAKENING" ||
    relativeStrength.vsMarket.state === "LAGGING";
  const relativeStrengthStrong =
    relativeStrength.vsMarket.state === "LEADING" ||
    relativeStrength.vsMarket.state === "IMPROVING";
  const negativeCatalyst = catalysts.catalysts.some(
    (c) => c.isEvidentiary && c.direction === "NEGATIVE",
  );

  const relativeStrengthCondition = (
    description: string,
    satisfied: boolean,
  ): ConditionWithCheck => ({ description, dimension: "relativeStrength", satisfied });
  const sectorCondition = (description: string, satisfied: boolean): ConditionWithCheck => ({
    description,
    dimension: "sectorThemeAlignment",
    satisfied,
  });
  const structureCondition = (description: string, satisfied: boolean): ConditionWithCheck => ({
    description,
    dimension: "priceStructure",
    satisfied,
  });
  const fundamentalCondition = (description: string, satisfied: boolean): ConditionWithCheck => ({
    description,
    dimension: "fundamentalThesis",
    satisfied,
  });
  const catalystCondition = (description: string, satisfied: boolean): ConditionWithCheck => ({
    description,
    dimension: "catalysts",
    satisfied,
  });
  const trendCondition = (description: string, satisfied: boolean): ConditionWithCheck => ({
    description,
    dimension: "trendDNA",
    satisfied,
  });

  switch (label) {
    case "BREAKOUT_CONFIRMED":
      return [
        structureCondition(
          "Price closes back below the breakout reference, negating the confirmed breakout",
          priceStructure.structuralEvent === "BREAKDOWN",
        ),
        relativeStrengthCondition(
          "Relative strength vs market deteriorates to WEAKENING or LAGGING",
          relativeStrengthWeak,
        ),
        fundamentalCondition(
          "Fundamental thesis becomes CONTRADICTORY",
          fundamentalThesis.relationToSetup === "CONTRADICTORY",
        ),
      ];
    case "BREAKOUT_ATTEMPT":
      return [
        structureCondition(
          "Price fails and reverts inside prior structure without confirming",
          priceStructure.structuralEvent === "BREAKDOWN",
        ),
        relativeStrengthCondition(
          "Relative strength vs market weakens rather than confirming leadership",
          relativeStrengthWeak,
        ),
      ];
    case "TREND_CONTINUATION":
      return [
        relativeStrengthCondition(
          "Relative strength vs market deteriorates to WEAKENING or LAGGING",
          relativeStrengthWeak,
        ),
        sectorCondition(
          "Sector leadership reverses to a weak fit",
          sectorThemeAlignment.fit === "STRONG_ASSET_WEAK_SECTOR" ||
            sectorThemeAlignment.fit === "WEAK_ASSET_WEAK_SECTOR",
        ),
        catalystCondition("A negative, evidentiary catalyst emerges", negativeCatalyst),
      ];
    case "PULLBACK":
      return [
        trendCondition(
          "Long-term trend direction reverses to DOWN, indicating the pullback broke trend rather than resolving it",
          trendDNA.longTerm.direction === "DOWN",
        ),
        structureCondition(
          "Price breaks down through the prior structural reference",
          priceStructure.structuralEvent === "BREAKDOWN",
        ),
      ];
    case "ACCUMULATION":
      return [
        structureCondition(
          "Price breaks down out of the base rather than resolving upward",
          priceStructure.structuralEvent === "BREAKDOWN",
        ),
        relativeStrengthCondition(
          "Relative strength vs market deteriorates to LAGGING",
          relativeStrength.vsMarket.state === "LAGGING",
        ),
      ];
    case "DISTRIBUTION":
      return [
        structureCondition(
          "Price confirms a fresh breakout instead of breaking down from the top",
          priceStructure.structuralEvent === "BREAKOUT_CONFIRMED",
        ),
        relativeStrengthCondition(
          "Relative strength vs market re-strengthens to LEADING",
          relativeStrength.vsMarket.state === "LEADING",
        ),
      ];
    case "EXHAUSTION":
      return [
        trendCondition(
          "Trend acceleration renews to ACCELERATING rather than fading",
          trendDNA.acceleration === "ACCELERATING",
        ),
        relativeStrengthCondition(
          "Relative strength vs market improves rather than confirming exhaustion",
          relativeStrengthStrong,
        ),
      ];
    case "BREAKDOWN":
      return [
        structureCondition(
          "Price recovers back above the breakdown reference",
          priceStructure.structuralEvent === "RECOVERY" ||
            priceStructure.structuralEvent === "BREAKOUT_ATTEMPT",
        ),
        relativeStrengthCondition(
          "Relative strength vs market improves rather than confirming continued weakness",
          relativeStrengthStrong,
        ),
      ];
    case "RECOVERY":
      return [
        structureCondition(
          "Price breaks down again through the recovery reference",
          priceStructure.structuralEvent === "BREAKDOWN",
        ),
        relativeStrengthCondition(
          "Relative strength vs market fails to improve, remaining LAGGING",
          relativeStrength.vsMarket.state === "LAGGING",
        ),
      ];
    case "UNCLEAR":
      return [];
  }
}

function resolveStatus(conditions: ConditionWithCheck[]): AssetCounterfactualStatus {
  if (conditions.length === 0) return "NONE_OBSERVED";
  const satisfiedCount = conditions.filter((c) => c.satisfied).length;
  if (satisfiedCount === conditions.length) return "ACTIVELY_INVALIDATING";
  if (satisfiedCount > 0) return "PARTIAL_SIGNS";
  return "NONE_OBSERVED";
}

export function buildAssetCounterfactual(
  label: SetupArchetypeLabel,
  trendDNA: TrendDNA,
  priceStructure: PriceStructure,
  relativeStrength: RelativeStrength,
  sectorThemeAlignment: SectorThemeAlignment,
  fundamentalThesis: FundamentalThesis,
  catalysts: CatalystState,
): AssetCounterfactual {
  const withChecks = conditionsFor(
    label,
    trendDNA,
    priceStructure,
    relativeStrength,
    sectorThemeAlignment,
    fundamentalThesis,
    catalysts,
  );
  const status = resolveStatus(withChecks);
  const invalidatingConditions: AssetCounterfactualCondition[] = withChecks.map(
    ({ description, dimension }): AssetCounterfactualCondition => ({ description, dimension }),
  );
  const reasons = [
    `status:${status.toLowerCase()}`,
    ...withChecks.filter((c) => c.satisfied).map((c) => `early-sign:${c.dimension}`),
  ];

  return { invalidatingConditions, status, reasons };
}
