import type {
  CauseContradiction,
  CauseDriver,
  CauseDriverType,
  CauseSnapshot,
} from "@/features/cause-attribution/types";
import { deriveFreshness } from "@/features/evidence-engine/decay-policy";
import { deriveReliability } from "@/features/evidence-engine/reliability";
import { strengthFromScore } from "@/features/evidence-engine/strength";
import type {
  EvidenceDirection,
  EvidenceFamily,
  EvidenceItem,
  EvidenceScope,
  EvidenceSourceType,
} from "@/features/evidence-engine/types";

/**
 * Evidence Engine V2.1 — the PRIMARY adapter. `CauseSnapshot` is already
 * attached to every `RadarSituationRecord.cause` in production (Cause
 * Attribution, Phase 3) — this is the one place multi-family evidence
 * already reaches the real Radar/Setup-Quality/Decision-Guidance pipeline
 * today, so it's the most faithful, lowest-risk source to build the
 * canonical projection from. Cause Attribution remains authoritative for
 * classification (Phase 27) — this adapter never recomputes
 * `supportScore`/`direction`/`timing`, only re-expresses each driver under
 * the richer `EvidenceItem` contract.
 *
 * `driverType` → `EvidenceFamily` mapping (Phase 21's independence rule in
 * practice): `cause-attribution/driver-taxonomy.ts` already splits
 * `CauseDriverType` into catalyst-like vs. supporting-only; this table
 * further splits the supporting-only types into their own independent
 * families (MOMENTUM/RELATIVE_STRENGTH/VOLUME/VOLATILITY/SECTOR_MOVE/
 * MARKET_MOVE are 6 distinct `FusionEvidenceFamily`-adjacent concepts, not
 * one). `UNKNOWN` maps to nothing — no `EvidenceItem` is emitted for an
 * unclassified driver type; an honest omission, never a guessed family.
 */
const FAMILY_BY_DRIVER_TYPE: Partial<Record<CauseDriverType, EvidenceFamily>> = {
  EARNINGS: "NEWS_CATALYST",
  GUIDANCE: "NEWS_CATALYST",
  REGULATORY: "NEWS_CATALYST",
  LEGAL: "NEWS_CATALYST",
  M_AND_A: "NEWS_CATALYST",
  COMPANY_EVENT_OTHER: "NEWS_CATALYST",
  MACRO: "MACRO",
  SECTOR_MOVE: "SECTOR_PEER",
  MARKET_MOVE: "MARKET_REGIME",
  MOMENTUM: "PRICE_MOMENTUM",
  RELATIVE_STRENGTH: "RELATIVE_STRENGTH",
  VOLUME: "VOLUME_LIQUIDITY",
  VOLATILITY: "VOLATILITY",
};

const CATALYST_DRIVER_TYPES = new Set<CauseDriverType>([
  "EARNINGS",
  "GUIDANCE",
  "REGULATORY",
  "LEGAL",
  "M_AND_A",
  "COMPANY_EVENT_OTHER",
]);

function scopeForDriverType(driverType: CauseDriverType): EvidenceScope {
  if (driverType === "SECTOR_MOVE") return "SECTOR";
  if (driverType === "MARKET_MOVE") return "MARKET";
  if (driverType === "MACRO") return "MACRO";
  return "ASSET";
}

function sourceTypeForDriverType(driverType: CauseDriverType): EvidenceSourceType {
  if (CATALYST_DRIVER_TYPES.has(driverType)) return "NEWS_SECONDARY";
  if (driverType === "MACRO") return "MACRO_PRIMARY";
  return "DERIVED_ANALYTIC"; // momentum/volume/volatility/relative-strength/sector-move/market-move are all computed metrics, not raw ticks
}

const KIND_TITLE: Partial<Record<CauseDriverType, string>> = {
  EARNINGS: "Earnings report",
  GUIDANCE: "Company guidance",
  REGULATORY: "Regulatory news",
  LEGAL: "Legal news",
  M_AND_A: "M&A news",
  COMPANY_EVENT_OTHER: "Company news",
  MACRO: "Macro context",
  SECTOR_MOVE: "Sector move",
  MARKET_MOVE: "Market move",
  MOMENTUM: "Price momentum",
  RELATIVE_STRENGTH: "Relative strength",
  VOLUME: "Volume",
  VOLATILITY: "Volatility",
};

/** Plain language only — never a raw enum in the visible string (Phase 45). */
function buildSummary(driver: CauseDriver): string {
  if (CATALYST_DRIVER_TYPES.has(driver.driverType) && driver.headline) {
    return driver.headline;
  }
  if (driver.rawMetricValue !== null) {
    const value = driver.rawMetricValue;
    switch (driver.driverType) {
      case "MOMENTUM":
        return `Price momentum reading of ${value > 0 ? "+" : ""}${value.toFixed(1)}%.`;
      case "VOLUME":
        return `Volume reading of ${value > 0 ? "+" : ""}${value.toFixed(1)}% vs. baseline.`;
      case "VOLATILITY":
        return `Volatility reading of ${value.toFixed(1)}.`;
      case "RELATIVE_STRENGTH":
        return `Relative strength vs. ${driver.benchmarkSymbol ?? "benchmark"} of ${value > 0 ? "+" : ""}${value.toFixed(1)}%.`;
      case "SECTOR_MOVE":
        return `Sector-relative move of ${value > 0 ? "+" : ""}${value.toFixed(1)}%.`;
      case "MARKET_MOVE":
        return `Market-relative move of ${value > 0 ? "+" : ""}${value.toFixed(1)}%.`;
      default:
        return `Reading of ${value}.`;
    }
  }
  return KIND_TITLE[driver.driverType] ?? "Market evidence";
}

function itemFromDriver(
  driver: CauseDriver,
  assetSymbol: string | null,
  direction: EvidenceDirection,
  now: string,
): EvidenceItem | null {
  const family = FAMILY_BY_DRIVER_TYPE[driver.driverType];
  if (!family) return null; // UNKNOWN driver type — honest omission, never a guessed family

  const sourceType = sourceTypeForDriverType(driver.driverType);
  const reliability = deriveReliability(sourceType, driver.provenance);
  const kind = driver.driverType.toLowerCase();
  const freshness = deriveFreshness({ family, observedAt: driver.observedAt, now });

  return {
    id: `evidence:${family}:${kind}:${assetSymbol ?? "na"}:${driver.evidenceRefId}`,
    family,
    kind,
    scope: scopeForDriverType(driver.driverType),
    assetSymbol,
    direction,
    strength: strengthFromScore(driver.supportScore),
    reliability,
    freshness,
    observedAt: driver.observedAt,
    source: {
      type: sourceType,
      name: driver.sourceName ?? (family === "MACRO" ? "Wavjor macro context" : "FMP quote/history"),
      refId: driver.evidenceRefId,
      url: driver.sourceUrl,
    },
    provenance: driver.provenance,
    isSimulated: driver.isSimulated,
    title: KIND_TITLE[driver.driverType] ?? "Evidence",
    summary: buildSummary(driver),
    rawMetric: driver.rawMetricValue,
    normalizedValue: driver.rawMetricValue !== null ? Math.max(-1, Math.min(1, driver.rawMetricValue / 100)) : null,
    timeframe: null,
    expiresAt: null,
    metadata: driver.benchmarkSymbol ? { benchmarkSymbol: driver.benchmarkSymbol } : {},
  };
}

/**
 * A `CauseContradiction` carries no `supportScore` (unlike a full
 * `CauseDriver`) — there is no real magnitude to report, so this
 * deliberately uses a flat `MODERATE` strength rather than fabricating
 * precision the source data doesn't have. Presence itself is the signal;
 * the strength field exists for contract parity, not false precision.
 */
const CONTRADICTION_DEFAULT_STRENGTH_SCORE = 50;

function itemFromContradiction(
  contradiction: CauseContradiction,
  assetSymbol: string | null,
  observedAt: string,
  now: string,
): EvidenceItem | null {
  const family = FAMILY_BY_DRIVER_TYPE[contradiction.driverType];
  if (!family) return null;

  const sourceType = sourceTypeForDriverType(contradiction.driverType);
  // A contradiction's own provenance isn't separately tracked on
  // `CauseContradiction` — inherit LIVE (the situation itself must already
  // be live for cause attribution to run at all; see `builder.ts`'s
  // fail-closed simulated-situation handling).
  const reliability = deriveReliability(sourceType, "LIVE");
  const kind = contradiction.driverType.toLowerCase();
  const freshness = deriveFreshness({ family, observedAt, now });

  return {
    id: `evidence:${family}:${kind}:${assetSymbol ?? "na"}:${contradiction.evidenceRefId}:contradiction`,
    family,
    kind,
    scope: scopeForDriverType(contradiction.driverType),
    assetSymbol,
    direction: "CONTRADICTORY",
    strength: strengthFromScore(CONTRADICTION_DEFAULT_STRENGTH_SCORE),
    reliability,
    freshness,
    observedAt,
    source: {
      type: sourceType,
      name: family === "MACRO" ? "Wavjor macro context" : "FMP quote/history",
      refId: contradiction.evidenceRefId,
      url: null,
    },
    provenance: "LIVE",
    isSimulated: false,
    title: KIND_TITLE[contradiction.driverType] ?? "Contradicting evidence",
    summary: `${KIND_TITLE[contradiction.driverType] ?? "This evidence"} points the other way (${contradiction.reasonCode}).`,
    rawMetric: null,
    normalizedValue: null,
    timeframe: null,
    expiresAt: null,
    metadata: {},
  };
}

/**
 * Converts one situation's `CauseSnapshot` into `EvidenceItem[]`. `observedAt`
 * is the caller's own situation-level clock (`RadarSituationRecord`'s own
 * `lastObservedAt`, or Cause Attribution's own `observedAt` when available) —
 * used only for contradictions, which don't carry their own timestamp;
 * every real `CauseDriver` uses its own `observedAt` instead.
 */
export function fromCauseSnapshot(
  snapshot: CauseSnapshot,
  assetSymbol: string | null,
  observedAt: string,
  now: string,
): EvidenceItem[] {
  const items: EvidenceItem[] = [];

  const supporting = [
    ...(snapshot.primaryDriver ? [snapshot.primaryDriver] : []),
    ...snapshot.supportingDrivers,
  ];
  for (const driver of supporting) {
    const direction: EvidenceDirection = driver.direction === "UNKNOWN" ? "NEUTRAL" : "SUPPORTIVE";
    const item = itemFromDriver(driver, assetSymbol, direction, now);
    if (item) items.push(item);
  }

  for (const contradiction of snapshot.contradictingEvidence) {
    const item = itemFromContradiction(contradiction, assetSymbol, observedAt, now);
    if (item) items.push(item);
  }

  return items;
}
