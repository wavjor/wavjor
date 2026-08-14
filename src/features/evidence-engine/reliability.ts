import { isEvidentiaryProvenance, type SourceProvenanceStatus } from "@/features/research-engine/types";
import type { EvidenceReliabilityBand, EvidenceSourceType } from "@/features/evidence-engine/types";

/**
 * Evidence Engine V2.1 Phase 5 — deterministic source/provenance quality.
 * Never assigned `HIGH` merely because data came from an API — the base
 * band is a property of the SOURCE TYPE itself (direct market price data
 * and official primary sources start `HIGH`; a derived/computed metric or
 * secondary news reporting starts `MEDIUM`; first-party user-owned data —
 * the user's own portfolio/profile — is `HIGH`, since it is not a
 * secondary/uncorroborated read of anything), then downgraded one band for
 * any non-evidentiary provenance (`FALLBACK`/`MOCK`/`ILLUSTRATIVE`), and
 * forced to `UNKNOWN` whenever provenance itself is `UNAVAILABLE` — an
 * honest "we don't know" rather than a guessed floor.
 */

const BASE_RELIABILITY_BY_SOURCE_TYPE: Record<EvidenceSourceType, EvidenceReliabilityBand> = {
  MARKET_DATA: "HIGH",
  COMPANY_PRIMARY: "HIGH",
  MACRO_PRIMARY: "HIGH",
  PORTFOLIO_CONTEXT: "HIGH",
  USER_PROFILE: "HIGH",
  DERIVED_ANALYTIC: "MEDIUM",
  NEWS_SECONDARY: "MEDIUM",
};

function downgrade(band: EvidenceReliabilityBand): EvidenceReliabilityBand {
  if (band === "HIGH") return "MEDIUM";
  if (band === "MEDIUM") return "LOW";
  return band;
}

export function deriveReliability(
  sourceType: EvidenceSourceType,
  provenance: SourceProvenanceStatus,
): EvidenceReliabilityBand {
  if (provenance === "UNAVAILABLE") return "UNKNOWN";
  const base = BASE_RELIABILITY_BY_SOURCE_TYPE[sourceType];
  return isEvidentiaryProvenance(provenance) ? base : downgrade(base);
}
