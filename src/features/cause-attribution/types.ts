import type { SourceProvenanceStatus } from "@/features/research-engine/types";
import type { FinancialEventDirection } from "@/features/event-intelligence/types";
import type { FusionEvidenceFamily } from "@/features/intelligence-fusion/types";

/**
 * Market Intelligence V2 Phase 3 — Cause Attribution. Answers "why is this
 * market move or situation probably happening?" from evidence already
 * assembled by Intelligence Fusion (Phase 5H) plus the raw fact families
 * that fed it — never a second provider call, never an LLM decision (see
 * `builder.ts`'s own doc comment for the exact call graph placement).
 *
 * CORE TRUST PRINCIPLE: `CAUSE_UNKNOWN` is always preferred over a
 * plausible-sounding but unsupported explanation. A relevant news item,
 * a same-day headline, or a correlated sector move is NEVER automatically
 * treated as the cause — every classification above `CAUSE_UNKNOWN`
 * requires evidence to clear an explicit, documented gate (see
 * `classification.ts`).
 */

/**
 * The one output vocabulary this module can ever emit. Deliberately ordered
 * from strongest to weakest evidentiary standard — `classification.ts`
 * evaluates gates in this same order and falls back down the list, never
 * up, whenever a gate isn't cleared.
 */
export type CauseClassification =
  "CONFIRMED_CATALYST" | "LIKELY_DRIVER" | "CONTRIBUTING_FACTORS" | "CAUSE_UNKNOWN";

/**
 * Deterministic driver categories. Reuses `event-intelligence`'s own
 * `FinancialEventType` taxonomy for every catalyst-like driver rather than
 * inventing a parallel one (see `driver-taxonomy.ts`'s `EVENT_TYPE_TO_DRIVER`)
 * — only collapses event types this module doesn't need to distinguish
 * (PRODUCT/MANAGEMENT/ANALYST/SUPPLY_CHAIN/INSIDER/DIVIDEND/BUYBACK/SPLIT/
 * OTHER/UNCLASSIFIED all become `COMPANY_EVENT_OTHER` — still a real,
 * identifiable event, just not one of the specifically-named catalyst
 * types). `SECTOR_MOVE`/`MARKET_MOVE`/`MOMENTUM`/`RELATIVE_STRENGTH`/
 * `VOLUME`/`VOLATILITY` are the SUPPORTING types Phase 2 already produces as
 * evidence — see `driver-taxonomy.ts`'s `CATALYST_LIKE_DRIVER_TYPES` for the
 * catalyst/supporting split (Phase 3G).
 */
export type CauseDriverType =
  | "EARNINGS"
  | "GUIDANCE"
  | "REGULATORY"
  | "LEGAL"
  | "M_AND_A"
  | "MACRO"
  | "COMPANY_EVENT_OTHER"
  | "SECTOR_MOVE"
  | "MARKET_MOVE"
  | "MOMENTUM"
  | "RELATIVE_STRENGTH"
  | "VOLUME"
  | "VOLATILITY"
  | "UNKNOWN";

/** BEFORE/DURING are both real, positive timing relationships (Phase 3C); AFTER must never be upgraded into supporting evidence for a move that already happened (Phase 3C/3P: "a later article must not be treated as proof of an earlier move"). */
export type CauseTimingRelationship =
  "EVENT_BEFORE_MOVE" | "EVENT_DURING_MOVE" | "EVENT_AFTER_MOVE" | "TIMING_UNKNOWN";

export type CauseTemporalFit = "STRONG" | "MODERATE" | "WEAK" | "UNKNOWN";

export type CauseDirectionFit = "ALIGNED" | "MIXED" | "CONTRADICTORY" | "UNKNOWN";

export type CauseEvidenceCoverage = "HIGH" | "MODERATE" | "LOW";

/**
 * One piece of resolved cause evidence. `evidenceRefId` is the upstream
 * fact/event id (traceable back to `FinancialEvent.id`/`MarketFact.id`),
 * never a copied payload — same discipline `SignalEvidenceRef`/`FusedEvidence`
 * already established. `headline`/`sourceName`/`sourceUrl` (Phase 3J's
 * evidence-retention fix) are populated ONLY for event-family drivers, from
 * `FinancialEvent`'s own already-real fields (`canonicalTitle`,
 * `sourceFamilies[0]`, `sourceArticleIds[0]`) — never a fetched/generated
 * value, and NEVER a full article body (this module only ever reads a
 * headline string and a source name/URL, both already present on
 * `FinancialEvent`). `rawMetricValue`/`benchmarkSymbol` are populated for
 * market/sector-family drivers instead, from the underlying `MarketFact`/
 * `SectorFact`'s own `value`/`benchmarkSymbol`.
 */
export type CauseDriver = {
  driverType: CauseDriverType;
  /** Whether this driver type belongs to `driver-taxonomy.ts`'s catalyst-like set — see that file's own doc comment for the exact list (Phase 3G). */
  isCatalystLike: boolean;
  evidenceRefId: string;
  family: FusionEvidenceFamily;
  direction: FinancialEventDirection;
  /** The real timestamp this driver's own evidence became known/effective — an event's real `effectiveAt`, or the situation's own `observedAt` for a point-in-time market/sector measurement (see `temporal.ts`'s own doc comment for why market facts are always "concurrent" with the move they measure). */
  effectiveAt: string;
  observedAt: string;
  provenance: SourceProvenanceStatus;
  isSimulated: boolean;
  /** 0-100, this driver's own contribution to the situation's cause case — see `builder.ts`'s `scoreDriver()`. */
  supportScore: number;
  timing: CauseTimingRelationship;
  temporalFit: CauseTemporalFit;
  reasonCode: string;
  /** Phase 3J evidence-retention fields — see this type's own doc comment. All `null` for non-event drivers. */
  headline: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  /** Phase 3J — the raw market/sector metric value this driver's own evidence carries (e.g. a momentum return percent, a volume reading) — `null` for event drivers, which have no single numeric value. */
  rawMetricValue: number | null;
  benchmarkSymbol: string | null;
};

/** A driver that CONTRADICTS rather than supports the situation's own direction — preserved, never hidden (Phase 3H: "CauseAttributionResult should preserve them"). */
export type CauseContradiction = {
  evidenceRefId: string;
  driverType: CauseDriverType;
  direction: FinancialEventDirection;
  reasonCode: string;
};

/**
 * The deterministic Cause Attribution result for ONE `FusedSituation`.
 * `situationId` doubles as the stable fingerprint Phase 3M's thesis
 * compatibility needs: the same real situation (same Fusion identity)
 * always re-evaluates to a comparable result, so a caller can detect
 * `CAUSE_UNKNOWN -> LIKELY_DRIVER` (or the reverse, if later evidence
 * contradicts an earlier read) across separate runs by comparing two
 * `CauseAttributionResult`s for the same `situationId`.
 */
export type CauseAttributionResult = {
  situationId: string;
  /** The situation's own `primaryEntity` — `null` for sector/market/macro situations with no single asset. */
  subjectSymbol: string | null;
  classification: CauseClassification;
  primaryDriver: CauseDriver | null;
  supportingDrivers: CauseDriver[];
  contradictingEvidence: CauseContradiction[];
  /** 0-100, deterministic — see `confidence.ts`. Never the sole basis for classification (that's gate-based, see `classification.ts`); this is explanatory, not decisive. */
  confidenceScore: number;
  temporalFit: CauseTemporalFit;
  directionFit: CauseDirectionFit;
  evidenceCoverage: CauseEvidenceCoverage;
  /** Every rule that fired, in evaluation order — the full audit trail, same discipline as `FusionImportance.reasons`/`FusionConfidence.reasons`. */
  reasonCodes: string[];
  observedAt: string;
  /** Fail-closed on the underlying situation: a situation built from simulated evidence produces a simulated cause result, full stop — mirrors `FusedSituation.isSimulated`'s own Fusion Rule #13. */
  isSimulated: boolean;
  provenance: SourceProvenanceStatus;
};

/**
 * Phase 3K/3L — the compact projection Signal Engine and Radar Engine
 * attach to their own persisted records (see `builder.ts`'s `toCauseSnapshot()`).
 * Deliberately narrower than `CauseAttributionResult`: `situationId`/
 * `subjectSymbol`/`observedAt`/`isSimulated`/`provenance` are dropped
 * because the parent `WavjorSignal`/`RadarSituation` record already carries
 * its own honest version of each — this is never a second source of truth
 * for those fields, purely a re-shaping of the cause reasoning itself.
 */
export type CauseSnapshot = {
  classification: CauseClassification;
  primaryDriver: CauseDriver | null;
  supportingDrivers: CauseDriver[];
  contradictingEvidence: CauseContradiction[];
  confidenceScore: number;
  temporalFit: CauseTemporalFit;
  directionFit: CauseDirectionFit;
  reasonCodes: string[];
};
