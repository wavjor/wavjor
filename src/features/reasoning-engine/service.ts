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
import {
  getLatestReasoningResult,
  saveReasoningResult,
} from "@/features/reasoning-engine/persistence";
import {
  recordReasoningEvent,
  recordReasoningOutcome,
} from "@/features/reasoning-engine/observability";
import { DEV_PREVIEW_USER } from "@/lib/dev-preview";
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
  /** True only when `getCompressedMemoryForUser` threw and this function degraded to an empty context — observability-only signal (Phase 4D.3), never read by the pipeline itself. */
  memoryDegraded: boolean;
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
  let memoryDegraded = false;
  try {
    memory = await getCompressedMemoryForUser(userId, now);
  } catch (error) {
    console.error(
      "[reasoning-engine/service] getCompressedMemoryForUser failed — degrading to empty memory",
      error,
    );
    memory = { facts: [], retrievedAt: now };
    memoryDegraded = true;
  }

  const fingerprint = computeReasoningCacheFingerprint({
    findingId,
    reasoningDepth: request.reasoningDepth,
    researchCacheFingerprint: researchResult?.cacheFingerprint ?? null,
    memoryFacts: memory.facts.map((fact) => fact.text),
  });

  return { findingId, request, finding, researchResult, memory, memoryDegraded, fingerprint, now };
}

/** Shared cache-peek + `REASONING_CACHE_HIT` emission — used by both the peek and run production paths so the event fires exactly once per real cache hit, never duplicated. */
function peekInMemoryCacheWithEvent(
  resolved: ResolvedReasoningInputs,
  userId: string,
  isDevPreview: boolean,
): ReasoningResult | null {
  const cached = peekCachedReasoningResult(resolved.fingerprint);
  if (cached) {
    recordReasoningEvent({
      type: "REASONING_CACHE_HIT",
      timestamp: new Date().toISOString(),
      userId,
      isDevPreview,
      findingId: resolved.findingId,
      mode: cached.mode,
      status: cached.status,
      confidenceTier: cached.confidence.tier,
    });
  }
  return cached;
}

export type ReasoningStatusResult =
  | { status: "not-eligible" }
  | { status: "not-started" }
  | { status: "available"; result: ReasoningResult };

/**
 * Read-only persistence hydration (Phase 4D.1) — the ONLY thing that reads
 * `persistence.ts`. Deliberately never touched for the dev-preview demo
 * user: there is no real Supabase auth session in dev-preview mode (no
 * cookie-bound `auth.uid()`), so a persisted-row read would either see
 * nothing (RLS) or a write would violate the `profiles` foreign key — the
 * same "never silently reads/writes the demo account" discipline every
 * other Supabase-backed feature in this codebase already follows. Returns
 * the latest still-valid (non-expired) persisted result for this
 * user+finding, if any, and opportunistically re-populates the in-memory
 * cache so a subsequent call in the same process stays on the fast path —
 * never mutates the result itself. Never throws: a persistence outage here
 * degrades to `null`, exactly like a real cache miss.
 */
async function hydrateFromPersistence(
  userId: string,
  resolved: ResolvedReasoningInputs,
): Promise<ReasoningResult | null> {
  if (userId === DEV_PREVIEW_USER.id) return null;
  try {
    const persisted = await getLatestReasoningResult(userId, resolved.findingId, resolved.now);
    if (!persisted) return null;
    const ttl = reasoningResultTtlMs(persisted.expiresAt, resolved.now);
    if (ttl > 0) setCachedReasoningResult(resolved.fingerprint, persisted, ttl);
    recordReasoningEvent({
      type: "REASONING_PERSISTED_HIT",
      timestamp: new Date().toISOString(),
      userId,
      // Guaranteed false here — the dev-preview id already returned above.
      isDevPreview: false,
      findingId: resolved.findingId,
      mode: persisted.mode,
      status: persisted.status,
      confidenceTier: persisted.confidence.tier,
    });
    return persisted;
  } catch (error) {
    console.error(
      "[reasoning-engine/service] getLatestReasoningResult failed — continuing without persisted hydration",
      error,
    );
    return null;
  }
}

/**
 * Best-effort persistence write — never lets a storage failure turn an
 * already-valid, already-returned `ReasoningResult` into an error. `FAILED`
 * results are never persisted (nothing useful to retrieve later); every
 * other status the orchestrator actually produces (`COMPLETED`/`PARTIAL`/
 * `INSUFFICIENT_EVIDENCE`/`CONFLICTING_EVIDENCE`/`NO_REASONING_NEEDED`) is.
 */
async function persistSafely(userId: string, result: ReasoningResult): Promise<void> {
  if (userId === DEV_PREVIEW_USER.id) return;
  if (result.status === "FAILED") return;
  try {
    await saveReasoningResult(userId, result);
  } catch (error) {
    console.error(
      "[reasoning-engine/service] saveReasoningResult failed — continuing with the computed result",
      error,
    );
    recordReasoningEvent({
      type: "REASONING_PERSISTENCE_FAILED",
      timestamp: new Date().toISOString(),
      userId,
      // Guaranteed false here — the dev-preview id already returned above.
      isDevPreview: false,
      findingId: result.findingId,
      resultStatus: result.status,
    });
  }
}

/**
 * Read-only status/result lookup — mirrors `research-engine/service.ts`'s
 * `peekCachedResearchResult()`'s own discipline exactly: never runs the
 * orchestrator, never mutates a persisted row. On an in-memory cache miss,
 * it now also peeks durable persistence (Phase 4D.1's `hydrateFromPersistence`)
 * before falling back to `"not-started"` — still never triggers computation.
 * Safe to call opportunistically without risking an unexpected reasoning
 * run. Never throws — any failure (including Memory failing) degrades to
 * `"not-eligible"`.
 */
export async function peekReasoningStatusForFinding(
  userId: string,
  findingId: string,
): Promise<ReasoningStatusResult> {
  const isDevPreview = userId === DEV_PREVIEW_USER.id;
  try {
    const resolved = await resolveReasoningInputs(userId, findingId);
    recordReasoningEvent({
      type: "REASONING_REQUESTED",
      timestamp: new Date().toISOString(),
      userId,
      isDevPreview,
      findingId,
      entryPoint: "peek",
      eligible: resolved !== null,
    });
    if (!resolved) return { status: "not-eligible" };

    const cached = peekInMemoryCacheWithEvent(resolved, userId, isDevPreview);
    if (cached) return { status: "available", result: cached };

    const persisted = await hydrateFromPersistence(userId, resolved);
    if (persisted) return { status: "available", result: persisted };

    return { status: "not-started" };
  } catch (error) {
    console.error("[reasoning-engine/service] peekReasoningStatusForFinding failed", error);
    recordReasoningEvent({
      type: "REASONING_FAILED",
      timestamp: new Date().toISOString(),
      userId,
      isDevPreview,
      findingId,
      stage: "RESOLVE_INPUTS",
      durationMs: null,
      mode: null,
      deterministicVersion: null,
    });
    return { status: "not-eligible" };
  }
}

/**
 * The ONE production path that actually runs reasoning. Returns `null`
 * when the finding isn't eligible (absent, or reasoning not required) —
 * the same honest "nothing to run" outcome `resolveReasoningRequestForFinding`
 * itself would report; returns the real `ReasoningResult` (cached,
 * persisted, or freshly computed) otherwise. The deterministic pipeline
 * itself (`runReasoning()`) already never throws (Phase 4A); the try/catch
 * here only guards the real-integration setup steps above it (session/
 * context resolution), so an unexpected failure anywhere in this function
 * still degrades to `null` rather than propagating to a caller.
 *
 * Phase 4D.1: cache remains the fast path. Only on a cache miss does this
 * function peek durable persistence for a still-valid prior result
 * (`hydrateFromPersistence`) before falling back to actually running the
 * orchestrator — and a freshly-computed result is persisted afterward
 * (`persistSafely`), best-effort, never turning a valid run into a failure.
 */
export async function runReasoningForFinding(
  userId: string,
  findingId: string,
): Promise<ReasoningResult | null> {
  const isDevPreview = userId === DEV_PREVIEW_USER.id;
  try {
    const resolved = await resolveReasoningInputs(userId, findingId);
    recordReasoningEvent({
      type: "REASONING_REQUESTED",
      timestamp: new Date().toISOString(),
      userId,
      isDevPreview,
      findingId,
      entryPoint: "start",
      eligible: resolved !== null,
    });
    if (!resolved) return null;

    const cached = peekInMemoryCacheWithEvent(resolved, userId, isDevPreview);
    if (cached) return cached;

    const persisted = await hydrateFromPersistence(userId, resolved);
    if (persisted) return persisted;

    recordReasoningEvent({
      type: "REASONING_STARTED",
      timestamp: new Date().toISOString(),
      userId,
      isDevPreview,
      findingId,
      requestedDepth: resolved.request.reasoningDepth,
      researchAvailable: resolved.researchResult !== null,
      memoryDegraded: resolved.memoryDegraded,
    });

    const startedAt = Date.now();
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
    const durationMs = Date.now() - startedAt;
    recordReasoningOutcome(result, { userId, isDevPreview, durationMs });

    const ttl = reasoningResultTtlMs(result.expiresAt, resolved.now);
    if (ttl > 0) setCachedReasoningResult(resolved.fingerprint, result, ttl);

    await persistSafely(userId, result);

    return result;
  } catch (error) {
    console.error("[reasoning-engine/service] runReasoningForFinding failed", error);
    recordReasoningEvent({
      type: "REASONING_FAILED",
      timestamp: new Date().toISOString(),
      userId,
      isDevPreview,
      findingId,
      stage: "RESOLVE_INPUTS",
      durationMs: null,
      mode: null,
      deterministicVersion: null,
    });
    return null;
  }
}
