import {
  assetRiskTierForSymbol,
  type AssetRiskTier,
} from "@/features/personal-relevance/asset-risk";
import type {
  HorizonAlignment,
  InvestmentHorizonPreference,
  PersonalRelevanceAssessment,
  PersonalRelevanceInput,
  RelevanceClass,
  RiskAlignment,
  RiskProfile,
} from "@/features/personal-relevance/types";
import type { RadarMagnitude } from "@/features/radar-engine/types";
import type { ThesisHorizon } from "@/features/thesis-lifecycle/types";

/**
 * Market Intelligence V2 Phase 5 — the pure, deterministic Personal
 * Relevance classifier. Zero I/O, zero AI, same discipline as every other
 * pure engine in this app (`thesis-lifecycle/interpreter.ts`,
 * `cause-attribution/*`): identical inputs always produce identical output.
 *
 * PERSONALIZATION CHANGES RELEVANCE, NEVER TRUTH — this function only ever
 * reads already-decided situation facts (`primarySymbol`, `magnitudeBand`,
 * `situationHorizon`) plus separate personal inputs (holdings, watchlist,
 * stated profile); it never mutates or reinterprets the situation's own
 * direction/magnitude/evidence, and a `NOT_ALIGNED_WITH_YOUR_RISK_PROFILE`/
 * `MISMATCHED` result is additive metadata alongside `relevanceClass`, never
 * a reason to omit the assessment.
 */

/**
 * `AGGRESSIVE` never flags a misalignment from asset-class/magnitude alone
 * — an aggressive-profile user has explicitly opted into that risk.
 * `CONSERVATIVE` flags any `HIGH` risk tier outright, plus a `MEDIUM` tier
 * situation that is itself carrying `HIGH` magnitude (elevated risk on top
 * of elevated risk). `BALANCED` sits between the two: only the double-risk
 * case (`HIGH` tier + `HIGH` magnitude) is flagged.
 */
function isRiskMisaligned(
  riskProfile: RiskProfile,
  tier: AssetRiskTier,
  magnitudeBand: RadarMagnitude["band"],
): boolean {
  if (riskProfile === "AGGRESSIVE") return false;
  if (riskProfile === "CONSERVATIVE") {
    if (tier === "HIGH") return true;
    return tier === "MEDIUM" && magnitudeBand === "HIGH";
  }
  return tier === "HIGH" && magnitudeBand === "HIGH";
}

/**
 * Deliberately no `SHORT_TERM` entry on the `ThesisHorizon` side (the app
 * has no intraday data to honestly support one) — a `SHORT_TERM` user
 * preference is compared against the closest real situation horizon,
 * `SWING`, rather than a horizon that can never actually occur.
 */
const HORIZON_COMPATIBILITY: Record<InvestmentHorizonPreference, ThesisHorizon[]> = {
  SHORT_TERM: ["SWING"],
  SWING: ["SWING", "MEDIUM_TERM"],
  MEDIUM_TERM: ["SWING", "MEDIUM_TERM", "LONG_TERM"],
  LONG_TERM: ["MEDIUM_TERM", "LONG_TERM"],
};

function resolveRelevanceClass(
  isHeld: boolean,
  isWatchlisted: boolean,
  primarySymbol: string | null,
  isQualifyingOpportunity: boolean,
  reasonCodes: string[],
): RelevanceClass {
  if (isHeld) {
    reasonCodes.push("relevance:held-position");
    return "DIRECTLY_AFFECTS_YOU";
  }
  if (isWatchlisted) {
    reasonCodes.push("relevance:watchlisted");
    return "RELEVANT_TO_YOU";
  }
  if (primarySymbol !== null && isQualifyingOpportunity) {
    reasonCodes.push("relevance:qualifying-opportunity");
    return "BROADER_OPPORTUNITY";
  }
  reasonCodes.push(
    primarySymbol === null ? "relevance:no-primary-asset" : "relevance:non-qualifying",
  );
  return "MARKET_WIDE";
}

function resolveRiskAlignment(
  relevanceClass: RelevanceClass,
  symbolForRiskLookup: string | null,
  knownAssetType: PersonalRelevanceInput["holdings"][number]["assetType"],
  profile: RiskProfile,
  magnitudeBand: RadarMagnitude["band"],
  reasonCodes: string[],
): RiskAlignment {
  if (relevanceClass === "MARKET_WIDE" || symbolForRiskLookup === null) {
    reasonCodes.push("risk:no-assessable-asset");
    return "UNKNOWN";
  }
  const tier = assetRiskTierForSymbol(symbolForRiskLookup, knownAssetType);
  if (tier === null) {
    reasonCodes.push("risk:tier-unknown");
    return "UNKNOWN";
  }
  const misaligned = isRiskMisaligned(profile, tier, magnitudeBand);
  reasonCodes.push(
    misaligned
      ? `risk:${tier.toLowerCase()}-tier-vs-${profile.toLowerCase()}-profile`
      : "risk:within-tolerance",
  );
  return misaligned ? "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE" : "ALIGNED";
}

function resolveHorizonAlignment(
  situationHorizon: ThesisHorizon | null,
  preference: InvestmentHorizonPreference,
  reasonCodes: string[],
): HorizonAlignment {
  if (situationHorizon === null || situationHorizon === "UNKNOWN") {
    reasonCodes.push("horizon:unassessable");
    return "UNKNOWN";
  }
  const compatible = HORIZON_COMPATIBILITY[preference].includes(situationHorizon);
  reasonCodes.push(compatible ? "horizon:compatible" : "horizon:mismatched");
  return compatible ? "ALIGNED" : "MISMATCHED";
}

export function assessPersonalRelevance(
  input: PersonalRelevanceInput,
): PersonalRelevanceAssessment {
  const reasonCodes: string[] = [];

  const holdingsBySymbol = new Map(
    input.holdings.map((holding) => [holding.symbol.toUpperCase(), holding] as const),
  );
  const watchlistSet = new Set(input.watchlistSymbols.map((symbol) => symbol.toUpperCase()));
  const affected = input.affectedAssets.map((symbol) => symbol.toUpperCase());
  const primary = input.primarySymbol?.toUpperCase() ?? null;
  const candidateSymbols = primary ? [primary, ...affected] : affected;

  const heldMatch = candidateSymbols.find((symbol) => holdingsBySymbol.has(symbol)) ?? null;
  const watchMatch = candidateSymbols.find((symbol) => watchlistSet.has(symbol)) ?? null;

  const isHeld = heldMatch !== null;
  const isWatchlisted = watchMatch !== null;
  const heldHolding = heldMatch ? (holdingsBySymbol.get(heldMatch) ?? null) : null;
  const portfolioWeightPercent = heldHolding?.weightPercent ?? 0;

  const relevanceClass = resolveRelevanceClass(
    isHeld,
    isWatchlisted,
    primary,
    input.isQualifyingOpportunity,
    reasonCodes,
  );

  const symbolForRiskLookup = primary ?? heldMatch ?? watchMatch;
  const riskAlignment = resolveRiskAlignment(
    relevanceClass,
    symbolForRiskLookup,
    heldHolding?.assetType,
    input.profile.riskProfile,
    input.magnitudeBand,
    reasonCodes,
  );

  const horizonAlignment = resolveHorizonAlignment(
    input.situationHorizon,
    input.profile.investmentHorizon,
    reasonCodes,
  );

  return {
    relevanceClass,
    isHeld,
    isWatchlisted,
    portfolioWeightPercent,
    riskAlignment,
    horizonAlignment,
    reasonCodes,
  };
}
