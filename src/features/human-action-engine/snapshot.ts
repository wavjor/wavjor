import type { HumanActionDecision, HumanActionDecisionSnapshot } from "@/features/human-action-engine/types";

/** Decision Guidance V2 Phase 51 — the small, serializable projection a future Position Protection phase can diff. */
export function toHumanActionDecisionSnapshot(decision: HumanActionDecision): HumanActionDecisionSnapshot {
  return {
    assetSymbol: decision.assetSymbol,
    action: decision.action,
    confidence: decision.confidence,
    urgency: decision.urgency,
    thesisHealthScore: decision.thesisContext.health.score,
    thesisHealthState: decision.thesisContext.health.state,
    observedAt: decision.generatedAt,
    version: decision.version,
  };
}

/**
 * Decision Guidance V2 Phase 52 — deterministic transition reason, built
 * purely from the two snapshots' own fields (never LLM). `null` when the
 * action didn't actually change.
 */
export function buildActionChangeReason(
  previous: HumanActionDecisionSnapshot | null,
  current: HumanActionDecision,
): string | null {
  if (!previous || previous.action === current.action) return null;

  const scoreDelta = current.thesisContext.health.score - previous.thesisHealthScore;
  const direction = scoreDelta > 0 ? "improved" : scoreDelta < 0 ? "deteriorated" : "stayed about the same";

  return `${current.reason} Thesis health ${direction} from ${previous.thesisHealthState.toLowerCase().replace("_", " ")} to ${current.thesisContext.health.state.toLowerCase().replace("_", " ")} since the last check.`;
}
