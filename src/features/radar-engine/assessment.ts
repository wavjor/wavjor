import {
  buildRadarEvidence,
  buildSignalLink,
  computeEvidenceQuality,
} from "@/features/radar-engine/evidence";
import { computeRadarFreshness, deriveRadarTrust } from "@/features/radar-engine/freshness";
import { groupSituationsByIdentity, radarSituationIdFor } from "@/features/radar-engine/identity";
import {
  computeRadarMagnitude,
  computeRadarSeverity,
  computeTimeSensitivity,
} from "@/features/radar-engine/importance";
import { deriveRadarArea, deriveRadarRelevance } from "@/features/radar-engine/relevance";
import { computeRadarRouting } from "@/features/radar-engine/routing";
import {
  findCauseAttributionForSituation,
  toCauseSnapshot,
} from "@/features/cause-attribution/builder";
import type { CauseAttributionResult } from "@/features/cause-attribution/types";
import type { RadarAssessment, RadarEngineInput } from "@/features/radar-engine/types";
import type { FusedSituation } from "@/features/intelligence-fusion/types";

/**
 * The pure per-evaluation pipeline — one `RadarAssessment` per canonical
 * situation identity present in this run's input, in strict order:
 *
 *   identity/dedup → evidence → freshness/trust → TRUTH (direction,
 *   magnitude, quality, urgency) → PERSONAL LAYER (relevance → area →
 *   severity) → routing
 *
 * Truth is fully computed before any personal input is read. Fully
 * synchronous and deterministic: no I/O, no LLM, no provider call, no
 * `Date.now()` — `input.evaluatedAt` is the only clock. Transport-agnostic
 * by construction: this module (and everything it imports) has zero
 * React/Next.js/route/scheduler dependency.
 */

function buildSummaryFacts(
  identityKey: string,
  anchor: FusedSituation,
  primarySymbol: string | null,
): string[] {
  const facts = [`type=${anchor.situationType}`, `direction=${anchor.direction}`];
  if (primarySymbol) facts.push(`asset=${primarySymbol}`);
  if (anchor.window) facts.push(`window=${anchor.window}`);
  facts.push(`importance=${anchor.importance.band}`, `identity=${identityKey}`);
  return facts;
}

export function assessRadar(input: RadarEngineInput): RadarAssessment[] {
  // Fail closed on structurally unsupported input — a malformed context
  // must never fabricate situations.
  if (!input || !Array.isArray(input.situations) || typeof input.evaluatedAt !== "string") {
    return [];
  }
  const holdings = Array.isArray(input.holdings) ? input.holdings : [];
  const watchlistSymbols = Array.isArray(input.watchlistSymbols) ? input.watchlistSymbols : [];
  const evaluatorSignals = Array.isArray(input.evaluatorSignals) ? input.evaluatorSignals : [];
  const wavjorSignals = Array.isArray(input.wavjorSignals) ? input.wavjorSignals : [];
  const causeAttributions: CauseAttributionResult[] = Array.isArray(input.causeAttributions)
    ? input.causeAttributions
    : [];

  const assessments: RadarAssessment[] = [];
  for (const [identityKey, members] of groupSituationsByIdentity(input.situations)) {
    // Anchor = highest-importance member, ties broken by id — deterministic
    // regardless of input order.
    const order = { HIGH: 3, MEDIUM: 2, LOW: 1 } as const;
    const anchor = members.reduce((best, member) => {
      const delta = order[member.importance.band] - order[best.importance.band];
      if (delta > 0) return member;
      if (delta === 0 && member.id.localeCompare(best.id) < 0) return member;
      return best;
    });

    const evidence = buildRadarEvidence(members, input.evaluatedAt);
    const freshness = computeRadarFreshness(evidence, input.evaluatedAt);
    const trust = deriveRadarTrust(evidence);

    const primarySymbol = anchor.primaryEntity ? anchor.primaryEntity.toUpperCase() : null;
    const affectedAssets = Array.from(
      new Set(members.flatMap((member) => member.affectedAssets.map((s) => s.toUpperCase()))),
    ).sort();

    // Truth layer.
    const magnitude = computeRadarMagnitude(evidence);
    const quality = computeEvidenceQuality(evidence);
    const urgency = computeTimeSensitivity(anchor.situationType, evidence, freshness.state);
    // Market Intelligence V2 Phase 3L — read-only Cause Attribution
    // snapshot, keyed by the anchor's own Fusion situation id.
    const causeResult = findCauseAttributionForSituation(causeAttributions, anchor.id);
    const cause = causeResult ? toCauseSnapshot(causeResult) : null;

    // Personal layer — reads truth, never writes it.
    const relevance = deriveRadarRelevance({
      primarySymbol,
      affectedAssets,
      direction: anchor.direction,
      holdings,
      watchlistSymbols,
      evaluatorSignals,
    });
    const area = deriveRadarArea(relevance.tier);
    const severity = computeRadarSeverity({
      magnitude,
      quality,
      relevance,
      timeSensitivity: urgency.timeSensitivity,
    });
    const routing = computeRadarRouting({
      severityBand: severity.band,
      timeSensitivity: urgency.timeSensitivity,
      freshness: freshness.state,
      provenance: trust.provenance,
      isSimulated: trust.isSimulated,
    });

    assessments.push({
      radarSituationId: radarSituationIdFor(identityKey),
      identityKey,
      area,
      situationType: anchor.situationType,
      primarySymbol,
      affectedAssets,
      summaryFacts: buildSummaryFacts(identityKey, anchor, primarySymbol),
      direction: anchor.direction,
      magnitude,
      severity,
      timeSensitivity: urgency.timeSensitivity,
      relevance,
      evidenceQuality: quality,
      evidence,
      signalLink: buildSignalLink(primarySymbol, wavjorSignals),
      freshness: freshness.state,
      freshnessReasons: freshness.reasons,
      provenance: trust.provenance,
      isSimulated: trust.isSimulated,
      cause,
      routing,
      reasonCodes: [
        ...magnitude.reasons,
        ...urgency.reasons,
        ...relevance.reasons,
        ...routing.reasons,
      ],
    });
  }

  return assessments.sort((a, b) => a.radarSituationId.localeCompare(b.radarSituationId));
}
