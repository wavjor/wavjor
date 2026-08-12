import type { PortfolioAssetType } from "@/lib/mock-portfolio-data";
import type { ThesisHorizon } from "@/features/thesis-lifecycle/types";
import type { RadarMagnitude } from "@/features/radar-engine/types";

/**
 * Market Intelligence V2 Phase 5 — Personal Relevance. A read-only,
 * PERSONALIZATION-ONLY layer over the (frozen) Radar Engine, following the
 * exact additive pattern Phase 3L (`cause`) and Phase 4 (`thesis`) already
 * established: this module never computes market truth — identity,
 * direction, magnitude, evidence, provenance stay exactly as Radar/Cause/
 * Thesis already decided them. It only answers two personal questions:
 * "how relevant is this to THIS user" and "does this fit what THIS user
 * says they can tolerate/prefers" — both derived from separate personal
 * inputs (holdings, watchlist, stated risk profile, stated horizon), never
 * folded back into the situation's own truth fields.
 *
 * A high-quality opportunity that fails risk/horizon alignment is NEVER
 * hidden by this module — `riskAlignment`/`horizonAlignment` are additional
 * facets on an otherwise-unchanged, still-visible assessment.
 */

export type RiskProfile = "CONSERVATIVE" | "BALANCED" | "AGGRESSIVE";

/**
 * The user's STATED preference. Deliberately not equated with intraday data
 * capability — this app has no sub-daily price data (see
 * `thesis-lifecycle/types.ts`'s `ThesisHorizon` doc comment), so a
 * `SHORT_TERM` preference is compared against the closest honestly
 * supported situation horizon (`SWING`), never used to promise same-day
 * signals it can't back.
 */
export type InvestmentHorizonPreference = "SHORT_TERM" | "SWING" | "MEDIUM_TERM" | "LONG_TERM";

export type RelevanceClass =
  "DIRECTLY_AFFECTS_YOU" | "RELEVANT_TO_YOU" | "BROADER_OPPORTUNITY" | "MARKET_WIDE";

/**
 * `UNKNOWN` when there's no single assessable asset (a sector/market-wide
 * situation with no `primarySymbol`) or its risk tier genuinely can't be
 * determined (see `asset-risk.ts`) — never guessed into `ALIGNED`.
 */
export type RiskAlignment = "ALIGNED" | "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE" | "UNKNOWN";

/** `UNKNOWN` when the situation carries no thesis horizon to compare against (no thesis, or `ThesisHorizon: "UNKNOWN"`). */
export type HorizonAlignment = "ALIGNED" | "MISMATCHED" | "UNKNOWN";

export type PersonalRelevanceProfile = {
  riskProfile: RiskProfile;
  investmentHorizon: InvestmentHorizonPreference;
};

/** Mirrors the `user_settings` column defaults (see `profile-service.ts`) — the least-committal, non-extreme default for a user with no stated preference row. Kept here (a pure constant) rather than in `profile-service.ts` so pure/engine callers (e.g. `radar-engine/service.ts`) never need to pull in that module's `server-only`/session import chain just to default this value. */
export const DEFAULT_PERSONAL_RELEVANCE_PROFILE: PersonalRelevanceProfile = {
  riskProfile: "BALANCED",
  investmentHorizon: "MEDIUM_TERM",
};

/**
 * A minimal, symbol-scoped view of one holding — deliberately not the full
 * `PortfolioHolding` (this module never needs cost basis/shares/currency).
 * `assetType` is optional/nullable because Radar's own `holdings` input
 * (`RunRadarEngineParams`) has historically carried only
 * `{ symbol, weightPercent }`; when absent, `asset-risk.ts` falls back to a
 * deterministic symbol heuristic rather than failing the assessment.
 */
export type PersonalRelevanceHolding = {
  symbol: string;
  weightPercent: number;
  assetType?: PortfolioAssetType | null;
};

export type PersonalRelevanceAssessment = {
  relevanceClass: RelevanceClass;
  isHeld: boolean;
  isWatchlisted: boolean;
  /** Real share of portfolio balance, 0-100; 0 when `isHeld` is false. */
  portfolioWeightPercent: number;
  riskAlignment: RiskAlignment;
  horizonAlignment: HorizonAlignment;
  /** Full audit trail — same discipline as every other `reasonCodes` array in this app. */
  reasonCodes: string[];
};

export type PersonalRelevanceInput = {
  primarySymbol: string | null;
  affectedAssets: string[];
  /**
   * Whether the situation is a real, evidence-backed candidate for
   * discovery surfacing (vs. generic market noise) — computed by the
   * caller from already-decided Radar fields (`isSimulated`, `magnitude`,
   * `evidenceQuality`), never re-derived here.
   */
  isQualifyingOpportunity: boolean;
  magnitudeBand: RadarMagnitude["band"];
  situationHorizon: ThesisHorizon | null;
  holdings: PersonalRelevanceHolding[];
  watchlistSymbols: string[];
  profile: PersonalRelevanceProfile;
};
