import type { ReliabilityBand } from "@/features/master-brain/reliability/types";
import type {
  MarketBreadth,
  MarketMemory,
  MarketRegime,
  MarketRegimeLabel,
  RegimeTransition,
  RiskAppetite,
  TrendStructure,
} from "@/features/master-brain/market-intelligence/types";

/**
 * Master Brain Phase 4 §4.9/§4.10/§4.14 — regime classification, transition
 * detection, and state memory.
 *
 * `resolveMarketRegimeLabel()` is the ONE place the closed `label` value is
 * decided, from the already-computed `riskAppetite`/`breadth`/
 * `trendStructure` dimensions — never a second, independent numeric score
 * (§4.9's explicit requirement: "do NOT collapse everything into one
 * opaque numeric score"). `computeRegime`/`computeRegimeTransition`/
 * `computeMemory` all consume that SAME label, so persistence/transition/
 * memory bookkeeping can never disagree with what regime was actually
 * classified this run.
 *
 * `previous` is the caller-supplied prior `MarketState`'s relevant slice
 * (never re-fetched, never guessed) — `null` on the very first evaluation,
 * which every function here treats as "nothing to compare against" rather
 * than fabricating a transition from nothing.
 */

export function resolveMarketRegimeLabel(
  riskAppetite: RiskAppetite,
  breadth: MarketBreadth,
  trendStructure: TrendStructure,
): MarketRegimeLabel {
  if (trendStructure.alignment === "INSUFFICIENT_DATA") return "INSUFFICIENT_DATA";
  if (riskAppetite.state === "STRESS") return "STRESS";
  if (riskAppetite.state === "RISK_OFF") return "RISK_OFF_DETERIORATION";
  if (riskAppetite.state === "RISK_ON") {
    return breadth.state === "BROAD_PARTICIPATION" || breadth.state === "IMPROVING"
      ? "RISK_ON_BROAD_UPTREND"
      : "RISK_ON_NARROW_UPTREND";
  }
  return "NEUTRAL_CONSOLIDATION";
}

export type PreviousRegimeSlice = {
  regime: Pick<MarketRegime, "label" | "persistenceTicks" | "labelSince">;
  memory: Pick<MarketMemory, "transitionCount">;
};

export function computeRegime(
  label: MarketRegimeLabel,
  confidence: ReliabilityBand,
  reasons: string[],
  previous: PreviousRegimeSlice | null,
  evaluatedAt: string,
): MarketRegime {
  if (!previous) {
    return {
      label,
      confidence,
      persistenceTicks: 1,
      labelSince: evaluatedAt,
      previousLabel: null,
      reasons,
    };
  }
  const samelabel = previous.regime.label === label;
  return {
    label,
    confidence,
    persistenceTicks: samelabel ? previous.regime.persistenceTicks + 1 : 1,
    labelSince: samelabel ? previous.regime.labelSince : evaluatedAt,
    previousLabel: previous.regime.label,
    reasons,
  };
}

export function computeRegimeTransition(
  label: MarketRegimeLabel,
  reasons: string[],
  previous: PreviousRegimeSlice | null,
  evaluatedAt: string,
): RegimeTransition {
  if (!previous) {
    return { occurred: false, from: null, to: null, detectedAt: null, supportingReasonCodes: [] };
  }
  const occurred = previous.regime.label !== label;
  return {
    occurred,
    from: previous.regime.label,
    to: label,
    detectedAt: occurred ? evaluatedAt : null,
    supportingReasonCodes: occurred ? reasons : [],
  };
}

export type PreviousMemorySlice = PreviousRegimeSlice & {
  breadth: Pick<MarketBreadth, "state">;
  volatilityBand: MarketMemory["previousVolatilityBand"];
  riskAppetiteState: RiskAppetite["state"];
};

export function computeMemory(
  label: MarketRegimeLabel,
  previous: PreviousMemorySlice | null,
): MarketMemory {
  if (!previous) {
    return {
      previousRegimeLabel: null,
      regimeDurationTicks: 1,
      transitionCount: 0,
      previousBreadthState: null,
      previousVolatilityBand: null,
      previousRiskAppetiteState: null,
    };
  }
  const occurred = previous.regime.label !== label;
  const samelabel = !occurred;
  return {
    previousRegimeLabel: previous.regime.label,
    regimeDurationTicks: samelabel ? previous.regime.persistenceTicks + 1 : 1,
    transitionCount: previous.memory.transitionCount + (occurred ? 1 : 0),
    previousBreadthState: previous.breadth.state,
    previousVolatilityBand: previous.volatilityBand,
    previousRiskAppetiteState: previous.riskAppetiteState,
  };
}
