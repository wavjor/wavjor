import type { HumanAction, HumanActionDecision } from "@/features/human-action-engine/types";
import type { SetupState } from "@/features/master-brain/global/types";
import type { CanonicalFreshness } from "@/features/master-brain/freshness/types";
import type { CanonicalReliability } from "@/features/master-brain/reliability/types";
import type { PointInTime } from "@/features/master-brain/time/types";
import type { VersionedState } from "@/features/master-brain/versioning/types";

/**
 * Master Brain — PERSONAL INTELLIGENCE layer (§1.1/§1.4/§1.2).
 *
 * May consume global state (§1.1's types) plus real personal data —
 * holdings, quantity, cost basis, position P/L, portfolio weight,
 * correlation/exposure, cash, reserve, deployable capital, user
 * preferences, risk capacity, and prior personal decisions.
 *
 * `FinalDecisionState.decision` is `HumanActionDecision` VERBATIM — this
 * type does not redefine, wrap-and-transform, or duplicate the action
 * enum. Per this phase's explicit instruction, `HumanAction` (`CONSIDER_
 * BUYING/WAIT/HOLD/CONSIDER_ADDING/CONSIDER_REDUCING/CONSIDER_SELLING/
 * STAY_AWAY/NO_ACTION_NEEDED`) remains the single, canonical final-action
 * domain; nothing in Master Brain introduces a second one.
 */

type PersonalStateCommon = {
  userId: string;
  freshness: CanonicalFreshness;
  reliability: CanonicalReliability;
  point: PointInTime;
  version: VersionedState;
};

export type PersonalOpportunityState = PersonalStateCommon & {
  symbol: string;
  /** The global setup this personalizes — referenced, never copied. */
  setupId: string;
  isHeld: boolean;
  isWatched: boolean;
  portfolioWeightPercent: number | null;
};

/**
 * Combines a canonical `SetupState` (global, already-computed market
 * truth) with real personal holdings context into a
 * `PersonalOpportunityState` — the concrete proof that personal state CAN
 * consume global state. Reads only `setup.setupId`/`setup.symbol`; never
 * copies `setup.evidence`/`direction`/`strength` into the personal
 * record (the personal layer references the setup, it does not duplicate it).
 */
export function toPersonalOpportunityState(params: {
  userId: string;
  setup: SetupState;
  isHeld: boolean;
  isWatched: boolean;
  portfolioWeightPercent: number | null;
  freshness: CanonicalFreshness;
  reliability: CanonicalReliability;
  point: PointInTime;
  version: VersionedState;
}): PersonalOpportunityState {
  return {
    userId: params.userId,
    symbol: params.setup.symbol,
    setupId: params.setup.setupId,
    isHeld: params.isHeld,
    isWatched: params.isWatched,
    portfolioWeightPercent: params.portfolioWeightPercent,
    freshness: params.freshness,
    reliability: params.reliability,
    point: params.point,
    version: params.version,
  };
}

export type PortfolioState = PersonalStateCommon & {
  totalBalance: number;
  cashBalance: number;
  reservedCash: number;
  deployableCash: number;
  holdingsCount: number;
};

export type RiskCapitalState = PersonalStateCommon & {
  riskProfile: string;
  investmentHorizon: string;
  concentrationTolerance: string | null;
  deployableCapitalKnown: boolean;
};

/**
 * The terminal Master Brain output for one (user, symbol) — a thin,
 * traceable wrapper. `decision` is the existing, untouched
 * `HumanActionDecision` this phase's own instruction protects; this type
 * adds only the cross-cutting metadata (freshness/version/point-in-time)
 * the canonical model needs for provenance/replay, none of which alters
 * `decision` itself.
 */
export type FinalDecisionState = PersonalStateCommon & {
  symbol: string;
  decision: HumanActionDecision;
  /** Convenience accessor, always `decision.action` — never an independent value that could drift from it. */
  action: HumanAction;
};

export function toFinalDecisionState(params: {
  userId: string;
  symbol: string;
  decision: HumanActionDecision;
  freshness: CanonicalFreshness;
  reliability: CanonicalReliability;
  point: PointInTime;
  version: VersionedState;
}): FinalDecisionState {
  return {
    userId: params.userId,
    symbol: params.symbol,
    decision: params.decision,
    action: params.decision.action,
    freshness: params.freshness,
    reliability: params.reliability,
    point: params.point,
    version: params.version,
  };
}
