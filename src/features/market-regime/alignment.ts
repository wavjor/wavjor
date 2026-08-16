import type { MarketRegimeClassification } from "@/features/market-regime/types";
import type { FinancialEventDirection } from "@/features/event-intelligence/types";

/**
 * Wavjor Radar Expansion section 6 — regime is CONTEXT, never a decision
 * override: this module only labels how a situation's own already-decided
 * `direction` relates to the broad market's current trend. It never reads
 * or writes Human Action, severity, or priority — a caller may CHOOSE to
 * surface this as supporting/caution context, but nothing here silently
 * changes what the engine already concluded.
 *
 * Deliberately pure/non-`server-only` — imported by both the presentation
 * builder (server) and by client components that render its label
 * (matching `action-freshness.ts`'s own reasoning for staying import-safe).
 */
export type RegimeAlignment = "ALIGNED_WITH_REGIME" | "CONTRARY_TO_REGIME" | "REGIME_NEUTRAL" | "REGIME_UNKNOWN";

export const REGIME_ALIGNMENT_LABEL: Record<RegimeAlignment, string> = {
  ALIGNED_WITH_REGIME: "Aligned with the broader market trend",
  CONTRARY_TO_REGIME: "Contrary to the broader market trend",
  REGIME_NEUTRAL: "Market trend is range-bound — regime is not a strong factor here",
  REGIME_UNKNOWN: "Broader market trend unavailable",
};

export function resolveRegimeAlignment(
  direction: FinancialEventDirection,
  regime: MarketRegimeClassification | null,
): RegimeAlignment {
  if (!regime) return "REGIME_UNKNOWN";
  if (regime.trend === "RANGE") return "REGIME_NEUTRAL";
  if (direction === "UNKNOWN" || direction === "MIXED") return "REGIME_UNKNOWN";

  const situationIsUp = direction === "POSITIVE";
  const regimeIsUp = regime.trend === "TREND_UP";
  return situationIsUp === regimeIsUp ? "ALIGNED_WITH_REGIME" : "CONTRARY_TO_REGIME";
}
