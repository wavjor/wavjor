import {
  CADENCE_CONFIG,
  resolveSessionState,
  type OrchestrationAssetClass,
} from "@/features/background-orchestration/cadence";
import { CHEAP_WATCH_MAX_QUOTE_AGE_HOURS } from "@/features/background-orchestration/cheap-watch";
import { EVIDENCE_STALE_AFTER_HOURS } from "@/features/radar-engine/freshness";

/**
 * Deliberately duplicated, not imported, from `lib/market-data.ts`'s
 * `resolveCategory`/`KNOWN_CRYPTO_NAMES` — that module is `server-only`
 * (real FMP I/O), but this presentation-layer type (`RadarIntelligencePresentation.
 * actionFreshness`) is imported into client components for other fields
 * (e.g. `opportunity-filters.tsx`), so nothing in this file's import chain
 * may pull in a server-only module. Same discipline `radar-engine/
 * freshness.ts`'s own doc comment already establishes for this codebase:
 * tuning constants get duplicated across a module boundary rather than
 * shared, so this list drifting from the real classifier never silently
 * retunes it. Majors-only is sufficient here — this only widens or
 * narrows the FRESH window, it never changes AGING/STALE/VERY_STALE.
 */
const KNOWN_CRYPTO_SYMBOLS = new Set([
  "BTC", "ETH", "SOL", "XRP", "BNB", "ADA", "DOGE", "MATIC", "DOT", "AVAX", "LTC", "LINK", "TRX", "SHIB", "UNI",
]);

/**
 * Deliberately duplicated, not imported, from `lib/market-data.ts`'s
 * `isUsMarketSessionOpen` — same server-only boundary reasoning as
 * `KNOWN_CRYPTO_SYMBOLS` above. No holiday calendar (same honest gap the
 * original carries) — an honest approximation, never a fabricated one.
 */
function isUsMarketSessionOpenLocal(now: Date): boolean {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    weekday: "short",
    hour: "numeric",
    minute: "numeric",
    hour12: false,
  }).formatToParts(now);
  const weekday = parts.find((part) => part.type === "weekday")?.value;
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0);
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
  if (weekday === "Sat" || weekday === "Sun") return false;
  const minutesSinceMidnight = (hour % 24) * 60 + minute;
  return minutesSinceMidnight >= 9 * 60 + 30 && minutesSinceMidnight < 16 * 60;
}

/**
 * Opportunities staleness audit Part D — how old is the CURRENT Human
 * Action decision, and is that honestly still "current" or "stale but
 * still the latest known state"? A DIFFERENT question than
 * `RadarSituationRecord.freshness` (the underlying CAUSE evidence's own
 * age) — a decision can be evaluated fresh from stale evidence, or vice
 * versa; this module never reads/duplicates that computation.
 *
 * Every threshold here is derived from ALREADY-EXISTING, already-tuned
 * constants — never an invented number:
 *   - the FRESH boundary is a real per-asset-class, per-session cadence
 *     (`background-orchestration/cadence.ts`'s own `CADENCE_CONFIG`,
 *     doubled to tolerate one missed/delayed tick without immediately
 *     reading "aging"), capped at `CHEAP_WATCH_MAX_QUOTE_AGE_HOURS` so a
 *     slow closed-market cadence can never claim FRESH past the point
 *     this codebase already considers data "too old to honestly gate
 *     anything" (`cheap-watch.ts`);
 *   - the AGING/STALE boundary IS `CHEAP_WATCH_MAX_QUOTE_AGE_HOURS`
 *     verbatim — the same bar `OpportunitiesScanStatus.isStale` already
 *     uses, so a card-level STALE tier and the page-level "Stale" badge
 *     never disagree about what counts as stale;
 *   - the STALE/VERY_STALE boundary IS `EVIDENCE_STALE_AFTER_HOURS`
 *     verbatim — the same bar Radar's own situation-level freshness
 *     (`radar-engine/freshness.ts`) already uses for "evidence this old
 *     can no longer be vouched for at all."
 *
 * Crypto trades 24/7 (`resolveSessionState` never closes it), so its
 * cadence — and therefore its FRESH boundary — is the same around the
 * clock; US equities get a wide, honestly-slow FRESH boundary overnight/
 * weekends and a tight one during the regular session. Never one global
 * threshold for every asset class.
 */

export type HumanActionFreshnessState = "FRESH" | "AGING" | "STALE" | "VERY_STALE";

export const FRESHNESS_STATE_LABEL: Record<HumanActionFreshnessState, string> = {
  FRESH: "Fresh",
  AGING: "Aging",
  STALE: "Stale",
  VERY_STALE: "Very stale",
};

export type HumanActionFreshness = {
  state: HumanActionFreshnessState;
  /** `null` only when `observedAt`/`now` fail to parse (fails closed to `VERY_STALE`, never treated as fresh). */
  ageHours: number | null;
  label: string;
};

function assetClassForSymbol(symbol: string | null): OrchestrationAssetClass {
  if (!symbol) return "US_EQUITY";
  return KNOWN_CRYPTO_SYMBOLS.has(symbol.toUpperCase()) ? "CRYPTO" : "US_EQUITY";
}

export function classifyHumanActionFreshness(params: {
  /** When this action was last actually evaluated (a `DecisionSnapshot.observedAt`, or a Radar record's `lastObservedAt` for the rarer fallback-computed path) — never wall-clock "now". */
  observedAt: string;
  now: string;
  symbol: string | null;
}): HumanActionFreshness {
  const observedMs = Date.parse(params.observedAt);
  const nowMs = Date.parse(params.now);
  if (Number.isNaN(observedMs) || Number.isNaN(nowMs)) {
    return { state: "VERY_STALE", ageHours: null, label: FRESHNESS_STATE_LABEL.VERY_STALE };
  }
  const ageHours = Math.max(0, (nowMs - observedMs) / (1000 * 60 * 60));

  const assetClass = assetClassForSymbol(params.symbol);
  const session = resolveSessionState(assetClass, isUsMarketSessionOpenLocal(new Date(params.now)));
  const cadenceHours = CADENCE_CONFIG[assetClass][session === "OPEN" ? "openMinutes" : "closedMinutes"] / 60;
  const freshBoundHours = Math.min(cadenceHours * 2, CHEAP_WATCH_MAX_QUOTE_AGE_HOURS);

  let state: HumanActionFreshnessState;
  if (ageHours <= freshBoundHours) state = "FRESH";
  else if (ageHours <= CHEAP_WATCH_MAX_QUOTE_AGE_HOURS) state = "AGING";
  else if (ageHours <= EVIDENCE_STALE_AFTER_HOURS) state = "STALE";
  else state = "VERY_STALE";

  return { state, ageHours, label: FRESHNESS_STATE_LABEL[state] };
}
