import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type { SignalRecord } from "@/features/signal-engine/types";
import type { RadarSituationRecord } from "@/features/radar-engine/types";
import type {
  BackgroundIntelligenceAttentionClass,
  BackgroundIntelligenceConfidenceLabel,
  BackgroundIntelligenceItem,
  BackgroundIntelligenceNovelty,
  BackgroundMonitoringStatus,
} from "@/features/background-intelligence/types";
import { buildRadarWhatHappened } from "@/features/background-intelligence/radar-intelligence-presentation";

/**
 * Re-exported for every existing importer of this module (`wavjor-radar-
 * helpers.ts`, `while-you-were-away-helpers.ts`, etc.) — the vocabulary
 * itself now lives in `labels.ts` so `radar-intelligence-presentation.ts`
 * can depend on it too without a circular import back into this file (this
 * file imports `buildRadarWhatHappened` FROM that module, below).
 */
export {
  THESIS_STATE_LABEL,
  CAUSE_CLASSIFICATION_LABEL,
  DECISION_ACTION_LABEL,
  RISK_MISMATCH_LABEL,
} from "@/features/background-intelligence/labels";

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

/**
 * Radar Intelligence Presentation V2 — a specific, factual "what happened"
 * sentence (see `buildRadarWhatHappened`'s own doc comment), replacing the
 * previous generic "SYMBOL: positive/negative development" wording. Every
 * V2 caller (`wavjor-radar-helpers.ts`'s card headline,
 * `while-you-were-away-helpers.ts`'s timeline row headline) reads this same
 * field — a single fix here corrects both surfaces at once.
 */
function radarTitle(record: RadarSituationRecord): string {
  return buildRadarWhatHappened(record);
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

// ---------------------------------------------------------------------------
// Cross-engine duplicate suppression — Dashboard V2 consolidation
// ---------------------------------------------------------------------------

/**
 * When a `signal`-origin item and a `radar`-origin item for the SAME symbol
 * both land in the same candidate set (e.g. both notable enough for "While
 * You Were Away", or both quiet enough for "Wavjor Is Watching"), they are
 * very likely describing the same underlying real-world move — Radar's
 * thesis/cause/decision-guidance layer is strictly richer than a plain
 * Signal record's generic "SYMBOL: improving outlook" wording, so the
 * Signal-origin item is suppressed in favor of the Radar one rather than
 * showing what reads as two separate events. A symbol present in only one
 * engine, or a `null` symbol, is left untouched — this only collapses a
 * genuine same-symbol overlap, never removes a signal that has no Radar
 * counterpart in this same candidate set.
 *
 * Deliberately scoped to whatever candidate array the caller passes in
 * (`service.ts` calls this per-bucket, after filtering, before capping) —
 * it does NOT decide bucket membership itself, so a Radar item that's
 * irrelevant/resolved and never reaches this bucket can never silently
 * suppress a real, currently-eligible Signal item for the same symbol.
 *
 * Mirrors the same same-symbol collapse convention already used by
 * `wavjor-radar-helpers.ts`'s `dedupeBySymbol` and
 * `wavjor-watching-helpers.ts`'s cross-source entity collapse.
 */
export function dedupeCrossEngineBySymbol(
  items: BackgroundIntelligenceItem[],
): BackgroundIntelligenceItem[] {
  const radarSymbols = new Set(
    items
      .filter((item) => item.sourceEngine === "radar" && item.symbol !== null)
      .map((item) => item.symbol as string),
  );
  if (radarSymbols.size === 0) return items;
  return items.filter(
    (item) =>
      !(item.sourceEngine === "signal" && item.symbol !== null && radarSymbols.has(item.symbol)),
  );
}
