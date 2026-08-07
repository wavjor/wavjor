import "server-only";
import { buildIntelligenceFacts } from "@/features/intelligence-engine/fact-builder";
import { runAllEvaluators } from "@/features/intelligence-engine/evaluators";
import { buildStories } from "@/features/intelligence-engine/story-engine";
import { runBrain } from "@/features/intelligence-engine/brain/brain";
import { peekCachedResearchResult } from "@/features/research-engine/service";
import type { IntelligenceFactsInput } from "@/features/intelligence-engine/fact-builder";
import type { WavjorIntelligenceContext } from "@/features/intelligence-engine/types";
import type {
  BrainOutput,
  NextConsiderationCandidate,
} from "@/features/intelligence-engine/brain/types";
import type {
  PersonalContextBrainFinding,
  PersonalContextIntelligenceStory,
  PersonalContextNextConsideration,
  PersonalContextResearchFinding,
} from "@/features/ai-analysis/types";

/** Section 26 — "the dashboard should show only the highest-value 3-5 stories." */
const MAX_CONTEXT_STORIES = 5;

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
  // degrades `brain` to `null`.
  let brain: BrainOutput | null = null;
  try {
    brain = runBrain({ signals: activeSignals, stories });
  } catch (error) {
    console.error(
      "[intelligence-engine/service] runBrain() failed — degrading to brain: null, V1 stories/signals are unaffected",
      error,
    );
  }

  return {
    stories,
    signals: activeSignals,
    generatedAt: new Date().toISOString(),
    brain,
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

export type IntelligenceContextSummaries = {
  intelligenceStories?: PersonalContextIntelligenceStory[];
  brainFindings?: PersonalContextBrainFinding[];
  nextConsideration?: PersonalContextNextConsideration | null;
  researchFindings?: PersonalContextResearchFinding[];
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
 * Brain run) and derives four compressed views from its single result:
 * plain-story summaries (unchanged), compound/conflict finding summaries,
 * the primary Next Consideration summary, and (Phase 2C.3) already-cached
 * Research Engine results — never the full `BrainOutput`, its Evidence
 * Graph, or a second Research Engine run. Never throws — a failed engine run degrades to `{}`
 * (every field simply omitted) rather than blocking the caller's own AI
 * call; a Brain-specific failure (`context.brain === null`) degrades only
 * `brainFindings`/`nextConsideration` while `intelligenceStories` is still
 * returned normally.
 */
export async function buildIntelligenceContextSummaries(
  input: IntelligenceFactsInput,
): Promise<IntelligenceContextSummaries> {
  try {
    const context = await buildWavjorIntelligenceContext({ activeAlertRules: [], ...input });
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
    };
  } catch {
    return {};
  }
}
