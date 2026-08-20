import type { FusionEvidenceFamily } from "@/features/intelligence-fusion/types";
import type { EvidenceFamily as EvidenceEngineFamily } from "@/features/evidence-engine/types";
import type { EvidenceFamily as ResearchEngineFamily } from "@/features/research-engine/types";
import {
  toEvidenceDedupGroupId,
  type EvidenceDedupGroupId,
  type ProvenanceClass,
  type SemanticEvidenceCategory,
} from "@/features/master-brain/evidence/types";

/**
 * Master Brain — legacy → canonical Evidence-family adapter (§1.3/§1.6).
 *
 * This codebase's own three "evidence family" concepts, made explicit and
 * mapped without renaming or deleting any of them:
 *
 * 1. `intelligence-fusion/types.ts`'s `FusionEvidenceFamily` (8-value,
 *    lowercase: "market"/"volume"/"company"/"event"/"macro"/"sector"/
 *    "relationship"/"signal") — a coarse PROVENANCE DOMAIN.
 *    → maps to canonical `ProvenanceClass`.
 * 2. `evidence-engine/types.ts`'s `EvidenceFamily` (11-value, uppercase:
 *    PRICE_MOMENTUM/.../PORTFOLIO_PERSONAL) — a fine-grained SEMANTIC
 *    category.
 *    → maps to canonical `SemanticEvidenceCategory` (identical value set;
 *    this is a rename/pass-through, not a reclassification).
 * 3. `research-engine/types.ts`'s `EvidenceFamily` (`{ familyId,
 *    memberEvidenceIds, ... }`) — a DEDUP-GROUPING record, structurally
 *    unrelated to the other two despite sharing the type name.
 *    → maps to canonical `EvidenceDedupGroupId` (just `familyId`).
 *
 * None of the three legacy types are modified, renamed, or removed by this
 * adapter — new Master Brain code should import from here, never
 * re-derive its own mapping of any of the three.
 */

const PROVENANCE_CLASS_BY_FUSION_FAMILY: Record<FusionEvidenceFamily, ProvenanceClass> = {
  market: "MARKET",
  volume: "VOLUME",
  company: "COMPANY",
  event: "EVENT",
  macro: "MACRO",
  sector: "SECTOR",
  relationship: "RELATIONSHIP",
  signal: "SIGNAL",
};

export function toProvenanceClass(family: FusionEvidenceFamily): ProvenanceClass {
  return PROVENANCE_CLASS_BY_FUSION_FAMILY[family];
}

/**
 * Evidence Engine V2.1's `EvidenceFamily` and canonical
 * `SemanticEvidenceCategory` share the exact same value set by
 * construction — this is a type-level rename, not a value transformation,
 * kept as an explicit function (not just a type cast) so a future value
 * added to one side without the other fails to compile here first.
 */
export function toSemanticEvidenceCategory(family: EvidenceEngineFamily): SemanticEvidenceCategory {
  return family;
}

export function toDedupGroupId(family: ResearchEngineFamily): EvidenceDedupGroupId {
  return toEvidenceDedupGroupId(family.familyId);
}
