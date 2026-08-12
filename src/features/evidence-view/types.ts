import type {
  CauseClassification,
  CauseContradiction,
  CauseDriver,
} from "@/features/cause-attribution/types";
import type {
  ActionConfidenceBand,
  DecisionGuidanceAction,
  SetupQualityBand,
} from "@/features/decision-guidance/types";
import type { SourceProvenanceStatus } from "@/features/research-engine/types";
import type { ThesisHorizon, ThesisState } from "@/features/thesis-lifecycle/types";

/**
 * Market Intelligence V2 Phase 9 — Evidence View ("Why Wavjor thinks
 * this"). A pure, read-only PROJECTION of fields `RadarSituationRecord`
 * (plus its `cause`/`thesis`/`decisionGuidance` overlays) already carries —
 * this module computes ZERO new market truth, zero new scores. It never
 * fetches an article body: `headline`/`sourceName`/`sourceUrl` are
 * `CauseDriver`'s own already-real fields (Phase 3J), never a second fetch.
 *
 * MISSING DATA STAYS MISSING: `momentum`/`relativeStrength`/`volume`/
 * `sectorProxy` are `null` whenever no `CauseDriver` of that metric type
 * exists on this situation — never a guessed or interpolated number.
 */

export type EvidenceViewDriver = {
  driverType: CauseDriver["driverType"];
  isCatalystLike: boolean;
  direction: CauseDriver["direction"];
  headline: string | null;
  sourceName: string | null;
  sourceUrl: string | null;
  effectiveAt: string;
  observedAt: string;
  supportScore: number;
  isSimulated: boolean;
  provenance: SourceProvenanceStatus;
};

export type EvidenceViewMetric = {
  value: number;
  benchmarkSymbol: string | null;
  observedAt: string;
  isSimulated: boolean;
};

export type EvidenceView = {
  radarSituationId: string;
  symbol: string | null;
  causeClassification: CauseClassification;
  primaryDriver: EvidenceViewDriver | null;
  supportingFactors: EvidenceViewDriver[];
  contradictions: CauseContradiction[];
  /** Real driver metrics when a `CauseDriver` of that type exists on this situation — see module doc comment. */
  momentum: EvidenceViewMetric | null;
  relativeStrength: EvidenceViewMetric | null;
  volume: EvidenceViewMetric | null;
  sectorProxy: EvidenceViewMetric | null;
  thesisState: ThesisState | null;
  thesisSinceAt: string | null;
  thesisHorizon: ThesisHorizon | null;
  confirmationScore: number | null;
  setupQualityBand: SetupQualityBand | null;
  actionConfidenceBand: ActionConfidenceBand | null;
  action: DecisionGuidanceAction | null;
  /** Machine-readable reason codes (a UI layer renders human text from these — same discipline as `RadarSituation.summaryFacts`), never free prose. */
  confirmationConditions: string[];
  invalidationConditions: string[];
  watchNext: string[];
  provenance: SourceProvenanceStatus;
  isSimulated: boolean;
  observedAt: string;
};
