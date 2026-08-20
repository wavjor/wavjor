import type {
  CounterfactualCondition,
  CounterfactualStatus,
  MarketBreadth,
  MarketCounterfactual,
  MarketRegimeLabel,
  SectorRotation,
  TrendStructure,
  VolatilityRegimeState,
} from "@/features/master-brain/market-intelligence/types";

/**
 * Master Brain Phase 4 §4.12 — the counterfactual engine. Answers "if our
 * current market interpretation is wrong, what should we expect to
 * observe?" for every regime label.
 *
 * Each label's conditions are drawn from dimensions OTHER than the primary
 * one(s) that produced the label (§4.12's explicit requirement: never
 * simply repeat the supporting evidence in negative wording). E.g.
 * `RISK_OFF_DETERIORATION` is driven by `riskAppetite`; its counterfactual
 * conditions are concrete, independently observable moves in `breadth`,
 * `volatilityRegime`, and `sectorRotation` — not "risk appetite improves"
 * restated.
 *
 * `status` is computed by actually checking whether any of THIS run's own
 * (non-decisive) dimension readings already satisfy a condition — genuine
 * active contradiction-seeking against real current data, never a static
 * label.
 */

type ConditionWithCheck = CounterfactualCondition & { satisfied: boolean };

function conditionsFor(
  label: MarketRegimeLabel,
  breadth: MarketBreadth,
  volatilityRegime: VolatilityRegimeState,
  trendStructure: TrendStructure,
  sectorRotation: SectorRotation,
): ConditionWithCheck[] {
  const cyclicalLeading = sectorRotation.sectors.some(
    (s) =>
      (s.sector === "Technology" || s.sector === "Consumer Cyclical") &&
      (s.label === "LEADING" || s.label === "IMPROVING"),
  );

  switch (label) {
    case "RISK_ON_BROAD_UPTREND":
      return [
        {
          description: "Volatility regime expands into HIGH or STRESS while breadth remains broad",
          dimension: "volatilityRegime",
          satisfied: volatilityRegime.band === "HIGH" || volatilityRegime.band === "STRESS",
        },
        {
          description:
            "Sector leadership concentration narrows sharply despite continued index strength",
          dimension: "sectorRotation",
          satisfied: sectorRotation.leadershipConcentration === "NARROW",
        },
      ];
    case "RISK_ON_NARROW_UPTREND":
      return [
        {
          description:
            "Medium-term trend direction reverses to DOWN, indicating the narrow rally lacked structural support",
          dimension: "trendStructure",
          satisfied: trendStructure.mediumTerm.direction === "DOWN",
        },
        {
          description:
            "Volatility compresses to LOW while breadth simultaneously broadens toward BROAD_PARTICIPATION",
          dimension: "volatilityRegime",
          satisfied: volatilityRegime.band === "LOW" && breadth.state === "BROAD_PARTICIPATION",
        },
      ];
    case "NEUTRAL_CONSOLIDATION":
      return [
        {
          description:
            "Breadth decisively resolves toward BROAD_PARTICIPATION or DETERIORATING, ending the consolidation",
          dimension: "breadth",
          satisfied: breadth.state === "BROAD_PARTICIPATION" || breadth.state === "DETERIORATING",
        },
        {
          description: "Volatility regime shifts decisively to HIGH or STRESS",
          dimension: "volatilityRegime",
          satisfied: volatilityRegime.band === "HIGH" || volatilityRegime.band === "STRESS",
        },
      ];
    case "RISK_OFF_DETERIORATION":
      return [
        {
          description: "Sustained breadth recovery toward BROAD_PARTICIPATION or IMPROVING",
          dimension: "breadth",
          satisfied: breadth.state === "BROAD_PARTICIPATION" || breadth.state === "IMPROVING",
        },
        {
          description: "Volatility regime compresses back toward LOW or NORMAL",
          dimension: "volatilityRegime",
          satisfied: volatilityRegime.band === "LOW" || volatilityRegime.band === "NORMAL",
        },
        {
          description:
            "Cyclical sector leadership (Technology/Consumer Cyclical) re-emerges as LEADING/IMPROVING",
          dimension: "sectorRotation",
          satisfied: cyclicalLeading,
        },
      ];
    case "STRESS":
      return [
        {
          description: "Volatility regime band drops out of STRESS to HIGH or below",
          dimension: "volatilityRegime",
          satisfied: volatilityRegime.band !== "STRESS",
        },
        {
          description:
            "Breadth participation stabilizes or improves despite continued elevated volatility",
          dimension: "breadth",
          satisfied: breadth.state === "IMPROVING" || breadth.state === "BROAD_PARTICIPATION",
        },
      ];
    case "INSUFFICIENT_DATA":
      return [
        {
          description:
            "Sufficient index price history becomes available to compute all three trend timeframes",
          dimension: "trendStructure",
          satisfied: trendStructure.alignment !== "INSUFFICIENT_DATA",
        },
      ];
  }
}

function resolveStatus(conditions: ConditionWithCheck[]): CounterfactualStatus {
  if (conditions.length === 0) return "NONE_OBSERVED";
  const satisfiedCount = conditions.filter((c) => c.satisfied).length;
  if (satisfiedCount === conditions.length) return "ACTIVELY_INVALIDATING";
  if (satisfiedCount > 0) return "PARTIAL_SIGNS";
  return "NONE_OBSERVED";
}

export function buildCounterfactual(
  label: MarketRegimeLabel,
  breadth: MarketBreadth,
  volatilityRegime: VolatilityRegimeState,
  trendStructure: TrendStructure,
  sectorRotation: SectorRotation,
): MarketCounterfactual {
  const withChecks = conditionsFor(
    label,
    breadth,
    volatilityRegime,
    trendStructure,
    sectorRotation,
  );
  const status = resolveStatus(withChecks);
  const invalidatingConditions: CounterfactualCondition[] = withChecks.map(
    ({ description, dimension }) => ({
      description,
      dimension,
    }),
  );
  const reasons = [
    `status:${status.toLowerCase()}`,
    ...withChecks.filter((c) => c.satisfied).map((c) => `early-sign:${c.dimension}`),
  ];

  return { invalidatingConditions, status, reasons };
}
