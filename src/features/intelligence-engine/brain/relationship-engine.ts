import { detectSameCategoryRelationships } from "@/features/intelligence-engine/brain/relationship-rules/same-category";
import { detectCompoundingPortfolioRisk } from "@/features/intelligence-engine/brain/relationship-rules/compounding-portfolio-risk";
import { detectSharedEntityRelationships } from "@/features/intelligence-engine/brain/relationship-rules/shared-entity";
import type { IntelligenceSignal } from "@/features/intelligence-engine/types";
import type { CompoundFinding } from "@/features/intelligence-engine/brain/types";

/** Bounds how many compound findings ever reach the Importance Engine — the active signal count is small, but this caps worst-case output regardless. */
const MAX_COMPOUND_FINDINGS = 5;

/** Bounded rule registry (section 8) — each rule declares its own relevant evaluators internally rather than the engine doing unrestricted all-pairs matching. Adding a rule is exactly this: one new function, one new line here. */
const RELATIONSHIP_RULES = [
  detectSameCategoryRelationships,
  detectCompoundingPortfolioRisk,
  detectSharedEntityRelationships,
];

/**
 * The Relationship Engine (accepted Phase 1 architecture, section 8). Pure,
 * synchronous, in-memory — no Supabase/FMP/AI calls, operates only over
 * already-computed active `IntelligenceSignal[]`. Deduplicates by finding id
 * (two rules could in principle produce the same pairing) and caps total
 * output.
 */
export function runRelationshipEngine(signals: IntelligenceSignal[]): CompoundFinding[] {
  const found = RELATIONSHIP_RULES.flatMap((rule) => rule(signals));

  const byId = new Map<string, CompoundFinding>();
  for (const finding of found) {
    if (!byId.has(finding.id)) byId.set(finding.id, finding);
  }

  return Array.from(byId.values())
    .sort((a, b) => b.priority - a.priority)
    .slice(0, MAX_COMPOUND_FINDINGS);
}
