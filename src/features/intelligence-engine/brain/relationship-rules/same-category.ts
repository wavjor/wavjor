import {
  buildCompoundFinding,
  categoryLabelForSymbol,
} from "@/features/intelligence-engine/brain/shared";
import type { IntelligenceSignal } from "@/features/intelligence-engine/types";
import type { CompoundFinding } from "@/features/intelligence-engine/brain/types";

/** Which evaluators' signals this rule considers — declared explicitly so the Relationship Engine never runs it against an irrelevant signal (section 8 — "bounded rule registry keyed by relevant finding/signal types"). */
export const SAME_CATEGORY_RULE_EVALUATORS = [
  "concentration",
  "single-position-risk",
  "historical-volatility",
] as const;

/**
 * Detects a category-level Concentration signal reinforced by a specific
 * holding's own risk signal in that same real category — e.g. "Technology
 * concentration is high" + "NVDA volatility is elevated", where NVDA's real
 * category (`categoryLabelForSymbol`, the same catalog `computePortfolioMetrics()`
 * uses) matches the concentration signal's own category label. This is
 * exactly the relationship `story-engine.ts`'s single-key grouping cannot
 * see, since a "category" entity and a "holding" entity never share a
 * groupKey.
 */
export function detectSameCategoryRelationships(signals: IntelligenceSignal[]): CompoundFinding[] {
  const concentrationSignals = signals.filter((signal) => signal.evaluator === "concentration");
  const holdingRiskSignals = signals.filter(
    (signal) =>
      (signal.evaluator === "single-position-risk" ||
        signal.evaluator === "historical-volatility") &&
      signal.entity.symbol,
  );
  if (concentrationSignals.length === 0 || holdingRiskSignals.length === 0) return [];

  const findings: CompoundFinding[] = [];

  for (const concentration of concentrationSignals) {
    const matches = holdingRiskSignals.filter(
      (holdingSignal) =>
        categoryLabelForSymbol(holdingSignal.entity.symbol!) === concentration.entity.label,
    );
    if (matches.length === 0) continue;

    const constituents = [concentration, ...matches];
    const symbolList = matches.map((match) => match.entity.symbol).join(", ");

    findings.push(
      buildCompoundFinding({
        relationshipKind: "same-category",
        constituents,
        entity: concentration.entity,
        headline: `${concentration.entity.label} concentration is reinforced by ${symbolList}`,
        summary: `${concentration.entity.label} makes up a significant share of your portfolio, and ${symbolList} — real holdings in that same category — ${matches.length > 1 ? "add their own" : "adds its own"} risk on top of that concentration.`,
      }),
    );
  }

  return findings;
}
