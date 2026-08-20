import type { CanonicalEvidence } from "@/features/master-brain/evidence/types";
import type { CanonicalFreshness } from "@/features/master-brain/freshness/types";
import type { CanonicalReliability } from "@/features/master-brain/reliability/types";
import type { PointInTime } from "@/features/master-brain/time/types";
import type { VersionedState } from "@/features/master-brain/versioning/types";

/**
 * Master Brain — GLOBAL INTELLIGENCE layer (§1.1/§1.4).
 *
 * ARCHITECTURAL RULE, enforced by construction: none of these types may
 * ever gain a field carrying user-owned financial state (`userId`,
 * holdings quantity, cost basis, portfolio weight, cash, reserve, personal
 * risk/investment preferences, or a prior personal decision). Global state
 * only ever consumes market/sector/asset/setup/opportunity facts. See
 * `shadow/isolation.test.ts` for the enforced contract test, and
 * `global/global-guard.ts` for the runtime helper other modules can use to
 * assert this at their own boundary.
 *
 * Only `SetupState` has a real implementation this phase (`adapters/
 * signal-engine-adapter.ts`, proven user-invariant in the Phase 0 audit).
 * `MarketState`/`SectorState`/`AssetState`/`GlobalOpportunityState` are
 * shared shape contracts for a later phase — declaring them now means a
 * future Market/Asset/Opportunity engine doesn't invent its own version of
 * these cross-cutting fields (freshness/reliability/provenance/versioning)
 * independently.
 */

type GlobalStateCommon = {
  freshness: CanonicalFreshness;
  reliability: CanonicalReliability;
  point: PointInTime;
  version: VersionedState;
};

export type MarketState = GlobalStateCommon & {
  marketId: string;
  regime: string;
  evidence: CanonicalEvidence[];
};

export type SectorState = GlobalStateCommon & {
  sectorId: string;
  evidence: CanonicalEvidence[];
};

export type AssetState = GlobalStateCommon & {
  symbol: string;
  evidence: CanonicalEvidence[];
};

/**
 * The one fully-implemented global state this phase ships — the
 * user-invariant subset of `WavjorSignal` (direction/strength/evidence/
 * freshness/provenance/timeHorizon/invalidationConditions/review), proven
 * by Phase 0's function-signature audit of `signal-engine/direction.ts`/
 * `strength.ts`/`assessment.ts` to never receive holdings/watchlist input.
 * Deliberately excludes `lifecycle` (legacy `WavjorSignal.lifecycle`
 * partially depends on `actionDirection`, which IS personal — see
 * `adapters/signal-engine-adapter.ts`'s own doc comment) and excludes
 * `actionDirection`/`relevance` entirely (those stay personal, see
 * `personal/types.ts`'s `PersonalOpportunityState`).
 */
export type SetupState = GlobalStateCommon & {
  setupId: string;
  symbol: string;
  direction: "POSITIVE" | "NEUTRAL" | "NEGATIVE" | "INSUFFICIENT_EVIDENCE";
  directionReasons: string[];
  strengthScore: number;
  strengthBand: "NONE" | "WEAK" | "MODERATE" | "STRONG";
  timeHorizon: "VERY_SHORT" | "SHORT" | "MEDIUM" | "LONG" | "UNKNOWN";
  invalidationConditionTypes: string[];
  evidence: CanonicalEvidence[];
};

export type GlobalOpportunityState = GlobalStateCommon & {
  opportunityId: string;
  symbol: string;
  setupId: string;
  evidence: CanonicalEvidence[];
};
