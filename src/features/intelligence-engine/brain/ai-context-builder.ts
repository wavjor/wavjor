import type { SignalEvidence } from "@/features/intelligence-engine/types";
import type { AiReadyFinding, RankedFinding } from "@/features/intelligence-engine/brain/types";

/** Deterministic caps — the AI layer never sees more than this, regardless of how much evidence a compound/conflict finding accumulated from its constituents. */
const MAX_EVIDENCE_ITEMS = 6;
const MAX_SUMMARY_LENGTH = 800;

function dedupeEvidence(evidence: SignalEvidence[]): SignalEvidence[] {
  const seen = new Set<string>();
  const deduped: SignalEvidence[] = [];
  for (const item of evidence) {
    const key = `${item.metric}:${item.value}:${item.source}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }
  return deduped;
}

/**
 * The AI Context Builder (accepted Phase 1 architecture, section 12).
 * Consumes one already-selected `RankedFinding` — it never ranks, never
 * selects, never fetches. Produces the smallest complete payload an
 * `AiProvider` needs: no full portfolio, no unrelated signals, no raw
 * Evidence Graph, no database records.
 */
export function buildAiReadyFinding(entry: RankedFinding): AiReadyFinding {
  const { finding } = entry;
  return {
    headline: finding.headline,
    summary: finding.summary.slice(0, MAX_SUMMARY_LENGTH),
    evidence: dedupeEvidence(finding.evidence).slice(0, MAX_EVIDENCE_ITEMS),
    confidence: finding.confidence,
    priorityBand: finding.priorityBand,
    kind: entry.kind,
  };
}
