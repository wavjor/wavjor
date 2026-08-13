import {
  buildCauseAttribution,
  type CauseAttributionFactsInput,
} from "@/features/cause-attribution/builder";
import type { CauseAttributionResult } from "@/features/cause-attribution/types";
import type { FinancialEventDirection } from "@/features/event-intelligence/types";
import type { FusedEvidence, FusedSituation } from "@/features/intelligence-fusion/types";
import type { MarketFact, MarketFactWindow } from "@/features/market-intelligence/types";
import type { GlobalCandidateState } from "@/features/market-scanner/types";

/**
 * Market Intelligence V2 Final Bridge Phase — converts ONE qualifying
 * `GlobalCandidateState` (Phase 7, `features/market-scanner/`) into the
 * EXACT same `FusedSituation` + `CauseAttributionResult` shapes Intelligence
 * Fusion / Cause Attribution already produce for a portfolio/watchlist-
 * driven situation. This is NOT a second Radar/Fusion/Cause system — it is
 * a pure, deterministic ADAPTER that lets a Global Scanner discovery enter
 * the existing, frozen `radar-engine` pipeline (`assessRadar` in
 * `assessment.ts`) through its own real front door, so every downstream
 * step (identity/dedup, evidence, freshness, magnitude, severity, Thesis
 * Lifecycle, Personal Relevance, Decision Guidance) runs UNMODIFIED and
 * IDENTICALLY regardless of whether a situation originated from the user's
 * own portfolio/watchlist Fusion run or from this bridge.
 *
 * `buildCauseAttribution()` (Phase 3, frozen) is called DIRECTLY on the
 * synthetic situation — not reimplemented — so a Global Scanner discovery's
 * cause classification follows the exact same gates as everything else
 * (a single, non-catalyst MOMENTUM driver can never earn more than
 * `CAUSE_UNKNOWN`/`CONTRIBUTING_FACTORS`, matching Cause Attribution's own
 * "never fake a news cause" discipline — see `classification.ts`).
 *
 * GLOBAL TRUTH ONLY: nothing in this file reads a user's holdings,
 * watchlist, or any other personal input — `eligibility.ts` is the only
 * place personal context enters the bridge, and even there it only decides
 * WHETHER to include a situation for a given user's Radar run, never how
 * to compute the situation's own truth.
 */

/** Matches `market-scanner/enrichment.ts`'s own `ENRICHMENT_MOMENTUM_WINDOW_TRADING_DAYS` (20) — the real window Selective Enrichment measured momentum over. */
const DISCOVERY_MOMENTUM_WINDOW: MarketFactWindow = "20D";

const HIGH_MAGNITUDE_THRESHOLD_PERCENT = 8;
const MEDIUM_MAGNITUDE_THRESHOLD_PERCENT = 4;

/** A small, honest confidence figure for single-family, market-only evidence — always lower than Fusion's own richer, multi-family confidence scores, never inflated to look like a fuller cross-domain situation. */
const DISCOVERY_CONFIDENCE_SCORE = 40;

export type DiscoverySituationBundle = {
  situation: FusedSituation;
  facts: CauseAttributionFactsInput;
};

function importanceBandFor(changePercentAbs: number): "HIGH" | "MEDIUM" | "LOW" {
  if (changePercentAbs >= HIGH_MAGNITUDE_THRESHOLD_PERCENT) return "HIGH";
  if (changePercentAbs >= MEDIUM_MAGNITUDE_THRESHOLD_PERCENT) return "MEDIUM";
  return "LOW";
}

/**
 * `null` when the candidate can't honestly become a situation at all:
 * simulated evidence, no real direction, or no real enrichment (Selective
 * Enrichment never ran / found insufficient history) — this bridge never
 * materializes a situation from a bare cheap-pulse reading alone, since
 * that would give Cause Attribution and Thesis Lifecycle nothing real to
 * work with beyond a single day's price change.
 *
 * Deliberately takes NO evaluation-clock parameter: `observedAt`/
 * `effectiveAt` are always the candidate's own real
 * `cheapPulse.observedAt` (when the Global Scanner actually observed this
 * price), never the current Radar run's clock — `radar-engine`'s own
 * `computeRadarFreshness` already compares that real timestamp against
 * `evaluatedAt` downstream, so a stale scan is correctly marked STALE
 * there rather than needing a second, duplicate freshness gate here.
 */
export function buildDiscoverySituation(
  candidate: GlobalCandidateState,
): DiscoverySituationBundle | null {
  if (candidate.isSimulated) return null;
  if (!candidate.filter.qualifies) return null;
  if (!candidate.enrichment || candidate.enrichment.momentumPercent === null) return null;

  const changePercent = candidate.cheapPulse.changePercent;
  const direction: FinancialEventDirection =
    changePercent > 0 ? "POSITIVE" : changePercent < 0 ? "NEGATIVE" : "UNKNOWN";
  if (direction === "UNKNOWN") return null;

  const symbol = candidate.symbol.toUpperCase();
  const observedAt = candidate.cheapPulse.observedAt;
  const subjectKey = `asset:${symbol}:movement:${DISCOVERY_MOMENTUM_WINDOW}`;
  const situationId = `fus:ASSET_MOVE:${subjectKey}`;
  const marketFactId = `discovery:${symbol}:momentum:${DISCOVERY_MOMENTUM_WINDOW}`;
  const changePercentAbs = Math.abs(changePercent);

  const evidence: FusedEvidence = {
    refId: marketFactId,
    family: "market",
    association: "CONFIRMED_RELATIONSHIP",
    direction,
    summaryKey: `market:momentum:${DISCOVERY_MOMENTUM_WINDOW}=${candidate.enrichment.momentumPercent.toFixed(1)}`,
    isSimulated: false,
    provenance: "LIVE",
  };

  const situation: FusedSituation = {
    id: situationId,
    situationType: "ASSET_MOVE",
    subjectKey,
    primaryEntity: symbol,
    affectedAssets: [symbol],
    // No sector/market comparison exists in this pipeline (Phase 7's
    // Selective Enrichment computes only a bare momentum reading) — honest
    // UNKNOWN, never guessed COMPANY_SPECIFIC.
    scope: "UNKNOWN",
    direction,
    window: DISCOVERY_MOMENTUM_WINDOW,
    importance: {
      score: Math.max(0, Math.min(100, Math.round(changePercentAbs * 6))),
      band: importanceBandFor(changePercentAbs),
      reasons: [`discovery:cheap-pulse-magnitude=${changePercent.toFixed(1)}%`],
    },
    confidence: {
      score: DISCOVERY_CONFIDENCE_SCORE,
      reasons: ["discovery:single-family-market-evidence"],
    },
    // Neither field has real upstream machinery to back a non-UNKNOWN
    // value in this bridge — see `FusedSituation`'s own doc comments on
    // why Fusion V1 leaves these UNKNOWN for every situation type that
    // doesn't have one computed.
    timeHorizon: "UNKNOWN",
    novelty: "UNKNOWN",
    // Structurally required by `FusedSituation`, but never read by
    // `radar-engine/assessment.ts` (Radar derives its OWN relevance from
    // holdings/watchlist independently — see `relevance.ts`) — an honest
    // placeholder, not a second relevance computation.
    relevance: {
      tier: "GENERAL",
      reasons: ["discovery:not-applicable"],
      maxAffectedWeightPercent: null,
    },
    evidence: [evidence],
    supportingFactIds: [marketFactId],
    supportingEventIds: [],
    supportingRelationshipEdgeIds: [],
    supportingSignalIds: [],
    conflicts: [],
    uncertaintyReasons: ["discovery:scope-not-established", "discovery:no-event-evidence"],
    researchNeed: "NONE",
    observedAt,
    effectiveAt: observedAt,
    isSimulated: false,
    provenance: "LIVE",
  };

  const marketFact: MarketFact = {
    id: marketFactId,
    assetSymbol: symbol,
    factType: "MOMENTUM",
    value: candidate.enrichment.momentumPercent,
    previousValue: null,
    window: DISCOVERY_MOMENTUM_WINDOW,
    benchmarkSymbol: null,
    observedAt,
    isSimulated: false,
  };

  return {
    situation,
    facts: { financialEvents: [], marketFacts: [marketFact], sectorFacts: [] },
  };
}

/** Runs the REAL, frozen Cause Attribution engine on a bridge-built situation — never a second/approximated cause computation. */
export function buildDiscoveryCauseAttribution(
  bundle: DiscoverySituationBundle,
): CauseAttributionResult {
  return buildCauseAttribution(bundle.situation, bundle.facts);
}
