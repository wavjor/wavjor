import type { SourceProvenanceStatus } from "@/features/research-engine/types";
import type {
  CanonicalEvidence,
  EvidenceInformationFamily,
} from "@/features/master-brain/evidence/types";
import type { CanonicalFreshness } from "@/features/master-brain/freshness/types";
import type { CanonicalReliability } from "@/features/master-brain/reliability/types";
import type { PointInTime } from "@/features/master-brain/time/types";
import type { VersionedState } from "@/features/master-brain/versioning/types";
import type {
  LiquidityParticipation,
  MarketBreadth,
  MarketCounterfactual,
  MarketMemory,
  MarketRegime,
  RegimeTransition,
  RiskAppetite,
  SectorRotation,
  TrendStructure,
  VolatilityRegimeState,
  MarketAnomaly,
} from "@/features/master-brain/market-intelligence/types";
import type {
  AssetConflict,
  AssetCounterfactual,
  AssetIdentity,
  AssetMemory,
  CatalystState,
  FundamentalThesis,
  MomentumQuality,
  PriceStructure,
  RelativeStrength,
  SectorThemeAlignment,
  SetupArchetype,
  TrendDNA,
  VolatilityProfile,
  VolumeIntelligence,
} from "@/features/master-brain/asset-intelligence/types";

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

/**
 * Master Brain Phase 4 — the canonical, multidimensional Market
 * Intelligence Core state (`market-intelligence/engine.ts` is the one
 * place this is computed). Answers "what kind of market environment are
 * we in, how strong/stable is that conclusion, what's changing, what
 * would prove it wrong" — never a BUY/SELL/allocation instruction (no
 * field here expresses one). Deliberately NOT a single opaque score:
 * every component dimension is preserved on the state itself, and
 * `regime`/`regimeTransition` are DERIVED from, never a replacement for,
 * those preserved components. See `market-intelligence/types.ts` for each
 * dimension's own contract and every `PROVISIONAL_CALIBRATION_DEFAULT`
 * threshold.
 */
export type MarketState = GlobalStateCommon & {
  marketId: string;
  /** The real broad-market index this state is grounded in (e.g. `"SPX"`) — never presented without this provenance, mirrors `MarketRegimeClassification.indexSymbol`'s own discipline. */
  indexSymbol: string;
  trendStructure: TrendStructure;
  breadth: MarketBreadth;
  volatilityRegime: VolatilityRegimeState;
  riskAppetite: RiskAppetite;
  liquidityParticipation: LiquidityParticipation;
  sectorRotation: SectorRotation;
  regime: MarketRegime;
  regimeTransition: RegimeTransition;
  anomalies: MarketAnomaly[];
  counterfactual: MarketCounterfactual;
  memory: MarketMemory;
  evidence: CanonicalEvidence[];
  /** Verbatim from the underlying index/sector history's own provenance — never re-derived, never upgraded (mirrors `SetupState.provenance`'s exact discipline). */
  provenance: SourceProvenanceStatus;
  /** Deterministic semantic-identity hash over classified/discrete fields only — see `market-state-hash.ts`'s own doc comment for exactly what's included/excluded. */
  stateHash: string;
};

export type SectorState = GlobalStateCommon & {
  sectorId: string;
  evidence: CanonicalEvidence[];
};

/**
 * Master Brain Phase 5 — the canonical, multidimensional Asset
 * Intelligence Core state (`asset-intelligence/engine.ts` is the one place
 * this is computed). Answers "what is structurally happening in this
 * asset, how healthy/fragile is that, how does it compare to market/
 * sector, what fundamental/catalyst context matters, what would prove the
 * interpretation wrong" — never a BUY/SELL/allocation instruction, never
 * whether this asset fits any particular portfolio. Deliberately NOT a
 * single opaque score: every component dimension is preserved on the
 * state itself. See `asset-intelligence/types.ts` for each dimension's own
 * contract and every `PROVISIONAL_CALIBRATION_DEFAULT` threshold.
 *
 * §5.19's critical boundary: this is NEW canonical intelligence,
 * deliberately separate from and not a replacement for `SetupState`
 * (the user-invariant subset of the legacy `WavjorSignal`, above) — the
 * two answer different questions and neither consumes the other this
 * phase.
 */
export type AssetState = GlobalStateCommon & {
  symbol: string;
  identity: AssetIdentity;
  trendDNA: TrendDNA;
  priceStructure: PriceStructure;
  momentumQuality: MomentumQuality;
  volumeIntelligence: VolumeIntelligence;
  volatilityProfile: VolatilityProfile;
  relativeStrength: RelativeStrength;
  sectorThemeAlignment: SectorThemeAlignment;
  fundamentalThesis: FundamentalThesis;
  catalysts: CatalystState;
  setupArchetype: SetupArchetype;
  conflicts: AssetConflict[];
  counterfactual: AssetCounterfactual;
  memory: AssetMemory;
  evidence: CanonicalEvidence[];
  /** Verbatim from the underlying price/fundamentals/catalyst data's own provenance — never re-derived, never upgraded. */
  provenance: SourceProvenanceStatus;
  /** Deterministic semantic-identity hash over classified/discrete fields only — see `asset-state-hash.ts`'s own doc comment. */
  stateHash: string;
};

/**
 * The one fully-implemented global state this phase ships — the
 * user-invariant subset of `WavjorSignal` (direction/strength/evidence/
 * freshness/provenance/timeHorizon), proven by Phase 0's function-signature
 * audit of `signal-engine/direction.ts`/`strength.ts`/`assessment.ts` to
 * never receive holdings/watchlist input.
 *
 * Phase 2 addition: `provenance` (Phase 0–1 had proven it invariant but the
 * type never actually carried it — closed here) and `stateHash` (§2.5 —
 * see `global/setup-state-hash.ts`).
 *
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
  /** Verbatim from the legacy signal's own `provenance` — never re-derived, never upgraded. */
  provenance: SourceProvenanceStatus;
  /**
   * The distinct `EvidenceInformationFamily` values represented in
   * `evidence` (§1.7/§2.3's "evidence independence metadata where
   * available") — a derived READ, not a new computation; see
   * `evidence/information-family.ts`'s `distinctInformationFamilies()`.
   * Sorted for deterministic hashing/comparison.
   */
  evidenceInformationFamilies: EvidenceInformationFamily[];
  /**
   * Deterministic semantic-identity hash (§2.5) — same semantic setup
   * always produces the same hash; a materially different setup always
   * produces a different one. Excludes volatile metadata (`evaluatedAt`,
   * `point`, `version`, evidence ordering) — see `setup-state-hash.ts`.
   * NOT the materiality policy itself (`setup-state-material-change.ts`
   * decides materiality using explicit domain rules, not hash equality
   * alone — hash equality is necessary-but-not-sufficient shorthand for
   * "definitely no change", never the reverse).
   */
  stateHash: string;
};

export type GlobalOpportunityState = GlobalStateCommon & {
  opportunityId: string;
  symbol: string;
  setupId: string;
  evidence: CanonicalEvidence[];
};
