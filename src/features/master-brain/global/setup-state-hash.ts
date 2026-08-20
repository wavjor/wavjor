import { hashString } from "@/features/research-engine/hash";
import type { CanonicalEvidence } from "@/features/master-brain/evidence/types";
import type { SetupState } from "@/features/master-brain/global/types";

/**
 * Master Brain — deterministic semantic-identity hash for `SetupState`
 * (§2.5). Reuses `research-engine/hash.ts`'s existing `hashString()`
 * (djb2 variant, already the codebase's one dependency-free string hash)
 * rather than introducing a second hashing algorithm or reaching for
 * `node:crypto` — this module does not need cryptographic strength, only
 * stability and low collision, exactly what `hashString()` was already
 * built for.
 *
 * INCLUDED (semantic identity): `setupId`/`symbol`, `direction`,
 * `strengthScore`, `strengthBand`, `timeHorizon`,
 * `invalidationConditionTypes`, `provenance`, `evidenceInformationFamilies`,
 * and each evidence item's stable semantic fields.
 *
 * EXCLUDED (volatile, never part of identity): `evaluatedAt`/`point`/
 * `version` (persistence/evaluation metadata), evidence *ordering* (each
 * item's fingerprint is sorted before hashing), and each evidence item's
 * own `observedAt`/`effectiveAt` timestamps (an evidence item observed a
 * minute later with an otherwise-identical semantic read is not a
 * different setup).
 *
 * This hash is NOT the materiality policy — see
 * `setup-state-material-change.ts`. Two hashes differing only tells you
 * SOMETHING semantic changed; whether that change is material enough for a
 * user-visible event is a separate, explicit decision.
 */

function evidenceFingerprint(evidence: CanonicalEvidence): string {
  return [
    evidence.evidenceId,
    evidence.relationship,
    evidence.provenanceClass,
    evidence.semanticCategory ?? "∅",
    evidence.reliability,
    evidence.isEvidentiary ? "1" : "0",
  ].join("|");
}

/** Excludes `stateHash`/`freshness`/`reliability`/`point`/`version` from its own input by construction — those are computed independently and passed to the caller separately, never fed back into the hash of the state they annotate. */
type SetupStateSemanticInput = Pick<
  SetupState,
  | "setupId"
  | "symbol"
  | "direction"
  | "strengthScore"
  | "strengthBand"
  | "timeHorizon"
  | "invalidationConditionTypes"
  | "provenance"
  | "evidenceInformationFamilies"
  | "evidence"
>;

export function computeSetupStateHash(input: SetupStateSemanticInput): string {
  const evidenceFingerprints = input.evidence.map(evidenceFingerprint).sort();
  const invalidationTypes = [...input.invalidationConditionTypes].sort();
  const informationFamilies = [...input.evidenceInformationFamilies].sort();

  const semanticString = [
    `setupId=${input.setupId}`,
    `symbol=${input.symbol}`,
    `direction=${input.direction}`,
    `strengthScore=${input.strengthScore}`,
    `strengthBand=${input.strengthBand}`,
    `timeHorizon=${input.timeHorizon}`,
    `invalidations=${invalidationTypes.join(",")}`,
    `provenance=${input.provenance}`,
    `families=${informationFamilies.join(",")}`,
    `evidence=${evidenceFingerprints.join(";")}`,
  ].join("::");

  return hashString(semanticString);
}
