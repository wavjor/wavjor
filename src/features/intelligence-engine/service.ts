import "server-only";
import { buildIntelligenceFacts } from "@/features/intelligence-engine/fact-builder";
import { runAllEvaluators } from "@/features/intelligence-engine/evaluators";
import { buildStories } from "@/features/intelligence-engine/story-engine";
import { runBrain } from "@/features/intelligence-engine/brain/brain";
import { buildFusedSituationsResult } from "@/features/intelligence-fusion/builder";
import type { FusedSituation, FusionAvailabilityMeta } from "@/features/intelligence-fusion/types";
import { buildCauseAttributions } from "@/features/cause-attribution/builder";
import type { CauseAttributionResult } from "@/features/cause-attribution/types";

/** The honest "nothing confirmed" state — never a fabricated "evidence exists" default. */
const EMPTY_FUSION_META: FusionAvailabilityMeta = {
  hasVerifiedLiveEventEvidence: false,
  hasSimulatedEventEvidence: false,
  hasMacroEvidence: false,
};
import { peekCachedResearchResult } from "@/features/research-engine/service";
import {
  peekReasoningAvailability,
  peekReasoningResultFromContext,
  type ReasoningAvailability,
} from "@/features/reasoning-engine/availability";
import type { IntelligenceFactsInput } from "@/features/intelligence-engine/fact-builder";
import type { WavjorIntelligenceContext } from "@/features/intelligence-engine/types";
import type {
  BrainOutput,
  NextConsiderationCandidate,
  UserModel,
} from "@/features/intelligence-engine/brain/types";
import type { CompressedMemoryContext } from "@/features/memory-engine/context";
import type {
  PersonalContextBrainFinding,
  PersonalContextIntelligenceStory,
  PersonalContextNextConsideration,
  PersonalContextReasoningFinding,
  PersonalContextResearchFinding,
} from "@/features/ai-analysis/types";

/** Section 26 — "the dashboard should show only the highest-value 3-5 stories." */
const MAX_CONTEXT_STORIES = 5;

export type BuildWavjorIntelligenceContextOptions = {
  /**
   * Phase 3D — Memory-derived relevance input for the Brain's Relevance
   * Adjustment step (`applyUserModelRelevance()`), resolved by the caller
   * via `memory-engine/integration.ts`'s `getMemoryContextForUser()` +
   * `intelligence-engine/brain/memory-hydration.ts`'s
   * `hydrateUserModelFromMemory()` — this function never reads Memory
   * itself. `undefined`/`null`/omitted are all identical: `applyUserModelRelevance`'s
   * own `!userModel` branch is the exact same "same array, same order, zero
   * adjustments" identity path as before this option existed, so a caller
   * with no Memory available (or one that fails to resolve it) gets
   * byte-for-byte today's behavior, never a degraded/different one.
   */
  userModel?: UserModel | null;
};

/**
 * The Wavjor Intelligence Engine's single orchestration entry point (section
 * 4's full pipeline): Fact Builder -> Signal Engine (12 evaluators) ->
 * Priority Engine (scoring baked into each signal already, via
 * `finalizeSignal()`) -> suppression -> Story Engine. Entirely deterministic
 * — no AI call happens here; AI interpretation is a separate, optional
 * per-story step (`explainIntelligenceStory` on `AiProvider`) a caller may
 * layer on top, never baked into this function. This is what both the
 * Dashboard and Ask Wavjor must call instead of independently recomputing
 * intelligence (section 29).
 */
export async function buildWavjorIntelligenceContext(
  input: IntelligenceFactsInput,
  options: BuildWavjorIntelligenceContextOptions = {},
): Promise<WavjorIntelligenceContext> {
  const facts = await buildIntelligenceFacts(input);
  const allSignals = runAllEvaluators(facts);

  // Section 24 — suppression: anything below the confidence floor or the
  // 40-point priority floor never reaches a story or the returned signal
  // list at all.
  const activeSignals = allSignals
    .filter((signal) => signal.status === "active")
    .sort((a, b) => b.priority - a.priority);

  const stories = buildStories(activeSignals).slice(0, MAX_CONTEXT_STORIES);

  // The Brain (Phase 1 + Phase 1.5) — a pure, synchronous, in-memory
  // extension over the exact `activeSignals`/`stories` V1 already computed
  // above (see `runBrain()`'s own doc comment: no Supabase/FMP/AI call
  // anywhere in it). Deliberately isolated in its own try/catch: an
  // unexpected Brain failure must never take down the whole context or hide
  // the real V1 `stories`/`signals` a caller already has — it only ever
  // degrades `brain` to `null`. `options.userModel` (Phase 3D) only ever
  // changes the RELEVANCE ORDERING `runBrain()`'s own Relevance Adjustment
  // step produces internally — it never reaches the Fact Builder/evaluators/
  // Story Engine above, so it can never alter a factual signal, a
  // confidence score, or a priority band, only the order compound/conflict
  // findings are ranked in.
  let brain: BrainOutput | null = null;
  try {
    brain = runBrain({ signals: activeSignals, stories, userModel: options.userModel ?? null });
  } catch (error) {
    console.error(
      "[intelligence-engine/service] runBrain() failed — degrading to brain: null, V1 stories/signals are unaffected",
      error,
    );
  }

  // Phase 5H — Intelligence Fusion, a pure sibling pass over the SAME
  // already-built `facts` (5B–5G families + relationship graph) and the
  // SAME `activeSignals` — zero additional provider calls, no second fact
  // build, no circularity (evaluators/Brain above never see Fusion's
  // output). Same isolation discipline as `brain`: an unexpected Fusion
  // failure degrades to `[]`, never takes down the context.
  let fusedSituations: FusedSituation[] = [];
  let fusionMeta: FusionAvailabilityMeta = EMPTY_FUSION_META;
  try {
    const result = buildFusedSituationsResult(facts, activeSignals);
    fusedSituations = result.situations;
    fusionMeta = result.meta;
  } catch (error) {
    console.error(
      "[intelligence-engine/service] buildFusedSituationsResult() failed — degrading to fusedSituations: [], stories/signals/brain are unaffected",
      error,
    );
  }

  // Market Intelligence V2 Phase 3 — Cause Attribution, a pure sibling pass
  // over Fusion's own `fusedSituations` plus the SAME already-built
  // `facts` (financialEvents/marketFacts/sectorFacts) — zero additional
  // provider calls, no second Fusion run. Same isolation discipline as
  // `brain`/Fusion above: an unexpected failure degrades to `[]`, never
  // takes down the context, and a Fusion failure above (fusedSituations
  // already `[]`) simply produces zero cause results, never a crash.
  let causeAttributions: CauseAttributionResult[] = [];
  try {
    causeAttributions = buildCauseAttributions(fusedSituations, {
      financialEvents: facts.financialEvents,
      marketFacts: facts.marketFacts,
      sectorFacts: facts.sectorFacts,
    });
  } catch (error) {
    console.error(
      "[intelligence-engine/service] buildCauseAttributions() failed — degrading to causeAttributions: [], stories/signals/brain/fusedSituations are unaffected",
      error,
    );
  }

  return {
    stories,
    signals: activeSignals,
    generatedAt: new Date().toISOString(),
    brain,
    fusedSituations,
    fusionMeta,
    causeAttributions,
  };
}

/** How many compound/conflict findings ever reach an `AiProvider` — same "compact by construction" discipline as `MAX_CONTEXT_STORIES`, never the full Brain `ranked` list. */
const MAX_CONTEXT_BRAIN_FINDINGS = 5;

/** Compresses the Brain's own already-ranked, already-suppression-filtered compound/conflict findings into the minimal `PersonalContextBrainFinding` shape — never the full `CompoundFinding`/`ConflictFinding` (drops signalIds/entity/evidence/storyIds), and never the Evidence Graph. */
function compressBrainFindings(brain: BrainOutput): PersonalContextBrainFinding[] {
  return brain.ranked
    .filter(
      (entry) => !entry.suppressed && (entry.kind === "compound" || entry.kind === "conflict"),
    )
    .slice(0, MAX_CONTEXT_BRAIN_FINDINGS)
    .map((entry) => ({
      kind: entry.kind as "compound" | "conflict",
      headline: entry.finding.headline,
      summary: entry.finding.summary,
      priorityBand: entry.finding.priorityBand as "HIGH" | "MEDIUM" | "LOW",
      confidence: entry.finding.confidence,
    }));
}

/** Compresses the Brain's single selected Next Consideration into its minimal content-only shape — see `PersonalContextNextConsideration`'s own doc comment for exactly what's dropped and why. */
function compressNextConsideration(
  candidate: NextConsiderationCandidate | null,
): PersonalContextNextConsideration | null {
  if (!candidate) return null;
  return {
    category: candidate.category,
    headline: candidate.headline,
    rationale: candidate.rationale,
  };
}

/**
 * Phase 2C.3 — reads whatever the Research Engine's own cache already has
 * (`peekCachedResearchResult()`, `research-engine/service.ts`) for every
 * `researchRequired` request the Brain produced, WITHOUT ever starting a new
 * research run — same read-only discipline as the Dashboard's own
 * `getResearchStatusForFindingAction()`. This is the one and only place Ask
 * Wavjor's context picks up research results, so it's always reading the
 * exact same `ResearchResult` the Dashboard/drawer would show for that
 * finding, never a second, independently-computed one.
 */
export function compressResearchFindings(brain: BrainOutput): PersonalContextResearchFinding[] {
  const findings: PersonalContextResearchFinding[] = [];
  for (const request of brain.researchRequests) {
    if (!request.researchRequired) continue;
    const result = peekCachedResearchResult(request);
    if (!result) continue;
    findings.push({
      findingId: request.findingId,
      question: result.question,
      status: result.status,
      confidenceTier: result.confidence.tier,
      evidenceSummary: result.evidenceSummary,
      sourceCount: result.sourceCount,
      independentSourceCount: result.independentSourceCount,
      contradictionCount: result.contradictions.length,
      hypothesisCount: result.hypotheses.length,
    });
  }
  return findings;
}

/** Section 5 — "max 2 alternative conclusions" for Ask Wavjor's compressed context, see `PersonalContextReasoningFinding`'s own doc comment. */
const MAX_CONTEXT_REASONING_ALTERNATIVES = 2;

/**
 * Phase 4C — reads whatever the Reasoning Engine's own cache already has
 * (`reasoning-engine/availability.ts`'s `peekReasoningResultFromContext()`)
 * for every `reasoningRequired` request the Brain produced, WITHOUT ever
 * starting a new reasoning run — same read-only discipline as
 * `compressResearchFindings` above, and the same discipline the Dashboard's
 * own `getWavjorIntelligenceAction` uses for its `reasoning` availability
 * map. This is the one and only place Ask Wavjor's context picks up
 * reasoning results, so it's always reading the exact same `ReasoningResult`
 * the Dashboard/drawer would show for that finding, never a second,
 * independently-computed one. `memory` must be the SAME `CompressedMemoryContext`
 * the caller already fetched for this request — a different one would
 * compute a different cache fingerprint and silently miss a real cached
 * result.
 */
export function compressReasoningFindings(
  context: WavjorIntelligenceContext,
  memory: CompressedMemoryContext,
): PersonalContextReasoningFinding[] {
  if (!context.brain) return [];
  const findings: PersonalContextReasoningFinding[] = [];
  for (const request of context.brain.reasoningRequests) {
    if (!request.reasoningRequired) continue;
    const result = peekReasoningResultFromContext(context, request.findingId, memory);
    if (!result) continue;
    findings.push({
      findingId: request.findingId,
      status: result.status,
      primaryConclusion: result.primaryConclusion?.statement ?? null,
      alternativeConclusions: result.alternativeConclusions
        .slice(0, MAX_CONTEXT_REASONING_ALTERNATIVES)
        .map((conclusion) => conclusion.statement),
      confidenceTier: result.confidence.tier,
      uncertaintyLevel: result.uncertainty.level,
      timeHorizon: result.timeHorizon,
      nextConsideration: result.nextConsideration,
    });
  }
  return findings;
}

/** Phase 4C — per-`findingId` reasoning availability, cache/status peeking only. See `reasoning-engine/availability.ts`'s own doc comment for why this never re-derives a second `WavjorIntelligenceContext`/Brain run. Re-exported by `actions.ts` for its Dashboard-facing callers. */
export type ReasoningAvailabilityMap = Record<string, ReasoningAvailability>;

/**
 * Phase 4C — cheap, cache-only reasoning availability for every finding the
 * Brain decided reasoning is required for, reusing the `context`/`memory`
 * the caller already built THIS request. Never starts a reasoning run
 * (`peekReasoningAvailability` only ever peeks a cache) and never recomputes
 * the Intelligence Engine/Brain a second time. A finding absent from this
 * map (Brain didn't run, or reasoning isn't required for it) should be
 * treated as `NOT_ELIGIBLE` by a caller. Lives here (not in `actions.ts`,
 * a `"use server"` file) because Next.js requires every function a `"use
 * server"` module exports to be async — this is a plain, synchronous
 * function, so `actions.ts` only calls it internally, never re-exports it as
 * a value.
 */
export function buildReasoningAvailabilityMap(
  context: WavjorIntelligenceContext,
  memory: CompressedMemoryContext,
): ReasoningAvailabilityMap {
  if (!context.brain) return {};
  const availability: ReasoningAvailabilityMap = {};
  for (const request of context.brain.reasoningRequests) {
    if (!request.reasoningRequired) continue;
    availability[request.findingId] = peekReasoningAvailability(context, request.findingId, memory);
  }
  return availability;
}

export type IntelligenceContextSummaries = {
  intelligenceStories?: PersonalContextIntelligenceStory[];
  brainFindings?: PersonalContextBrainFinding[];
  nextConsideration?: PersonalContextNextConsideration | null;
  researchFindings?: PersonalContextResearchFinding[];
  reasoningFindings?: PersonalContextReasoningFinding[];
};

/**
 * Section 29 — the shared helper both Ask Wavjor (`features/ai-chat/actions.ts`)
 * and the Personal AI Briefing (`features/personal-intelligence/actions.ts`)
 * use to fold real Wavjor Intelligence output into the
 * `PersonalIntelligenceContext` they hand to an `AiProvider`, so neither
 * duplicates this mapping and both stay grounded in the exact same engine
 * output the Dashboard shows. `activeAlertRules` defaults to `[]` for these
 * secondary-enrichment callers (unlike the Dashboard's own
 * `getWavjorIntelligenceAction()`, which fetches real rows) — every other
 * fact is still real, this only narrows one novelty input.
 *
 * As of the Brain integration, this makes exactly ONE
 * `buildWavjorIntelligenceContext()` call (no second Intelligence Engine/
 * Brain run) and derives five compressed views from its single result:
 * plain-story summaries (unchanged), compound/conflict finding summaries,
 * the primary Next Consideration summary, (Phase 2C.3) already-cached
 * Research Engine results, and (Phase 4C) already-cached Reasoning Engine
 * results — never the full `BrainOutput`, its Evidence Graph, or a second
 * Research/Reasoning Engine run. Never throws — a failed engine run degrades
 * to `{}` (every field simply omitted) rather than blocking the caller's own
 * AI call; a Brain-specific failure (`context.brain === null`) degrades only
 * `brainFindings`/`nextConsideration`/`researchFindings`/`reasoningFindings`
 * while `intelligenceStories` is still returned normally.
 *
 * `memory` must be the SAME `CompressedMemoryContext` the caller already
 * fetched for Ask Wavjor's `memoryContext` field this request (see
 * `ai-chat/actions.ts`'s `sendChatMessageAction`) — reasoning's cache
 * fingerprint depends on memory fact content, so a different/absent memory
 * context would silently miss a real cached `ReasoningResult`. Defaults to
 * an empty context for callers that don't have memory available (Reasoning
 * findings then simply have no entries — an honest "nothing cached yet"
 * result, never a reason to fail the rest of the context).
 */
export async function buildIntelligenceContextSummaries(
  input: IntelligenceFactsInput,
  memory: CompressedMemoryContext = { facts: [], retrievedAt: new Date().toISOString() },
): Promise<IntelligenceContextSummaries> {
  try {
    const context = await buildWavjorIntelligenceContext({ activeAlertRules: [], ...input });
    return summarizeIntelligenceContext(context, memory);
  } catch {
    return {};
  }
}

/** The shared compression step both `buildIntelligenceContextSummaries` and `buildAskWavjorIntelligenceBundle` apply to ONE already-built context — extracted so the Ask bundle never triggers a second Intelligence Engine/Brain/Fusion run. */
function summarizeIntelligenceContext(
  context: WavjorIntelligenceContext,
  memory: CompressedMemoryContext,
): IntelligenceContextSummaries {
  const intelligenceStories = context.stories.map((story) => ({
    headline: story.headline,
    summary: story.summary,
    // `stories` only ever contains active (non-SUPPRESS-band) signals.
    priorityBand: story.priorityBand as "HIGH" | "MEDIUM" | "LOW",
    direction: story.direction,
  }));

  if (!context.brain) {
    return { intelligenceStories };
  }

  return {
    intelligenceStories,
    brainFindings: compressBrainFindings(context.brain),
    nextConsideration: compressNextConsideration(context.brain.nextConsideration),
    researchFindings: compressResearchFindings(context.brain),
    reasoningFindings: compressReasoningFindings(context, memory),
  };
}

export type AskWavjorIntelligenceBundle = {
  summaries: IntelligenceContextSummaries;
  /**
   * Phase 5I — the SAME single engine run's Fusion output, returned
   * alongside (never inside) `summaries` so Ask Wavjor's deterministic
   * adapter (`features/ai-chat/intelligence-context.ts`) can select/
   * translate a bounded subset for the question. Deliberately a separate
   * field rather than a member of `IntelligenceContextSummaries`: callers
   * spread `summaries` directly into an AI-facing context object, and raw
   * `FusedSituation`s (internal enums, refIds, full evidence arrays) must
   * never ride along into a model prompt that way.
   */
  fusedSituations: FusedSituation[];
  /** Phase 5 audit fix — see `WavjorIntelligenceContext.fusionMeta`'s own doc comment; defaults to the honest "nothing confirmed" state when Fusion didn't run. */
  fusionMeta: FusionAvailabilityMeta;
};

/**
 * Phase 5I — Ask Wavjor's variant of `buildIntelligenceContextSummaries`:
 * ONE `buildWavjorIntelligenceContext()` call (identical engine/provider
 * cost — no second fact build, no second Fusion run), returning both the
 * compressed summaries and the raw fused situations for the Ask adapter.
 * Same never-throws discipline: a failed engine run degrades to empty
 * summaries and no situations, never a blocked chat turn.
 */
export async function buildAskWavjorIntelligenceBundle(
  input: IntelligenceFactsInput,
  memory: CompressedMemoryContext = { facts: [], retrievedAt: new Date().toISOString() },
): Promise<AskWavjorIntelligenceBundle> {
  try {
    const context = await buildWavjorIntelligenceContext({ activeAlertRules: [], ...input });
    return {
      summaries: summarizeIntelligenceContext(context, memory),
      fusedSituations: context.fusedSituations ?? [],
      fusionMeta: context.fusionMeta ?? EMPTY_FUSION_META,
    };
  } catch {
    return { summaries: {}, fusedSituations: [], fusionMeta: EMPTY_FUSION_META };
  }
}
