import { clamp } from "@/features/intelligence-engine/scoring";
import { entityOf } from "@/features/intelligence-engine/brain/shared";
import type {
  Decision,
  DecisionAction,
  InterruptionLevel,
  RankedFinding,
  ReasoningRequest,
  RequiredCapability,
  ResearchRequest,
} from "@/features/intelligence-engine/brain/types";

const URGENT_URGENCY_FLOOR = 90;
const NOTIFY_CONFIDENCE_FLOOR = 85;

/** Fixed, declared mapping (section 16) — an action's interruption level is a function of the action itself, plus one urgency escalation rule for `NOTIFY_USER`. Never chosen independently per finding. */
function interruptionLevelFor(action: DecisionAction, urgency: number): InterruptionLevel {
  switch (action) {
    case "SUPPRESS":
    case "STORE_AS_CONTEXT":
    case "ARCHIVE_AS_RESOLVED":
    case "REQUEST_REASONING":
    case "REQUEST_RESEARCH":
      return "SILENT"; // backend/internal requests — not user-facing on their own
    case "ADD_TO_WATCHING":
      return "PASSIVE";
    case "SHOW_ON_DASHBOARD":
      return "VISIBLE";
    case "REQUEST_NEXT_CONSIDERATION":
    case "CREATE_ALERT_CANDIDATE":
      return "PROACTIVE";
    case "NOTIFY_USER":
      return urgency >= URGENT_URGENCY_FLOOR ? "URGENT" : "PROACTIVE";
  }
}

/**
 * The Decision Engine (accepted Phase 1.5 architecture, section 16).
 * Answers "what should the product DO with this finding" — a distinct axis
 * from `scoring.ts`'s per-signal priority and the Importance Engine's
 * cross-finding ranking (section 6 of the refinement memo explains the
 * distinction in full). `CREATE_ALERT_CANDIDATE` is a suggestion only —
 * nothing here writes to `alert_rules`/`notifications`; the existing Alert
 * Trigger Engine (`features/alerts/trigger-engine.ts`) remains the sole
 * writer. `ARCHIVE_AS_RESOLVED` is structurally supported but never emitted
 * in Phase 1 — it requires knowing a finding was previously active, which
 * needs the (not-yet-built) Memory Engine's persisted history.
 */
export function buildDecisionsForFinding(
  entry: RankedFinding,
  reasoningRequest: ReasoningRequest,
  researchRequest: ResearchRequest,
): Decision[] {
  const decisions: Decision[] = [];
  const urgency = Math.round(clamp(entry.importance));
  const evidenceIds = entry.finding.evidence.map((_, index) => `${entry.id}:evidence:${index}`);

  function push(
    action: DecisionAction,
    reason: string,
    requiredCapabilities: RequiredCapability[] = [],
  ) {
    decisions.push({
      findingId: entry.id,
      action,
      reason,
      urgency,
      userInterruptionLevel: interruptionLevelFor(action, urgency),
      requiredCapabilities,
      expiry: null,
      evidenceIds,
    });
  }

  if (entry.suppressed) {
    push(
      "SUPPRESS",
      "Absorbed into a higher-importance finding, or ranked below the primary display cap.",
    );
    return decisions;
  }

  if (entry.finding.priorityBand === "LOW") {
    push(
      "STORE_AS_CONTEXT",
      "Below the primary display threshold, retained only for Ask Wavjor grounding.",
    );
    return decisions;
  }

  push(
    "SHOW_ON_DASHBOARD",
    `Priority band ${entry.finding.priorityBand} clears the primary display bar.`,
  );

  if (reasoningRequest.reasoningRequired) {
    push("REQUEST_REASONING", reasoningRequest.reason, ["reasoning"]);
  }
  if (researchRequest.researchRequired) {
    push(
      "REQUEST_RESEARCH",
      "A real, material evidence gap exists that internal data cannot answer.",
      ["research"],
    );
  }
  if (entry.kind === "conflict") {
    push(
      "REQUEST_NEXT_CONSIDERATION",
      "A real contradiction is worth surfacing as something to investigate.",
    );
  }

  const entity = entityOf(entry.finding);
  if (entity.symbol && entry.finding.priorityBand === "HIGH") {
    push(
      "CREATE_ALERT_CANDIDATE",
      `${entity.symbol} is a high-priority, symbol-specific finding — worth an alert if the user wants ongoing monitoring.`,
      ["alerts"],
    );
    push("ADD_TO_WATCHING", `${entity.symbol} is worth continued attention.`);
  }

  if (
    entry.finding.priorityBand === "HIGH" &&
    entry.finding.confidence >= NOTIFY_CONFIDENCE_FLOOR
  ) {
    push(
      "NOTIFY_USER",
      "High priority and high confidence together justify proactively surfacing this, not just showing it passively.",
      ["notifications"],
    );
  }

  return decisions;
}

export function buildDecisions(
  ranked: RankedFinding[],
  reasoningRequestsById: Map<string, ReasoningRequest>,
  researchRequestsById: Map<string, ResearchRequest>,
): Decision[] {
  return ranked.flatMap((entry) => {
    const reasoningRequest = reasoningRequestsById.get(entry.id);
    const researchRequest = researchRequestsById.get(entry.id);
    if (!reasoningRequest || !researchRequest) return [];
    return buildDecisionsForFinding(entry, reasoningRequest, researchRequest);
  });
}
