import {
  HORIZON_WINDOW_TRADING_DAYS,
  type DirectionOutcome,
  type OutcomeEvaluation,
  type OutcomeEvaluationInput,
} from "@/features/outcome-evaluation/types";

/**
 * Market Intelligence V2 Phase 10 — the pure, deterministic outcome
 * evaluator. Zero I/O: every close is already fetched by the caller. A
 * move smaller than this counts as `FLAT`, never a directional
 * confirmation either way — matches the order of magnitude of every other
 * "significant move" threshold in this app
 * (`personal-intelligence/service.ts`'s `SIGNIFICANT_MOVE_THRESHOLD_PERCENT`
 * is 3; this is intentionally smaller since a resolved multi-week/-month
 * window is a lower-noise measurement than a single day's quote).
 */
const FLAT_THRESHOLD_PERCENT = 1;

/** First close on/after `anchorAt` — the real, honest anchor point, never a nearest-either-direction approximation that could leak future price into the "before" side. */
function findAnchorIndex(closes: OutcomeEvaluationInput["closes"], anchorAt: string): number {
  const anchorMs = new Date(anchorAt).getTime();
  return closes.findIndex((point) => new Date(point.date).getTime() >= anchorMs);
}

function directionOutcomeFor(
  expectedDirection: OutcomeEvaluationInput["expectedDirection"],
  realizedReturnPercent: number | null,
): DirectionOutcome {
  if (realizedReturnPercent === null || expectedDirection === "UNKNOWN") return "UNKNOWN";
  if (Math.abs(realizedReturnPercent) < FLAT_THRESHOLD_PERCENT) return "FLAT";
  const realizedDirection = realizedReturnPercent > 0 ? "POSITIVE" : "NEGATIVE";
  return realizedDirection === expectedDirection ? "CORRECT" : "INCORRECT";
}

function computeInvalidationTiming(
  closes: OutcomeEvaluationInput["closes"],
  anchorIndex: number,
  invalidatedAt: string | null,
): number | null {
  if (!invalidatedAt) return null;
  const invalidatedIndex = findAnchorIndex(closes, invalidatedAt);
  if (invalidatedIndex === -1) return null;
  return Math.max(0, invalidatedIndex - anchorIndex);
}

export function evaluateOutcome(input: OutcomeEvaluationInput): OutcomeEvaluation {
  const reasonCodes: string[] = [];
  const base = {
    radarSituationId: input.radarSituationId,
    symbol: input.symbol,
    expectedDirection: input.expectedDirection,
    horizon: input.horizon,
    anchorAt: input.anchorAt,
    setupQualityBand: input.setupQualityBand,
    causeClassification: input.causeClassification,
    evaluatedAt: input.now,
  };

  const windowTradingDays = HORIZON_WINDOW_TRADING_DAYS[input.horizon];
  if (windowTradingDays === null) {
    reasonCodes.push("outcome:horizon-unknown-cannot-evaluate");
    return {
      ...base,
      anchorPrice: null,
      windowTradingDays: null,
      elapsedTradingDays: 0,
      status: "INSUFFICIENT_DATA",
      realizedReturnPercent: null,
      directionOutcome: "UNKNOWN",
      mfePercent: null,
      maePercent: null,
      invalidationTimingTradingDays: null,
      reasonCodes,
    };
  }

  const anchorIndex = findAnchorIndex(input.closes, input.anchorAt);
  if (anchorIndex === -1) {
    reasonCodes.push("outcome:no-real-close-history-at-or-after-anchor");
    return {
      ...base,
      anchorPrice: null,
      windowTradingDays,
      elapsedTradingDays: 0,
      status: "INSUFFICIENT_DATA",
      realizedReturnPercent: null,
      directionOutcome: "UNKNOWN",
      mfePercent: null,
      maePercent: null,
      invalidationTimingTradingDays: null,
      reasonCodes,
    };
  }

  const anchorPrice = input.closes[anchorIndex].price;
  const elapsedTradingDays = input.closes.length - 1 - anchorIndex;
  const invalidationTimingTradingDays = computeInvalidationTiming(
    input.closes,
    anchorIndex,
    input.invalidatedAt,
  );

  if (elapsedTradingDays <= 0) {
    reasonCodes.push("outcome:no-real-trading-days-elapsed-since-anchor");
    return {
      ...base,
      anchorPrice,
      windowTradingDays,
      elapsedTradingDays: 0,
      status: "PENDING",
      realizedReturnPercent: null,
      directionOutcome: "UNKNOWN",
      mfePercent: null,
      maePercent: null,
      invalidationTimingTradingDays,
      reasonCodes,
    };
  }

  const isResolved = elapsedTradingDays >= windowTradingDays;
  const targetIndex = Math.min(anchorIndex + windowTradingDays, input.closes.length - 1);
  const targetPrice = input.closes[targetIndex].price;
  const realizedReturnPercent =
    anchorPrice > 0 ? ((targetPrice - anchorPrice) / anchorPrice) * 100 : null;

  let mfePercent: number | null = null;
  let maePercent: number | null = null;
  if (isResolved && anchorPrice > 0) {
    let best = -Infinity;
    let worst = Infinity;
    for (let i = anchorIndex; i <= targetIndex; i += 1) {
      const returnPercent = ((input.closes[i].price - anchorPrice) / anchorPrice) * 100;
      if (returnPercent > best) best = returnPercent;
      if (returnPercent < worst) worst = returnPercent;
    }
    mfePercent = best;
    maePercent = worst;
  }

  reasonCodes.push(
    isResolved ? "outcome:window-fully-resolved" : "outcome:window-still-open-interim-reading",
  );

  return {
    ...base,
    anchorPrice,
    windowTradingDays,
    elapsedTradingDays,
    status: isResolved ? "RESOLVED" : "PENDING",
    realizedReturnPercent,
    directionOutcome: directionOutcomeFor(input.expectedDirection, realizedReturnPercent),
    mfePercent,
    maePercent,
    invalidationTimingTradingDays,
    reasonCodes,
  };
}
