import type {
  FindingMemoryMap,
  ReasoningAvailabilityMap,
} from "@/features/intelligence-engine/actions";
import type { ReasoningAvailability } from "@/features/reasoning-engine/availability";
import type {
  EvaluatorId,
  IntelligenceSignal,
  IntelligenceStory,
  SignalEvidence,
  WavjorIntelligenceContext,
} from "@/features/intelligence-engine/types";
import type {
  CompoundFinding,
  CompoundFindingRelationshipKind,
  ConflictFinding,
  ConflictKind,
  Decision,
  RankedFinding,
  ResearchRequest,
} from "@/features/intelligence-engine/brain/types";
import type {
  FindingCategory,
  IntelligenceFinding,
  IntelligenceFindingMemory,
} from "@/components/dashboard/intelligence-types";

/**
 * Pure "What Matters to You Today" selection/mapping logic, extracted out
 * of `intelligence-surface.tsx` so it can be unit-tested directly (this
 * app's established pattern for UI logic that would otherwise need a
 * component-test stack — see `wavjor-watching-helpers.ts`/
 * `reasoning-panel-helpers.ts`). Consumes the Brain's own already-computed
 * `WavjorIntelligenceContext` — never a second Intelligence Engine/Brain
 * run, never an AI call.
 */

/** Presentation-layer cap for the Dashboard's "What Matters to You Today" section — distinct from the Brain's own `MAX_PRIMARY_FINDINGS` (5), which other consumers (reasoning/research eligibility, decisions) still rely on unchanged. Never padded to this count — fewer genuinely distinct findings is an accepted, expected outcome. */
export const MAX_WHAT_MATTERS_FINDINGS = 3;

const NO_MEMORY: IntelligenceFindingMemory = { badges: [], prominence: 0, occurrenceCount: null };

/**
 * Mirrors `reasoning-engine/availability.ts`'s own
 * `NOT_ELIGIBLE_REASONING_AVAILABILITY` as a local literal — this module
 * only ever type-imports from that server-only file, never value-imports.
 */
const NOT_ELIGIBLE_REASONING: ReasoningAvailability = {
  available: false,
  status: "NOT_ELIGIBLE",
  mode: null,
  confidenceTier: null,
};

/** Looks up this finding's Memory Engine snapshot (already computed server-side by `getWavjorIntelligenceAction`) — never recomputed client-side, never a second memory read. */
function memoryFor(findingId: string, memory: FindingMemoryMap): IntelligenceFindingMemory {
  const snapshot = memory[findingId];
  if (!snapshot) return NO_MEMORY;
  return {
    badges: snapshot.badges,
    prominence: snapshot.suppression.level,
    occurrenceCount: snapshot.occurrenceCount,
  };
}

/** Honest, generic fallback for "why Wavjor surfaced this" — only used when the Brain's own Decision Engine reason is unavailable (Brain execution failed, or this row came from the pre-Brain story fallback). Never fabricates a specific reason it doesn't have. */
const GENERIC_WHY_SURFACED =
  "Wavjor's Intelligence Engine flagged this from your real portfolio, watchlist, and market data.";

function evidenceToReasons(evidence: SignalEvidence[]): string[] {
  return evidence.map(
    (item) =>
      `${item.metric}: ${item.value}${item.unit ?? ""}${item.timeframe ? ` (${item.timeframe})` : ""}`,
  );
}

/** Pull the first evidence item whose metric name matches (e.g. "weight"/"allocation") and parse its leading percent — real, already-computed evidence, never a guess. */
function extractPercentFromEvidence(evidence: SignalEvidence[]): number | null {
  const match = evidence.find((item) => /weight|allocation/i.test(item.metric));
  if (!match) return null;
  const parsed = Number.parseFloat(match.value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** The Brain's own `SHOW_ON_DASHBOARD` decision reason for this finding — a real, deterministic sentence from `buildDecisionsForFinding()`, never re-derived here. Falls back to an honest generic sentence when there's no matching decision (Brain unavailable, or this is a pre-Brain story fallback row). */
function whySurfacedFor(findingId: string, decisions: Decision[]): string {
  const decision = decisions.find(
    (item) => item.findingId === findingId && item.action === "SHOW_ON_DASHBOARD",
  );
  return decision?.reason ?? GENERIC_WHY_SURFACED;
}

function findSignalById(signals: IntelligenceSignal[], id: string): IntelligenceSignal | null {
  return signals.find((signal) => signal.id === id) ?? null;
}

/** Reads eligibility straight off the Brain's own already-fetched `researchRequests` — never a second network call, never itself a trigger. */
function researchEligibleFor(findingId: string, researchRequests: ResearchRequest[]): boolean {
  return researchRequests.some(
    (request) => request.findingId === findingId && request.researchRequired,
  );
}

/** Reads this finding's Reasoning Engine availability (already computed server-side by `getWavjorIntelligenceAction`, cache/status peeking only) — never recomputed client-side, never a second reasoning-related read. Absent from the map (Brain didn't run, or reasoning isn't required for it) reads as the local `NOT_ELIGIBLE_REASONING` constant. */
function reasoningFor(
  findingId: string,
  reasoning: ReasoningAvailabilityMap,
): ReasoningAvailability {
  return reasoning[findingId] ?? NOT_ELIGIBLE_REASONING;
}

// ---------------------------------------------------------------------------
// Category derivation — deterministic, evaluator/relationship/conflict-kind
// driven, never AI-classified, never a raw `EvaluatorId` shown to the user.
// ---------------------------------------------------------------------------

/** Every evaluator maps to exactly one display category — kept exhaustive (a missing key is a compile error via `Record<EvaluatorId, ...>`) so a future new evaluator can never silently fall through to "OTHER" by omission. */
const EVALUATOR_CATEGORY: Record<EvaluatorId, FindingCategory> = {
  "portfolio-health": "PORTFOLIO RISK",
  concentration: "PORTFOLIO RISK",
  "single-position-risk": "PORTFOLIO RISK",
  diversification: "PORTFOLIO RISK",
  "stress-exposure": "STRESS",
  "watchlist-signal": "WATCHLIST",
  "performance-driver": "PERFORMANCE",
  "performance-drag": "PERFORMANCE",
  "market-environment": "MARKET",
  "market-session": "MARKET",
  "historical-volatility": "VOLATILITY",
  "emerging-opportunity": "OPPORTUNITY",
};

const CONFLICT_CATEGORY: Record<ConflictKind, FindingCategory> = {
  "performance-vs-risk": "PERFORMANCE",
  "market-vs-personal": "MARKET",
  "signal-disagreement": "OTHER",
};

/** The anchor signal is always `signalIds[0]` — both `story-engine.ts` (stories) and `relationship-rules/*` (compound constituents) build their `signalIds` from an already priority-sorted signal list, so the first id is the highest-priority real signal behind this finding (same "anchor" convention `story-engine.ts`'s own `anchorEntity()` relies on). */
function categoryFromAnchorSignal(
  signalIds: string[],
  signalById: Map<string, IntelligenceSignal>,
): FindingCategory {
  const anchor = signalIds[0] ? signalById.get(signalIds[0]) : undefined;
  if (!anchor) return "OTHER";
  return EVALUATOR_CATEGORY[anchor.evaluator] ?? "OTHER";
}

/**
 * `"compounding-portfolio-risk"` compounds always categorize as PORTFOLIO
 * RISK regardless of which four evaluators actually fired — that relationship
 * rule (`relationship-rules/compounding-portfolio-risk.ts`) only ever
 * detects portfolio-wide risk factors reinforcing each other, so the
 * category is a direct, reliable read of `relationshipKind` itself, never a
 * guess from a single constituent. `"same-category"`/`"shared-entity"`
 * compounds can be about any evaluator pairing, so those fall back to the
 * anchor-signal lookup like a plain story.
 */
export function categoryForRankedEntry(
  entry: RankedFinding,
  signalById: Map<string, IntelligenceSignal>,
): FindingCategory {
  if (entry.kind === "conflict") {
    const conflict = entry.finding as ConflictFinding;
    return CONFLICT_CATEGORY[conflict.conflictKind] ?? "OTHER";
  }
  if (entry.kind === "compound") {
    const compound = entry.finding as CompoundFinding;
    const relationshipKind: CompoundFindingRelationshipKind = compound.relationshipKind;
    if (relationshipKind === "compounding-portfolio-risk") return "PORTFOLIO RISK";
    return categoryFromAnchorSignal(compound.signalIds, signalById);
  }
  const story = entry.finding as IntelligenceStory;
  return categoryFromAnchorSignal(story.signalIds, signalById);
}

// ---------------------------------------------------------------------------
// What Matters presentation-only semantic-theme diversity (visual-correction
// pass). Distinct from `categoryForRankedEntry` above: category is a
// user-facing label shown on every card; `WhatMattersTheme` exists only to
// decide, for THIS surface's 3 primary slots, whether two ranked entries are
// "the same underlying condition" and should never both occupy a primary
// slot. The only evaluator family demonstrated (visual review) to restate
// the same real condition across DIFFERENT anchor entities is the
// concentration family: concentration/diversification/single-position-risk/
// portfolio-health are all variations on the same HHI-derived concentration
// math, so a single-position-risk story about BTC and a diversification
// story about the whole portfolio are the same fact from the user's point of
// view even though their anchor entities differ ("BTC" vs "Portfolio").
// Deliberately narrow — every other finding gets its own unique theme (its
// `id`), so two genuinely distinct findings that merely share a
// `FindingCategory` (e.g. two different watchlist symbols) are never
// collapsed. This does not replace or widen the Brain's own upstream
// evaluator-pair absorption (`brain.ts`'s redundant-evaluator path, added in
// f2a022e) — that fix already suppresses ONE specific literal-subset
// restatement before this module ever sees `brain.ranked`; this catches the
// remaining cases where 2+ concentration-family findings survive that
// suppression because they're not a literal subset/pair match.
// ---------------------------------------------------------------------------

/** Presentation-only "broad semantic theme" — see the block comment above. `${string}` themes are never equal to `"CONCENTRATION"` and never equal to each other unless the ids match, so they act as an always-unique key per finding. */
export type WhatMattersTheme = "CONCENTRATION" | `finding:${string}`;

const CONCENTRATION_FAMILY_EVALUATORS: ReadonlySet<EvaluatorId> = new Set([
  "portfolio-health",
  "concentration",
  "single-position-risk",
  "diversification",
]);

function signalIdsForRankedEntry(entry: RankedFinding): string[] {
  if (entry.kind === "conflict") return (entry.finding as ConflictFinding).signalIds;
  if (entry.kind === "compound") return (entry.finding as CompoundFinding).signalIds;
  return (entry.finding as IntelligenceStory).signalIds;
}

/** `compounding-portfolio-risk` compounds are always concentration-family by construction (see `categoryForRankedEntry`'s own comment on that relationship rule) — checked directly rather than relying on constituent lookup succeeding. Every other entry (story, same-category/shared-entity compound, conflict) is concentration-family only if at least one of its real constituent signals resolves to a concentration-family evaluator. */
export function themeForRankedEntry(
  entry: RankedFinding,
  signalById: Map<string, IntelligenceSignal>,
): WhatMattersTheme {
  if (entry.kind === "compound") {
    const compound = entry.finding as CompoundFinding;
    if (compound.relationshipKind === "compounding-portfolio-risk") return "CONCENTRATION";
  }
  const isConcentrationFamily = signalIdsForRankedEntry(entry).some((id) => {
    const signal = signalById.get(id);
    return signal !== undefined && CONCENTRATION_FAMILY_EVALUATORS.has(signal.evaluator);
  });
  return isConcentrationFamily ? "CONCENTRATION" : `finding:${entry.id}`;
}

/**
 * Collapses the concentration family to its single strongest representative
 * — every other theme (each its own unique key) passes through untouched.
 * Pure and presentation-only: never mutates `entries`, never reorders them
 * (the Brain's own importance order is preserved — "strongest" simply means
 * "first, since the input is already importance-sorted"), and never revives
 * a suppressed entry (callers filter those out before this runs). The full,
 * uncollapsed `entries` a caller passed in remain whatever they were —
 * `context.brain.ranked` itself is never touched, so drawers/reasoning/
 * research/other consumers of the Brain's own output are unaffected.
 */
export function selectThemeDiverseEntries(
  entries: RankedFinding[],
  signalById: Map<string, IntelligenceSignal>,
): RankedFinding[] {
  const seenThemes = new Set<WhatMattersTheme>();
  const diverse: RankedFinding[] = [];
  for (const entry of entries) {
    const theme = themeForRankedEntry(entry, signalById);
    if (seenThemes.has(theme)) continue;
    seenThemes.add(theme);
    diverse.push(entry);
  }
  return diverse;
}

// ---------------------------------------------------------------------------
// RankedFinding -> IntelligenceFinding
// ---------------------------------------------------------------------------

function storyToFinding(
  story: IntelligenceStory,
  category: FindingCategory,
  decisions: Decision[],
  researchRequests: ResearchRequest[] = [],
  memory: FindingMemoryMap = {},
  reasoning: ReasoningAvailabilityMap = {},
): IntelligenceFinding {
  const symbol = story.primaryEntity.symbol;
  return {
    id: story.id,
    kind:
      story.direction === "positive"
        ? "opportunity"
        : story.direction === "negative"
          ? "consideration"
          : "market-shift",
    category,
    findingKind: "story",
    title: symbol ?? story.primaryEntity.label,
    badge: story.priorityBand,
    badgeTone:
      story.direction === "positive" ? "gain" : story.direction === "negative" ? "loss" : "neutral",
    description: story.headline,
    detail: story.summary === story.headline ? null : story.summary,
    reasons: evidenceToReasons(story.evidence),
    evidence: story.evidence,
    weightPercent: extractPercentFromEvidence(story.evidence),
    href: symbol ? `/assets/${symbol}` : null,
    confidence: story.confidence,
    signalCount: story.signalIds.length,
    conflict: null,
    whySurfaced: whySurfacedFor(story.id, decisions),
    researchEligible: researchEligibleFor(story.id, researchRequests),
    memory: memoryFor(story.id, memory),
    reasoning: reasoningFor(story.id, reasoning),
  };
}

function compoundToFinding(
  compound: CompoundFinding,
  category: FindingCategory,
  decisions: Decision[],
  researchRequests: ResearchRequest[],
  memory: FindingMemoryMap,
  reasoning: ReasoningAvailabilityMap,
): IntelligenceFinding {
  const symbol = compound.entity.symbol;
  return {
    id: compound.id,
    kind: "risk-pattern",
    category,
    findingKind: "compound",
    title: symbol ?? compound.entity.label,
    badge: compound.priorityBand,
    badgeTone: "loss",
    description: compound.headline,
    detail: compound.summary === compound.headline ? null : compound.summary,
    reasons: evidenceToReasons(compound.evidence),
    evidence: compound.evidence,
    weightPercent: extractPercentFromEvidence(compound.evidence),
    href: symbol ? `/assets/${symbol}` : null,
    confidence: compound.confidence,
    signalCount: compound.signalIds.length,
    conflict: null,
    whySurfaced: whySurfacedFor(compound.id, decisions),
    researchEligible: researchEligibleFor(compound.id, researchRequests),
    memory: memoryFor(compound.id, memory),
    reasoning: reasoningFor(compound.id, reasoning),
  };
}

/** Both real sides come from looking up the conflict's own `signalIds` in `context.signals` — never fabricated, and never a resolution of which side "wins". */
function conflictToFinding(
  conflict: ConflictFinding,
  category: FindingCategory,
  signals: IntelligenceSignal[],
  decisions: Decision[],
  researchRequests: ResearchRequest[],
  memory: FindingMemoryMap,
  reasoning: ReasoningAvailabilityMap,
): IntelligenceFinding {
  const symbol = conflict.entity.symbol;
  const [idA, idB] = conflict.signalIds;
  const signalA = findSignalById(signals, idA);
  const signalB = findSignalById(signals, idB);
  const conflictSides =
    signalA && signalB
      ? {
          sideA: { headline: signalA.headline, description: signalA.description },
          sideB: { headline: signalB.headline, description: signalB.description },
        }
      : null;

  return {
    id: conflict.id,
    kind: "conflict",
    category,
    findingKind: "conflict",
    title: symbol ?? conflict.entity.label,
    badge: conflict.priorityBand,
    badgeTone: "neutral",
    description: conflict.headline,
    detail: conflict.summary === conflict.headline ? null : conflict.summary,
    reasons: evidenceToReasons(conflict.evidence),
    evidence: conflict.evidence,
    weightPercent: extractPercentFromEvidence(conflict.evidence),
    href: symbol ? `/assets/${symbol}` : null,
    confidence: conflict.confidence,
    signalCount: conflict.signalIds.length,
    conflict: conflictSides,
    whySurfaced: whySurfacedFor(conflict.id, decisions),
    researchEligible: researchEligibleFor(conflict.id, researchRequests),
    memory: memoryFor(conflict.id, memory),
    reasoning: reasoningFor(conflict.id, reasoning),
  };
}

function rankedEntryToFinding(
  entry: RankedFinding,
  signalById: Map<string, IntelligenceSignal>,
  signals: IntelligenceSignal[],
  decisions: Decision[],
  researchRequests: ResearchRequest[],
  memory: FindingMemoryMap,
  reasoning: ReasoningAvailabilityMap,
): IntelligenceFinding {
  const category = categoryForRankedEntry(entry, signalById);
  if (entry.kind === "story")
    return storyToFinding(
      entry.finding as IntelligenceStory,
      category,
      decisions,
      researchRequests,
      memory,
      reasoning,
    );
  if (entry.kind === "compound")
    return compoundToFinding(
      entry.finding as CompoundFinding,
      category,
      decisions,
      researchRequests,
      memory,
      reasoning,
    );
  return conflictToFinding(
    entry.finding as ConflictFinding,
    category,
    signals,
    decisions,
    researchRequests,
    memory,
    reasoning,
  );
}

/**
 * "What Matters to You Today" — consumes the Brain's own ranked output
 * (`context.brain.ranked`) when available — already sorted (importance
 * desc, conflict > compound > story tie-break) and already filtered to
 * non-suppressed by the Brain itself (Phase B's redundant-portfolio-risk
 * absorption fix runs upstream of this function, inside
 * `buildWavjorIntelligenceContext()` — never re-implemented here). After
 * dropping suppressed entries, applies this module's own presentation-only
 * `selectThemeDiverseEntries()` (visual-correction pass) so the concentration
 * family never occupies more than one of this section's primary slots, then
 * slices to at most `MAX_WHAT_MATTERS_FINDINGS` (3) for this section's own
 * display cap — distinct from and never widening the Brain's own 5-finding
 * primary cap. Never pads: 1 or 2 genuinely distinct findings render as 1 or
 * 2 cards, not artificially filled to 3.
 *
 * Falls back to the plain V1 `context.stories` (identical to this
 * function's pre-Brain behavior, each mapped to "OTHER" category — no
 * evaluator-level detail survives the pre-Brain fallback path) whenever
 * `context.brain` is `null` — the one case `service.ts`'s
 * `buildWavjorIntelligenceContext()` produces if `runBrain()` itself
 * unexpectedly throws.
 */
export function buildWhatMattersFindings(
  context: WavjorIntelligenceContext,
  memory: FindingMemoryMap,
  reasoning: ReasoningAvailabilityMap,
): IntelligenceFinding[] {
  if (context.brain) {
    const { brain } = context;
    const signalById = new Map(context.signals.map((signal) => [signal.id, signal] as const));
    const nonSuppressed = brain.ranked.filter((entry) => !entry.suppressed);
    return selectThemeDiverseEntries(nonSuppressed, signalById)
      .slice(0, MAX_WHAT_MATTERS_FINDINGS)
      .map((entry) =>
        rankedEntryToFinding(
          entry,
          signalById,
          context.signals,
          brain.decisions,
          brain.researchRequests,
          memory,
          reasoning,
        ),
      );
  }
  return context.stories
    .slice(0, MAX_WHAT_MATTERS_FINDINGS)
    .map((story) => storyToFinding(story, "OTHER", [], [], memory, reasoning));
}
