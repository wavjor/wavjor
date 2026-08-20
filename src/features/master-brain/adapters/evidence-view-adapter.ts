import type {
  CanonicalEvidence,
  EvidenceInformationFamily,
  ProvenanceClass,
  SemanticEvidenceCategory,
} from "@/features/master-brain/evidence/types";
import { distinctInformationFamilies } from "@/features/master-brain/evidence/information-family";

/**
 * Master Brain — `features/evidence-view/` ADAPT (§2.11). A pure read-side
 * projection over the CANONICAL `CanonicalEvidence` model — mirrors
 * `evidence-view/builder.ts`'s own role ("Why Wavjor thinks this," a
 * projection, never a new source of truth) but consumes canonical evidence
 * instead of `RadarSituationRecord`'s `cause`/`thesis`/`decisionGuidance`
 * overlays (which `SetupState` deliberately doesn't carry — those are
 * Radar/personal-layer concepts, out of scope for this phase's global
 * `SetupState` work).
 *
 * This is NOT a byte-for-byte port: the legacy `EvidenceView` type carries
 * richer per-driver fields (`headline`/`sourceName`/`sourceUrl`/raw metric
 * values) that `CanonicalEvidence` does not have and this module does not
 * invent. What IS ported is the STRUCTURE — group by relationship, surface
 * provenance/semantic classification per item, never blend items into one
 * fabricated summary fact.
 *
 * NO FOURTH TAXONOMY: every classification field below reuses
 * `evidence/types.ts`'s existing `ProvenanceClass`/`SemanticEvidenceCategory`/
 * `EvidenceDedupGroupId` verbatim — this module adds no new category
 * vocabulary of its own. The three-way separation
 * (semantic category / provenance class / dedup grouping) legacy
 * `evidence-view` never had to worry about (its one taxonomy conflated
 * them) is preserved here as three distinct fields, never merged into one.
 *
 * Legacy `features/evidence-view/builder.ts`/`types.ts` are untouched —
 * this is a new, additive module; existing consumers (if any) keep working
 * unchanged.
 */

export type CanonicalEvidenceView = {
  supporting: CanonicalEvidence[];
  contradicting: CanonicalEvidence[];
  neutral: CanonicalEvidence[];
  /** Distinct provenance classes represented — never blended into one label. */
  provenanceClasses: ProvenanceClass[];
  /** Distinct semantic categories represented, excluding items where it's honestly unknown (`null`). */
  semanticCategories: SemanticEvidenceCategory[];
  /** The evidence-independence grouping (§1.7) — reused via `distinctInformationFamilies()`, not recomputed. */
  informationFamilies: EvidenceInformationFamily[];
  /** `true` only when EVERY item is genuinely live/cached-live and non-simulated — one simulated item is enough to make the view as a whole non-evidentiary, never averaged away. */
  isFullyEvidentiary: boolean;
};

export function buildCanonicalEvidenceView(evidence: CanonicalEvidence[]): CanonicalEvidenceView {
  const supporting = evidence.filter((item) => item.relationship === "SUPPORTS");
  const contradicting = evidence.filter((item) => item.relationship === "CONTRADICTS");
  const neutral = evidence.filter((item) => item.relationship === "NEUTRAL");

  const provenanceClasses = Array.from(
    new Set(evidence.map((item) => item.provenanceClass)),
  ).sort();
  const semanticCategories = Array.from(
    new Set(
      evidence
        .map((item) => item.semanticCategory)
        .filter((category): category is SemanticEvidenceCategory => category !== null),
    ),
  ).sort();
  const informationFamilies = Array.from(distinctInformationFamilies(evidence)).sort();

  return {
    supporting,
    contradicting,
    neutral,
    provenanceClasses,
    semanticCategories,
    informationFamilies,
    isFullyEvidentiary: evidence.length > 0 && evidence.every((item) => item.isEvidentiary),
  };
}
