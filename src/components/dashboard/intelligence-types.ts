import type { MemoryBadge } from "@/features/memory-engine/dashboard-badges";
import type { ReasoningAvailability } from "@/features/reasoning-engine/availability";

/**
 * Phase 3C Sprint 2 — the Memory Engine's view of one finding, additive to
 * the deterministic Intelligence Engine/Brain fields above it. Always
 * present (never `undefined`) so a consumer never needs a null-check —
 * `badges: []`/`prominence: 0`/`occurrenceCount: null` is the honest "no
 * memory history yet" state, matching `researchEligible`'s own "always a
 * real value" discipline elsewhere on `IntelligenceFinding`. `prominence` is
 * a 0..1 view-only fade hint (`SuppressionMetadata.level`) — never a
 * visibility gate; a caller may dim a row by it, never hide one.
 */
export type IntelligenceFindingMemory = {
  badges: MemoryBadge[];
  prominence: number;
  occurrenceCount: number | null;
};

/**
 * "risk-pattern" (a Brain compound finding — >=2 reinforcing signals) and
 * "conflict" (a Brain conflict finding — two genuinely opposing signals) are
 * additive to the original three story-derived kinds, not a replacement —
 * see `wavjor-dashboard-v3-rebuild` design history for why "opportunity"/
 * "consideration"/"market-shift" exist. Reuses the exact same row/badge/icon
 * visual system for all five; no new layout was introduced for the two Brain
 * kinds.
 */
export type IntelligenceKind =
  "opportunity" | "consideration" | "market-shift" | "risk-pattern" | "conflict";

/**
 * "What Matters to You Today"'s semantic category label — a coarser,
 * user-facing taxonomy than `IntelligenceKind`, derived deterministically
 * from the underlying evaluator(s)/relationship/conflict kind behind a
 * finding (`intelligence-surface-helpers.ts`'s `categoryForRankedEntry()`),
 * never AI-classified and never a raw `EvaluatorId` shown to the user.
 * "OTHER" is the honest deterministic fallback for anything unmapped, never
 * a silently-wrong guess.
 */
export type FindingCategory =
  | "PORTFOLIO RISK"
  | "PERFORMANCE"
  | "MARKET"
  | "WATCHLIST"
  | "VOLATILITY"
  | "OPPORTUNITY"
  | "STRESS"
  | "OTHER";

/** Which layer of the Wavjor Intelligence Engine actually produced this row — a plain V1 story, or one of the Brain's (Phase 1 + Phase 1.5) two synthesized finding types. Drives which AI explainer action the drawer calls. */
export type IntelligenceFindingKind = "story" | "compound" | "conflict";

export type IntelligenceFindingEvidence = {
  metric: string;
  value: string;
  unit: string | null;
  source: string;
  timeframe: string | null;
};

/** One real side of a conflict — looked up from the two real `IntelligenceSignal`s the Brain's `ConflictFinding.signalIds` names, never fabricated. Both sides are always shown; neither is ever marked "correct". */
export type IntelligenceFindingConflictSide = { headline: string; description: string };

/**
 * The Dashboard's UI-facing shape for one row in the "Wavjor Intelligence"
 * feed. Every `IntelligenceFinding` is built from a real `RankedFinding`
 * (`intelligence-surface.tsx`'s `rankedEntryToFinding()`) — a plain V1
 * `IntelligenceStory`, or one of the Brain's `CompoundFinding`/
 * `ConflictFinding` — never invented here. `evidence` (structured) is kept
 * alongside `reasons` (the same evidence, pre-formatted as display strings)
 * specifically so `intelligence-signal-drawer.tsx` can forward the
 * structured form to `explainIntelligenceStoryAction()`/
 * `explainBrainFindingAction()` without re-parsing already-formatted text.
 */
export type IntelligenceFinding = {
  id: string;
  kind: IntelligenceKind;
  category: FindingCategory;
  findingKind: IntelligenceFindingKind;
  title: string;
  /** A `PriorityBand` string ("HIGH"/"MEDIUM"/"LOW") — anything in `"SUPPRESS"` band never reaches the UI, so this is never that literal value in practice. */
  badge: string;
  badgeTone: "gain" | "loss" | "neutral";
  description: string;
  detail: string | null;
  reasons: string[];
  evidence: IntelligenceFindingEvidence[];
  weightPercent: number | null;
  href: string | null;
  /** 0-100, copied straight from the underlying story/finding — never recomputed here. */
  confidence: number;
  /** How many real signals support this finding — 1 for most plain stories, >=2 for a compound/conflict finding or a multi-signal story. */
  signalCount: number;
  /** Non-null only for a `findingKind: "conflict"` row — both real sides, resolved from `WavjorIntelligenceContext.signals` by id. Never a resolution of which side is "correct". */
  conflict: {
    sideA: IntelligenceFindingConflictSide;
    sideB: IntelligenceFindingConflictSide;
  } | null;
  /** A real, deterministic sentence for "why Wavjor surfaced this" — the Brain's own Decision Engine `reason` when available (see `buildDecisionsForFinding()`'s `SHOW_ON_DASHBOARD` decision), falling back to an honest generic sentence when Brain output is unavailable. Always present, never AI-authored. */
  whySurfaced: string;
  /**
   * Phase 2C.3 — whether the Brain's own `ResearchRequest` for this finding
   * (`WavjorIntelligenceContext.brain.researchRequests`, keyed by
   * `findingId`) has `researchRequired: true`. Derived from the exact same
   * context `IntelligenceSurface` already fetched once on mount — never a
   * second network call, and never itself triggers research. `false` for a
   * pre-Brain fallback row (`context.brain === null`) or any finding the
   * current Brain run has no research request for.
   */
  researchEligible: boolean;
  /** Phase 3C Sprint 2 — see `IntelligenceFindingMemory`'s own doc comment. */
  memory: IntelligenceFindingMemory;
  /**
   * Phase 4C — the Reasoning Engine's cache/status-only availability for
   * this finding (`NOT_ELIGIBLE`/`NOT_STARTED`/`AVAILABLE`, plus `mode`/
   * `confidenceTier` once available), derived from the exact same context
   * `IntelligenceSurface` already fetched once on mount — never a second
   * network call, and never itself a trigger for a reasoning run. Always
   * present (never `undefined`), matching `researchEligible`'s own "always a
   * real value" discipline — a pre-Brain fallback row or any finding the
   * current Brain run has no reasoning request for reads as
   * `NOT_ELIGIBLE_REASONING_AVAILABILITY`.
   */
  reasoning: ReasoningAvailability;
};
