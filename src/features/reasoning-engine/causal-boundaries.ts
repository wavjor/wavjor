import type {
  EvidenceFamily,
  EvidenceItem,
  ResearchHypothesis,
  ResearchHypothesisCategory,
} from "@/features/research-engine/types";
import type {
  CausalAssessment,
  CausalLanguageTier,
  ContradictionSeverity,
  Freshness,
} from "@/features/reasoning-engine/types";
import { distinctFamilyCount } from "@/features/reasoning-engine/evidence-mapping";

/**
 * Causal Boundary Rules (Phase 4A.1) — the single most important module in
 * this feature. A fixed, declared, deterministic rule table that prevents
 * unsupported causation, mirroring `intelligence-engine/brain/
 * decision-engine.ts`'s "never chosen independently per finding" style.
 * Every rule only ever CAPS or DOWNGRADES the tier a hypothesis's own
 * `confidence` would otherwise imply — never upgrades one, and never reads
 * or writes anything on `ResearchHypothesis` itself.
 */

const TIER_ORDER: Record<CausalLanguageTier, number> = {
  CAUSED_BY: 4,
  LIKELY_CONTRIBUTED_TO: 3,
  CONSISTENT_WITH: 2,
  MAY_BE_RELATED_TO: 1,
  INSUFFICIENT_EVIDENCE: 0,
};

const TIER_STEPS: CausalLanguageTier[] = [
  "INSUFFICIENT_EVIDENCE",
  "MAY_BE_RELATED_TO",
  "CONSISTENT_WITH",
  "LIKELY_CONTRIBUTED_TO",
  "CAUSED_BY",
];

function capTier(tier: CausalLanguageTier, cap: CausalLanguageTier): CausalLanguageTier {
  return TIER_ORDER[tier] <= TIER_ORDER[cap] ? tier : cap;
}

function downgradeOneStep(tier: CausalLanguageTier): CausalLanguageTier {
  const index = TIER_STEPS.indexOf(tier);
  return TIER_STEPS[Math.max(0, index - 1)];
}

function baseTierFromConfidence(confidence: number): CausalLanguageTier {
  if (confidence <= 0) return "INSUFFICIENT_EVIDENCE";
  if (confidence < 20) return "MAY_BE_RELATED_TO";
  if (confidence < 40) return "CONSISTENT_WITH";
  if (confidence < 60) return "LIKELY_CONTRIBUTED_TO";
  return "CAUSED_BY";
}

/** Categories that carry a real explanatory narrative — everything else (bare price/volume data, or "nothing explanatory found") is correlation, not a candidate cause. */
const NARRATIVE_CATEGORIES: ResearchHypothesisCategory[] = [
  "company-specific-event",
  "earnings-related-event",
  "sector-movement",
  "broad-market-movement",
  "macro-event",
];

export type CausalBoundaryInput = {
  hypothesis: ResearchHypothesis;
  /** Every hypothesis for the same finding, including `hypothesis` itself — used only by the sector-weakens-company-specific rule to look for co-existing hypotheses. */
  allHypotheses: ResearchHypothesis[];
  evidenceById: Map<string, EvidenceItem>;
  families: EvidenceFamily[];
  freshness: Freshness;
  contradictionSeverity: ContradictionSeverity;
};

/**
 * Applies every causal boundary rule, in a fixed order, to determine the
 * strongest `CausalLanguageTier` this hypothesis's evidence actually
 * justifies. `reasons` names every rule that actually fired (empty when
 * none did) — never a rule "considered but not applied."
 */
export function determineCausalLanguageTier(input: CausalBoundaryInput): CausalAssessment {
  const { hypothesis, allHypotheses, evidenceById, families, freshness, contradictionSeverity } =
    input;
  const reasons: string[] = [];
  let tier = baseTierFromConfidence(hypothesis.confidence);

  // Rule: correlation is not causation. A hypothesis with no real
  // explanatory narrative (bare technical/price data, or "no explanatory
  // evidence found") can never be described as more than "consistent with."
  if (!NARRATIVE_CATEGORIES.includes(hypothesis.category)) {
    const capped = capTier(tier, "CONSISTENT_WITH");
    if (capped !== tier) reasons.push("correlation-not-causation");
    tier = capped;
  }

  // Rule: timing alone does not establish causation. A narrative-category
  // hypothesis whose supporting evidence is entirely indirect (time-
  // correlated, never a direct statement of the claim) cannot claim more
  // than "may be related to."
  const supportingItems = hypothesis.supportingEvidenceIds
    .map((evidenceId) => evidenceById.get(evidenceId))
    .filter((item): item is EvidenceItem => item !== undefined);
  const hasDirectSupport = supportingItems.some((item) => item.directness === "direct");
  if (
    NARRATIVE_CATEGORIES.includes(hypothesis.category) &&
    supportingItems.length > 0 &&
    !hasDirectSupport
  ) {
    const capped = capTier(tier, "MAY_BE_RELATED_TO");
    if (capped !== tier) reasons.push("timing-alone-insufficient");
    tier = capped;
  }

  // Rule: one weak secondary source cannot establish cause, and a weak
  // social source cannot independently establish a conclusion at all.
  // Both operate on the FAMILY-deduplicated support count — duplicate-family
  // reports count once, never inflating apparent independent corroboration.
  const supportingFamilyCount = distinctFamilyCount(hypothesis.supportingEvidenceIds, families);
  if (supportingFamilyCount === 1) {
    const soleFamily = families.find((family) =>
      hypothesis.supportingEvidenceIds.some((evidenceId) =>
        family.memberEvidenceIds.includes(evidenceId),
      ),
    );
    const canonical = soleFamily
      ? evidenceById.get(soleFamily.canonicalEvidenceId)
      : evidenceById.get(hypothesis.supportingEvidenceIds[0]);

    if (canonical?.sourceTier === "secondary") {
      const capped = capTier(tier, "MAY_BE_RELATED_TO");
      if (capped !== tier) reasons.push("single-weak-secondary-source");
      tier = capped;
    }

    if (canonical?.sourceClass === "social-weak-signal") {
      if (tier !== "INSUFFICIENT_EVIDENCE") reasons.push("weak-social-source-insufficient");
      tier = "INSUFFICIENT_EVIDENCE";
    }
  }

  // Rule: stale evidence cannot establish a current cause.
  if (freshness === "STALE") {
    const capped = capTier(tier, "MAY_BE_RELATED_TO");
    if (capped !== tier) reasons.push("stale-evidence");
    tier = capped;
  }

  // Rule: severe contradictions cap causal language.
  if (contradictionSeverity === "SEVERE") {
    const capped = capTier(tier, "CONSISTENT_WITH");
    if (capped !== tier) reasons.push("severe-contradiction-cap");
    tier = capped;
  }

  // Rule: sector-wide movement weakens a company-specific causal claim.
  // Relative one-step downgrade, applied last, never below the floor and
  // never applied once the tier has already collapsed to INSUFFICIENT_EVIDENCE.
  if (hypothesis.category === "company-specific-event" && tier !== "INSUFFICIENT_EVIDENCE") {
    const hasStrongSectorSignal = allHypotheses.some(
      (other) =>
        other.hypothesisId !== hypothesis.hypothesisId &&
        (other.category === "sector-movement" || other.category === "broad-market-movement") &&
        other.confidence >= 50,
    );
    if (hasStrongSectorSignal) {
      const downgraded = downgradeOneStep(tier);
      if (downgraded !== tier) reasons.push("sector-weakens-company-specific");
      tier = downgraded;
    }
  }

  return { tier, reasons };
}
