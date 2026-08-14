import type { BuyAddSizingBand, ReduceSizingBand, SizingGuidance } from "@/features/position-sizing/types";

/**
 * Position Sizing V1 — deterministic English presentation, no LLM. Every
 * label is internal-enum-free plain language (7.3: "Names may be internal
 * enums with clear English presentation later").
 */

const INCREASE_BAND_LABEL: Record<BuyAddSizingBand, string> = {
  DO_NOT_INCREASE: "Don't increase this position right now",
  SMALL: "Small",
  MODERATE: "Moderate",
  MEANINGFUL: "Meaningful",
};

const DECREASE_BAND_LABEL: Record<ReduceSizingBand, string> = {
  SMALL_REDUCTION: "Small reduction",
  MODERATE_REDUCTION: "Moderate reduction",
  MEANINGFUL_REDUCTION: "Meaningful reduction",
};

const REASON_TEXT: Record<string, string> = {
  "sizing:capital-status-unknown": "your deployable capital isn't currently set",
  "sizing:capital-status-partial": "your deployable capital isn't fully known yet",
  "sizing:capital-status-stale": "your deployable capital figure hasn't been updated recently enough to trust",
  "sizing:capital-known-status-missing-amount": "your deployable capital amount is unavailable",
  "sizing:zero-deployable-capital": "you currently have no deployable capital set aside",
  "sizing:portfolio-concentration-active": "your portfolio already has an active concentration finding",
  "sizing:position-already-high-exposure": "this position is already a large share of your portfolio",
  "sizing:strong-setup-high-confidence": "the setup is strong and Wavjor's confidence in it is high",
  "sizing:moderate-setup-or-confidence": "the setup or confidence is moderate",
  "sizing:early-or-low-confidence-setup": "the setup is still early or confidence is low",
  "sizing:risk-fit-mismatch": "this doesn't fit your stated risk profile",
  "sizing:volatility-elevated": "this asset's volatility is elevated",
  "sizing:volatility-high": "this asset's volatility is unusually high",
  "sizing:near-term-liquidity-need": "you said you may need this cash soon",
  "sizing:reduce-urgency-critical": "this needs prompt attention",
  "sizing:reduce-urgency-high": "this warrants a meaningful reduction",
  "sizing:reduce-urgency-medium": "this warrants a modest reduction",
  "sizing:reduce-urgency-low": "this is a low-urgency reduction",
};

function joinReasons(reasons: string[]): string {
  const phrases = reasons.map((code) => REASON_TEXT[code]).filter((text): text is string => Boolean(text));
  if (phrases.length === 0) return "";
  if (phrases.length === 1) return phrases[0];
  return `${phrases.slice(0, -1).join(", ")}, and ${phrases[phrases.length - 1]}`;
}

export type SizingPresentation = {
  label: string;
  explanation: string;
};

export function presentSizingGuidance(guidance: SizingGuidance): SizingPresentation | null {
  if (guidance.availability === "NOT_APPLICABLE_FOR_ACTION") return null;
  if (guidance.availability === "UNAVAILABLE_CAPITAL_UNKNOWN") {
    return {
      label: "Sizing unavailable",
      explanation: `Unavailable because ${joinReasons(guidance.reasons)}.`,
    };
  }
  const reasonText = joinReasons(guidance.reasons);
  if (guidance.direction === "INCREASE") {
    return {
      label: INCREASE_BAND_LABEL[guidance.band],
      explanation: reasonText ? `${INCREASE_BAND_LABEL[guidance.band]} because ${reasonText}.` : INCREASE_BAND_LABEL[guidance.band],
    };
  }
  return {
    label: DECREASE_BAND_LABEL[guidance.band],
    explanation: reasonText ? `${DECREASE_BAND_LABEL[guidance.band]} — ${reasonText}.` : DECREASE_BAND_LABEL[guidance.band],
  };
}
