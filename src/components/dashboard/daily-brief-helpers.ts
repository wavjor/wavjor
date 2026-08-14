import type { IntelligenceFinding } from "@/components/dashboard/intelligence-types";
import type {
  BackgroundIntelligenceForDashboard,
  BackgroundIntelligenceItem,
  BackgroundMonitoringStatus,
} from "@/features/background-intelligence/types";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import { THESIS_STATE_LABEL } from "@/features/background-intelligence/presentation";
import type { ThesisState } from "@/features/thesis-lifecycle/types";
import type {
  DailyBrief,
  DailyBriefChangeStats,
  DailyBriefDisplayState,
  DailyBriefHighlight,
} from "@/components/dashboard/daily-brief-types";

/**
 * Today's Brief — pure composition over data every other Dashboard section
 * already fetched (`IntelligenceSurface`'s `IntelligenceFinding[]`,
 * `background-intelligence`'s three buckets). No I/O, no AI, no new
 * engine — see `daily-brief-types.ts`'s own doc comment. Extracted out of
 * any component so it's directly unit-testable (this app's established
 * pattern — see `intelligence-surface-helpers.ts`/`wavjor-radar-helpers.ts`).
 */

export const MAX_DAILY_BRIEF_HIGHLIGHTS = 3;

// ---------------------------------------------------------------------------
// Deterministic priority tiers (Phase 24) — lower number = higher priority.
// Within a tier, candidates keep the order their source array already
// ranked them in (What Matters is Brain-ranked; the background buckets are
// attention-sorted) — this module never invents its own scoring beyond
// which tier a candidate belongs to.
// ---------------------------------------------------------------------------

const TIER_DIRECT_OWNED_INVALIDATION = 0;
const TIER_DIRECT_OWNED_WEAKENING = 1;
const TIER_DIRECT_HIGH_RISK = 2;
const TIER_THESIS_CONFIRMATION = 3;
const TIER_OTHER_TRANSITION = 4;
const TIER_STRONG_RELEVANT_OPPORTUNITY = 5;
const TIER_BROADER_OPPORTUNITY = 6;
const TIER_GENERIC_WHAT_MATTERS = 7;
const TIER_OTHER_BACKGROUND = 8;

type BriefCandidate = {
  id: string;
  tier: number;
  text: string;
  symbol: string | null;
  href: string | null;
  presentationId: string | null;
};

type ThesisTransitionKind = "invalidated" | "weakened" | "strengthened" | null;

function classifyTransition(state: ThesisState): ThesisTransitionKind {
  if (state === "INVALIDATED") return "invalidated";
  if (state === "WEAKENING") return "weakened";
  if (state === "CONFIRMING" || state === "CONFIRMED") return "strengthened";
  return null;
}

/** `true` only for a REAL transition this evaluation — never a sticky/unchanged state (mirrors `while-you-were-away-helpers.ts`'s `thesisTransitionLabel` guard exactly). */
function hasRealTransition(item: BackgroundIntelligenceItem): boolean {
  return (
    item.thesisState !== null &&
    item.previousThesisState !== null &&
    item.previousThesisState !== item.thesisState
  );
}

function transitionPhrase(item: BackgroundIntelligenceItem): string {
  const symbol = item.symbol ?? "This situation";
  const state = item.thesisState as ThesisState;
  const kind = classifyTransition(state);
  if (kind === "invalidated") return `${symbol}'s setup was invalidated.`;
  if (kind === "weakened") return `${symbol} weakened.`;
  if (kind === "strengthened") return `${symbol} strengthened to ${THESIS_STATE_LABEL[state]}.`;
  const previous = THESIS_STATE_LABEL[item.previousThesisState as ThesisState];
  return `${symbol} moved from ${previous} to ${THESIS_STATE_LABEL[state]}.`;
}

function tierForTransition(item: BackgroundIntelligenceItem, kind: ThesisTransitionKind): number {
  const isOwned = item.relevanceClass === "DIRECTLY_AFFECTS_YOU";
  if (kind === "invalidated") return isOwned ? TIER_DIRECT_OWNED_INVALIDATION : TIER_OTHER_TRANSITION;
  if (kind === "weakened") return isOwned ? TIER_DIRECT_OWNED_WEAKENING : TIER_OTHER_TRANSITION;
  if (kind === "strengthened") return TIER_THESIS_CONFIRMATION;
  return TIER_OTHER_BACKGROUND;
}

function backgroundCandidate(item: BackgroundIntelligenceItem): BriefCandidate {
  const presentationId = item.sourceEngine === "radar" ? item.id : null;
  if (hasRealTransition(item)) {
    const kind = classifyTransition(item.thesisState as ThesisState);
    return {
      id: `bg:${item.id}`,
      tier: tierForTransition(item, kind),
      text: transitionPhrase(item),
      symbol: item.symbol,
      href: item.href,
      presentationId,
    };
  }
  if (item.relevanceClass === "BROADER_OPPORTUNITY") {
    return {
      id: `bg:${item.id}`,
      tier: TIER_BROADER_OPPORTUNITY,
      text: `${item.symbol ?? "A new situation"} — a new broader opportunity Wavjor flagged.`,
      symbol: item.symbol,
      href: item.href,
      presentationId,
    };
  }
  if (item.relevanceClass === "RELEVANT_TO_YOU") {
    return {
      id: `bg:${item.id}`,
      tier: TIER_STRONG_RELEVANT_OPPORTUNITY,
      text: item.title,
      symbol: item.symbol,
      href: item.href,
      presentationId,
    };
  }
  return {
    id: `bg:${item.id}`,
    tier: TIER_OTHER_BACKGROUND,
    text: item.title,
    symbol: item.symbol,
    href: item.href,
    presentationId,
  };
}

function whatMattersCandidate(finding: IntelligenceFinding): BriefCandidate {
  const isPortfolioRisk = finding.category === "PORTFOLIO RISK" || finding.category === "STRESS";
  return {
    id: `wm:${finding.id}`,
    tier: isPortfolioRisk ? TIER_DIRECT_HIGH_RISK : TIER_GENERIC_WHAT_MATTERS,
    text: finding.description,
    symbol: null,
    href: finding.href,
    presentationId: null,
  };
}

function buildCandidates(
  whatMattersFindings: IntelligenceFinding[],
  background: BackgroundIntelligenceForDashboard,
): BriefCandidate[] {
  const candidates: BriefCandidate[] = whatMattersFindings.map(whatMattersCandidate);

  const usedBackgroundIds = new Set<string>();
  for (const item of background.whileYouWereAway) {
    usedBackgroundIds.add(item.id);
    candidates.push(backgroundCandidate(item));
  }
  for (const item of background.radarHighlights) {
    if (usedBackgroundIds.has(item.id)) continue;
    usedBackgroundIds.add(item.id);
    candidates.push(backgroundCandidate(item));
  }

  return candidates;
}

function selectHighlights(candidates: BriefCandidate[]): BriefCandidate[] {
  return [...candidates]
    .sort((a, b) => a.tier - b.tier)
    .slice(0, MAX_DAILY_BRIEF_HIGHLIGHTS);
}

// ---------------------------------------------------------------------------
// Change stats (Phase 6/7/9) — real transitions only, never a rescan of an
// unchanged state, reusing the exact same `hasRealTransition`/
// `classifyTransition` rules the highlight candidates themselves use.
// ---------------------------------------------------------------------------

export function buildDailyBriefChangeStats(
  background: BackgroundIntelligenceForDashboard,
): DailyBriefChangeStats {
  const stats: DailyBriefChangeStats = {
    strengthenedCount: 0,
    weakenedCount: 0,
    invalidatedCount: 0,
    newOpportunityCount: 0,
  };

  const seenTransitionIds = new Set<string>();
  const seenOpportunityIds = new Set<string>();
  const allRelevantItems = [...background.whileYouWereAway, ...background.radarHighlights];

  for (const item of allRelevantItems) {
    if (hasRealTransition(item) && !seenTransitionIds.has(item.id)) {
      seenTransitionIds.add(item.id);
      const kind = classifyTransition(item.thesisState as ThesisState);
      if (kind === "invalidated") stats.invalidatedCount += 1;
      else if (kind === "weakened") stats.weakenedCount += 1;
      else if (kind === "strengthened") stats.strengthenedCount += 1;
    }
    if (item.relevanceClass === "BROADER_OPPORTUNITY" && !seenOpportunityIds.has(item.id)) {
      seenOpportunityIds.add(item.id);
      stats.newOpportunityCount += 1;
    }
  }

  return stats;
}

const NUMBER_WORDS: Record<number, string> = { 1: "one", 2: "two", 3: "three", 4: "four", 5: "five" };
function countWord(n: number): string {
  return NUMBER_WORDS[n] ?? String(n);
}
function plural(n: number, word: string): string {
  return n === 1 ? word : `${word}s`;
}
function pluralOpportunity(n: number): string {
  return n === 1 ? "opportunity" : "opportunities";
}

function buildSinceLastVisitLine(stats: DailyBriefChangeStats): string | null {
  const parts: string[] = [];
  if (stats.strengthenedCount > 0) parts.push(`${stats.strengthenedCount} strengthened`);
  if (stats.weakenedCount > 0) parts.push(`${stats.weakenedCount} weakened`);
  if (stats.invalidatedCount > 0) parts.push(`${stats.invalidatedCount} invalidated`);
  if (stats.newOpportunityCount > 0) {
    parts.push(`${stats.newOpportunityCount} new ${pluralOpportunity(stats.newOpportunityCount)}`);
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

// ---------------------------------------------------------------------------
// Lead sentence (Phase 4) — the top-ranked highlight's own sentence, plus at
// most one extra clause when the counts add genuinely new information the
// top highlight didn't already state. Never a template placeholder, never a
// claim ("markets look great") the selected candidate doesn't support.
// ---------------------------------------------------------------------------

function buildBriefLead(top: BriefCandidate, stats: DailyBriefChangeStats): string {
  const base = top.text.replace(/\.$/, "");
  if (stats.strengthenedCount > 0 && top.tier !== TIER_THESIS_CONFIRMATION) {
    return `${base}, while ${countWord(stats.strengthenedCount)} ${plural(stats.strengthenedCount, "setup")} strengthened.`;
  }
  if (stats.newOpportunityCount > 0 && top.tier !== TIER_BROADER_OPPORTUNITY) {
    return `${base}, while Wavjor found ${countWord(stats.newOpportunityCount)} new broader ${pluralOpportunity(stats.newOpportunityCount)}.`;
  }
  if (stats.weakenedCount > 0 && top.tier !== TIER_OTHER_TRANSITION && top.tier !== TIER_DIRECT_OWNED_WEAKENING) {
    return `${base}, while ${countWord(stats.weakenedCount)} ${plural(stats.weakenedCount, "situation")} weakened.`;
  }
  return `${base}.`;
}

const QUIET_LEAD =
  "No major changes today. Your portfolio remains broadly stable and Wavjor is continuing to watch.";
const STARTING_LEAD =
  "Today's brief is not available yet. Wavjor is just getting started monitoring your portfolio and watchlist.";
const UNAVAILABLE_LEAD =
  "Today's brief is not available yet. Wavjor is continuing to collect the latest intelligence.";

/**
 * Phase 12's "new user / global discovery" brief is deliberately NOT a
 * separate lead template here: any real broader-opportunity candidate
 * (`radarHighlights`/`whileYouWereAway`) already becomes a highlight via
 * `buildCandidates()`, which means `highlights.length > 0` and this
 * function's caller never reaches the quiet/starting/unavailable branch at
 * all — the opportunity surfaces through the normal "brief" lead
 * (`buildBriefLead`) instead of a bespoke discovery sentence. This branch is
 * only ever reached when there is truly nothing to report anywhere,
 * including discovery — so it never has real opportunities to announce.
 */

// ---------------------------------------------------------------------------
// Watch-next line (Phase 9/15) — reuses the exact same composed sentence
// `wavjor-watching-helpers.ts` already builds from a real
// `RadarIntelligencePresentation.watchNext`, never new copy.
// ---------------------------------------------------------------------------

function watchNextLineFor(
  candidate: BriefCandidate | undefined,
  presentations: Record<string, RadarIntelligencePresentation>,
): string | null {
  if (!candidate?.presentationId) return null;
  const presentation = presentations[candidate.presentationId];
  if (!presentation) return null;

  // Action-First UX V1 — prefer the Human Action Engine's own watch-next
  // (already worded for this exact purpose) when available; falls back to
  // the pre-existing technical-guidance phrasing unchanged otherwise.
  if (presentation.humanAction && presentation.humanAction.watchNext.length > 0) {
    return `Watching: ${presentation.humanAction.watchNext.join(" · ")}`;
  }

  if (presentation.watchNext.length === 0) return null;
  return `Watching whether ${presentation.watchNext.join(" and ")} continue to confirm the setup.`;
}

function resolveDisplayState(
  hasHighlights: boolean,
  monitoringStatus: BackgroundMonitoringStatus,
): DailyBriefDisplayState {
  if (hasHighlights) return "brief";
  if (monitoringStatus.status === "NEVER_RUN") return "starting";
  if (monitoringStatus.status === "UNAVAILABLE") return "unavailable";
  return "quiet";
}

export function buildDailyBrief(
  whatMattersFindings: IntelligenceFinding[],
  background: BackgroundIntelligenceForDashboard,
): DailyBrief {
  const changeStats = buildDailyBriefChangeStats(background);
  const candidates = buildCandidates(whatMattersFindings, background);
  const highlights = selectHighlights(candidates);
  const displayState = resolveDisplayState(highlights.length > 0, background.monitoringStatus);
  const opportunitiesLink = changeStats.newOpportunityCount > 0 ? "/opportunities?scope=broader" : null;

  if (displayState !== "brief") {
    const lead =
      displayState === "starting"
        ? STARTING_LEAD
        : displayState === "unavailable"
          ? UNAVAILABLE_LEAD
          : QUIET_LEAD;
    return {
      displayState,
      lead,
      highlights: [],
      changeStats,
      sinceLastVisitLine: buildSinceLastVisitLine(changeStats),
      watchNextLine: null,
      opportunitiesLink,
      generatedAt: background.monitoringStatus.lastCheckedAt,
    };
  }

  const lead = buildBriefLead(highlights[0], changeStats);
  const highlightViews: DailyBriefHighlight[] = highlights.map((candidate) => ({
    id: candidate.id,
    text: candidate.text,
    symbol: candidate.symbol,
    href: candidate.href,
    presentationId: candidate.presentationId,
  }));

  return {
    displayState,
    lead,
    highlights: highlightViews,
    changeStats,
    sinceLastVisitLine: buildSinceLastVisitLine(changeStats),
    watchNextLine: watchNextLineFor(highlights[0], background.radarPresentations),
    opportunitiesLink,
    generatedAt: background.monitoringStatus.lastCheckedAt,
  };
}
