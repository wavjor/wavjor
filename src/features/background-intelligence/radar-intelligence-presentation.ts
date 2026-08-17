import type { RadarFreshnessState, RadarSituationRecord } from "@/features/radar-engine/types";
import type {
  CauseClassification,
  CauseDriver,
  CauseDriverType,
} from "@/features/cause-attribution/types";
import type { ThesisState } from "@/features/thesis-lifecycle/types";
import type { RelevanceClass, RiskAlignment } from "@/features/personal-relevance/types";
import type {
  ActionConfidenceBand,
  DecisionGuidanceAction,
  SetupQualityBand,
} from "@/features/decision-guidance/types";
import {
  CAUSE_CLASSIFICATION_LABEL,
  DECISION_ACTION_LABEL,
  RISK_MISMATCH_LABEL,
  THESIS_STATE_LABEL,
} from "@/features/background-intelligence/labels";
import {
  buildHumanActionDecisionFromRadarSituation,
  buildThesisContext,
} from "@/features/human-action-engine/from-radar-situation";
import { buildHumanActionPresentation } from "@/features/human-action-engine/presentation";
import type { RadarSituationPersonalContext } from "@/features/human-action-engine/from-radar-situation";
import type { HumanActionPresentation } from "@/features/human-action-engine/presentation";
import type { HumanActionDecisionSnapshot, PositionContext } from "@/features/human-action-engine/types";
import {
  buildHumanActionPresentationFromSnapshot,
  isSnapshotFreshForRecord,
} from "@/features/decision-tracking/presentation";
import type { DecisionSnapshot, DecisionTransitionPresentation } from "@/features/decision-tracking/types";
import type { ThesisHealth, ThesisHealthComparisonInput } from "@/features/evidence-engine/health-types";
import type { EvidenceItem } from "@/features/evidence-engine/types";
import {
  classifyNewsThesisRelation,
  type NewsThesisRelation,
} from "@/features/evidence-engine/news-thesis-relation";
import {
  classifyHumanActionFreshness,
  type HumanActionFreshness,
} from "@/features/human-action-engine/action-freshness";
import {
  resolveRegimeAlignment,
  REGIME_ALIGNMENT_LABEL,
  type RegimeAlignment,
} from "@/features/market-regime/alignment";
import type { MarketRegimeClassification } from "@/features/market-regime/types";

/**
 * Radar Intelligence Presentation V2 — the ONE authoritative translation
 * layer from a fully-decided `RadarSituationRecord` (Radar Engine + Cause
 * Attribution + Thesis Lifecycle + Personal Relevance + Decision Guidance,
 * all already computed and persisted) into plain-language UI content.
 *
 * Every field here is derived ONLY from already-decided, already-persisted
 * fields — no market truth, no personal relevance, no decision logic is
 * computed in this file. It is purely "translate the deterministic engines'
 * own vocabulary into a sentence a normal user can read," following the
 * exact discipline `presentation.ts`'s `THESIS_STATE_LABEL`/
 * `CAUSE_CLASSIFICATION_LABEL`/`DECISION_ACTION_LABEL` already established —
 * this module extends that translation to the full Radar Detail surface
 * instead of stopping at single-enum labels.
 *
 * Every rendered sentence must be traceable to a real field on `record`;
 * nothing here invents a cause, a price level, or a relationship the
 * evidence doesn't establish. `CAUSE_UNKNOWN` / missing thesis / missing
 * personal relevance are all valid, honestly-rendered states, never patched
 * over with a fabricated fallback.
 */

// ---------------------------------------------------------------------------
// Driver-type vocabulary — reused for whatHappened, watch/confirm/invalidate
// ---------------------------------------------------------------------------

/** A short, human noun phrase for what this driver type represents as ongoing market evidence. */
const DRIVER_EVIDENCE_PHRASE: Record<CauseDriverType, string | null> = {
  MOMENTUM: "momentum",
  RELATIVE_STRENGTH: "relative strength",
  SECTOR_MOVE: "sector context",
  MARKET_MOVE: "broad market support",
  VOLUME: "volume",
  VOLATILITY: "volatility",
  EARNINGS: "the earnings picture",
  GUIDANCE: "company guidance",
  REGULATORY: "the regulatory picture",
  LEGAL: "the legal situation",
  M_AND_A: "deal developments",
  MACRO: "macro conditions",
  COMPANY_EVENT_OTHER: "the underlying catalyst",
  UNKNOWN: null,
};

/** "What would keep this going" phrasing, keyed by driver type. */
const DRIVER_CONFIRMATION_PHRASE: Record<CauseDriverType, string | null> = {
  MOMENTUM: "momentum continuation",
  RELATIVE_STRENGTH: "relative-strength confirmation",
  SECTOR_MOVE: "sector support",
  MARKET_MOVE: "broad market support",
  VOLUME: "volume confirmation",
  VOLATILITY: "volatility stabilizing",
  EARNINGS: "earnings follow-through",
  GUIDANCE: "guidance follow-through",
  REGULATORY: "regulatory clarity",
  LEGAL: "legal resolution",
  M_AND_A: "deal developments",
  MACRO: "supportive macro conditions",
  COMPANY_EVENT_OTHER: "catalyst follow-through",
  UNKNOWN: null,
};

/** "What would break this" phrasing, keyed by driver type. */
const DRIVER_INVALIDATION_PHRASE: Record<CauseDriverType, string | null> = {
  MOMENTUM: "momentum reverses",
  RELATIVE_STRENGTH: "relative strength deteriorates",
  SECTOR_MOVE: "sector support breaks down",
  MARKET_MOVE: "broad market support breaks down",
  VOLUME: "volume support fades",
  VOLATILITY: "volatility spikes against the setup",
  EARNINGS: "the earnings picture turns",
  GUIDANCE: "guidance is walked back",
  REGULATORY: "the regulatory picture turns unfavorable",
  LEGAL: "the legal situation turns unfavorable",
  M_AND_A: "the deal falls through",
  MACRO: "macro conditions turn unfavorable",
  COMPANY_EVENT_OTHER: "the catalyst is contradicted by new evidence",
  UNKNOWN: null,
};

function distinctDriverPhrases(
  drivers: CauseDriver[],
  phraseMap: Record<CauseDriverType, string | null>,
): string[] {
  const seen = new Set<string>();
  const phrases: string[] = [];
  for (const driver of drivers) {
    const phrase = phraseMap[driver.driverType];
    if (phrase && !seen.has(phrase)) {
      seen.add(phrase);
      phrases.push(phrase);
    }
  }
  return phrases;
}

function joinWithAnd(items: string[]): string {
  if (items.length === 0) return "";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

// ---------------------------------------------------------------------------
// WHAT HAPPENED — observable facts only, never a fabricated cause
// ---------------------------------------------------------------------------

const DIRECTION_VERB: Record<string, string | null> = {
  POSITIVE: "improving",
  NEGATIVE: "weakening",
  MIXED: "mixed",
  UNKNOWN: null,
};

function isForwardThesisTransition(previous: ThesisState, next: ThesisState): boolean {
  const order: ThesisState[] = ["EARLY_SETUP", "CONFIRMING", "CONFIRMED"];
  return (
    order.includes(previous) &&
    order.includes(next) &&
    order.indexOf(next) > order.indexOf(previous)
  );
}

function isWeakeningThesisTransition(previous: ThesisState, next: ThesisState): boolean {
  return next === "WEAKENING" || (next === "INVALIDATED" && previous !== "WEAKENING");
}

export function buildRadarWhatHappened(record: RadarSituationRecord): string {
  const subject = record.primarySymbol ?? record.affectedAssets[0] ?? "The market";
  const thesis = record.thesis ?? null;
  const supportingDrivers = record.cause?.supportingDrivers ?? [];
  const evidencePhrases = distinctDriverPhrases(supportingDrivers, DRIVER_EVIDENCE_PHRASE).slice(
    0,
    2,
  );

  // Honest thesis-transition wording always takes priority — it's the most
  // specific, most truthful statement available when a real prior state
  // exists (`thesis.previousState`, never fabricated — see
  // `ThesisSnapshot.previousState`'s own doc comment).
  if (thesis?.previousState && thesis.previousState !== thesis.state) {
    if (thesis.state === "INVALIDATED") {
      return `The evidence supporting ${subject}'s setup no longer meets Wavjor's requirements.`;
    }
    if (thesis.state === "RESOLVED") {
      return `${subject}'s setup has resolved — Wavjor is no longer actively tracking it as a live setup.`;
    }
    if (isForwardThesisTransition(thesis.previousState, thesis.state)) {
      return `${subject} moved from ${THESIS_STATE_LABEL[thesis.previousState]} to ${THESIS_STATE_LABEL[thesis.state]} as supporting market evidence strengthened.`;
    }
    if (isWeakeningThesisTransition(thesis.previousState, thesis.state)) {
      const supportClause =
        evidencePhrases.length > 0 ? `'s supporting ${joinWithAnd(evidencePhrases)}` : "'s setup";
      return `${subject}${supportClause} weakened, reducing support for the current thesis.`;
    }
  }

  const directionVerb = DIRECTION_VERB[record.direction];
  if (evidencePhrases.length > 0 && directionVerb) {
    const verb = evidencePhrases.length > 1 ? "are" : "is";
    const sectorSupported = supportingDrivers.some((d) => d.driverType === "SECTOR_MOVE");
    const sectorClause =
      sectorSupported && !evidencePhrases.includes("sector context")
        ? " while sector context remains supportive"
        : "";
    return `${subject} ${joinWithAnd(evidencePhrases)} ${verb} ${directionVerb}${sectorClause}.`;
  }

  if (record.evidenceQuality.liveSupportingCount === 0) {
    return "Wavjor detected a meaningful change, but the available evidence is not strong enough to explain it yet.";
  }

  if (record.summaryFacts.length > 0) {
    // Production Semantic + Risk-Fit Cleanup V1 Phase 7 — factual and
    // concise, no unsupported causal claim, explains what Wavjor is doing
    // about it rather than the generic, passive "tracking the situation as
    // it develops."
    return `${subject} showed a meaningful market move. Wavjor is tracking whether it changes the thesis.`;
  }

  return `Wavjor detected a change in ${subject}.`;
}

// ---------------------------------------------------------------------------
// WHY ON RADAR
// ---------------------------------------------------------------------------

/** Held positions at/above this real portfolio weight are framed as materially affecting the portfolio, not just "worth a look." */
const MATERIAL_WEIGHT_THRESHOLD_PERCENT = 15;

export function buildWhyOnRadar(record: RadarSituationRecord): string {
  const thesis = record.thesis ?? null;
  const relevance = record.personalRelevance ?? null;

  if (thesis?.previousState && thesis.previousState !== thesis.state) {
    if (isWeakeningThesisTransition(thesis.previousState, thesis.state)) {
      return thesis.previousState === "CONFIRMED"
        ? "A previously confirmed thesis is losing supporting evidence."
        : "This setup is losing the evidence that first put it on Radar.";
    }
    if (isForwardThesisTransition(thesis.previousState, thesis.state)) {
      return "Supporting evidence has strengthened enough for Wavjor to raise its confidence.";
    }
  }

  if (relevance?.isHeld && relevance.portfolioWeightPercent >= MATERIAL_WEIGHT_THRESHOLD_PERCENT) {
    return "This position is moving enough to materially affect your portfolio.";
  }

  if (relevance?.relevanceClass === "BROADER_OPPORTUNITY") {
    return "A globally-ranked setup has become strong enough for active monitoring.";
  }

  if (record.evidenceQuality.familyCount >= 2) {
    return "Multiple independent market signals are strengthening together.";
  }

  if (relevance?.isHeld || relevance?.isWatchlisted) {
    return "Something changed in a position you hold or follow.";
  }

  return "Wavjor detected a change worth tracking.";
}

// ---------------------------------------------------------------------------
// CAUSE
// ---------------------------------------------------------------------------

/**
 * News Intelligence V2 — neutral, deterministic "what happened" phrasing
 * per `CauseDriverType`, deliberately distinct from `summary`/`canonicalTitle`
 * below (which may carry the SOURCE's own, possibly sensational, headline
 * verbatim — that raw text stays available as provenance, never as
 * Wavjor's own framing). `null` for `UNKNOWN` — an honest "couldn't
 * categorize this evidence" case never gets a fabricated phrase.
 */
const DRIVER_WHAT_HAPPENED_PHRASE: Record<CauseDriverType, string | null> = {
  EARNINGS: "reported earnings results",
  GUIDANCE: "updated its outlook or guidance",
  REGULATORY: "had a regulatory development",
  LEGAL: "had a legal development",
  M_AND_A: "was involved in M&A activity",
  MACRO: "was affected by macro conditions",
  COMPANY_EVENT_OTHER: "had a company-specific development",
  SECTOR_MOVE: "moved with its sector",
  MARKET_MOVE: "moved with the broader market",
  MOMENTUM: "showed a momentum move",
  RELATIVE_STRENGTH: "showed a relative-strength move versus peers",
  VOLUME: "saw unusual trading volume",
  VOLATILITY: "saw a volatility spike",
  UNKNOWN: null,
};

/** News Intelligence V2 Phase 7 — deterministic, bounded "market significance" sentence per driver type. Never free-form invented narrative. */
const DRIVER_WHY_MATTERS_PHRASE: Record<CauseDriverType, string | null> = {
  EARNINGS: "Earnings results can materially change the near-term outlook and the current thesis.",
  GUIDANCE: "Updated guidance can shift the market's expectations for future performance.",
  REGULATORY: "Regulatory developments can introduce new risk or constraints on the business.",
  LEGAL: "Legal developments can create financial or reputational risk.",
  M_AND_A: "M&A activity can materially change ownership, strategy, or valuation.",
  MACRO: "Macro conditions can pressure or support the thesis independent of company-specific factors.",
  COMPANY_EVENT_OTHER: "Company-specific developments can affect the near-term outlook.",
  SECTOR_MOVE: "Sector-wide moves can affect this position even without company-specific news.",
  MARKET_MOVE: "Broad market moves can affect this position independent of company-specific news.",
  MOMENTUM: "Momentum shifts can affect near-term price behavior.",
  RELATIVE_STRENGTH: "Relative-strength changes can signal shifting demand versus peers.",
  VOLUME: "Unusual volume can signal a shift in investor interest.",
  VOLATILITY: "Higher volatility can increase the risk around this position.",
  UNKNOWN: null,
};

/** News Intelligence V2 Phase 38 — how much real source detail this driver actually carries; the user-facing explanation must never exceed what this reports. */
export type NewsDataQuality = "COMPLETE" | "PARTIAL" | "MINIMAL";

function classifyNewsDataQuality(driver: CauseDriver | null): NewsDataQuality {
  if (!driver) return "MINIMAL";
  const hasHeadline = driver.headline !== null;
  const hasSource = driver.sourceName !== null;
  if (hasHeadline && hasSource) return "COMPLETE";
  if (hasHeadline || hasSource) return "PARTIAL";
  return "MINIMAL";
}

/** Phase 6/24 — neutral, factual, never the source's own (possibly sensational) framing. `null` when no primary driver exists, or its type is `UNKNOWN` (Phase 39 — honest silence over a guess). */
export function buildCauseWhatHappened(record: RadarSituationRecord): string | null {
  const primary = record.cause?.primaryDriver;
  if (!primary) return null;
  const phrase = DRIVER_WHAT_HAPPENED_PHRASE[primary.driverType];
  if (!phrase) return null;
  const subject = record.primarySymbol ?? "This situation";
  return `${subject} ${phrase}.`;
}

/** Phase 7 — deterministic market-significance sentence, `null` under the same honest conditions as `buildCauseWhatHappened`. */
export function buildCauseWhyItMatters(record: RadarSituationRecord): string | null {
  const primary = record.cause?.primaryDriver;
  if (!primary) return null;
  return DRIVER_WHY_MATTERS_PHRASE[primary.driverType] ?? null;
}

export type CausePresentation = {
  classification: CauseClassification;
  label: string;
  summary: string;
  confidenceScore: number | null;
  canonicalTitle: string | null;
  source: string | null;
  publishedAt: string | null;
  /** News Intelligence V2 Phase 34 — the original article URL, when the underlying `CauseDriver` carries one. `null` whenever no real link exists (never a fabricated one). Additive: no prior consumer read a URL off this presentation at all. */
  sourceUrl: string | null;
  /** News Intelligence V2 — neutral "what happened"/"why it matters" (Phase 6/7), and how complete the underlying source data actually is (Phase 38). All additive; `summary`/`canonicalTitle` above are UNCHANGED so existing consumers (Opportunities cards, prior tests) keep working byte-for-byte. */
  whatHappened: string | null;
  whyItMatters: string | null;
  dataQuality: NewsDataQuality;
  /** Part 5 §5/§8/§9 — `null` when no NEWS_CATALYST evidence for this cause was available to classify (see `resolveThesisImpact`'s own doc comment for exactly when that is). */
  thesisImpact: NewsThesisRelation | null;
};

function buildCauseSummary(record: RadarSituationRecord): string {
  const cause = record.cause;
  if (!cause) return "Wavjor has not yet evaluated a cause for this situation.";

  const primary = cause.primaryDriver;
  const evidencePhrases = distinctDriverPhrases(cause.supportingDrivers, DRIVER_EVIDENCE_PHRASE);
  const subject = record.primarySymbol ?? "This situation";

  if (cause.classification === "CAUSE_UNKNOWN") {
    const directionVerb = DIRECTION_VERB[record.direction];
    if (evidencePhrases.length > 0 && directionVerb) {
      return `Wavjor sees ${joinWithAnd(evidencePhrases)} ${directionVerb}, but has not found trustworthy evidence linking the move to a specific catalyst.`;
    }
    return "Wavjor has not found trustworthy evidence linking this move to a specific catalyst.";
  }

  if (primary?.headline) {
    return primary.headline;
  }

  if (primary && evidencePhrases.length > 0) {
    return `${subject}'s ${joinWithAnd(evidencePhrases)} ${evidencePhrases.length > 1 ? "support" : "supports"} this move.`;
  }

  if (cause.classification === "CONTRIBUTING_FACTORS" && evidencePhrases.length > 0) {
    return `Multiple contributing factors — ${joinWithAnd(evidencePhrases)} — support this move, though none independently confirms a single cause.`;
  }

  return "Wavjor identified supporting evidence for this move without a single dominant driver.";
}

/**
 * Part 5 §5/§8/§9 — the news item's relation to thesis health, gated by the
 * SAME `dataQuality` this presentation already computes from real source
 * completeness (never a second, independent content-confidence signal).
 * `MINIMAL` data quality (no headline, no source name — the closest
 * existing proxy for `HEADLINE_ONLY`/`FETCH_FAILED`) is capped down to
 * `INSUFFICIENT_EVIDENCE` regardless of what the classifier itself
 * computed — "never show strong thesis relation based only on weak
 * headline evidence" (Part 5's own instruction), enforced here rather than
 * trusted to the caller. `null` when there's no matching NEWS_CATALYST
 * evidence item at all (most situations, and every SNAPSHOT-sourced
 * drawer open — `health`/`newsEvidence` are only available on the rarer
 * FALLBACK_COMPUTED path, a disclosed scope boundary, not a fabricated
 * "always available" feature).
 */
function resolveThesisImpact(
  primary: CauseDriver | null,
  dataQuality: NewsDataQuality,
  health: ThesisHealth | null,
  newsEvidence: EvidenceItem[] | undefined,
): NewsThesisRelation | null {
  if (!primary || !health || !newsEvidence || newsEvidence.length === 0) return null;
  const matched = newsEvidence.find((item) => item.source.refId === primary.evidenceRefId);
  if (!matched) return null;
  const relation = classifyNewsThesisRelation(matched, health);
  return dataQuality === "MINIMAL" && relation !== "INSUFFICIENT_EVIDENCE" ? "INSUFFICIENT_EVIDENCE" : relation;
}

export function buildCausePresentation(
  record: RadarSituationRecord,
  health?: ThesisHealth | null,
  newsEvidence?: EvidenceItem[],
): CausePresentation | null {
  const cause = record.cause;
  if (!cause) return null;
  const primary = cause.primaryDriver;
  const dataQuality = classifyNewsDataQuality(primary ?? null);
  return {
    classification: cause.classification,
    label: CAUSE_CLASSIFICATION_LABEL[cause.classification],
    summary: buildCauseSummary(record),
    confidenceScore: cause.classification === "CAUSE_UNKNOWN" ? null : cause.confidenceScore,
    canonicalTitle: primary?.headline ?? null,
    source: primary?.sourceName ?? null,
    publishedAt: primary?.effectiveAt ?? null,
    sourceUrl: primary?.sourceUrl ?? null,
    whatHappened: buildCauseWhatHappened(record),
    whyItMatters: buildCauseWhyItMatters(record),
    dataQuality,
    thesisImpact: resolveThesisImpact(primary ?? null, dataQuality, health ?? null, newsEvidence),
  };
}

// ---------------------------------------------------------------------------
// PERSONAL RELEVANCE
// ---------------------------------------------------------------------------

export const RELEVANCE_CLASS_LABEL: Record<RelevanceClass, string> = {
  DIRECTLY_AFFECTS_YOU: "Directly affects you",
  RELEVANT_TO_YOU: "Relevant to you",
  BROADER_OPPORTUNITY: "Broader opportunity",
  MARKET_WIDE: "Market-wide",
};

export type PersonalRelevancePresentation = {
  relevanceClass: RelevanceClass;
  label: string;
  explanation: string;
  riskAlignment: RiskAlignment;
  riskAlignmentLabel: string | null;
};

function buildRelevanceExplanation(record: RadarSituationRecord): string {
  const relevance = record.personalRelevance;
  const symbol = record.primarySymbol ?? "this asset";
  if (!relevance) return "Wavjor has not yet evaluated how this relates to you.";

  switch (relevance.relevanceClass) {
    case "DIRECTLY_AFFECTS_YOU":
      return relevance.portfolioWeightPercent > 0
        ? `You own ${symbol} and it represents ${relevance.portfolioWeightPercent.toFixed(1)}% of your portfolio.`
        : `You currently hold ${symbol}.`;
    case "RELEVANT_TO_YOU":
      return `${symbol} is on your watchlist.`;
    case "BROADER_OPPORTUNITY":
      return `You don't currently own or watch ${symbol}. Wavjor detected it as a broader market opportunity.`;
    case "MARKET_WIDE":
      return "This is a broader market development rather than a position-specific event.";
  }
}

export function buildPersonalRelevancePresentation(
  record: RadarSituationRecord,
): PersonalRelevancePresentation | null {
  const relevance = record.personalRelevance;
  if (!relevance) return null;
  return {
    relevanceClass: relevance.relevanceClass,
    label: RELEVANCE_CLASS_LABEL[relevance.relevanceClass],
    explanation: buildRelevanceExplanation(record),
    riskAlignment: relevance.riskAlignment,
    riskAlignmentLabel:
      relevance.riskAlignment === "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE" ? RISK_MISMATCH_LABEL : null,
  };
}

// ---------------------------------------------------------------------------
// DECISION GUIDANCE
// ---------------------------------------------------------------------------

export const SETUP_QUALITY_BAND_LABEL: Record<SetupQualityBand, string> = {
  IGNORE: "Not a real setup",
  WATCHING: "Early watch",
  EARLY_SETUP: "Early setup",
  HIGH_QUALITY: "High quality",
  EXCEPTIONAL: "Exceptional",
};

export const ACTION_CONFIDENCE_BAND_LABEL: Record<ActionConfidenceBand, string> = {
  LOW: "Low",
  MODERATE: "Moderate",
  HIGH: "High",
};

export type DecisionGuidancePresentation = {
  action: DecisionGuidanceAction;
  label: string;
  explanation: string;
};

function buildDecisionExplanation(record: RadarSituationRecord): string {
  const guidance = record.decisionGuidance;
  if (!guidance) return "Wavjor has not yet evaluated guidance for this situation.";
  const relevance = record.personalRelevance;
  const heldWithWeight = Boolean(
    relevance?.isHeld && relevance.portfolioWeightPercent >= MATERIAL_WEIGHT_THRESHOLD_PERCENT,
  );

  switch (guidance.action) {
    case "NO_ACTION":
      return "Wavjor doesn't see enough here to warrant action right now.";
    case "MONITOR":
      return "Wavjor will keep watching for further confirmation.";
    case "INVESTIGATE":
      return "This looks worth a closer look, though it isn't yet a confirmed setup.";
    case "WAIT_FOR_CONFIRMATION":
      return "The setup is strengthening, but the thesis has not yet reached confirmation.";
    case "REVIEW_POSITION":
      return "Supporting evidence for this position has weakened — worth reviewing.";
    case "REVIEW_RISK":
      return heldWithWeight
        ? "Market evidence remains constructive, but your current exposure makes additional risk the more important issue."
        : "Your exposure here is worth reviewing against your risk profile.";
  }
}

export function buildDecisionGuidancePresentation(
  record: RadarSituationRecord,
): DecisionGuidancePresentation | null {
  const guidance = record.decisionGuidance;
  if (!guidance) return null;
  return {
    action: guidance.action,
    label: DECISION_ACTION_LABEL[guidance.action],
    explanation: buildDecisionExplanation(record),
  };
}

// ---------------------------------------------------------------------------
// WATCH / CONFIRM / INVALIDATE
// ---------------------------------------------------------------------------

const FALLBACK_CONFIRMATION = "additional supporting evidence appears";
const FALLBACK_INVALIDATION = "a material contradiction emerges in the evidence";

export function buildConfirmationConditions(record: RadarSituationRecord): string[] {
  const drivers = record.cause?.supportingDrivers ?? [];
  const phrases = distinctDriverPhrases(drivers, DRIVER_CONFIRMATION_PHRASE);
  const conditions = phrases.length > 0 ? [...phrases] : [FALLBACK_CONFIRMATION];
  if (record.evidenceQuality.familyCount < 2) conditions.push("evidence coverage improves");
  return conditions;
}

export function buildInvalidationConditions(record: RadarSituationRecord): string[] {
  const drivers = record.cause?.supportingDrivers ?? [];
  const phrases = distinctDriverPhrases(drivers, DRIVER_INVALIDATION_PHRASE);
  return phrases.length > 0 ? phrases : [FALLBACK_INVALIDATION];
}

export function buildWatchNext(record: RadarSituationRecord): string[] {
  const drivers = record.cause?.supportingDrivers ?? [];
  const phrases = distinctDriverPhrases(drivers, DRIVER_CONFIRMATION_PHRASE);
  return (phrases.length > 0 ? phrases : [FALLBACK_CONFIRMATION]).slice(0, 3);
}

// ---------------------------------------------------------------------------
// EVIDENCE + CONTRADICTIONS
// ---------------------------------------------------------------------------

export type EvidenceSummaryItem = {
  label: string;
  detail: string;
};

const DRIVER_TYPE_LABEL: Record<CauseDriverType, string> = {
  MOMENTUM: "Momentum",
  RELATIVE_STRENGTH: "Relative strength",
  SECTOR_MOVE: "Sector move",
  MARKET_MOVE: "Broad market",
  VOLUME: "Volume",
  VOLATILITY: "Volatility",
  EARNINGS: "Earnings",
  GUIDANCE: "Guidance",
  REGULATORY: "Regulatory",
  LEGAL: "Legal",
  M_AND_A: "M&A",
  MACRO: "Macro",
  COMPANY_EVENT_OTHER: "Company event",
  UNKNOWN: "Evidence",
};

export function buildEvidenceSummary(record: RadarSituationRecord): EvidenceSummaryItem[] {
  const drivers = [
    ...(record.cause?.primaryDriver ? [record.cause.primaryDriver] : []),
    ...(record.cause?.supportingDrivers ?? []),
  ];
  const seen = new Set<string>();
  const items: EvidenceSummaryItem[] = [];
  for (const driver of drivers) {
    if (seen.has(driver.evidenceRefId)) continue;
    seen.add(driver.evidenceRefId);
    const label = DRIVER_TYPE_LABEL[driver.driverType];
    const detail =
      driver.headline ?? (driver.isSimulated ? "Simulated evidence" : "Live market evidence");
    items.push({ label, detail });
  }
  return items;
}

export function buildContradictions(record: RadarSituationRecord): string[] {
  const contradictions = record.cause?.contradictingEvidence ?? [];
  return contradictions.map(
    (item) => `${DRIVER_TYPE_LABEL[item.driverType]} evidence points in the opposite direction.`,
  );
}

// ---------------------------------------------------------------------------
// FRESHNESS
// ---------------------------------------------------------------------------

export const FRESHNESS_LABEL: Record<RadarFreshnessState, string> = {
  FRESH: "Fresh",
  AGING: "Aging",
  STALE: "Stale",
  UNKNOWN: "Unknown freshness",
};

// ---------------------------------------------------------------------------
// The full presentation model
// ---------------------------------------------------------------------------

export type RadarIntelligencePresentation = {
  id: string;
  symbol: string | null;
  thesisState: ThesisState | null;
  thesisLabel: string | null;
  previousThesisState: ThesisState | null;
  thesisTransitionLabel: string | null;

  whatHappened: string;
  whyOnRadar: string;

  cause: CausePresentation | null;
  personalRelevance: PersonalRelevancePresentation | null;
  decisionGuidance: DecisionGuidancePresentation | null;

  setupQuality: { score: number; band: SetupQualityBand; label: string } | null;
  actionConfidence: { score: number; band: ActionConfidenceBand; label: string } | null;

  confirmationConditions: string[];
  invalidationConditions: string[];
  watchNext: string[];

  evidenceSummary: EvidenceSummaryItem[];
  contradictions: string[];

  observedAt: string;
  freshness: RadarFreshnessState;
  freshnessLabel: string;

  assetHref: string | null;

  /**
   * Action-First UX V1 — `null` whenever the optional second parameter is
   * omitted (every pre-existing call site keeps working unchanged) OR the
   * computation itself fails (Phase 38 fallback: a Human Action Engine
   * error degrades this single field to `null`, never breaks the rest of
   * the presentation). When present, this is the DOMINANT field every
   * consuming component should render first — see `presentation.ts`'s own
   * doc comment for the full contract.
   */
  humanAction: HumanActionPresentation | null;

  /**
   * Production Decision Consistency Fix Phase 4/41 — where `humanAction`
   * came from. `"SNAPSHOT"` means it was built directly from the canonical,
   * persisted `DecisionSnapshot` for this symbol (the same one Dashboard
   * Today/Smart Alerts read) — the normal, consistent case. `"FALLBACK_COMPUTED"`
   * means no fresh snapshot existed and this was recomputed live from the
   * `RadarSituationRecord` (e.g. a symbol Decision Tracking hasn't evaluated
   * yet). `null` when `humanAction` itself is `null`. Never used to change
   * rendering — purely for tests/observability (Phase 41's mismatch canary).
   */
  humanActionSource: "SNAPSHOT" | "FALLBACK_COMPUTED" | null;

  /**
   * Action-First UX V1 Phase 16 — Evidence V2.2's own Thesis Health, as
   * supporting context ("Strong · Stable," "Fragile · Deteriorating") —
   * more useful than a raw thesis score alone. Computed from the SAME
   * `ThesisHealth` the `humanAction` decision itself used (never a second,
   * independent computation) — `null` under the exact same conditions as
   * `humanAction`.
   */
  thesisHealth: { label: string } | null;

  /**
   * Position Protection & Decision Tracking V1 Phase 27/28 — the most
   * recent MATERIAL decision transition for this symbol, if any occurred
   * within the lookback window (`decision-tracking/recent-transitions.ts`).
   * `null` when the optional context field is omitted/absent, when nothing
   * material has changed recently, or when the lookup itself failed —
   * exactly the same fallback discipline as `humanAction`/`thesisHealth`.
   * Pre-computed by the caller (this module stays I/O-free) and looked up
   * by `record.primarySymbol` only — never derived here.
   */
  recentTransition: DecisionTransitionPresentation | null;

  /**
   * Opportunities staleness audit Part B/D — when `humanAction` was last
   * actually evaluated (the canonical snapshot's `observedAt` for the
   * `"SNAPSHOT"` path, `record.lastObservedAt` for `"FALLBACK_COMPUTED"`),
   * and how stale that makes it RIGHT NOW (`now` from the same
   * `humanActionContext` used to build `humanAction` itself — never a
   * second wall-clock read). `null` under the exact same conditions as
   * `humanAction` (no context supplied, or the computation failed).
   */
  lastEvaluatedAt: string | null;
  actionFreshness: HumanActionFreshness | null;

  /**
   * Wavjor Radar Expansion section 6/21 — how this situation's own already-
   * decided `direction` relates to the broad market's current point-in-time
   * trend (`market-regime/alignment.ts`). CONTEXT only — never fed back into
   * severity/priority/Human Action here (see that module's own doc
   * comment). `REGIME_UNKNOWN` whenever the caller omits regime context
   * entirely (every pre-existing call site keeps working unchanged) or the
   * live regime fetch itself degraded.
   */
  regimeAlignment: RegimeAlignment;
  regimeAlignmentLabel: string;
};

/** Optional context enabling `humanAction`/`thesisHealth` — omit for the pre-existing, technical-guidance-only behavior. */
export type RadarIntelligenceHumanActionContext = {
  now: string;
  personal: RadarSituationPersonalContext;
  position: PositionContext | null;
  previous?: HumanActionDecisionSnapshot | null;
  previousThesisHealth?: ThesisHealthComparisonInput | null;
  /**
   * Production Decision Consistency Fix Phase 4 — the canonical resolver's
   * one new input: the symbol's current persisted `DecisionSnapshot`, if
   * any. When present and fresh (`isSnapshotFreshForRecord`), it becomes
   * the SOURCE of `humanAction`/`thesisHealth` directly — no recomputation
   * at all — instead of merely informing `previous`/`previousThesisHealth`
   * hysteresis on a fresh (and possibly still-divergent) recompute.
   */
  latestSnapshot?: DecisionSnapshot | null;
};

/** Phase 27 — kept structurally separate from `RadarIntelligenceHumanActionContext` (never spread into `buildHumanActionDecisionFromRadarSituation`'s params) since it isn't a Human Action Engine input at all — purely a presentation-layer lookup. */
export type RadarIntelligenceRecentTransitionContext = {
  recentTransitionsBySymbol: Map<string, DecisionTransitionPresentation>;
};

const HEALTH_STATE_LABEL: Record<string, string> = {
  VERY_STRONG: "Very strong",
  STRONG: "Strong",
  HEALTHY: "Healthy",
  FRAGILE: "Fragile",
  WEAK: "Weak",
  INVALIDATING: "Invalidating",
};
const HEALTH_TREND_LABEL: Record<string, string> = {
  IMPROVING: "Improving",
  STABLE: "Stable",
  DETERIORATING: "Deteriorating",
  RAPIDLY_DETERIORATING: "Rapidly deteriorating",
};

function buildHumanActionAndHealthFields(
  record: RadarSituationRecord,
  context: RadarIntelligenceHumanActionContext | undefined,
): {
  humanAction: HumanActionPresentation | null;
  thesisHealth: { label: string } | null;
  humanActionSource: "SNAPSHOT" | "FALLBACK_COMPUTED" | null;
  /** Part 5 §5/§9 — `null` on the SNAPSHOT path (no live recompute, nothing to classify a news item against) and on failure; real only on FALLBACK_COMPUTED. */
  health: ThesisHealth | null;
  newsEvidence: EvidenceItem[] | undefined;
} {
  if (!context) {
    return { humanAction: null, thesisHealth: null, humanActionSource: null, health: null, newsEvidence: undefined };
  }

  // Production Decision Consistency Fix Phase 4/5 — the canonical resolver:
  // a fresh persisted DecisionSnapshot for this symbol is ALWAYS preferred
  // over an independent recompute, so this surface agrees with Dashboard
  // Today/Smart Alerts (both snapshot-sourced) instead of potentially
  // diverging via `stability.ts`'s hysteresis on a `previous: null` recompute.
  const { latestSnapshot, ...humanActionParams } = context;
  if (latestSnapshot && record.lastObservedAt && isSnapshotFreshForRecord(latestSnapshot, record.lastObservedAt)) {
    // Part 5 §5/§9 follow-up — the SNAPSHOT path's `humanAction`/`thesisHealth`
    // stay snapshot-sourced (unchanged, still the canonical resolver's own
    // rule: a fresh persisted decision is ALWAYS preferred over a recompute).
    // `health`/`newsEvidence` are a SEPARATE, side-channel zero-I/O
    // computation purely so the thesis-impact badge has something real to
    // classify against on this — the common — path too. A failure here
    // degrades to "no badge", never to a fabricated relation and never to
    // touching the snapshot-sourced fields above.
    let sideChannelHealth: ThesisHealth | null = null;
    let sideChannelNewsEvidence: EvidenceItem[] | undefined;
    try {
      const thesisContext = buildThesisContext(
        record,
        humanActionParams.now,
        humanActionParams.previousThesisHealth ?? null,
      );
      sideChannelHealth = thesisContext.health;
      sideChannelNewsEvidence = thesisContext.newsEvidence;
    } catch (error) {
      console.error(
        "[background-intelligence/radar-intelligence-presentation] side-channel thesis-impact computation failed on the SNAPSHOT path — degrading to no badge, never affecting the snapshot-sourced decision",
        error,
      );
    }
    return {
      humanAction: buildHumanActionPresentationFromSnapshot(latestSnapshot),
      thesisHealth: {
        label: `${HEALTH_STATE_LABEL[latestSnapshot.thesisHealthState]} · ${HEALTH_TREND_LABEL[latestSnapshot.thesisHealthTrend]}`,
      },
      humanActionSource: "SNAPSHOT",
      health: sideChannelHealth,
      newsEvidence: sideChannelNewsEvidence,
    };
  }

  try {
    const decision = buildHumanActionDecisionFromRadarSituation({ record, ...humanActionParams });
    const health = decision.thesisContext.health;
    return {
      humanAction: buildHumanActionPresentation(decision),
      thesisHealth: { label: `${HEALTH_STATE_LABEL[health.state]} · ${HEALTH_TREND_LABEL[health.trend]}` },
      humanActionSource: "FALLBACK_COMPUTED",
      health,
      newsEvidence: decision.thesisContext.newsEvidence,
    };
  } catch (error) {
    console.error(
      "[background-intelligence/radar-intelligence-presentation] Human Action computation failed — falling back to technical guidance only",
      error,
    );
    return { humanAction: null, thesisHealth: null, humanActionSource: null, health: null, newsEvidence: undefined };
  }
}

/**
 * The one pure mapping function from a persisted `RadarSituationRecord` to
 * the full Radar Detail presentation. No I/O, no AI, no recomputation of any
 * engine decision — see this module's own doc comment. Callable identically
 * from `background-intelligence/service.ts` (production) and tests.
 *
 * `humanActionContext` is optional (Action-First UX V1) — supplying it adds
 * the `humanAction` field; omitting it reproduces the exact pre-existing
 * behavior byte-for-byte (`humanAction: null`).
 */
export function buildRadarIntelligencePresentation(
  record: RadarSituationRecord,
  humanActionContext?: RadarIntelligenceHumanActionContext,
  recentTransitionContext?: RadarIntelligenceRecentTransitionContext,
  /** Wavjor Radar Expansion — `null`/omitted reproduces the exact pre-existing behavior (`regimeAlignment: "REGIME_UNKNOWN"`). */
  regime?: MarketRegimeClassification | null,
): RadarIntelligencePresentation {
  const thesis = record.thesis ?? null;
  const guidance = record.decisionGuidance ?? null;
  const { humanAction, thesisHealth, humanActionSource, health, newsEvidence } = buildHumanActionAndHealthFields(
    record,
    humanActionContext,
  );
  const recentTransitionRaw = record.primarySymbol
    ? (recentTransitionContext?.recentTransitionsBySymbol.get(record.primarySymbol) ?? null)
    : null;
  // Production Decision Consistency Fix Phase 27/28 — a transition badge is
  // only ever coherent if it explains the CURRENT action: a transition
  // superseded by a later action change (e.g. Hold -> Sell -> Hold, with
  // this lookup only finding the older Hold -> Sell record) must never be
  // shown as if it were current. When `humanAction` is unavailable (no
  // context supplied at all — a caller that opted out of Human Action
  // entirely) there's nothing to cross-check against, so the transition is
  // shown as-is (exact pre-existing behavior); when `humanAction` IS
  // available, it must agree with the transition's own `toAction`.
  //
  // P0 hotfix — `recentTransitionsBySymbol`'s own lookback is 7 DAYS
  // (`recent-transitions.ts`), so the `toAction` agreement check above was
  // not enough on its own: a real transition from days/hours ago that
  // simply hasn't been superseded by a NEWER action still passed it,
  // producing "Changed from Hold" next to a CURRENT-tick reason of "Nothing
  // has changed meaningfully" (`stabilityHeld`'s own fallback copy,
  // `human-action-engine/builder.ts`) whenever the action held steady for
  // more than one evaluation cycle — a real production regression (two
  // true statements about DIFFERENT time windows, presented as one
  // incoherent card). The canonical `DecisionSnapshot` already carries the
  // exact signal needed: `actionChangedAt` only equals `observedAt` on the
  // evaluation where the action genuinely just changed. Gated ONLY for the
  // canonical `SNAPSHOT`-sourced path (the one every production owned-position
  // card takes) — the rarer `FALLBACK_COMPUTED` path (no snapshot to check)
  // keeps its exact pre-existing behavior rather than being silently
  // suppressed on unrelated missing data.
  const currentSnapshot = humanActionSource === "SNAPSHOT" ? (humanActionContext?.latestSnapshot ?? null) : null;
  const actionChangedThisEvaluation = currentSnapshot
    ? currentSnapshot.actionChangedAt === currentSnapshot.observedAt
    : true;
  const recentTransition =
    recentTransitionRaw &&
    actionChangedThisEvaluation &&
    (!humanAction || recentTransitionRaw.toAction === humanAction.action)
      ? recentTransitionRaw
      : null;

  // Opportunities staleness audit Part B/D — the SNAPSHOT path's real
  // evaluation time is the snapshot's own `observedAt` (never `record.
  // lastObservedAt`, which tracks Radar's evidence, not Decision
  // Tracking's own last run); the FALLBACK_COMPUTED path has no snapshot
  // to read, so it honestly falls back to the record's own observation
  // time (the freshest fact available for that path).
  const lastEvaluatedAt =
    humanActionSource === "SNAPSHOT"
      ? (humanActionContext?.latestSnapshot?.observedAt ?? null)
      : humanActionSource === "FALLBACK_COMPUTED"
        ? record.lastObservedAt
        : null;
  const actionFreshness =
    humanAction && lastEvaluatedAt && humanActionContext
      ? classifyHumanActionFreshness({
          observedAt: lastEvaluatedAt,
          now: humanActionContext.now,
          symbol: record.primarySymbol,
        })
      : null;

  return {
    id: record.radarSituationId,
    symbol: record.primarySymbol,
    thesisState: thesis?.state ?? null,
    thesisLabel: thesis ? THESIS_STATE_LABEL[thesis.state] : null,
    previousThesisState: thesis?.previousState ?? null,
    thesisTransitionLabel:
      thesis?.previousState && thesis.previousState !== thesis.state
        ? `${THESIS_STATE_LABEL[thesis.previousState]} → ${THESIS_STATE_LABEL[thesis.state]}`
        : null,

    whatHappened: buildRadarWhatHappened(record),
    whyOnRadar: buildWhyOnRadar(record),

    cause: buildCausePresentation(record, health, newsEvidence),
    personalRelevance: buildPersonalRelevancePresentation(record),
    decisionGuidance: buildDecisionGuidancePresentation(record),

    setupQuality: guidance
      ? {
          score: guidance.setupQuality.score,
          band: guidance.setupQuality.band,
          label: SETUP_QUALITY_BAND_LABEL[guidance.setupQuality.band],
        }
      : null,
    actionConfidence: guidance
      ? {
          score: guidance.actionConfidence.score,
          band: guidance.actionConfidence.band,
          label: ACTION_CONFIDENCE_BAND_LABEL[guidance.actionConfidence.band],
        }
      : null,

    confirmationConditions: buildConfirmationConditions(record),
    invalidationConditions: buildInvalidationConditions(record),
    watchNext: buildWatchNext(record),

    evidenceSummary: buildEvidenceSummary(record),
    contradictions: buildContradictions(record),

    observedAt: record.lastObservedAt,
    freshness: record.freshness,
    freshnessLabel: FRESHNESS_LABEL[record.freshness],

    assetHref: record.primarySymbol ? `/assets/${record.primarySymbol}` : null,

    humanAction,
    humanActionSource,
    thesisHealth,
    recentTransition,
    lastEvaluatedAt,
    actionFreshness,

    regimeAlignment: resolveRegimeAlignment(record.direction, regime ?? null),
    regimeAlignmentLabel: REGIME_ALIGNMENT_LABEL[resolveRegimeAlignment(record.direction, regime ?? null)],
  };
}
