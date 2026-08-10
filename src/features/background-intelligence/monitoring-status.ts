import {
  isEvidentiaryProvenance,
  type SourceProvenanceStatus,
} from "@/features/research-engine/types";
import type { SignalRecord } from "@/features/signal-engine/types";
import type { RadarSituationRecord } from "@/features/radar-engine/types";
import type { FusionEvidenceFamily } from "@/features/intelligence-fusion/types";
import type {
  BackgroundMonitoringCoverage,
  BackgroundMonitoringStatus,
  CoverageState,
} from "@/features/background-intelligence/types";

/**
 * Pure Trust & Activity derivation — reads ONLY the evidence already
 * attached to already-persisted `SignalRecord`/`RadarSituationRecord` rows
 * (each evidence ref already carries `evidenceFamilies`/`provenance`/
 * `isSimulated`, copied verbatim from Fusion, never re-derived here). No
 * I/O, no new provider/LLM/Research calls — `service.ts` is the only
 * caller, and only for the "read succeeded" branch (`NEVER_RUN`/
 * `UNAVAILABLE` use the fixed constants in `types.ts` instead, since there
 * is no evidence to inspect in either of those cases).
 */

const COVERAGE_FAMILIES: {
  key: keyof BackgroundMonitoringCoverage;
  family: FusionEvidenceFamily;
}[] = [
  { key: "marketData", family: "market" },
  { key: "fundamentals", family: "company" },
  { key: "newsEvents", family: "event" },
];

type EvidenceLike = {
  evidenceFamilies: FusionEvidenceFamily[];
  provenance: SourceProvenanceStatus;
  isSimulated: boolean;
};

function collectEvidence(
  signalRecords: SignalRecord[],
  radarRecords: RadarSituationRecord[],
): EvidenceLike[] {
  return [
    ...signalRecords.flatMap((record) => record.evidence),
    ...radarRecords.flatMap((record) => record.evidence),
  ];
}

function deriveFamilyCoverage(
  evidence: EvidenceLike[],
  family: FusionEvidenceFamily,
): CoverageState {
  const refsForFamily = evidence.filter((item) => item.evidenceFamilies.includes(family));
  if (refsForFamily.length === 0) return "NOT_APPLICABLE";
  const hasLiveSupport = refsForFamily.some(
    (item) => !item.isSimulated && isEvidentiaryProvenance(item.provenance),
  );
  return hasLiveSupport ? "AVAILABLE" : "LIMITED";
}

/** Lexicographic ISO-8601 comparison is safe (all timestamps here come from `evaluatedAt`-anchored engine output, always full `YYYY-MM-DDTHH:mm:ss.sssZ`). `null` when the input list is empty — never a fabricated "now." */
function latestTimestamp(timestamps: string[]): string | null {
  if (timestamps.length === 0) return null;
  return timestamps.reduce((latest, current) => (current > latest ? current : latest));
}

export function deriveBackgroundMonitoringStatus(params: {
  signalRecords: SignalRecord[];
  radarRecords: RadarSituationRecord[];
  hasReliableFindings: boolean;
}): BackgroundMonitoringStatus {
  const { signalRecords, radarRecords, hasReliableFindings } = params;
  const evidence = collectEvidence(signalRecords, radarRecords);

  const coverage = Object.fromEntries(
    COVERAGE_FAMILIES.map(({ key, family }) => [key, deriveFamilyCoverage(evidence, family)]),
  ) as BackgroundMonitoringCoverage;

  const lastCheckedAt = latestTimestamp([
    ...signalRecords.map((record) => record.updatedAt),
    ...radarRecords.map((record) => record.lastObservedAt),
  ]);

  const monitoredAssetCount = new Set<string>([
    ...signalRecords.map((record) => record.symbol),
    ...radarRecords
      .map((record) => record.primarySymbol)
      .filter((symbol): symbol is string => symbol !== null),
  ]).size;

  // A record whose OWN provenance is "UNAVAILABLE" (Signal/Radar's honest
  // "no evidence existed at all to evaluate this" state) is a stronger
  // trust signal than per-family coverage alone can capture — e.g. every
  // family could read NOT_APPLICABLE (nothing to disprove) while the
  // record itself is still admitting it couldn't check anything. Extra
  // fail-closed guard: this alone is enough to prevent an unqualified
  // HEALTHY claim, matching "provider failure must not become 'market
  // steady'."
  const anyRecordUnavailable =
    signalRecords.some((record) => record.provenance === "UNAVAILABLE") ||
    radarRecords.some((record) => record.provenance === "UNAVAILABLE");

  const coverageValues = Object.values(coverage);
  const status =
    !anyRecordUnavailable &&
    coverageValues.every((value) => value === "AVAILABLE" || value === "NOT_APPLICABLE")
      ? "HEALTHY"
      : "PARTIAL";

  return {
    status,
    lastCheckedAt,
    monitoredAssetCount,
    coverage,
    hasReliableFindings,
  };
}
