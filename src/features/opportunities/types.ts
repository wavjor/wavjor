import type { RelevanceClass } from "@/features/personal-relevance/types";
import type { DiscoveryFeedSort, RankedSituation } from "@/features/discovery-feed/types";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import type { RadarSituationRecord } from "@/features/radar-engine/types";

/**
 * Opportunities Page V1 — the full-browsing counterpart to Dashboard Radar's
 * "top few" summary. Purely a query/presentation composition over the
 * ALREADY-BUILT `discovery-feed`/`radar-engine`/Radar Intelligence
 * Presentation layers (see `service.ts`'s own doc comment) — no new
 * scanner, no new ranking formula, no new engine.
 */

/**
 * Phase 5's four top-level scopes, mapped straight onto real
 * `RelevanceClass` values Personal Relevance already computed — never an
 * invented classification. `FOR_YOU` is the only multi-value scope
 * (`DIRECTLY_AFFECTS_YOU` OR `RELEVANT_TO_YOU`).
 */
export type OpportunityScope = "ALL" | "FOR_YOU" | "BROADER" | "MARKET_WIDE";

export const SCOPE_RELEVANCE_CLASSES: Record<
  Exclude<OpportunityScope, "ALL">,
  RelevanceClass | RelevanceClass[]
> = {
  FOR_YOU: ["DIRECTLY_AFFECTS_YOU", "RELEVANT_TO_YOU"],
  BROADER: "BROADER_OPPORTUNITY",
  MARKET_WIDE: "MARKET_WIDE",
};

export type OpportunitySort = DiscoveryFeedSort;

/**
 * Opportunities Quality/UX V1 — a PRESENTATION-ONLY split, never a second
 * qualification gate. Every item that qualifies for the feed at all keeps
 * appearing regardless of tier; `tier` only decides which of the two visual
 * sections ("Best Opportunities Right Now" vs "Early Signals Wavjor Is
 * Watching") it renders under and how much card detail it gets. Derived
 * purely from `decisionGuidance.setupQuality.band` (see
 * `service.ts`'s `classifyPresentationTier`) — the exact same band
 * `selectFeatured()` already uses for its own, stricter gate — never a new
 * scoring dimension.
 */
export type PresentationTier = "PRIMARY" | "EARLY_SIGNAL";

/**
 * Wavjor Radar Expansion (Radar Fusion, section 14) — a compact, non-lossy
 * reference to another real, persisted `RadarSituationRecord` that
 * `fusion.ts` folded into this card's canonical opportunity rather than
 * rendering as its own separate card. Never a summary/paraphrase of
 * multiple sources — one signal in, one reference out.
 */
export type FusedOpportunitySignal = {
  radarSituationId: string;
  situationType: RadarSituationRecord["situationType"];
  whatHappened: string;
  direction: RadarSituationRecord["direction"];
  observedAt: string;
};

export type OpportunityItem = RankedSituation & {
  presentation: RadarIntelligencePresentation;
  tier: PresentationTier;
  /**
   * Radar Fusion — 1 until `fusion.ts`'s `applyRadarFusion()` folds one or
   * more other same-symbol situations into this card; then
   * `1 + supportingSignals.length + cautionSignals.length`. The single
   * source of truth for "how many real signals does this canonical
   * opportunity represent" (section 21's `SIGNAL_COUNT`/`FUSED_SIGNAL_COUNT`).
   */
  fusedSignalCount: number;
  /** Other same-symbol situations whose direction AGREES with this card's own — folded in, never dropped. */
  supportingSignals: FusedOpportunitySignal[];
  /** Other same-symbol situations whose direction CONFLICTS with this card's own — surfaced as caution, never silently discarded or averaged away. */
  cautionSignals: FusedOpportunitySignal[];
};

/**
 * Trust & Activity, scoped to Radar alone (not the two-engine Dashboard
 * concept in `background-intelligence/types.ts`) — "how much of the market
 * has Wavjor actually looked at, and when." `scannedCount` counts every
 * distinct symbol Radar holds a record for (active or not); `activeCount`
 * counts only what the default feed itself would return (see
 * `isActiveQualifyingSituation`) — the same honest "checked vs. found"
 * distinction the Dashboard's `BackgroundMonitoringStatus` already
 * establishes, applied to this page's own scope.
 */
export type OpportunitiesScanStatus = {
  scannedCount: number;
  activeCount: number;
  /**
   * Opportunities Quality/UX V1 diagnostic finding: this is the freshest
   * `lastObservedAt` across THIS USER's own persisted Radar situations —
   * NOT a real Global Market Scanner orchestration-run timestamp (that data
   * lives behind the service-role-only `background-orchestration` tables,
   * which this user-facing read path deliberately never touches — see
   * `service.ts`'s own doc comment). Never render this as "Last market
   * scan" — that claims a global orchestration fact this field cannot
   * prove. Render it as what it actually is: the freshest update among the
   * opportunities being shown. `null` when there is none. Never wall-clock
   * "now".
   */
  lastScannedAt: string | null;
  /**
   * P0 follow-up (2026-08-15), corrected by the Weekend/Market-Closed
   * Opportunities Audit, corrected again by the Production UI Acceptance
   * fix (real production data caught a real bug in the first correction —
   * see `service.ts`'s `buildScanStatus` doc comment for the full story) —
   * `true` once `lastScannedAt` is older than `CHEAP_WATCH_MAX_QUOTE_AGE_HOURS`
   * (`background-orchestration/cheap-watch.ts`'s own "a quote this old
   * cannot honestly gate anything" threshold, reused rather than inventing
   * a second one) AND that age is not fully explained by an ordinarily-
   * closed US equity market, AND it hasn't grown past
   * `EVIDENCE_STALE_AFTER_HOURS` (72h) regardless. This field answers
   * "how old does the data look, adjusted for session" ONLY — it
   * deliberately does NOT try to also detect a genuine system outage (that
   * job belongs exclusively to the real periodic-heartbeat check surfaced
   * as `SYSTEM_DELAYED` in `status-presentation.ts`, checked with higher
   * priority wherever this field is rendered). A quiet overnight/weekend
   * window where Cheap Watch correctly finds NO_CHANGE tick after tick —
   * for equities AND crypto alike, as long as the real heartbeat proves the
   * pipeline itself is healthy — is NEVER surfaced as "Stale" here; this
   * field is reserved for genuine data staleness the closure alone cannot
   * explain (data stale during market-open hours, or stale beyond the 72h
   * cap regardless of session). `false` when `lastScannedAt` is `null` (no
   * data at all is its own honest empty state, not "stale").
   */
  isStale: boolean;
};

export type OpportunitiesFeedResult =
  | { status: "NOT_ELIGIBLE" }
  | { status: "UNAVAILABLE" }
  | {
      status: "OK";
      items: OpportunityItem[];
      nextCursor: string | null;
      totalMatching: number;
      /** The single highest-priority qualifying candidate, gated by its own quality/freshness bar — `null` when nothing currently clears it (see `service.ts`'s `selectFeatured`). Always drawn from the FULL active set, independent of the caller's own filter/sort choice. */
      featured: OpportunityItem | null;
      scanStatus: OpportunitiesScanStatus;
    };
