import "server-only";
import { getServerPersonalSummaryInput } from "@/features/personal-intelligence/service";
import { loadActiveAlertRuleFacts } from "@/features/intelligence-engine/actions";
import { buildWavjorIntelligenceContext } from "@/features/intelligence-engine/service";
import { resolveResearchRequestForFinding } from "@/features/research-engine/request-resolver";
import { peekCachedResearchResult } from "@/features/research-engine/service";
import { getCompressedMemoryForUser } from "@/features/memory-engine/integration";
import {
  resolveReasoningFindingSummary,
  resolveReasoningRequestForFinding,
} from "@/features/reasoning-engine/request-resolver";
import {
  computeReasoningCacheFingerprint,
  peekCachedReasoningResult,
  reasoningResultTtlMs,
  setCachedReasoningResult,
} from "@/features/reasoning-engine/cache";
import { runReasoning } from "@/features/reasoning-engine/orchestrator";
import type { ReasoningFindingSummary } from "@/features/reasoning-engine/types";
import type { ReasoningRequest } from "@/features/intelligence-engine/brain/types";
import type { ResearchResult } from "@/features/research-engine/types";
import type { CompressedMemoryContext } from "@/features/memory-engine/context";
import type { ReasoningResult } from "@/features/reasoning-engine/types";

/**
 * The Reasoning Engine's server-only production entry point (Phase 4B).
 * Never duplicates the Intelligence, Research, or Memory pipelines — this
 * module only RE-DERIVES the exact same `WavjorIntelligenceContext` the
 * Dashboard/Ask Wavjor already build (`buildWavjorIntelligenceContext()`),
 * PEEKS the Research Engine's own cache (`peekCachedResearchResult()`,
 * never `runRealResearch()`), and reads Memory only through
 * `memory-engine/integration.ts`'s `getCompressedMemoryForUser()` (never a
 * repository import). The deterministic Reasoning Orchestrator
 * (`runReasoning()`, Phase 4A) is the only thing that actually reasons;
 * this module's job is exclusively resolving real inputs for it and
 * caching its output.
 */

type ResolvedReasoningInputs = {
  findingId: string;
  request: ReasoningRequest;
  finding: ReasoningFindingSummary;
  researchResult: ResearchResult | null;
  memory: CompressedMemoryContext;
  fingerprint: string;
  now: string;
};

/**
 * Shared setup for both `peekReasoningStatusForFinding` and
 * `runReasoningForFinding` — re-derives the real `WavjorIntelligenceContext`
 * for the CURRENT session (`getServerPersonalSummaryInput()` already
 * resolves its own session internally, same as every other feature's
 * request-resolving action), resolves the real `ReasoningRequest`/finding
 * summary by `findingId`, peeks (never starts) research, and retrieves
 * bounded compressed memory for `userId`. Returns `null` for any "not
 * eligible right now" outcome — an absent finding, a finding reasoning
 * isn't required for, or no session data — an honest state, never a
 * fabricated one. `userId` is used ONLY for memory scoping — it is never
 * used to re-derive portfolio/watchlist facts for a DIFFERENT user than
 * the current session's own (`getServerPersonalSummaryInput()` never takes
 * a userId, by design — see that module's own doc comment).
 */
async function resolveReasoningInputs(
  userId: string,
  findingId: string,
): Promise<ResolvedReasoningInputs | null> {
  const now = new Date().toISOString();

  const personalInput = await getServerPersonalSummaryInput();
  if (!personalInput) return null;

  const activeAlertRules = await loadActiveAlertRuleFacts();
  const context = await buildWavjorIntelligenceContext({ ...personalInput, activeAlertRules });

  const request = resolveReasoningRequestForFinding(context, findingId);
  if (!request) return null;

  const finding = resolveReasoningFindingSummary(context, findingId);
  if (!finding) return null;

  // Research: read-only peek at whatever the Research Engine's own cache
  // already has — never `runRealResearch()`, never a connector, never a
  // new collection run. `null` (no request, or nothing cached yet) is an
  // honest state this function passes through unchanged; `peekCachedResearchResult`
  // itself already treats an expired cache entry as absent.
  const researchRequest = resolveResearchRequestForFinding(context, findingId);
  const researchResult = researchRequest ? peekCachedResearchResult(researchRequest) : null;

  // Memory: the one sanctioned integration helper
  // (`retrieveMemoryContext()` -> `buildMemoryContext()` ->
  // `compressMemoryContext()` internally) — never a repository import.
  // `getCompressedMemoryForUser` already never throws on its own (degrades
  // internally to an empty context), but this function defends again
  // anyway — a Memory outage must degrade to empty memory, never abort
  // resolving the rest of these inputs (request/finding/research), which
  // is what a bare propagated exception would otherwise do.
  let memory: CompressedMemoryContext;
  try {
    memory = await getCompressedMemoryForUser(userId, now);
  } catch (error) {
    console.error(
      "[reasoning-engine/service] getCompressedMemoryForUser failed — degrading to empty memory",
      error,
    );
    memory = { facts: [], retrievedAt: now };
  }

  const fingerprint = computeReasoningCacheFingerprint({
    findingId,
    reasoningDepth: request.reasoningDepth,
    researchCacheFingerprint: researchResult?.cacheFingerprint ?? null,
    memoryFacts: memory.facts.map((fact) => fact.text),
  });

  return { findingId, request, finding, researchResult, memory, fingerprint, now };
}

export type ReasoningStatusResult =
  | { status: "not-eligible" }
  | { status: "not-started" }
  | { status: "available"; result: ReasoningResult };

/**
 * Read-only status/result lookup — mirrors `research-engine/service.ts`'s
 * `peekCachedResearchResult()`'s own discipline exactly: never runs the
 * orchestrator, never triggers computation, never mutates the cache. Safe
 * to call opportunistically without risking an unexpected reasoning run.
 * Never throws — any failure (including Memory failing) degrades to
 * `"not-eligible"`.
 */
export async function peekReasoningStatusForFinding(
  userId: string,
  findingId: string,
): Promise<ReasoningStatusResult> {
  try {
    const resolved = await resolveReasoningInputs(userId, findingId);
    if (!resolved) return { status: "not-eligible" };

    const cached = peekCachedReasoningResult(resolved.fingerprint);
    if (cached) return { status: "available", result: cached };
    return { status: "not-started" };
  } catch (error) {
    console.error("[reasoning-engine/service] peekReasoningStatusForFinding failed", error);
    return { status: "not-eligible" };
  }
}

/**
 * The ONE production path that actually runs reasoning. Returns `null`
 * when the finding isn't eligible (absent, or reasoning not required) —
 * the same honest "nothing to run" outcome `resolveReasoningRequestForFinding`
 * itself would report; returns the real `ReasoningResult` (cached or
 * freshly computed) otherwise. The deterministic pipeline itself
 * (`runReasoning()`) already never throws (Phase 4A); the try/catch here
 * only guards the real-integration setup steps above it (session/context
 * resolution), so an unexpected failure anywhere in this function still
 * degrades to `null` rather than propagating to a caller.
 */
export async function runReasoningForFinding(
  userId: string,
  findingId: string,
): Promise<ReasoningResult | null> {
  try {
    const resolved = await resolveReasoningInputs(userId, findingId);
    if (!resolved) return null;

    const cached = peekCachedReasoningResult(resolved.fingerprint);
    if (cached) return cached;

    const result = runReasoning({
      request: resolved.request,
      finding: resolved.finding,
      researchResult: resolved.researchResult,
      // Phase 4B.1: `ResearchResult` now carries the real `evidence`/
      // `evidenceFamilies` arrays it was built from (never recollected or
      // reverified here). `?? []` is a conservative fallback only — for
      // `researchResult === null` (no research at all) and for a legacy/
      // malformed cached `ResearchResult` that predates this field (an
      // `undefined` on an object that otherwise satisfies the type at
      // runtime, e.g. from an older cache entry) — never for a real result,
      // which always has real arrays here (possibly empty ones).
      // `causal-boundaries.ts`/`time-horizon.ts` still degrade gracefully
      // (never crash, never fabricate — freshness conservatively resolves
      // to `STALE`) if an evidence id still can't be resolved to a real item.
      evidence: resolved.researchResult?.evidence ?? [],
      families: resolved.researchResult?.evidenceFamilies ?? [],
      memory: resolved.memory,
      now: resolved.now,
    });

    const ttl = reasoningResultTtlMs(result.expiresAt, resolved.now);
    if (ttl > 0) setCachedReasoningResult(resolved.fingerprint, result, ttl);

    return result;
  } catch (error) {
    console.error("[reasoning-engine/service] runReasoningForFinding failed", error);
    return null;
  }
}
