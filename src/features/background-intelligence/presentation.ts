import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type { SignalRecord } from "@/features/signal-engine/types";
import type { RadarSituationRecord } from "@/features/radar-engine/types";
import type { CauseClassification } from "@/features/cause-attribution/types";
import type { ThesisState } from "@/features/thesis-lifecycle/types";
import type { DecisionGuidanceAction } from "@/features/decision-guidance/types";
import type {
  BackgroundIntelligenceAttentionClass,
  BackgroundIntelligenceConfidenceLabel,
  BackgroundIntelligenceItem,
  BackgroundIntelligenceNovelty,
  BackgroundMonitoringStatus,
} from "@/features/background-intelligence/types";

/**
 * Market Intelligence V2 Phase 11 — deterministic, calm, plain-language
 * vocabulary for the Phase 4/5/6 fields `BackgroundIntelligenceItem` now
 * carries. Fixed `Record` lookups, same discipline as
 * `while-you-were-away-helpers.ts`'s `ATTENTION_LABEL` — a UI layer must
 * never invent its own wording for a thesis/cause/action state.
 * `CAUSE_UNKNOWN` intentionally reads as a plain, non-alarming statement of
 * fact ("No verified cause found") rather than an absence/error — an
 * unknown cause is itself honest, trustworthy information, never hidden.
 */
export const THESIS_STATE_LABEL: Record<ThesisState, string> = {
  EARLY_SETUP: "Early setup",
  CONFIRMING: "Confirming",
  CONFIRMED: "Confirmed",
  WEAKENING: "Weakening",
  INVALIDATED: "Invalidated",
  RESOLVED: "Resolved",
};

export const CAUSE_CLASSIFICATION_LABEL: Record<CauseClassification, string> = {
  CONFIRMED_CATALYST: "Confirmed catalyst",
  LIKELY_DRIVER: "Likely driver",
  CONTRIBUTING_FACTORS: "Supporting factors",
  CAUSE_UNKNOWN: "No verified cause found",
};

export const DECISION_ACTION_LABEL: Record<DecisionGuidanceAction, string> = {
  NO_ACTION: "No action needed",
  MONITOR: "Monitor",
  INVESTIGATE: "Investigate",
  WAIT_FOR_CONFIRMATION: "Wait for confirmation",
  REVIEW_POSITION: "Review position",
  REVIEW_RISK: "Review risk",
};

/** Shown only when `BackgroundIntelligenceItem.riskAlignment === "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE"` — the opportunity/position itself is never hidden alongside it (Phase 5's "never hidden" rule). */
export const RISK_MISMATCH_LABEL = "Not aligned with your risk profile";

/**
 * Pure, deterministic mapping from the frozen Signal/Radar engines' own
 * persisted records into the one Dashboard-facing presentation shape — no
 * I/O, no AI, no recomputation of anything the source engines already
 * decided. Every derivation here reads existing fields only; nothing is
 * invented. `service.ts` is the only caller.
 */

// ---------------------------------------------------------------------------
// Attention classification — fail-closed: an unrecognized/degraded record
// can only ever fall further down, never up.
// ---------------------------------------------------------------------------

/**
 * Radar attention. Terminal/irrelevant/non-evidentiary situations are
 * BACKGROUND_ONLY regardless of severity — a mock or resolved/invalidated
 * situation can never look urgent. Otherwise severity band + relevance tier
 * decide the tier: CRITICAL band on an owned/watchlist asset is CRITICAL;
 * IMPORTANT band on owned/watchlist is ATTENTION; anything else with real
 * evidence and some relevance is NOTABLE; general/no-relevance situations
 * with real evidence are WATCHING.
 */
export function classifyRadarAttention(
  record: RadarSituationRecord,
): BackgroundIntelligenceAttentionClass {
  if (record.lifecycle === "RESOLVED" || record.lifecycle === "INVALIDATED") {
    return "BACKGROUND_ONLY";
  }
  if (record.isSimulated || !isEvidentiaryProvenance(record.provenance)) {
    return "BACKGROUND_ONLY";
  }
  const personal = record.relevance.tier === "OWNED" || record.relevance.tier === "WATCHLIST";
  // GENERAL is deliberately excluded here — it means "relevant to the market
  // generally," not "relevant to this user specifically," so on its own it
  // can only ever reach WATCHING, never NOTABLE.
  const hasSpecificRelevance = personal || record.relevance.tier === "OPPORTUNITY";
  if (record.severity.band === "CRITICAL" && personal) return "CRITICAL";
  if (record.severity.band === "CRITICAL" || (record.severity.band === "IMPORTANT" && personal)) {
    return "ATTENTION";
  }
  if (hasSpecificRelevance) return "NOTABLE";
  return "WATCHING";
}

/**
 * Signal attention. Mirrors Radar's structure over the Signal vocabulary:
 * CLOSED/INVALIDATED or non-evidentiary/simulated signals never surface
 * prominently; `actionEligible` compliance + a real user relationship
 * (HOLDING/WATCHLIST) + STRONG strength is the only path to
 * CRITICAL/ATTENTION; a held/watched asset with weaker but real, actionable
 * evidence is NOTABLE; everything else evidentiary is WATCHING.
 */
export function classifySignalAttention(
  record: SignalRecord,
): BackgroundIntelligenceAttentionClass {
  if (record.lifecycle === "CLOSED" || record.lifecycle === "INVALIDATED") {
    return "BACKGROUND_ONLY";
  }
  if (record.isSimulated || !isEvidentiaryProvenance(record.provenance)) {
    return "BACKGROUND_ONLY";
  }
  const personal = record.relevance.tier === "HOLDING" || record.relevance.tier === "WATCHLIST";
  const actionable = record.compliance.actionEligible;
  if (personal && actionable && record.strength.band === "STRONG") {
    return record.relevance.assetConcentrationFlag ? "CRITICAL" : "ATTENTION";
  }
  if (personal && actionable && record.strength.band === "MODERATE") return "NOTABLE";
  if (personal) return "NOTABLE";
  return "WATCHING";
}

// ---------------------------------------------------------------------------
// Novelty
// ---------------------------------------------------------------------------

export function radarNovelty(record: RadarSituationRecord): BackgroundIntelligenceNovelty {
  if (record.lifecycle === "NEW" || record.novelty === "FIRST_DETECTION") return "NEW";
  if (record.novelty === "MATERIAL_CHANGE") return "MATERIAL_CHANGE";
  if (record.novelty === "CONFIRMING_EVIDENCE") return "CONFIRMING";
  return "UNCHANGED";
}

export function signalNovelty(record: SignalRecord): BackgroundIntelligenceNovelty {
  if (record.lifecycle === "NEW") return "NEW";
  if (record.lifecycle === "STRENGTHENING" || record.lifecycle === "WEAKENING") {
    return "MATERIAL_CHANGE";
  }
  return "UNCHANGED";
}

// ---------------------------------------------------------------------------
// Confidence label
// ---------------------------------------------------------------------------

function confidenceLabelFromScore(score: number): BackgroundIntelligenceConfidenceLabel {
  if (score >= 70) return "HIGH";
  if (score >= 40) return "MODERATE";
  if (score > 0) return "LOW";
  return "INSUFFICIENT";
}

// ---------------------------------------------------------------------------
// "Why this matters to me" — deterministic, template-based, real-field-only
// ---------------------------------------------------------------------------

const GENERIC_WATCHLIST_REASON = "Wavjor detected a change in an asset you follow.";
const GENERIC_FALLBACK_REASON = "Wavjor detected a market change that may be worth knowing about.";

function radarWhyItMatters(record: RadarSituationRecord): string {
  const symbol = record.primarySymbol;
  if (record.relevance.tier === "OWNED" && symbol) {
    return `You hold ${symbol}, and this directly affects a position in your portfolio.`;
  }
  if (record.relevance.tier === "WATCHLIST" && symbol) {
    return `${symbol} is on your watchlist, and this is a change in it.`;
  }
  if (record.relevance.tier === "OPPORTUNITY" && symbol) {
    return `${symbol} matches something Wavjor has flagged as a potential opportunity for you.`;
  }
  return GENERIC_FALLBACK_REASON;
}

function signalWhyItMatters(record: SignalRecord): string {
  const weight = record.relevance.positionWeightPercent;
  if (record.relevance.tier === "HOLDING" && weight !== null) {
    return `${record.symbol} is ${weight.toFixed(1)}% of your portfolio, and Wavjor's outlook on it just changed.`;
  }
  if (record.relevance.tier === "HOLDING") {
    return `You hold ${record.symbol}, and Wavjor's outlook on it just changed.`;
  }
  if (record.relevance.tier === "WATCHLIST") {
    return `${record.symbol} is on your watchlist. ${GENERIC_WATCHLIST_REASON}`;
  }
  return GENERIC_FALLBACK_REASON;
}

// ---------------------------------------------------------------------------
// Title / summary — deterministic, structured-fact-derived (never prose from an LLM)
// ---------------------------------------------------------------------------

function radarTitle(record: RadarSituationRecord): string {
  const subject = record.primarySymbol ?? record.affectedAssets[0] ?? "the market";
  const directionWord =
    record.direction === "POSITIVE"
      ? "positive"
      : record.direction === "NEGATIVE"
        ? "negative"
        : null;
  return directionWord
    ? `${subject}: ${directionWord} development`
    : `${subject}: notable development`;
}

function radarSummary(record: RadarSituationRecord): string {
  return record.summaryFacts.length > 0
    ? record.summaryFacts.join(" · ")
    : `Wavjor is tracking a ${record.situationType.toLowerCase().replace(/_/g, " ")} situation.`;
}

function signalTitle(record: SignalRecord): string {
  const directionWord =
    record.direction === "POSITIVE"
      ? "improving outlook"
      : record.direction === "NEGATIVE"
        ? "weakening outlook"
        : record.direction === "NEUTRAL"
          ? "steady outlook"
          : "insufficient evidence";
  return `${record.symbol}: ${directionWord}`;
}

function signalSummary(record: SignalRecord): string {
  const band = record.strength.band.toLowerCase();
  const action = record.actionDirection.replace(/_/g, " ").toLowerCase();
  return `${band === "none" ? "No" : band[0].toUpperCase() + band.slice(1)} strength signal — Wavjor's current consideration: ${action}.`;
}

// ---------------------------------------------------------------------------
// Trust caveat
// ---------------------------------------------------------------------------

function trustCaveatFor(
  isSimulated: boolean,
  provenance: string,
  hasEvidence: boolean,
): string | null {
  if (isSimulated) return "Based on simulated data — not yet confirmed by a live source.";
  if (!hasEvidence) return "Wavjor could not gather enough live evidence to confirm this yet.";
  if (provenance === "UNAVAILABLE") return "Live data was unavailable for this check.";
  return null;
}

// ---------------------------------------------------------------------------
// Public mapping functions
// ---------------------------------------------------------------------------

export function radarToBackgroundItem(record: RadarSituationRecord): BackgroundIntelligenceItem {
  const hasEvidence = record.evidenceQuality.liveSupportingCount > 0;
  return {
    id: record.radarSituationId,
    sourceEngine: "radar",
    symbol: record.primarySymbol,
    title: radarTitle(record),
    summary: radarSummary(record),
    whyItMatters: radarWhyItMatters(record),
    attentionClass: classifyRadarAttention(record),
    lifecycle: record.lifecycle,
    novelty: radarNovelty(record),
    isNewSinceLastView:
      radarNovelty(record) === "NEW" || radarNovelty(record) === "MATERIAL_CHANGE",
    // Overwritten by `service.ts`'s `applyLastVisitWatermark()` — this pure
    // mapping function has no watermark to compare against.
    isNewSinceLastVisit: false,
    confidenceLabel: confidenceLabelFromScore(record.evidenceQuality.maxConfidenceScore),
    trustCaveat: trustCaveatFor(record.isSimulated, record.provenance, hasEvidence),
    isSimulated: record.isSimulated,
    provenance: record.provenance,
    observedAt: record.lastObservedAt,
    firstSeenAt: record.firstDetectedAt,
    lastSeenAt: record.lastChangedAt,
    href: record.primarySymbol ? `/assets/${record.primarySymbol}` : null,
    thesisState: record.thesis?.state ?? null,
    previousThesisState: record.thesis?.previousState ?? null,
    causeClassification: record.cause?.classification ?? null,
    relevanceClass: record.personalRelevance?.relevanceClass ?? null,
    riskAlignment: record.personalRelevance?.riskAlignment ?? null,
    decisionAction: record.decisionGuidance?.action ?? null,
    setupQualityBand: record.decisionGuidance?.setupQuality.band ?? null,
  };
}

export function signalToBackgroundItem(record: SignalRecord): BackgroundIntelligenceItem {
  const maxConfidence = record.evidence.reduce((max, ref) => Math.max(max, ref.confidenceScore), 0);
  return {
    id: record.signalId,
    sourceEngine: "signal",
    symbol: record.symbol,
    title: signalTitle(record),
    summary: signalSummary(record),
    whyItMatters: signalWhyItMatters(record),
    attentionClass: classifySignalAttention(record),
    lifecycle: record.lifecycle,
    novelty: signalNovelty(record),
    isNewSinceLastView: signalNovelty(record) !== "UNCHANGED",
    // Overwritten by `service.ts`'s `applyLastVisitWatermark()` — this pure
    // mapping function has no watermark to compare against.
    isNewSinceLastVisit: false,
    confidenceLabel: confidenceLabelFromScore(maxConfidence),
    trustCaveat: trustCaveatFor(record.isSimulated, record.provenance, record.evidence.length > 0),
    isSimulated: record.isSimulated,
    provenance: record.provenance,
    observedAt: record.updatedAt,
    firstSeenAt: record.createdAt,
    lastSeenAt: record.updatedAt,
    href: `/assets/${record.symbol}`,
    // Thesis/cause/personal-relevance/decision-guidance are Radar-only
    // concepts — a Signal Engine record has no equivalent to read.
    thesisState: null,
    previousThesisState: null,
    causeClassification: null,
    relevanceClass: null,
    riskAlignment: null,
    decisionAction: null,
    setupQualityBand: null,
  };
}

// ---------------------------------------------------------------------------
// Since-last-visit watermark — pure, explicit input, no hidden clock
// ---------------------------------------------------------------------------

/**
 * Sets `isNewSinceLastVisit` on every item by comparing `observedAt`
 * against `lastSeenWatermark` — a per-user "when did this person last look
 * at their Dashboard" timestamp (`user_settings.background_intelligence_
 * last_seen_at`, read/written by `actions.ts`, never by this pure
 * function). `null` watermark means "never viewed before" — everything
 * currently known is new to this user, since there is no prior visit to
 * compare against.
 *
 * This is a strictly more accurate signal than the engine's own
 * `novelty`/`lifecycle` for THIS specific question: a Radar situation that
 * strengthened and then stabilized back to ACTIVE between two of a user's
 * visits would look "unchanged" by `novelty` (which only reflects the MOST
 * RECENT evaluation) even though it genuinely changed during their
 * absence — but `lastChangedAt`/`updatedAt` only ever advances on a real
 * change (dormant/unchanged records are never rewritten, per the frozen
 * engines' own `lifecycle.ts`), so it still correctly compares as "after
 * the watermark" no matter how many quiet evaluations happened in between.
 */
// ---------------------------------------------------------------------------
// "While You Were Away" display state — five distinct states (Trust &
// Activity UX), never conflated. Unlike the previous design, `UNAVAILABLE`
// and `NEVER_RUN` are no longer hidden: silently showing nothing when
// monitoring failed or hasn't started yet is itself a trust gap ("did
// Wavjor even try?") — Wavjor says so plainly instead.
// ---------------------------------------------------------------------------

export type WhileYouWereAwayDisplayState =
  "list" | "calm" | "calm-partial" | "unavailable" | "starting";

/**
 * Real findings always win (Phase 6 hierarchy) — `"list"` whenever at least
 * one genuinely new, notable item exists, regardless of monitoring status
 * nuance (in practice this can only coexist with `HEALTHY`/`PARTIAL`, since
 * `UNAVAILABLE`/`NEVER_RUN` never have items to begin with). Otherwise the
 * state mirrors `BackgroundMonitoringStatus.status` directly:
 * - `"calm"` (HEALTHY): the only state allowed an unqualified "everything
 *   looks steady" claim — every evidence family was available.
 * - `"calm-partial"` (PARTIAL): monitoring ran and found nothing, but at
 *   least one evidence family was limited — the calm claim must be
 *   qualified, never presented as unconditional.
 * - `"unavailable"` (UNAVAILABLE): the read itself failed — never fabricate
 *   reassurance; show the honest "couldn't complete monitoring" state.
 * - `"starting"` (NEVER_RUN): no background history exists yet — never
 *   pretend historical monitoring occurred.
 */
export function resolveWhileYouWereAwayDisplayState(params: {
  monitoringStatus: Pick<BackgroundMonitoringStatus, "status">;
  itemCount: number;
}): WhileYouWereAwayDisplayState {
  if (params.itemCount > 0) return "list";
  switch (params.monitoringStatus.status) {
    case "NEVER_RUN":
      return "starting";
    case "UNAVAILABLE":
      return "unavailable";
    case "PARTIAL":
      return "calm-partial";
    case "HEALTHY":
      return "calm";
  }
}

export function applyLastVisitWatermark(
  items: BackgroundIntelligenceItem[],
  lastSeenWatermark: string | null,
): BackgroundIntelligenceItem[] {
  if (lastSeenWatermark === null) {
    return items.map((item) => ({ ...item, isNewSinceLastVisit: true }));
  }
  return items.map((item) => ({
    ...item,
    isNewSinceLastVisit: item.observedAt > lastSeenWatermark,
  }));
}
