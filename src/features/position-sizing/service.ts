import type { BuyAddSizingBand, ReduceSizingBand, SizingGuidance, SizingInput } from "@/features/position-sizing/types";

/**
 * Position Sizing V1 — pure, deterministic, zero I/O. Moves from "should I
 * consider this?" toward "how large should this reasonably be?" without
 * false precision: output is always a qualitative band, never a dollar/
 * share figure.
 *
 * SIZING CONSUMES HUMAN ACTION, NEVER DECIDES IT: this module only reads
 * `input.action` to decide whether sizing applies at all — it never flips,
 * suppresses, or overrides the action itself. No circular dependency with
 * `human-action-engine`.
 *
 * Capital principle (mirrors the app-wide rule): capital affects Buy/Add
 * sizing only. `CONSIDER_REDUCING` never reads `deployableCapital` at all.
 */

function downgrade(band: BuyAddSizingBand): BuyAddSizingBand {
  if (band === "MEANINGFUL") return "MODERATE";
  if (band === "MODERATE") return "SMALL";
  return "DO_NOT_INCREASE";
}

function sizeIncrease(input: SizingInput): SizingGuidance {
  if (input.deployableCapitalStatus !== "KNOWN") {
    return {
      availability: "UNAVAILABLE_CAPITAL_UNKNOWN",
      reasons: [`sizing:capital-status-${input.deployableCapitalStatus.toLowerCase()}`],
    };
  }
  if (input.deployableCapital === null) {
    // Defensive only — a KNOWN status should always carry a number; never
    // fabricate a band from a contradiction between status and amount.
    return {
      availability: "UNAVAILABLE_CAPITAL_UNKNOWN",
      reasons: ["sizing:capital-known-status-missing-amount"],
    };
  }
  if (input.deployableCapital === 0) {
    return {
      availability: "AVAILABLE",
      direction: "INCREASE",
      band: "DO_NOT_INCREASE",
      reasons: ["sizing:zero-deployable-capital"],
    };
  }

  const reasons: string[] = [];

  // Concentration guard — checked FIRST, can force DO_NOT_INCREASE outright
  // regardless of setup quality: "a strong setup does not justify dangerous
  // concentration" (7.6). Never weakens the objective setup quality score
  // itself, only the sizing band. Uses the SAME personalized ceiling
  // (`concentrationCeilingPercent`, sourced from `policy-thresholds.ts`'s
  // `CONCENTRATION_CEILING_BY_COMFORT`) the core Human Action policy already
  // applies — Personalization V3 (9.7): "already too concentrated" means the
  // same weight% everywhere, not a second hardcoded number.
  const alreadyHighExposure =
    input.owned &&
    input.currentPositionWeightPercent !== null &&
    input.currentPositionWeightPercent >= input.concentrationCeilingPercent;
  if (input.isConcentrationActive || alreadyHighExposure) {
    reasons.push(
      input.isConcentrationActive
        ? "sizing:portfolio-concentration-active"
        : "sizing:position-already-high-exposure",
    );
    return { availability: "AVAILABLE", direction: "INCREASE", band: "DO_NOT_INCREASE", reasons };
  }

  // Base band from objective setup quality + Human Action confidence —
  // the two ALREADY-COMPUTED evidence-quality signals this module reuses,
  // never re-scored here.
  let band: BuyAddSizingBand;
  const strongQuality = input.setupQualityBand === "EXCEPTIONAL" || input.setupQualityBand === "HIGH_QUALITY";
  if (strongQuality && input.humanActionConfidence === "HIGH") {
    band = "MEANINGFUL";
    reasons.push("sizing:strong-setup-high-confidence");
  } else if (strongQuality || input.humanActionConfidence === "MODERATE") {
    band = "MODERATE";
    reasons.push("sizing:moderate-setup-or-confidence");
  } else {
    band = "SMALL";
    reasons.push("sizing:early-or-low-confidence-setup");
  }

  // Personal risk-fit and objective volatility each downgrade the band by
  // one tier — additive, never compounding into a fabricated larger
  // penalty than the two real signals independently justify.
  if (input.riskAlignment === "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE") {
    band = downgrade(band);
    reasons.push("sizing:risk-fit-mismatch");
  }
  if (input.volatilityBand === "HIGH" || input.volatilityBand === "ELEVATED") {
    band = downgrade(band);
    reasons.push(`sizing:volatility-${input.volatilityBand.toLowerCase()}`);
  }
  // Personalization V3 (9.7) — a stated near-term liquidity need is a real,
  // semantically-justified reason to be more conservative about tying up
  // MORE capital in a new/larger position; `POSSIBLY`/`LONGER_TERM`/unstated
  // never downgrade (never invented policy for an unspecified preference).
  if (input.liquidityConstraint === "SOON") {
    band = downgrade(band);
    reasons.push("sizing:near-term-liquidity-need");
  }

  return { availability: "AVAILABLE", direction: "INCREASE", band, reasons };
}

/**
 * Reduce sizing never reads capital — it's driven entirely by the
 * Human Action Engine's own already-computed urgency (LOW/MEDIUM/HIGH/
 * CRITICAL), a real, already-justified signal, never a second independent
 * judgment about how bad things are.
 */
function sizeDecrease(input: SizingInput): SizingGuidance {
  let band: ReduceSizingBand;
  if (input.urgency === "CRITICAL") band = "MEANINGFUL_REDUCTION";
  else if (input.urgency === "HIGH") band = "MODERATE_REDUCTION";
  else band = "SMALL_REDUCTION";
  return {
    availability: "AVAILABLE",
    direction: "DECREASE",
    band,
    reasons: [`sizing:reduce-urgency-${input.urgency.toLowerCase()}`],
  };
}

export function computeSizingGuidance(input: SizingInput): SizingGuidance {
  if (input.action === "CONSIDER_BUYING" || input.action === "CONSIDER_ADDING") {
    return sizeIncrease(input);
  }
  if (input.action === "CONSIDER_REDUCING") {
    return sizeDecrease(input);
  }
  // WAIT/HOLD/STAY_AWAY/CONSIDER_SELLING/NO_ACTION_NEEDED — no positive
  // allocation guidance needed (7.2); CONSIDER_SELLING is a potential full
  // exit per existing policy, not an arbitrary percentage-reduction concept
  // (7.2's own instruction not to invent one).
  return { availability: "NOT_APPLICABLE_FOR_ACTION" };
}
