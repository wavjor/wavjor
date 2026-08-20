import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type { SignalEvidenceRef, WavjorSignal } from "@/features/signal-engine/types";
import type { SetupState } from "@/features/master-brain/global/types";
import { assertNoPersonalFields } from "@/features/master-brain/global/global-guard";
import { computeSetupStateHash } from "@/features/master-brain/global/setup-state-hash";
import type {
  CanonicalEvidence,
  EvidenceRelationship,
} from "@/features/master-brain/evidence/types";
import { distinctInformationFamilies } from "@/features/master-brain/evidence/information-family";
import { toProvenanceClass } from "@/features/master-brain/adapters/evidence-family-adapter";
import { computeCanonicalFreshness } from "@/features/master-brain/freshness/freshness";
import { deriveReliability } from "@/features/master-brain/reliability/reliability";
import type { ReliabilityDegradationReason } from "@/features/master-brain/reliability/types";

/**
 * Master Brain — legacy Signal Engine → canonical `SetupState` adapter
 * (§1.3/§1.5). This is the ONLY place `WavjorSignal` is read by Master
 * Brain code; nothing downstream of this file imports the legacy type.
 *
 * PROVEN, NOT ASSUMED (Phase 0 audit): `direction`/`strength`/`evidence`/
 * `freshness`/`provenance`/`timeHorizon`/`invalidationConditions`/`review`
 * are computed by `signal-engine/direction.ts`'s `computeDirection(refs)`
 * and `signal-engine/strength.ts`'s `computeStrength(directionComputation,
 * evidence, freshnessState)` — neither function's signature accepts
 * holdings/watchlist/any user-specific parameter (verified by direct
 * read of both signatures in `assessment.ts`'s call order: market truth
 * is computed BEFORE `deriveUserRelevance()`/`computeActionDirection()`
 * are ever called). This is exactly the user-invariant subset this
 * adapter extracts.
 *
 * DELIBERATELY EXCLUDED, because they are NOT user-invariant:
 * - `actionDirection`/`relevance` — `signal-engine/action-direction.ts`'s
 *   `deriveUserRelevance()` takes `holdings`/`watchlistSymbols` directly;
 *   these stay on the legacy type and belong in a future
 *   `PersonalOpportunityState`, never copied here.
 * - `lifecycle` — `signal-engine/lifecycle.ts`'s `applyLifecycle()`
 *   compares `assessment.actionDirection` (personal) as one of its
 *   material-change inputs (`actionChanged`), so the legacy lifecycle FSM
 *   is NOT provably user-invariant end-to-end even though its dominant
 *   inputs (direction/strength deltas) are. This adapter does not carry
 *   `lifecycle` over; a shadow-specific material-change evaluation (see
 *   `shadow/setup-state-shadow-service.ts`) is defined using ONLY the
 *   invariant fields instead.
 */

function relationshipFor(ref: SignalEvidenceRef, signalDirection: string): EvidenceRelationship {
  if (ref.supportStatus !== "SUPPORTING") return "NEUTRAL";
  if (ref.direction === "UNKNOWN" || ref.direction === "MIXED") return "NEUTRAL";
  return ref.direction === signalDirection ? "SUPPORTS" : "CONTRADICTS";
}

function reliabilityBandFor(ref: SignalEvidenceRef): CanonicalEvidence["reliability"] {
  const reasons: ReliabilityDegradationReason[] = [];
  if (ref.isSimulated || !isEvidentiaryProvenance(ref.provenance)) {
    reasons.push("SIMULATED_PROVIDER_DATA");
  }
  if (ref.supportStatus === "EXCLUDED_STALE") reasons.push("STALE_INPUT");
  if (ref.conflictCount > 0) reasons.push("CONFLICTING_EVIDENCE");
  return deriveReliability(reasons).band;
}

function toCanonicalEvidence(ref: SignalEvidenceRef, signalDirection: string): CanonicalEvidence {
  return {
    evidenceId: `signal-evidence-ref:${ref.refId}`,
    sourceRef: `fused-situation:${ref.refId}`,
    // Signal Engine's SignalEvidenceRef carries provenance DOMAIN
    // (`evidenceFamilies`) but no semantic-category read at all — honestly
    // null rather than guessed (see `evidence/types.ts`'s doc comment).
    semanticCategory: null,
    informationFamily: null,
    provenanceClass: toProvenanceClass(ref.evidenceFamilies[0] ?? "signal"),
    dedupGroupId: null,
    relationship: relationshipFor(ref, signalDirection),
    reliability: reliabilityBandFor(ref),
    effectiveAt: ref.effectiveAt ?? null,
    observedAt: ref.observedAt,
    isEvidentiary: isEvidentiaryProvenance(ref.provenance) && !ref.isSimulated,
  };
}

/**
 * Pure. Extracts the user-invariant subset of a legacy `WavjorSignal` into
 * a canonical `SetupState`. Same input → same output, always — this is
 * the equivalence property `shadow/setup-state-shadow-service.ts` proves
 * across two different users' otherwise-identical `WavjorSignal` rows for
 * the same symbol.
 */
export function toSetupState(signal: WavjorSignal, evaluatedAt: string): SetupState {
  const evidence = signal.evidence.map((ref) => toCanonicalEvidence(ref, signal.direction));

  const degradedBy: ReliabilityDegradationReason[] = [];
  if (signal.isSimulated) degradedBy.push("SIMULATED_PROVIDER_DATA");
  if (signal.freshness === "STALE") degradedBy.push("STALE_INPUT");
  if (signal.freshness === "UNKNOWN") degradedBy.push("MISSING_INPUT");
  if (evidence.some((item) => item.relationship === "CONTRADICTS")) {
    degradedBy.push("CONFLICTING_EVIDENCE");
  }

  const latestObservationAt =
    signal.evidence.length > 0
      ? signal.evidence
          .map((ref) => ref.observedAt)
          .sort()
          .at(-1)!
      : null;

  const evidenceInformationFamilies = Array.from(distinctInformationFamilies(evidence)).sort();

  const semanticFields = {
    setupId: signal.signalId,
    symbol: signal.symbol,
    direction: signal.direction,
    directionReasons: signal.directionReasons,
    strengthScore: signal.strength.score,
    strengthBand: signal.strength.band,
    timeHorizon: signal.timeHorizon,
    invalidationConditionTypes: signal.invalidationConditions.map((condition) => condition.type),
    evidence,
    // Verbatim from the legacy signal — never re-derived, never upgraded
    // (Phase 0 proved this field user-invariant; it was previously proven
    // but not actually carried onto `SetupState` — closed in Phase 2).
    provenance: signal.provenance,
    evidenceInformationFamilies,
  };

  const state: SetupState = {
    ...semanticFields,
    stateHash: computeSetupStateHash(semanticFields),
    freshness: computeCanonicalFreshness({
      evaluatedAt,
      latestObservationAt,
      expectedCadenceMinutes: null,
      dataAvailability: signal.evidence.length > 0 ? "AVAILABLE" : "UNAVAILABLE",
    }),
    reliability: deriveReliability(degradedBy),
    point: { effectiveAt: null, ingestedAt: signal.updatedAt, evaluatedAt },
    version: {
      schemaVersion: 1,
      engine: "master-brain.adapters.signal-engine-adapter",
      engineVersion: 1,
      evaluatedAt,
      sourceStateIds: [signal.signalId],
      supersedesStateId: null,
    },
  };

  // Defense-in-depth: the type system already makes a personal field
  // uncompilable on `SetupState`, but this runtime check is what actually
  // fails loudly if a future edit to this function widens its return type
  // or spreads in extra fields from `signal`.
  return assertNoPersonalFields(state);
}
