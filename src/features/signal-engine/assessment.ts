import {
  computeActionDirection,
  deriveUserRelevance,
} from "@/features/signal-engine/action-direction";
import { applyComplianceGate } from "@/features/signal-engine/compliance";
import { computeDirection } from "@/features/signal-engine/direction";
import {
  attachCause,
  buildEvidenceRefs,
  collectAssetCandidates,
} from "@/features/signal-engine/evidence";
import { computeFreshness, deriveTrust } from "@/features/signal-engine/freshness";
import { computeReviewGuidance, computeTimeHorizon } from "@/features/signal-engine/horizon";
import { buildInvalidationConditions } from "@/features/signal-engine/invalidation";
import { computeStrength } from "@/features/signal-engine/strength";
import type { SignalAssessment, SignalEngineInput } from "@/features/signal-engine/types";

/**
 * The pure per-evaluation pipeline — one `SignalAssessment` per asset that
 * anchors at least one fused situation, in strict order:
 *
 *   evidence extraction → freshness/trust → MARKET TRUTH (direction →
 *   strength) → PERSONAL LAYER (relevance → action) → horizon → review →
 *   invalidation → COMPLIANCE FINAL GATE
 *
 * Market truth is fully computed before any personal input is read, and
 * the compliance gate is applied to every assessment as the last step —
 * `assessSignals()` never returns an ungated assessment. Fully synchronous
 * and deterministic: no I/O, no LLM, no provider call, no `Date.now()` —
 * `input.evaluatedAt` is the only clock.
 */

export function buildSignalId(symbol: string): string {
  return `sig:asset:${symbol}`;
}

export function assessSignals(input: SignalEngineInput): SignalAssessment[] {
  // Fail closed on structurally unsupported input rather than throwing —
  // a malformed context must never fabricate signals.
  if (!input || !Array.isArray(input.situations) || typeof input.evaluatedAt !== "string") {
    return [];
  }

  const holdings = Array.isArray(input.holdings) ? input.holdings : [];
  const watchlistSymbols = Array.isArray(input.watchlistSymbols) ? input.watchlistSymbols : [];
  const evaluatorSignals = Array.isArray(input.evaluatorSignals) ? input.evaluatorSignals : [];
  const causeAttributions = Array.isArray(input.causeAttributions) ? input.causeAttributions : [];

  const assessments: SignalAssessment[] = [];
  for (const symbol of collectAssetCandidates(input.situations)) {
    const evidence = buildEvidenceRefs(symbol, input.situations, input.evaluatedAt);
    const freshness = computeFreshness(evidence, input.evaluatedAt);
    const trust = deriveTrust(evidence);

    // Market truth — zero personal input from here...
    const directionComputation = computeDirection(evidence);
    const strength = computeStrength(directionComputation, evidence, freshness.state);

    // ...personal layer starts here, and only ever reads market truth.
    const relevance = deriveUserRelevance(symbol, holdings, watchlistSymbols, evaluatorSignals);
    const action = computeActionDirection(directionComputation.direction, strength.band, relevance);

    const horizon = computeTimeHorizon(evidence, directionComputation.direction);
    const review = computeReviewGuidance(
      horizon.timeHorizon,
      evidence,
      directionComputation.direction,
      input.evaluatedAt,
    );
    const invalidationConditions = buildInvalidationConditions(
      directionComputation,
      evidence,
      relevance,
    );

    assessments.push(
      applyComplianceGate({
        signalId: buildSignalId(symbol),
        entityType: "asset",
        symbol,
        direction: directionComputation.direction,
        directionReasons: directionComputation.reasons,
        strength,
        actionDirection: action.actionDirection,
        actionReasons: action.reasons,
        relevance,
        timeHorizon: horizon.timeHorizon,
        horizonReasons: horizon.reasons,
        review,
        invalidationConditions,
        evidence,
        freshness: freshness.state,
        freshnessReasons: freshness.reasons,
        provenance: trust.provenance,
        isSimulated: trust.isSimulated,
        compliance: { actionEligible: false, reasons: [] }, // overwritten by the gate above
        cause: attachCause(evidence, causeAttributions),
      }),
    );
  }

  // collectAssetCandidates already sorts symbols — kept explicit anyway so
  // output order never silently depends on that implementation detail.
  return assessments.sort((a, b) => a.symbol.localeCompare(b.symbol));
}
