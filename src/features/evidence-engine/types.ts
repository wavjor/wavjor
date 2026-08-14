import type { SourceProvenanceStatus } from "@/features/research-engine/types";
import type { MarketFactWindow } from "@/features/market-intelligence/types";

/**
 * Evidence Engine V2.1 — the canonical, deterministic contract every piece
 * of evidence behind a trading setup is expressed in. This is NOT a
 * replacement for the existing evidence pipeline (`intelligence-fusion`'s
 * `FusedEvidence`, `cause-attribution`'s `CauseDriver`, `research-engine`'s
 * `EvidenceItem`/`SourceQualityAssessment`) — those remain the sources of
 * truth for what evidence exists and how it was derived. This module is a
 * READ-SIDE UNIFYING PROJECTION over them (the same pattern `evidence-view`
 * already established for Cause Attribution alone), adding the four facets
 * that don't exist anywhere in this codebase yet: a supportive/contradictory
 * DIRECTION relative to a situation's own thesis, a per-item STRENGTH
 * (distinct from source RELIABILITY), a source-quality RELIABILITY band, and
 * family-specific FRESHNESS decay. See `adapters/` for exactly which
 * upstream object each family is built from — zero new provider/LLM calls,
 * zero re-derivation of market truth.
 *
 * Naming note: this codebase already has two OTHER things called "evidence
 * family" for different concepts — `FusionEvidenceFamily` (8-value coarse
 * provenance-domain split: market/volume/company/event/macro/sector/
 * relationship/signal) and Research Engine's `EvidenceFamily` (a dedup-
 * grouping construct, unrelated). `EvidenceFamily` below is a THIRD,
 * deliberately finer taxonomy (11 values) matching this task's own request —
 * `PRICE_MOMENTUM`/`VOLATILITY`/`RELATIVE_STRENGTH` are all `"market"` under
 * `FusionEvidenceFamily` but must count as 3 independent families here (see
 * `adapters/cause-driver-evidence.ts`'s mapping table).
 */

export type EvidenceFamily =
  | "PRICE_MOMENTUM"
  | "VOLUME_LIQUIDITY"
  | "VOLATILITY"
  | "RELATIVE_STRENGTH"
  | "SECTOR_PEER"
  | "FUNDAMENTAL"
  | "NEWS_CATALYST"
  | "MACRO"
  | "MARKET_REGIME"
  | "HISTORICAL_BEHAVIOR"
  | "PORTFOLIO_PERSONAL";

export const EVIDENCE_FAMILIES: EvidenceFamily[] = [
  "PRICE_MOMENTUM",
  "VOLUME_LIQUIDITY",
  "VOLATILITY",
  "RELATIVE_STRENGTH",
  "SECTOR_PEER",
  "FUNDAMENTAL",
  "NEWS_CATALYST",
  "MACRO",
  "MARKET_REGIME",
  "HISTORICAL_BEHAVIOR",
  "PORTFOLIO_PERSONAL",
];

/**
 * Explicit, never inferred from display color (Phase 3). `SUPPORTIVE`/
 * `CONTRADICTORY` are always relative to the SITUATION's own established
 * direction/thesis (e.g. Cause Attribution's `supportingDrivers` vs.
 * `contradictingEvidence`) — never the item's raw market direction in
 * isolation. `NEUTRAL` is for evidence that is real and relevant but
 * doesn't itself argue for or against (e.g. a fundamental fact, a macro
 * context reading). `UNKNOWN` is for evidence whose own directional read
 * could not be established (never guessed).
 */
export type EvidenceDirection = "SUPPORTIVE" | "CONTRADICTORY" | "NEUTRAL" | "UNKNOWN";

/**
 * How strongly this evidence supports its OWN claim — never a proxy for
 * source reliability (Phase 4/32; kept as a fully separate field). 0-100,
 * banded for display.
 */
export type EvidenceStrengthBand = "VERY_WEAK" | "WEAK" | "MODERATE" | "STRONG" | "VERY_STRONG";
export type EvidenceStrength = { score: number; band: EvidenceStrengthBand };

/**
 * Source/provenance quality — NEVER assigned HIGH merely because data came
 * from an API (Phase 5). `UNKNOWN` when provenance itself is incomplete/
 * `UNAVAILABLE`, distinct from `LOW` (a real but weak/uncorroborated
 * source).
 */
export type EvidenceReliabilityBand = "HIGH" | "MEDIUM" | "LOW" | "UNKNOWN";

/**
 * Derived at READ time from `observedAt` + the family's own decay policy
 * (Phase 6/33) — never persisted as a fixed label that could go stale
 * itself. `EXPIRED` is reserved for evidence whose family/kind defines a
 * hard `expiresAt` that has passed (Phase 34); most families only ever
 * reach `STALE`. `UNKNOWN` when `observedAt` can't be parsed.
 */
export type EvidenceFreshnessState = "FRESH" | "AGING" | "STALE" | "EXPIRED" | "UNKNOWN";

/**
 * Normalized source types (Phase 9) — the minimum set this codebase's real
 * data paths actually need, not an over-modeled taxonomy.
 */
export type EvidenceSourceType =
  | "MARKET_DATA"
  | "COMPANY_PRIMARY"
  | "NEWS_SECONDARY"
  | "MACRO_PRIMARY"
  | "DERIVED_ANALYTIC"
  | "PORTFOLIO_CONTEXT"
  | "USER_PROFILE";

export type EvidenceSource = {
  type: EvidenceSourceType;
  /** Human-readable publisher/provider family, e.g. `"FRED (Federal Reserve Bank of St. Louis)"`, `"FMP quote/history"`, `"Wavjor Personal Investment Profile"`. */
  name: string;
  /** The upstream fact/event/driver id this evidence traces back to, when one exists — full provenance, never a copied payload. */
  refId: string | null;
  /** Only ever set for `NEWS_CATALYST` evidence with a real article URL. */
  url: string | null;
};

export type EvidenceScope = "ASSET" | "SECTOR" | "MARKET" | "MACRO" | "PERSONAL";

export type EvidenceItem = {
  /** Deterministic identity for dedup (Phase 22) — `<family>:<kind>:<assetSymbol|scope>:<timeframe|na>:<refId|observedAt>`. */
  id: string;
  family: EvidenceFamily;
  /** Fine-grained subtype within the family, e.g. `"momentum:20D"`, `"sector_move_classification"`, `"earnings"` — always a stable machine-readable key, never prose. */
  kind: string;
  scope: EvidenceScope;
  assetSymbol: string | null;
  direction: EvidenceDirection;
  strength: EvidenceStrength;
  reliability: EvidenceReliabilityBand;
  /** Derived at read time by `freshness.ts` — never trust a stored value here without re-deriving. */
  freshness: EvidenceFreshnessState;
  observedAt: string;
  source: EvidenceSource;
  provenance: SourceProvenanceStatus;
  isSimulated: boolean;
  /** Plain-language label, e.g. `"20-day momentum"` — never a raw enum (Phase 45). */
  title: string;
  /** Plain-language sentence, e.g. `"Price is up 4.2% over the last 20 trading days."` */
  summary: string;
  /** The real underlying number/string this evidence was built from, when one exists — never fabricated. */
  rawMetric: number | string | null;
  /** -1..1 normalized reading where a sign/magnitude is meaningful — `null` when not applicable (e.g. a classification-only fact). */
  normalizedValue: number | null;
  timeframe: MarketFactWindow | null;
  /** Set only for families/kinds with a real hard expiry (Phase 34) — `null` when freshness is purely decay-based. */
  expiresAt: string | null;
  metadata: Record<string, string | number | boolean | null>;
};

export type EvidenceCoverage = {
  /** Independent families with at least one item — never raw item count (Phase 21/25). */
  availableFamilies: EvidenceFamily[];
  supportiveFamilies: EvidenceFamily[];
  contradictoryFamilies: EvidenceFamily[];
  neutralFamilies: EvidenceFamily[];
  unavailableFamilies: EvidenceFamily[];
  independentFamilyCount: number;
  /** Structural facts only (Phase 24) — NEVER a final agreement/confidence score. That's V2.2's job. */
  supportiveItemCount: number;
  contradictoryItemCount: number;
};

export type EvidenceBundle = {
  assetSymbol: string | null;
  asOf: string;
  items: EvidenceItem[];
  coverage: EvidenceCoverage;
  provenanceSummary: { liveCount: number; simulatedCount: number; totalCount: number };
  version: number;
};
