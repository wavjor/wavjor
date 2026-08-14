import { EVIDENCE_FAMILIES } from "@/features/evidence-engine/types";
import type { EvidenceBundle, EvidenceFamily, EvidenceItem } from "@/features/evidence-engine/types";

/**
 * Evidence Engine V2.1 Phase 30/31/45 — a deterministic, template-based "why
 * Wavjor believes this" projection over an `EvidenceBundle`. Explicitly NOT
 * LLM-generated (no provider call, no free text generation) — every string
 * here is built from the bundle's own `title`/`summary` fields, which the
 * adapters already wrote in plain language. This is a presentation-layer
 * convenience, not a new source of truth; `ai-analysis/` remains the only
 * place a model may ever explain evidence in its own words, and even then
 * only by reading this same bundle, never inventing a fact absent from it.
 *
 * Bucketing rule (never a confidence/agreement score — that's V2.2's job):
 * - STRONG_EVIDENCE: SUPPORTIVE items with strength band STRONG/VERY_STRONG
 *   and freshness FRESH/AGING (a stale strong reading isn't "strong" right now).
 * - SUPPORTING: every other SUPPORTIVE or NEUTRAL item with real freshness.
 * - CONTRADICTING: every CONTRADICTORY item, regardless of strength — a
 *   contradiction is worth surfacing even when weak (Phase 36).
 * - MISSING: every family in `EVIDENCE_FAMILIES` absent from the bundle
 *   entirely (Phase 35 — presented as an honest gap, never a negative).
 */
export type EvidencePresentationBucket = "STRONG_EVIDENCE" | "SUPPORTING" | "CONTRADICTING" | "MISSING";

export type EvidencePresentationLine = {
  bucket: EvidencePresentationBucket;
  family: EvidenceFamily;
  text: string;
};

export type EvidencePresentation = {
  strongEvidence: EvidencePresentationLine[];
  supporting: EvidencePresentationLine[];
  contradicting: EvidencePresentationLine[];
  missing: EvidencePresentationLine[];
};

function isStale(item: EvidenceItem): boolean {
  return item.freshness === "STALE" || item.freshness === "EXPIRED" || item.freshness === "UNKNOWN";
}

function isStrong(item: EvidenceItem): boolean {
  return item.strength.band === "STRONG" || item.strength.band === "VERY_STRONG";
}

export function buildEvidencePresentation(bundle: EvidenceBundle): EvidencePresentation {
  const strongEvidence: EvidencePresentationLine[] = [];
  const supporting: EvidencePresentationLine[] = [];
  const contradicting: EvidencePresentationLine[] = [];

  for (const item of bundle.items) {
    const line: EvidencePresentationLine = { bucket: "SUPPORTING", family: item.family, text: item.summary };

    if (item.direction === "CONTRADICTORY") {
      contradicting.push({ ...line, bucket: "CONTRADICTING" });
    } else if (item.direction === "SUPPORTIVE" && isStrong(item) && !isStale(item)) {
      strongEvidence.push({ ...line, bucket: "STRONG_EVIDENCE" });
    } else if (item.direction === "SUPPORTIVE" || item.direction === "NEUTRAL") {
      supporting.push(line);
    }
  }

  const missing: EvidencePresentationLine[] = bundle.coverage.unavailableFamilies.map((family) => ({
    bucket: "MISSING",
    family,
    text: `No ${familyLabel(family)} evidence available.`,
  }));

  return { strongEvidence, supporting, contradicting, missing };
}

const FAMILY_LABEL: Record<EvidenceFamily, string> = {
  PRICE_MOMENTUM: "price momentum",
  VOLUME_LIQUIDITY: "volume",
  VOLATILITY: "volatility",
  RELATIVE_STRENGTH: "relative strength",
  SECTOR_PEER: "sector",
  FUNDAMENTAL: "fundamental",
  NEWS_CATALYST: "news",
  MACRO: "macro",
  MARKET_REGIME: "market regime",
  HISTORICAL_BEHAVIOR: "historical behavior",
  PORTFOLIO_PERSONAL: "personal",
};

function familyLabel(family: EvidenceFamily): string {
  return FAMILY_LABEL[family] ?? family.toLowerCase();
}

/** Never used at runtime for logic — kept for callers that want to iterate the full family set alongside a presentation, e.g. a coverage checklist UI. */
export const ALL_EVIDENCE_FAMILIES = EVIDENCE_FAMILIES;
