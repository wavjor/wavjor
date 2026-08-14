import type { EvidenceFamily, EvidenceFreshnessState } from "@/features/evidence-engine/types";

/**
 * Evidence Engine V2.1 Phase 6/7 — family-specific freshness decay. One
 * global TTL would be dishonest: a 20-day momentum reading and a quarterly
 * fundamental fact do not age at the same rate. Bands are chosen from this
 * app's actual data cadence, not arbitrary precision:
 * - Price/volume/regime evidence is intraday-to-daily data (`getQuotes()`),
 *   so it ages within hours.
 * - Volatility/relative-strength/sector evidence is built from daily EOD
 *   closes (`getHistoricalPricesForSymbol()`), refreshed at most once/day —
 *   "fresh" for a full trading day is honest, not generous.
 * - Fundamentals are quarterly-cadence data (`getCachedCompanyFundamentals()`
 *   itself caches 6h, but the underlying figures change quarterly) — ages
 *   over months, matching Phase 6's own "quarterly fundamental evidence
 *   ages slowly" example.
 * - A news catalyst stays relevant for days to a couple of weeks (matches
 *   this task's own Phase 6 example), then meaningfully stales.
 * - Macro data (FRED) is monthly-or-slower cadence — a rate/CPI reading is
 *   "fresh" for roughly a data cycle.
 * - Personal/portfolio evidence changes only on a real user action
 *   (holding added, profile edited) — decays slowly, matching how rarely
 *   it's expected to change.
 * - `HISTORICAL_BEHAVIOR` has no policy at all: no backtest infrastructure
 *   exists yet (Phase 19/42's "architecturally supported, UNAVAILABLE" —
 *   see `adapters/historical-behavior-evidence.ts`), so there is nothing to
 *   decay.
 */

export type FamilyDecayPolicy = {
  freshForMinutes: number;
  agingUntilMinutes: number;
  staleUntilMinutes: number;
};

export const EVIDENCE_DECAY_POLICY: Record<EvidenceFamily, FamilyDecayPolicy | null> = {
  PRICE_MOMENTUM: { freshForMinutes: 60, agingUntilMinutes: 24 * 60, staleUntilMinutes: 3 * 24 * 60 },
  VOLUME_LIQUIDITY: { freshForMinutes: 60, agingUntilMinutes: 24 * 60, staleUntilMinutes: 3 * 24 * 60 },
  MARKET_REGIME: { freshForMinutes: 60, agingUntilMinutes: 24 * 60, staleUntilMinutes: 3 * 24 * 60 },
  VOLATILITY: { freshForMinutes: 24 * 60, agingUntilMinutes: 3 * 24 * 60, staleUntilMinutes: 7 * 24 * 60 },
  RELATIVE_STRENGTH: { freshForMinutes: 24 * 60, agingUntilMinutes: 3 * 24 * 60, staleUntilMinutes: 7 * 24 * 60 },
  SECTOR_PEER: { freshForMinutes: 24 * 60, agingUntilMinutes: 3 * 24 * 60, staleUntilMinutes: 7 * 24 * 60 },
  NEWS_CATALYST: { freshForMinutes: 24 * 60, agingUntilMinutes: 3 * 24 * 60, staleUntilMinutes: 14 * 24 * 60 },
  MACRO: { freshForMinutes: 7 * 24 * 60, agingUntilMinutes: 30 * 24 * 60, staleUntilMinutes: 90 * 24 * 60 },
  FUNDAMENTAL: { freshForMinutes: 30 * 24 * 60, agingUntilMinutes: 90 * 24 * 60, staleUntilMinutes: 180 * 24 * 60 },
  PORTFOLIO_PERSONAL: { freshForMinutes: 24 * 60, agingUntilMinutes: 7 * 24 * 60, staleUntilMinutes: 30 * 24 * 60 },
  HISTORICAL_BEHAVIOR: null,
};

/**
 * Pure, deterministic — derives freshness from `observedAt` + the family's
 * policy at READ time (Phase 33: never trust a persisted "fresh" label).
 * `expiresAt`, when set, is checked FIRST and independently of the decay
 * bands (Phase 34) — an item can be within its "fresh" age window and still
 * be hard-`EXPIRED` if its own kind defines a firm cutoff. Absent an
 * explicit `expiresAt`, `EXPIRED` is also the natural end-state of pure
 * decay once an item ages past `staleUntilMinutes` — "stale forever" would
 * violate Phase 34's "must not silently remain active forever" rule just
 * as much as a missed hard cutoff would.
 */
export function deriveFreshness(params: {
  family: EvidenceFamily;
  observedAt: string;
  now: string;
  expiresAt?: string | null;
}): EvidenceFreshnessState {
  const nowMs = Date.parse(params.now);
  if (Number.isNaN(nowMs)) return "UNKNOWN";

  if (params.expiresAt) {
    const expiresMs = Date.parse(params.expiresAt);
    if (!Number.isNaN(expiresMs) && nowMs >= expiresMs) return "EXPIRED";
  }

  const observedMs = Date.parse(params.observedAt);
  if (Number.isNaN(observedMs)) return "UNKNOWN";

  const policy = EVIDENCE_DECAY_POLICY[params.family];
  if (!policy) return "UNKNOWN";

  const ageMinutes = (nowMs - observedMs) / (60 * 1000);
  if (ageMinutes < 0) return "UNKNOWN"; // an observation "from the future" is never honestly fresh
  if (ageMinutes <= policy.freshForMinutes) return "FRESH";
  if (ageMinutes <= policy.agingUntilMinutes) return "AGING";
  if (ageMinutes <= policy.staleUntilMinutes) return "STALE";
  return "EXPIRED";
}
