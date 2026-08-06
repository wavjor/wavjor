import { detectPerformanceVsRiskConflicts } from "@/features/intelligence-engine/brain/conflict-rules/performance-vs-risk";
import { detectMarketVsPersonalConflicts } from "@/features/intelligence-engine/brain/conflict-rules/market-vs-personal";
import type { IntelligenceSignal } from "@/features/intelligence-engine/types";
import type { ConflictFinding } from "@/features/intelligence-engine/brain/types";

const MAX_CONFLICT_FINDINGS = 5;

const CONFLICT_RULES = [detectPerformanceVsRiskConflicts, detectMarketVsPersonalConflicts];

/**
 * The Conflict Engine (accepted Phase 1 architecture, section 9). Detects
 * meaningful contradictions only — never resolves which side is "correct",
 * never calls AI. Same bounded-rule-registry, dedupe-by-id, cap-by-severity
 * pattern as the Relationship Engine.
 */
export function runConflictEngine(signals: IntelligenceSignal[]): ConflictFinding[] {
  const found = CONFLICT_RULES.flatMap((rule) => rule(signals));

  const byId = new Map<string, ConflictFinding>();
  for (const finding of found) {
    if (!byId.has(finding.id)) byId.set(finding.id, finding);
  }

  return Array.from(byId.values())
    .sort((a, b) => b.severity - a.severity)
    .slice(0, MAX_CONFLICT_FINDINGS);
}
