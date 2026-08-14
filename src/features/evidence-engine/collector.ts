import type { CauseSnapshot } from "@/features/cause-attribution/types";
import type { CompanyFact } from "@/features/company-intelligence/types";
import type { MacroFact } from "@/features/macro-intelligence/types";
import type { EnvironmentSignal } from "@/lib/environment-signals";
import type { PersonalRelevanceAssessment } from "@/features/personal-relevance/types";
import type { DecisionUserProfile } from "@/features/investment-profile/types";
import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import { fromCauseSnapshot } from "@/features/evidence-engine/adapters/cause-driver-evidence";
import { fromPersonalContext } from "@/features/evidence-engine/adapters/personal-evidence";
import { fromCompanyFacts } from "@/features/evidence-engine/adapters/fundamental-evidence";
import { fromMacroFacts } from "@/features/evidence-engine/adapters/macro-evidence";
import { fromEnvironmentSignals } from "@/features/evidence-engine/adapters/market-regime-evidence";
import { fromHistoricalBehavior } from "@/features/evidence-engine/adapters/historical-behavior-evidence";
import { dedupeEvidence } from "@/features/evidence-engine/dedup";
import { computeEvidenceCoverage } from "@/features/evidence-engine/coverage";
import type { EvidenceBundle } from "@/features/evidence-engine/types";

export const EVIDENCE_ENGINE_VERSION = 1;

/**
 * Evidence Engine V2.1 Phase 23 — the one orchestrator. Every input here is
 * data the caller ALREADY HAS in hand from an existing pipeline stage
 * (`RadarSituationRecord.cause`, `PersonalRelevanceAssessment`, an already-
 * fetched `CompanyFact[]`/`MacroFact[]`, `buildEnvironmentSignals()`'s
 * output) — this function performs zero I/O, zero provider/LLM calls, and
 * never triggers a fetch of its own (Phases 39-41). Optional fields are
 * genuinely optional: a caller that doesn't have `companyFacts`/`macroFacts`
 * on hand simply omits them, and the resulting bundle honestly reports
 * `FUNDAMENTAL`/`MACRO` as unavailable rather than fetching them just-in-time
 * (which would reintroduce the N+1 pattern this phase explicitly forbids).
 */
export type EvidenceCollectionInput = {
  assetSymbol: string | null;
  now: string;
  /** From `RadarSituationRecord.cause` + its own `lastObservedAt` (or Cause Attribution's own `observedAt`) — the PRIMARY, always-available source. */
  causeSnapshot?: CauseSnapshot | null;
  causeObservedAt?: string;
  /** From `RadarSituationRecord.personalRelevance` — the user's real, DB-derived relevance for this asset. */
  personalRelevance?: PersonalRelevanceAssessment | null;
  decisionProfile?: DecisionUserProfile | null;
  /** Optional — only pass if already fetched elsewhere in the same request. */
  companyFacts?: CompanyFact[];
  macroFacts?: MacroFact[];
  environmentSignals?: EnvironmentSignal[];
};

export function collectEvidence(input: EvidenceCollectionInput): EvidenceBundle {
  const now = input.now;
  const items = [
    ...(input.causeSnapshot
      ? fromCauseSnapshot(input.causeSnapshot, input.assetSymbol, input.causeObservedAt ?? now, now)
      : []),
    ...(input.personalRelevance
      ? fromPersonalContext(input.personalRelevance, input.assetSymbol, now, input.decisionProfile)
      : []),
    ...(input.companyFacts ? fromCompanyFacts(input.companyFacts, now) : []),
    ...(input.macroFacts ? fromMacroFacts(input.macroFacts, now) : []),
    ...(input.environmentSignals ? fromEnvironmentSignals(input.environmentSignals, now) : []),
    ...fromHistoricalBehavior(),
  ];

  const deduped = dedupeEvidence(items);
  const coverage = computeEvidenceCoverage(deduped);

  const liveCount = deduped.filter((item) => isEvidentiaryProvenance(item.provenance)).length;
  const simulatedCount = deduped.filter((item) => item.isSimulated).length;

  return {
    assetSymbol: input.assetSymbol,
    asOf: now,
    items: deduped,
    coverage,
    provenanceSummary: { liveCount, simulatedCount, totalCount: deduped.length },
    version: EVIDENCE_ENGINE_VERSION,
  };
}
