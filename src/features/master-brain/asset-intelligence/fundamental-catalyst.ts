import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type { CompanyFundamentals } from "@/lib/market-data";
import type { FinancialEvent } from "@/features/event-intelligence/types";
import type {
  AssetCatalyst,
  CatalystState,
  FundamentalThesis,
} from "@/features/master-brain/asset-intelligence/types";
import type { TrendDirection } from "@/features/master-brain/market-intelligence/types";

/**
 * Master Brain Phase 5 §5.11/§5.12 — Fundamental Thesis State and Catalyst
 * Engine.
 *
 * §5.11 REUSEs `CompanyFundamentals` (`lib/market-data.ts`) verbatim as the
 * caller-supplied input — this module never fetches, only interprets. The
 * one honesty constraint this app's data forces: `CompanyFundamentals` is a
 * single current snapshot (no historical fundamentals series exists
 * anywhere), so `direction` can only be established by comparing THIS
 * snapshot's observations against the previous `AssetState`'s own recorded
 * observations (§5.16 Asset State Memory) — never a fabricated trend from
 * one data point. With no previous state, `direction` is honestly
 * `INSUFFICIENT_DATA`, exactly mirroring `VolumeIntelligence`'s and
 * `MarketState.liquidityParticipation`'s own missing-history discipline.
 *
 * §5.12 REUSEs `FinancialEvent` (`event-intelligence/types.ts`) verbatim,
 * filtered to events whose `affectedAssets` include this symbol —
 * deliberately drops `FinancialEvent.relevance` (the personalization block)
 * entirely, since AssetState is global-only (§5.2). `AssetCatalyst`'s
 * direction/materiality/novelty vocabularies were designed 1:1 against
 * `FinancialEvent`'s own (`FinancialEventDirection`/`-Materiality`/
 * `-Novelty`) specifically so this mapping never needs a lossy translation.
 */

// PROVISIONAL_CALIBRATION_DEFAULT
const STRONG_PROFIT_MARGIN_PERCENT = 15;
const WEAK_PROFIT_MARGIN_PERCENT = 5;
const STRONG_REVENUE_GROWTH_PERCENT = 10;
const WEAK_REVENUE_GROWTH_PERCENT = 0;
const STRONG_ROE_PERCENT = 15;
const WEAK_ROE_PERCENT = 5;
const HIGH_DEBT_TO_EQUITY = 2;
const FUNDAMENTAL_DIRECTION_CHANGE_THRESHOLD_PERCENT = 2;

type FundamentalObservations = FundamentalThesis["observations"];

function extractObservations(fundamentals: CompanyFundamentals | null): FundamentalObservations {
  return {
    profitMargin: fundamentals?.profitMargin ?? null,
    revenueGrowth: fundamentals?.revenueGrowth ?? null,
    roe: fundamentals?.roe ?? null,
    debtToEquity: fundamentals?.debtToEquity ?? null,
  };
}

function classifyHealth(observations: FundamentalObservations): FundamentalThesis["health"] {
  const { profitMargin, revenueGrowth, roe } = observations;
  if (profitMargin === null && revenueGrowth === null && roe === null) return "INSUFFICIENT_DATA";

  let strongVotes = 0;
  let weakVotes = 0;
  let totalVotes = 0;
  if (profitMargin !== null) {
    totalVotes += 1;
    if (profitMargin >= STRONG_PROFIT_MARGIN_PERCENT) strongVotes += 1;
    else if (profitMargin < WEAK_PROFIT_MARGIN_PERCENT) weakVotes += 1;
  }
  if (revenueGrowth !== null) {
    totalVotes += 1;
    if (revenueGrowth >= STRONG_REVENUE_GROWTH_PERCENT) strongVotes += 1;
    else if (revenueGrowth < WEAK_REVENUE_GROWTH_PERCENT) weakVotes += 1;
  }
  if (roe !== null) {
    totalVotes += 1;
    if (roe >= STRONG_ROE_PERCENT) strongVotes += 1;
    else if (roe < WEAK_ROE_PERCENT) weakVotes += 1;
  }
  if (totalVotes === 0) return "INSUFFICIENT_DATA";
  if (strongVotes > weakVotes && strongVotes >= totalVotes / 2) return "STRONG";
  if (weakVotes > strongVotes && weakVotes >= totalVotes / 2) return "WEAK";
  return "MODERATE";
}

function classifyDirection(
  current: FundamentalObservations,
  previous: FundamentalObservations | null,
): FundamentalThesis["direction"] {
  if (!previous) return "INSUFFICIENT_DATA";
  const pairs: [number | null, number | null][] = [
    [current.profitMargin, previous.profitMargin],
    [current.revenueGrowth, previous.revenueGrowth],
    [current.roe, previous.roe],
  ];
  const deltas = pairs
    .filter((pair): pair is [number, number] => pair[0] !== null && pair[1] !== null)
    .map(([now, prior]) => now - prior);
  if (deltas.length === 0) return "INSUFFICIENT_DATA";

  const netDelta = deltas.reduce((sum, d) => sum + d, 0) / deltas.length;
  if (netDelta >= FUNDAMENTAL_DIRECTION_CHANGE_THRESHOLD_PERCENT) return "IMPROVING";
  if (netDelta <= -FUNDAMENTAL_DIRECTION_CHANGE_THRESHOLD_PERCENT) return "DETERIORATING";
  return "STABLE";
}

function classifyRelationToSetup(
  health: FundamentalThesis["health"],
  direction: FundamentalThesis["direction"],
  priceTrendDirection: TrendDirection,
): FundamentalThesis["relationToSetup"] {
  if (health === "INSUFFICIENT_DATA" || priceTrendDirection === "UNKNOWN")
    return "INSUFFICIENT_DATA";
  const fundamentalsPositive = health === "STRONG" || direction === "IMPROVING";
  const fundamentalsNegative = health === "WEAK" || direction === "DETERIORATING";
  if (priceTrendDirection === "UP" && fundamentalsNegative) return "CONTRADICTORY";
  if (priceTrendDirection === "DOWN" && fundamentalsPositive) return "CONTRADICTORY";
  if (priceTrendDirection === "UP" && fundamentalsPositive) return "SUPPORTIVE";
  if (priceTrendDirection === "DOWN" && fundamentalsNegative) return "SUPPORTIVE";
  return "NEUTRAL";
}

export function computeFundamentalThesis(
  fundamentals: CompanyFundamentals | null,
  previousObservations: FundamentalObservations | null,
  priceTrendDirection: TrendDirection,
): FundamentalThesis {
  const observations = extractObservations(fundamentals);
  const health = classifyHealth(observations);
  const direction = classifyDirection(observations, previousObservations);
  const relationToSetup = classifyRelationToSetup(health, direction, priceTrendDirection);

  const reasons = [`health:${health.toLowerCase()}`, `direction:${direction.toLowerCase()}`];
  if (fundamentals?.debtToEquity !== null && fundamentals?.debtToEquity !== undefined) {
    if (fundamentals.debtToEquity >= HIGH_DEBT_TO_EQUITY) reasons.push("high-debt-to-equity");
  }
  if (!fundamentals) reasons.push("no-fundamentals-available");

  return { direction, health, relationToSetup, observations, reasons };
}

function mapCatalyst(event: FinancialEvent): AssetCatalyst {
  return {
    id: event.id,
    eventType: event.eventType,
    direction: event.direction,
    materiality: event.materiality,
    novelty: event.novelty,
    isEvidentiary: isEvidentiaryProvenance(event.provenance),
    provenance: event.provenance,
    publishedAt: event.publishedAt,
    sourceCount: event.sourceCount,
  };
}

export function computeCatalystState(
  symbol: string,
  financialEvents: FinancialEvent[],
): CatalystState {
  const relevant = financialEvents.filter((event) => event.affectedAssets.includes(symbol));
  const catalysts = relevant.map(mapCatalyst).sort((a, b) => {
    const aTime = a.publishedAt ? Date.parse(a.publishedAt) : 0;
    const bTime = b.publishedAt ? Date.parse(b.publishedAt) : 0;
    return bTime - aTime;
  });

  const reasons =
    catalysts.length === 0
      ? ["no-catalysts-observed"]
      : [
          `catalyst-count:${catalysts.length}`,
          `evidentiary-count:${catalysts.filter((c) => c.isEvidentiary).length}`,
        ];

  return { catalysts, reasons };
}
