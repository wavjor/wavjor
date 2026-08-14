import type { EvidenceFamilyState, ThesisHealth } from "@/features/evidence-engine/health-types";

/**
 * Evidence Engine V2.2 Phase 33/34/35 — deterministic (never LLM-generated)
 * "why is the thesis this healthy" presentation. Mirrors V2.1's
 * `presentation.ts` discipline exactly: every string is built from already-
 * computed fields, no free text generation, no raw score/enum surfaced to
 * the target user-facing structure (`0.712842` never appears — see
 * `HealthPresentation.headline`).
 */

const STATE_HEADLINE: Record<string, string> = {
  VERY_STRONG: "Very strong",
  STRONG: "Strong",
  HEALTHY: "Healthy",
  FRAGILE: "Fragile",
  WEAK: "Weak",
  INVALIDATING: "Invalidating",
};

const TREND_SUFFIX: Record<string, string> = {
  IMPROVING: "improving",
  STABLE: "", // a stable strong/healthy thesis doesn't need a redundant qualifier
  DETERIORATING: "weakening",
  RAPIDLY_DETERIORATING: "rapidly weakening",
};

const INVALIDATION_RISK_LABEL: Record<string, string> = {
  NONE: "Low",
  MINOR: "Low",
  MODERATE: "Moderate",
  STRONG: "High",
  CRITICAL: "High",
};

const FAMILY_LABEL: Record<string, string> = {
  PRICE_MOMENTUM: "Momentum",
  VOLUME_LIQUIDITY: "Volume",
  VOLATILITY: "Volatility",
  RELATIVE_STRENGTH: "Relative strength",
  SECTOR_PEER: "Sector",
  FUNDAMENTAL: "Fundamentals",
  NEWS_CATALYST: "News",
  MACRO: "Macro context",
  MARKET_REGIME: "Market regime",
  HISTORICAL_BEHAVIOR: "Historical behavior",
  PORTFOLIO_PERSONAL: "Personal fit",
};

function label(family: string): string {
  return FAMILY_LABEL[family] ?? family;
}

export type HealthPresentationLine = { family: string; text: string };

export type HealthPresentation = {
  /** e.g. "Strong — Weakening", "Very strong", "Invalidating" — never a raw number. */
  headline: string;
  supporting: HealthPresentationLine[];
  weakening: HealthPresentationLine[];
  missing: HealthPresentationLine[];
  criticalContradictions: HealthPresentationLine[];
  invalidationRisk: "Low" | "Moderate" | "High";
  reasons: string[];
};

export function buildHealthPresentation(
  health: ThesisHealth,
  familyStates: EvidenceFamilyState[],
): HealthPresentation {
  const trendSuffix = TREND_SUFFIX[health.trend];
  const headline = trendSuffix ? `${STATE_HEADLINE[health.state]} — ${trendSuffix[0].toUpperCase()}${trendSuffix.slice(1)}` : STATE_HEADLINE[health.state];

  const supporting: HealthPresentationLine[] = familyStates
    .filter((state) => health.supportiveFamilies.includes(state.family))
    .map((state) => ({ family: state.family, text: `${label(state.family)} remains positive` }));

  const weakening: HealthPresentationLine[] = familyStates
    .filter((state) => state.dominantDirection === "MIXED" || health.contradictingFamilies.includes(state.family))
    .map((state) => ({
      family: state.family,
      text:
        state.dominantDirection === "CONTRADICTORY"
          ? `${label(state.family)} has turned negative`
          : `${label(state.family)} confirmation is fading`,
    }));

  const missing: HealthPresentationLine[] = familyStates
    .filter((state) => state.dominantDirection === "UNAVAILABLE")
    .map((state) => ({ family: state.family, text: `No fresh ${label(state.family).toLowerCase()} evidence` }));

  const criticalContradictions: HealthPresentationLine[] = health.criticalContradictions.map((family) => ({
    family,
    text: `${label(family)} is a critical contradiction to this thesis`,
  }));

  return {
    headline,
    supporting,
    weakening,
    missing,
    criticalContradictions,
    invalidationRisk: INVALIDATION_RISK_LABEL[health.contradiction.severity] as "Low" | "Moderate" | "High",
    reasons: health.reasons,
  };
}
