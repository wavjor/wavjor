import type { EvidenceStrength, EvidenceStrengthBand } from "@/features/evidence-engine/types";

/**
 * Evidence Engine V2.1 Phase 4 — deterministic strength banding. "How
 * strongly does this evidence support its own claim" — never a proxy for
 * source reliability (kept fully separate, see `reliability.ts`). Score is
 * always 0-100, clamped; band boundaries are shared across every family so
 * "STRONG" means the same thing regardless of which adapter produced it.
 */
export function strengthFromScore(rawScore: number): EvidenceStrength {
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));
  const band: EvidenceStrengthBand =
    score >= 80 ? "VERY_STRONG" : score >= 60 ? "STRONG" : score >= 40 ? "MODERATE" : score >= 20 ? "WEAK" : "VERY_WEAK";
  return { score, band };
}
