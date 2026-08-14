import type { EvidenceItem } from "@/features/evidence-engine/types";

/**
 * Evidence Engine V2.1 Phase 22 — identity-based dedup. Every adapter
 * already builds a deterministic `id` (`<family>:<kind>:<assetSymbol|scope>:
 * ...`), so real duplicates only arise when the same upstream fact reaches
 * the collector twice (e.g. a caller accidentally passing the same
 * `CauseSnapshot` in via two code paths) — never from "these are similar
 * evidence," which would risk collapsing genuinely independent families
 * (Phase 21's rule lives in the adapters' family-mapping tables, not here).
 *
 * Ties are broken by freshness recency (`observedAt`, newest wins) — an
 * exact-id collision should be extremely rare and only ever represents the
 * same real-world fact re-observed, never two different facts.
 */
export function dedupeEvidence(items: EvidenceItem[]): EvidenceItem[] {
  const byId = new Map<string, EvidenceItem>();
  for (const item of items) {
    const existing = byId.get(item.id);
    if (!existing || new Date(item.observedAt).getTime() > new Date(existing.observedAt).getTime()) {
      byId.set(item.id, item);
    }
  }
  return Array.from(byId.values());
}
