import type { SetupState } from "@/features/master-brain/global/types";

/**
 * Master Brain — `features/opportunities/` ADAPT (§2.10). SHADOW/internal
 * only — not wired into the (already-redirected, per
 * `WAVJOR-LEGACY-DELETION-INVENTORY.md`) `/opportunities` UI, not a final
 * Opportunity Ranking Engine, invents no ranking weight, capital
 * allocation, personal opportunity score, or BUY policy.
 *
 * What was inspected in `features/opportunities/` and how each concept was
 * classified (full detail in `WAVJOR-MASTER-BRAIN-PHASE-2-REPORT.md` §E):
 *
 * - `service.ts`'s `classifyPresentationTier()` (`PRIMARY`/`EARLY_SIGNAL`,
 *   driven by `decisionGuidance.setupQuality.band`) — REUSABLE CONCEPT,
 *   adapted here as `classifySetupPresentationTier()` over the canonical
 *   `SetupState.strengthBand` instead (a different, but structurally
 *   analogous, quality signal — `decision-guidance`'s `SetupQuality` and
 *   `signal-engine`'s `strengthBand` are two distinct concepts, not
 *   interchangeable; this adapts the TWO-TIER CLASSIFICATION PATTERN,
 *   never claims the two source bands are the same thing).
 * - `service.ts`'s `isActiveQualifyingSituation()` (lifecycle/provenance/
 *   thesis-state eligibility gate) — REUSABLE CONCEPT, adapted as
 *   `isEligibleSetupCandidate()` over canonical provenance/reliability/
 *   freshness instead of `RadarSituationRecord`'s personal lifecycle/
 *   thesis fields (which `SetupState` doesn't carry — it's global).
 * - `fusion.ts`'s `applyRadarFusion()` (folding multiple same-symbol
 *   `RadarSituationRecord`s — one per `situationType` — into one canonical
 *   card) — REJECTED, not applicable at this layer. The problem it solves
 *   (Radar's situation identity is scoped per-`situationType`, so the same
 *   symbol can carry several live situations at once) does not recur for
 *   `SetupState`: the top-level Signal Engine already produces exactly ONE
 *   `WavjorSignal` per symbol (`signalId: "sig:asset:<SYMBOL>"`,
 *   `signal-engine/assessment.ts`'s `buildSignalId()`), so a canonical
 *   `SetupState` list is already deduplicated per symbol by construction —
 *   there is nothing to fuse.
 * - Ranking/scope/sort logic (`OpportunitiesQuery`, `OpportunityScope`,
 *   `discovery-feed`'s ranking) — NOT adapted this phase: it operates on
 *   `RankedSituation`/personal relevance/scores, which are explicitly
 *   Personal-layer concerns (§1.4) this phase's SetupState work does not
 *   touch; a future Personal/Global Opportunity engine (out of scope here)
 *   is the right place for it.
 */

export type SetupPresentationTier = "PRIMARY" | "EARLY_SIGNAL";

/** `STRONG` setups get the primary presentation slot; everything else (including `INSUFFICIENT_EVIDENCE`) is an early signal — never a fabricated third tier. */
export function classifySetupPresentationTier(setup: SetupState): SetupPresentationTier {
  return setup.strengthBand === "STRONG" ? "PRIMARY" : "EARLY_SIGNAL";
}

/**
 * Adapted from `isActiveQualifyingSituation()`'s eligibility concept
 * (lifecycle/provenance/thesis checks) onto the fields `SetupState`
 * actually carries: not simulated/non-evidentiary provenance, not
 * `UNRELIABLE`, and not `STALE`. `SetupState` has no `lifecycle`/`thesis`
 * fields (deliberately excluded, §2.2) so those specific legacy checks
 * have no canonical equivalent here — never approximated.
 */
export function isEligibleSetupCandidate(setup: SetupState): boolean {
  if (
    setup.provenance === "MOCK" ||
    setup.provenance === "FALLBACK" ||
    setup.provenance === "ILLUSTRATIVE"
  ) {
    return false;
  }
  if (setup.reliability.band === "UNRELIABLE") return false;
  if (setup.freshness.state === "STALE") return false;
  return true;
}
