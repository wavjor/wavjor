/**
 * Cadence policy — deterministic, asset-class- and market-state-aware
 * monitoring intervals. All values are centralized, exported constants
 * (configurable defaults, NOT final production tuning — that is an
 * explicitly deferred infrastructure decision). The domain takes market
 * session state as an INPUT (the adapter derives it from the existing
 * `isUsMarketSessionOpen(now)` utility with an explicit clock) — no hidden
 * wall-clock reads here.
 */

export type OrchestrationAssetClass = "US_EQUITY" | "CRYPTO" | "MACRO" | "EVENT_DRIVEN";

export type MarketSessionState = "OPEN" | "CLOSED";

/** Minutes between ordinary evaluations, per asset class and session state. Crypto is 24/7 by construction (identical open/closed values). */
export const CADENCE_CONFIG: Record<
  OrchestrationAssetClass,
  { openMinutes: number; closedMinutes: number }
> = {
  US_EQUITY: { openMinutes: 15, closedMinutes: 240 },
  CRYPTO: { openMinutes: 30, closedMinutes: 30 },
  MACRO: { openMinutes: 720, closedMinutes: 720 },
  EVENT_DRIVEN: { openMinutes: 60, closedMinutes: 240 },
};

/** Jobs at/above this priority get an accelerated cadence (halved, floored) — priority changes WHEN, never truth. */
export const HIGH_PRIORITY_ACCELERATION_MIN = 80;
export const MIN_CADENCE_MINUTES = 5;

/** Crypto never closes; every other class follows the supplied session state. */
export function resolveSessionState(
  assetClass: OrchestrationAssetClass,
  marketOpen: boolean,
): MarketSessionState {
  if (assetClass === "CRYPTO") return "OPEN";
  return marketOpen ? "OPEN" : "CLOSED";
}

export function monitoringCadenceMinutes(
  assetClass: OrchestrationAssetClass,
  session: MarketSessionState,
): number {
  const config = CADENCE_CONFIG[assetClass];
  return session === "OPEN" ? config.openMinutes : config.closedMinutes;
}

/**
 * The next ordinary due time. `knownEventAt` supports release-aware
 * scheduling contractually (macro prints, verified event dates): a known
 * upcoming event inside the ordinary interval pulls the due time to the
 * event — deterministic, never invented.
 */
export function nextDueAt(params: {
  lastEvaluatedAt: string;
  assetClass: OrchestrationAssetClass;
  marketOpen: boolean;
  priority: number;
  knownEventAt?: string | null;
}): string | null {
  const lastMs = Date.parse(params.lastEvaluatedAt);
  if (Number.isNaN(lastMs)) return null;

  const session = resolveSessionState(params.assetClass, params.marketOpen);
  let cadence = monitoringCadenceMinutes(params.assetClass, session);
  if (params.priority >= HIGH_PRIORITY_ACCELERATION_MIN) {
    cadence = Math.max(MIN_CADENCE_MINUTES, Math.floor(cadence / 2));
  }
  const ordinaryDueMs = lastMs + cadence * 60 * 1000;

  if (params.knownEventAt) {
    const eventMs = Date.parse(params.knownEventAt);
    if (!Number.isNaN(eventMs) && eventMs > lastMs && eventMs < ordinaryDueMs) {
      return new Date(eventMs).toISOString();
    }
  }
  return new Date(ordinaryDueMs).toISOString();
}
