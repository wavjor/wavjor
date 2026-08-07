import type { WavjorIntelligenceContext } from "@/features/intelligence-engine/types";
import type { ResearchRequest } from "@/features/research-engine/types";

/**
 * Phase 2C.3 — the ONLY way a `ResearchRequest` is ever obtained for a
 * given `findingId` outside a test fixture. A pure lookup into a
 * `WavjorIntelligenceContext` the caller already built server-side (via
 * `buildWavjorIntelligenceContext()`) from real Intelligence Context —
 * never a parameter a client can shape. `research-engine/actions.ts` is
 * the only caller: it builds `context` itself from the session's own real
 * portfolio/watchlist/alert data, then passes it here with a plain
 * `findingId: string` — the one client-suppliable value — so a
 * `ResearchRequest` can never be forged, only ever re-derived from what the
 * Brain itself already decided about that finding.
 *
 * Returns `null` for a `findingId` the current Brain run doesn't recognize
 * (a stale/expired finding, or a finding that belongs to a different user's
 * context) or when the Brain didn't run at all (`context.brain === null`) —
 * both honest "no request" outcomes, never a fabricated one.
 */
export function resolveResearchRequestForFinding(
  context: WavjorIntelligenceContext,
  findingId: string,
): ResearchRequest | null {
  if (!context.brain) return null;
  return context.brain.researchRequests.find((request) => request.findingId === findingId) ?? null;
}
