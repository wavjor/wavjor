import type { HoldingsPreviewRow } from "@/features/portfolio-intelligence/v2-types";
import type {
  DecisionEventSeverity,
  DecisionSnapshot,
  DecisionTransition,
} from "@/features/decision-tracking/types";
import {
  buildDecisionTransitionPresentation,
  buildHumanActionPresentationFromSnapshot,
} from "@/features/decision-tracking/presentation";
import type {
  RadarCandidateItem,
  RadarDetailState,
  RadarOpportunityItem,
  RadarOwnedItem,
  RadarTrackingData,
} from "@/features/radar-tracking/types";
import {
  sortRadarCandidateItems,
  sortRadarOpportunityItems,
  sortRadarOwnedItems,
} from "@/features/radar-tracking/ordering";

/**
 * Radar Tracking Foundation V1 (Phase 3) — pure composers, zero I/O, zero
 * re-scoring. Every input here is already fully computed by an existing,
 * untouched pipeline:
 * - `holdingsRows` <- `buildHoldingsRows()` (features/portfolio-intelligence/v2-composer.ts,
 *   the SAME per-holding row builder Phase 2's Positions table renders from).
 * - `snapshots`/`recentTransitions` <- `loadDashboardDecisionDataForUser()`
 *   (features/decision-tracking/dashboard-query.ts) — the Human Action
 *   Engine's own persisted, canonical decisions and material transitions.
 * - `watchlistSymbols` <- the existing `watchlist_items` table
 *   (features/watchlist/), reused as Radar's candidate-tracking record —
 *   see `service.ts`'s doc comment for why no new table/column exists.
 *
 * Nothing here calls a provider, touches human-action-engine/signal-engine/
 * radar-engine's own decision logic, or invents a fact not already present
 * in one of the above.
 */

function normalizeSymbol(symbol: string): string {
  return symbol.toUpperCase();
}

/** Most recent transition per symbol, by `occurredAt` — `recentTransitions` may contain more than one per symbol across the lookback window. */
function latestTransitionBySymbol(
  transitions: DecisionTransition[],
): Map<string, DecisionTransition> {
  const bySymbol = new Map<string, DecisionTransition>();
  for (const transition of transitions) {
    const key = normalizeSymbol(transition.symbol);
    const existing = bySymbol.get(key);
    if (
      !existing ||
      new Date(transition.occurredAt).getTime() > new Date(existing.occurredAt).getTime()
    ) {
      bySymbol.set(key, transition);
    }
  }
  return bySymbol;
}

function snapshotsBySymbol(snapshots: DecisionSnapshot[]): Map<string, DecisionSnapshot> {
  return new Map(snapshots.map((snapshot) => [normalizeSymbol(snapshot.symbol), snapshot]));
}

/** "Portföyündekiler" — one row per currently-owned holding. */
export function buildRadarOwnedItems(params: {
  holdingsRows: HoldingsPreviewRow[];
  snapshots: DecisionSnapshot[];
  recentTransitions: DecisionTransition[];
}): RadarOwnedItem[] {
  const snapshotMap = snapshotsBySymbol(params.snapshots);
  const transitionMap = latestTransitionBySymbol(params.recentTransitions);

  const items = params.holdingsRows.map((row) => {
    const key = normalizeSymbol(row.symbol);
    const snapshot = snapshotMap.get(key) ?? null;
    const transition = transitionMap.get(key) ?? null;

    return {
      symbol: row.symbol,
      name: row.name,
      action: row.action,
      presentation: snapshot ? buildHumanActionPresentationFromSnapshot(snapshot) : null,
      position: {
        value: row.value,
        weightPercent: row.weightPercent,
        pnlValue: row.pnlValue,
        pnlPercent: row.pnlPercent,
      },
      isConcentrated: row.isConcentrated,
      lastTransition: transition ? buildDecisionTransitionPresentation(transition) : null,
      lastEvaluatedAt: snapshot?.observedAt ?? null,
    };
  });

  return sortRadarOwnedItems(items);
}

const WHY_IMPORTANT_LABEL: Record<DecisionEventSeverity, string> = {
  LOW: "A minor change Wavjor is tracking.",
  MEDIUM: "A meaningful change to Wavjor's plan for this asset.",
  HIGH: "A high-priority change to Wavjor's plan for this asset.",
  CRITICAL: "A critical change — Wavjor's plan for this asset shifted significantly.",
};

/** "Önemli Değişiklikler & Fırsatlar" — material transitions for symbols the user does NOT own. Never includes an owned symbol (Portfolio-owned items live in `buildRadarOwnedItems` instead — no duplication across the two lists). */
export function buildRadarOpportunityItems(params: {
  recentTransitions: DecisionTransition[];
  ownedSymbols: ReadonlySet<string>;
  /** Optional — Radar Detail Blueprint Parity's richer per-item presentation join. Omitted call sites (existing tests) degrade `presentation` to `null`, exactly as before this pass. */
  snapshots?: DecisionSnapshot[];
}): RadarOpportunityItem[] {
  const ownedNormalized = new Set(Array.from(params.ownedSymbols, normalizeSymbol));
  const unownedTransitions = params.recentTransitions.filter(
    (transition) => !ownedNormalized.has(normalizeSymbol(transition.symbol)),
  );
  const latest = latestTransitionBySymbol(unownedTransitions);
  const snapshotMap = snapshotsBySymbol(params.snapshots ?? []);

  const items = Array.from(latest.values())
    .map((transition) => {
      const presentation = buildDecisionTransitionPresentation(transition);
      // `latestTransitionBySymbol` only ever draws from `recentTransitions`,
      // which `loadDashboardDecisionDataForUser` populates exclusively with
      // material transitions — presentation is only null for a non-material
      // one, so this is unreachable in practice; skip defensively rather
      // than assert.
      if (!presentation) return null;
      const snapshot = snapshotMap.get(normalizeSymbol(transition.symbol)) ?? null;
      return {
        symbol: transition.symbol,
        transition: presentation,
        reason: transition.explanation,
        severity: transition.severity,
        whyImportantLabel: WHY_IMPORTANT_LABEL[transition.severity],
        recommendedAction: transition.to,
        recommendedAmount: null,
        presentation: snapshot ? buildHumanActionPresentationFromSnapshot(snapshot) : null,
      } satisfies RadarOpportunityItem;
    })
    .filter((item): item is RadarOpportunityItem => item !== null);

  return sortRadarOpportunityItems(items);
}

/** "Değerlendirebileceklerin" — explicitly-tracked unowned candidates (watchlist symbols minus anything now owned). */
export function buildRadarCandidateItems(params: {
  watchlistSymbols: string[];
  ownedSymbols: ReadonlySet<string>;
  snapshots: DecisionSnapshot[];
}): RadarCandidateItem[] {
  const ownedNormalized = new Set(Array.from(params.ownedSymbols, normalizeSymbol));
  const snapshotMap = snapshotsBySymbol(params.snapshots);

  const items = params.watchlistSymbols
    .filter((symbol) => !ownedNormalized.has(normalizeSymbol(symbol)))
    .map((symbol) => {
      const snapshot = snapshotMap.get(normalizeSymbol(symbol)) ?? null;
      return {
        symbol,
        action: snapshot?.action ?? null,
        presentation: snapshot ? buildHumanActionPresentationFromSnapshot(snapshot) : null,
        lastCheckedAt: snapshot?.observedAt ?? null,
      };
    });

  return sortRadarCandidateItems(items);
}

/**
 * Radar Search/Detail V1 (Phase 4) — resolves a searched symbol against the
 * three already-composed tracking lists, falling through to a raw fallback
 * `DecisionSnapshot` (already resolved by the caller — this function does
 * no I/O) only when the symbol is untracked. Never re-evaluates, never
 * auto-adds to candidates.
 */
export function resolveRadarDetailState(params: {
  symbol: string;
  data: RadarTrackingData;
  fallbackSnapshot: DecisionSnapshot | null;
}): RadarDetailState {
  const key = normalizeSymbol(params.symbol);

  const owned = params.data.owned.find((item) => normalizeSymbol(item.symbol) === key);
  if (owned) return { kind: "OWNED", item: owned };

  const candidate = params.data.candidates.find((item) => normalizeSymbol(item.symbol) === key);
  if (candidate) return { kind: "CANDIDATE", item: candidate };

  const opportunity = params.data.opportunities.find(
    (item) => normalizeSymbol(item.symbol) === key,
  );
  if (opportunity) return { kind: "OPPORTUNITY", item: opportunity };

  if (params.fallbackSnapshot) {
    return {
      kind: "UNTRACKED_EVALUATED",
      symbol: params.symbol,
      presentation: buildHumanActionPresentationFromSnapshot(params.fallbackSnapshot),
    };
  }

  return { kind: "UNTRACKED_UNEVALUATED", symbol: params.symbol };
}
