import { entityOf } from "@/features/intelligence-engine/brain/shared";
import { categoryForRankedEntry } from "@/components/dashboard/intelligence-surface-helpers";
import {
  CAUSE_CLASSIFICATION_LABEL,
  DECISION_ACTION_LABEL,
  RISK_MISMATCH_LABEL,
  THESIS_STATE_LABEL,
} from "@/features/background-intelligence/presentation";
import type {
  BackgroundIntelligenceAttentionClass,
  BackgroundIntelligenceConfidenceLabel,
  BackgroundIntelligenceItem,
} from "@/features/background-intelligence/types";
import type {
  IntelligenceStory,
  SignalEntityType,
  WavjorIntelligenceContext,
} from "@/features/intelligence-engine/types";
import type { RankedFinding } from "@/features/intelligence-engine/brain/types";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";

/**
 * Pure "Wavjor Radar" candidate selection — an exploratory "what's worth a
 * closer look" surface built ONLY from two already-computed streams, never
 * a new engine run or provider call:
 *
 * 1. Background Intelligence's `radarHighlights` (`sourceEngine: "radar"`
 *    items, NOTABLE/WATCHING tier — already fail-closed at the source:
 *    `presentation.ts`'s `classifyRadarAttention` can never produce
 *    NOTABLE/WATCHING for a simulated/non-evidentiary/resolved/invalidated
 *    record).
 * 2. The Brain's own `ranked` output, filtered to the `"OPPORTUNITY"`
 *    category (`emerging-opportunity` evaluator lineage) — the exact same
 *    category classification `intelligence-surface-helpers.ts` already
 *    uses for "What Matters to You Today", reused rather than reinvented.
 *
 * Both streams are supplied by the caller (`page.tsx`) from the ONE
 * `getBackgroundIntelligenceAction()`/`getWavjorIntelligenceAction()` calls
 * already made for `WhileYouWereAway`/`WavjorWatching` and "What Matters to
 * You Today" — this module never fetches anything itself.
 */

export type RadarCandidateSource = "radar" | "brain-opportunity";

export type RadarCandidate = {
  /** Stable identity for React `key` + same-finding dedup only — never rendered as visible text. */
  id: string;
  source: RadarCandidateSource;
  symbol: string | null;
  headline: string;
  relevanceReason: string;
  significanceLabel: string;
  confidenceLabel: string | null;
  trustCaveat: string | null;
  /** A real timestamp when the source has one — `null` rather than a fabricated "just now" when it doesn't (`CompoundFinding`/`ConflictFinding` carry no timestamp field at all). */
  observedAt: string | null;
  href: string | null;
  ctaLabel: string;
  /** 0-100 internal ranking key ONLY — never displayed. Brain-origin candidates reuse the Brain's own `RankedFinding.importance` directly; radar-origin candidates use a fixed, documented attention-tier heuristic so both streams sort on a comparable scale. */
  rank: number;
  /**
   * Market Intelligence V2 Phase 11 — Phase 4/5/6 badges, radar-origin only
   * (`null` for every `brain-opportunity` candidate, which has no thesis/
   * cause/decision-guidance lineage at all). `null` also for a radar-origin
   * candidate whose source record predates that layer running.
   */
  thesisLabel: string | null;
  causeLabel: string | null;
  actionLabel: string | null;
  /** Set only when the situation is flagged `NOT_ALIGNED_WITH_YOUR_RISK_PROFILE` — the candidate itself is never hidden alongside it. */
  riskMismatchLabel: string | null;
  /**
   * Radar Intelligence Presentation V2 — the key into
   * `BackgroundIntelligenceForDashboard.radarPresentations` for this
   * candidate's full "why Wavjor thinks this" detail. `null` for every
   * `brain-opportunity` candidate (no `RadarSituationRecord` lineage to
   * build one from) and for a `radar`-origin candidate the caller didn't
   * include in `radarPresentations` — the card falls back to a direct
   * asset link in that case, never a broken drawer.
   */
  presentationId: string | null;
};

export const MAX_RADAR_ITEMS = 2;

/**
 * Below this confidence, a Brain-origin finding is not surfaced as a Radar
 * entry. `IntelligenceSignal`/`IntelligenceStory` carry no separate
 * `isSimulated`/`provenance` flag the way `BackgroundIntelligenceItem` does
 * (the core Intelligence Engine has no live/simulated distinction at the
 * signal level — see CLAUDE.md) — `confidence` is the only real trust
 * signal available at this layer, so it stands in for "provenance
 * sufficiency" here. `emerging-opportunity` (the only evaluator that can
 * produce an OPPORTUNITY-category finding today) always emits a fixed
 * `confidence: 80`, comfortably above this floor; it exists as an explicit,
 * documented gate rather than an implicit assumption.
 */
export const BRAIN_OPPORTUNITY_CONFIDENCE_FLOOR = 70;

const RADAR_ATTENTION_RANK: Partial<Record<BackgroundIntelligenceAttentionClass, number>> = {
  NOTABLE: 65,
  WATCHING: 45,
};

const RADAR_SIGNIFICANCE_LABEL: Partial<Record<BackgroundIntelligenceAttentionClass, string>> = {
  NOTABLE: "Notable",
  WATCHING: "Watching",
};

const CONFIDENCE_LABEL_TEXT: Record<BackgroundIntelligenceConfidenceLabel, string> = {
  HIGH: "High confidence",
  MODERATE: "Moderate confidence",
  LOW: "Low confidence",
  INSUFFICIENT: "Not yet enough evidence to be confident",
};

function radarCandidateFromBackgroundItem(item: BackgroundIntelligenceItem): RadarCandidate {
  return {
    id: `radar:${item.id}`,
    source: "radar",
    symbol: item.symbol,
    headline: item.title,
    relevanceReason: item.whyItMatters,
    significanceLabel: RADAR_SIGNIFICANCE_LABEL[item.attentionClass] ?? "Watching",
    confidenceLabel: CONFIDENCE_LABEL_TEXT[item.confidenceLabel],
    trustCaveat: item.trustCaveat,
    observedAt: item.observedAt,
    href: item.href,
    ctaLabel: item.decisionAction ? DECISION_ACTION_LABEL[item.decisionAction] : "Worth watching",
    rank: RADAR_ATTENTION_RANK[item.attentionClass] ?? 45,
    thesisLabel: item.thesisState ? THESIS_STATE_LABEL[item.thesisState] : null,
    causeLabel: item.causeClassification
      ? CAUSE_CLASSIFICATION_LABEL[item.causeClassification]
      : null,
    actionLabel: item.decisionAction ? DECISION_ACTION_LABEL[item.decisionAction] : null,
    riskMismatchLabel:
      item.riskAlignment === "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE" ? RISK_MISMATCH_LABEL : null,
    presentationId: item.id,
  };
}

/** "Relevant to X" — derived from the finding's own real entity type, never a fabricated specific relationship the evidence doesn't actually establish. */
function relevanceReasonForEntityType(type: SignalEntityType): string {
  if (type === "holding") return "Relevant to your current exposure.";
  if (type === "watchlist-asset") return "Relevant to an asset on your watchlist.";
  return "Relevant to conditions Wavjor is tracking for you.";
}

const PRIORITY_BAND_SIGNIFICANCE: Record<string, string> = {
  HIGH: "Notable",
  MEDIUM: "Worth watching",
  LOW: "Watching",
  SUPPRESS: "Watching",
};

function radarCandidateFromRankedFinding(entry: RankedFinding): RadarCandidate {
  const finding = entry.finding;
  const entity = entityOf(finding);
  const createdAt = entry.kind === "story" ? (finding as IntelligenceStory).createdAt : null;

  return {
    id: entry.id,
    source: "brain-opportunity",
    symbol: entity.symbol,
    headline: finding.headline,
    relevanceReason: relevanceReasonForEntityType(entity.type),
    significanceLabel: PRIORITY_BAND_SIGNIFICANCE[finding.priorityBand] ?? "Watching",
    confidenceLabel: null,
    trustCaveat: null,
    observedAt: createdAt,
    href: entity.symbol ? `/assets/${entity.symbol}` : null,
    ctaLabel: "View context",
    rank: entry.importance,
    thesisLabel: null,
    causeLabel: null,
    actionLabel: null,
    riskMismatchLabel: null,
    presentationId: null,
  };
}

/**
 * Brain-origin Radar candidates — the Intelligence Engine's own
 * "OPPORTUNITY"-category ranked findings, excluding anything already
 * selected into "What Matters to You Today" by stable finding id
 * (`excludeFindingIds`, `RankedFinding.id` — the same id both surfaces
 * share, since both read the same `context.brain.ranked`). Never revives a
 * Brain-suppressed finding (Phase B's redundant-portfolio-risk absorption,
 * and any other suppression, is respected exactly as-is).
 */
function buildBrainOpportunityCandidates(
  context: WavjorIntelligenceContext,
  excludeFindingIds: ReadonlySet<string>,
): RadarCandidate[] {
  if (!context.brain) return [];
  const { brain } = context;
  const signalById = new Map(context.signals.map((signal) => [signal.id, signal] as const));

  return brain.ranked
    .filter((entry) => !entry.suppressed)
    .filter((entry) => !excludeFindingIds.has(entry.id))
    .filter((entry) => categoryForRankedEntry(entry, signalById) === "OPPORTUNITY")
    .filter((entry) => entry.finding.confidence >= BRAIN_OPPORTUNITY_CONFIDENCE_FLOOR)
    .map(radarCandidateFromRankedFinding);
}

/** Prefers the higher-ranked candidate when two share a real symbol — Radar's own "not already redundant with each other" selection rule. Candidates without a symbol (a market/portfolio-wide radar item) are never collapsed against one another. */
function dedupeBySymbol(candidates: RadarCandidate[]): RadarCandidate[] {
  const bySymbol = new Map<string, RadarCandidate>();
  const withoutSymbol: RadarCandidate[] = [];

  for (const candidate of candidates) {
    if (!candidate.symbol) {
      withoutSymbol.push(candidate);
      continue;
    }
    const existing = bySymbol.get(candidate.symbol);
    if (!existing || candidate.rank > existing.rank) {
      bySymbol.set(candidate.symbol, candidate);
    }
  }

  return [...bySymbol.values(), ...withoutSymbol];
}

export type BuildRadarCandidatesInput = {
  backgroundRadarItems: BackgroundIntelligenceItem[];
  context: WavjorIntelligenceContext | null;
  /** Stable ids (`RankedFinding.id`) already selected into "What Matters to You Today" — a Brain-origin candidate sharing one of these is dropped rather than repeated. */
  excludeFindingIds: ReadonlySet<string>;
  /**
   * Action-First UX V1 Phase 8 — optional. When supplied, a low-value
   * radar-origin candidate (unowned `WAIT`, low urgency, no real thesis
   * transition) is suppressed from THIS surface only — never deleted, never
   * hidden from Opportunities → Early Signals, which reads the same
   * underlying `RadarSituationRecord` independently. Omitting this param
   * (or a candidate having no `humanAction` yet) reproduces the exact
   * pre-existing behavior — no suppression, fail-open, never fail-closed on
   * missing data.
   */
  presentations?: Record<string, RadarIntelligencePresentation>;
};

/**
 * Phase 8's deterministic Dashboard-eligibility rule. A candidate is
 * suppressed from the main Dashboard ONLY when ALL of: it's a `WAIT` action
 * (never a decisive one), the asset is unowned, urgency is `LOW`, and there
 * is no real thesis-state transition since the prior evaluation — i.e. a
 * genuinely low-stakes, unchanged, non-owned "still early" read. Anything
 * highly relevant (owned), upgraded to a stronger action, high-urgency, or
 * showing a material thesis transition always stays eligible.
 */
function isEligibleForDashboardRadar(
  item: BackgroundIntelligenceItem,
  presentations: Record<string, RadarIntelligencePresentation> | undefined,
): boolean {
  if (!presentations) return true;
  const humanAction = presentations[item.id]?.humanAction;
  if (!humanAction) return true;

  if (humanAction.action !== "WAIT") return true;
  if (humanAction.ownershipContext === "owned") return true;
  if (humanAction.urgency !== "LOW") return true;
  if (item.thesisState && item.previousThesisState && item.thesisState !== item.previousThesisState) return true;

  return false;
}

/**
 * Selects at most `MAX_RADAR_ITEMS` (2) candidates — never padded: 1
 * genuinely qualifying candidate renders as 1 card, 0 renders the calm
 * empty state. Deterministic: importance/attention-derived `rank` desc,
 * then `id` as a final reproducible tie-break (same discipline as
 * `importance-engine.ts`'s own sort).
 */
export function buildRadarCandidates(input: BuildRadarCandidatesInput): RadarCandidate[] {
  const eligibleBackgroundItems = input.backgroundRadarItems.filter((item) =>
    isEligibleForDashboardRadar(item, input.presentations),
  );
  const fromBackground = eligibleBackgroundItems.map(radarCandidateFromBackgroundItem);
  const fromBrain = input.context
    ? buildBrainOpportunityCandidates(input.context, input.excludeFindingIds)
    : [];

  return dedupeBySymbol([...fromBackground, ...fromBrain])
    .sort((a, b) => {
      if (b.rank !== a.rank) return b.rank - a.rank;
      return a.id.localeCompare(b.id);
    })
    .slice(0, MAX_RADAR_ITEMS);
}
