import type {
  FinancialEventConfidence,
  FinancialEventMateriality,
  FinancialEventType,
} from "@/features/event-intelligence/types";

/**
 * Phase 5D — deterministic, inspectable materiality estimation. Materiality
 * is a property of the EVENT (how significant this kind of situation is,
 * how well-corroborated the reporting), computed from a fixed base table
 * plus two transparent adjustments. It takes NO personal input at all —
 * whether the user holds an affected asset changes `FinancialEventRelevance`,
 * never this value (Phase 5D section 13: personalization changes relevance,
 * never truth).
 *
 * Materiality is NOT sentiment/direction: a CEO departure is HIGH-base
 * materiality with UNKNOWN direction. No price movement is ever consulted —
 * no fabricated causality.
 */

/**
 * Fixed base tier per event type — how structurally significant this kind
 * of situation typically is to the company it concerns. Inspectable and
 * deliberately boring; a future phase with real outcome history may earn
 * something better.
 */
export const MATERIALITY_BASE_BY_TYPE: Record<FinancialEventType, FinancialEventMateriality> = {
  GUIDANCE: "HIGH",
  M_AND_A: "HIGH",
  MANAGEMENT: "HIGH",
  REGULATION: "HIGH",
  EARNINGS: "MODERATE",
  DIVIDEND: "MODERATE",
  BUYBACK: "MODERATE",
  SPLIT: "MODERATE",
  LAWSUIT: "MODERATE",
  SUPPLY_CHAIN: "MODERATE",
  MACRO: "MODERATE",
  GEOPOLITICAL: "MODERATE",
  ANALYST: "LOW",
  PRODUCT: "LOW",
  INSIDER: "LOW",
  SECTOR: "LOW",
  OTHER: "LOW",
  UNCLASSIFIED: "LOW",
};

/** Independent-source corroboration threshold for the one-tier bump below. */
export const CORROBORATION_SOURCE_COUNT = 3;

const TIER_ORDER: FinancialEventMateriality[] = ["LOW", "MODERATE", "HIGH"];

function shiftTier(tier: FinancialEventMateriality, delta: number): FinancialEventMateriality {
  const index = Math.min(TIER_ORDER.length - 1, Math.max(0, TIER_ORDER.indexOf(tier) + delta));
  return TIER_ORDER[index];
}

export type EventMaterialityInput = {
  eventType: FinancialEventType;
  sourceCount: number;
  classificationConfidence: FinancialEventConfidence;
};

export type EventMaterialityAssessment = {
  materiality: FinancialEventMateriality;
  /** Which rules fired, in application order — the full audit trail. */
  reasons: string[];
};

export function estimateEventMateriality(input: EventMaterialityInput): EventMaterialityAssessment {
  const base = MATERIALITY_BASE_BY_TYPE[input.eventType];
  const reasons: string[] = [`base:${input.eventType.toLowerCase()}=${base}`];
  let tier = base;

  // Weak classification evidence caps how material we can honestly claim
  // the situation is — we're not even confident what the situation IS.
  if (input.classificationConfidence === "LOW") {
    tier = shiftTier(tier, -1);
    reasons.push("demote:low-classification-confidence");
  }

  // Multiple independent source articles corroborate that a real situation
  // is being widely reported — one transparent tier bump, never more.
  if (input.sourceCount >= CORROBORATION_SOURCE_COUNT) {
    tier = shiftTier(tier, 1);
    reasons.push(`promote:corroborated-by-${input.sourceCount}-sources`);
  }

  return { materiality: tier, reasons };
}
