import type { ResearchResult } from "@/features/research-engine/types";

type CacheEntry = { result: ResearchResult; expiresAt: number };

/**
 * The Research Engine's Phase 2A cache — a single in-memory `Map`, the same
 * shape/discipline as `ai-analysis/service.ts`'s existing per-operation
 * caches (`assetCache`, `portfolioCache`, `intelligenceStoryCache`, etc.).
 * No persistence, no cross-process sharing — matches this phase's "no
 * Supabase, no migrations" constraint exactly. A `ResearchResult` is never
 * served past its own `expiresAt`: an expired entry is evicted on read, not
 * merely ignored, so the map doesn't grow unbounded with dead entries.
 */
const researchResultCache = new Map<string, CacheEntry>();

export function getCachedResult(fingerprint: string): ResearchResult | null {
  const entry = researchResultCache.get(fingerprint);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    researchResultCache.delete(fingerprint);
    return null;
  }
  return entry.result;
}

export function setCachedResult(fingerprint: string, result: ResearchResult, ttlMs: number): void {
  researchResultCache.set(fingerprint, { result, expiresAt: Date.now() + ttlMs });
}

/** Test-only reset — a shared module-level `Map` would otherwise leak state across test cases within the same file/process. Never called from production code. */
export function clearResearchCache(): void {
  researchResultCache.clear();
}
