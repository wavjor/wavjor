import type { FusedOpportunitySignal, OpportunityItem } from "@/features/opportunities/types";

/**
 * Radar Fusion (Wavjor Radar Expansion section 14/15) — the presentation-
 * layer grouping step that stops multiple real, independently-persisted
 * `radar_situations` rows for the SAME symbol from rendering as separate
 * user-facing cards. Deliberately NOT a change to `radar-engine/identity.ts`
 * (per that module's own doc comment, identity is Fusion's call, and Radar
 * "never re-merges evidence beyond what Fusion already proved belongs
 * together") — this is presentation only, over already-decided, already-
 * ranked `OpportunityItem`s, additive and fully reversible.
 *
 * A confirmed real gap this closes: because Radar's situation identity is
 * scoped per-`situationType` (see `radar-engine/identity.ts`), the same
 * symbol can carry a live `ASSET_MOVE` AND a live `COMPANY_EVENT` AND be
 * `affectedAssets`-referenced by a `SECTOR_MOVE`/`MARKET_MOVE` simultaneously
 * — today, each renders as its own card. This groups them into ONE
 * canonical opportunity (the highest-priority one) with the others folded
 * in as supporting/caution signals, never dropped.
 *
 * ONE canonical opportunity + supporting/caution signals — never lost,
 * never duplicated, never averaged into a single fabricated fact.
 */

function priorityScore(item: OpportunityItem): number {
  return item.personalScore ?? item.globalScore ?? item.situation.severity.score ?? 0;
}

function toFusedSignal(item: OpportunityItem): FusedOpportunitySignal {
  return {
    radarSituationId: item.situation.radarSituationId,
    situationType: item.situation.situationType,
    whatHappened: item.presentation.whatHappened,
    direction: item.situation.direction,
    observedAt: item.situation.lastObservedAt,
  };
}

/** `true` only when both directions are real and opposed — an `UNKNOWN`/`MIXED` reading is ambiguous, never asserted as a genuine conflict. */
function isConflictingDirection(primary: OpportunityItem["situation"]["direction"], secondary: OpportunityItem["situation"]["direction"]): boolean {
  if (primary === "UNKNOWN" || primary === "MIXED") return false;
  if (secondary === "UNKNOWN" || secondary === "MIXED") return false;
  return primary !== secondary;
}

/**
 * Groups `items` sharing the same non-null `primarySymbol` into one
 * canonical card per symbol (the highest-priority member, by the SAME
 * `personalScore ?? globalScore ?? severity.score` ordering the feed
 * already ranks by — never a new scoring dimension), folding the rest in as
 * `supportingSignals`/`cautionSignals`. Preserves the input's own relative
 * order (the primary keeps its original position; folded duplicates are
 * simply removed, never reordered elsewhere). Symbol-less situations
 * (sector/market/macro-wide, `primarySymbol: null`) are already each their
 * own canonical entity and pass through untouched.
 *
 * Deliberately scoped to whatever `items` array is passed in — the caller
 * decides the scope (a single page vs. the full active set); this function
 * performs zero I/O and never looks beyond what it's given.
 */
export function applyRadarFusion(items: OpportunityItem[]): OpportunityItem[] {
  const bySymbol = new Map<string, OpportunityItem[]>();
  for (const item of items) {
    const symbol = item.situation.primarySymbol;
    if (!symbol) continue;
    const group = bySymbol.get(symbol) ?? [];
    group.push(item);
    bySymbol.set(symbol, group);
  }

  const foldedBySymbol = new Map<string, OpportunityItem[]>();
  for (const [symbol, group] of bySymbol) {
    if (group.length < 2) continue;
    // The real, confirmed gap (fork audit) is CROSS-type duplication for
    // the same symbol (e.g. a live ASSET_MOVE and a live COMPANY_EVENT both
    // existing for AAPL at once) — genuinely "the same underlying decision
    // context," per section 14's own framing. Two situations of the SAME
    // type sharing a symbol (e.g. a 5-day move vs. a 20-day move, distinct
    // `identityKey`s) are a deliberate, pre-existing design choice to keep
    // separate — they represent genuinely different setups/timeframes, not
    // duplicate noise about one situation. Only fuse when real type
    // diversity exists in the group.
    const distinctTypes = new Set(group.map((entry) => entry.situation.situationType));
    if (distinctTypes.size < 2) continue;

    const sorted = [...group].sort((a, b) => {
      const diff = priorityScore(b) - priorityScore(a);
      if (diff !== 0) return diff;
      return a.situation.radarSituationId.localeCompare(b.situation.radarSituationId);
    });
    foldedBySymbol.set(symbol, sorted.slice(1));
  }
  const foldedIds = new Set(
    [...foldedBySymbol.values()].flat().map((item) => item.situation.radarSituationId),
  );

  const result: OpportunityItem[] = [];
  for (const item of items) {
    if (foldedIds.has(item.situation.radarSituationId)) continue;

    const symbol = item.situation.primarySymbol;
    const folded = symbol ? foldedBySymbol.get(symbol) : undefined;
    if (!folded) {
      result.push(item);
      continue;
    }

    const supportingSignals = [...item.supportingSignals];
    const cautionSignals = [...item.cautionSignals];
    for (const secondary of folded) {
      const signal = toFusedSignal(secondary);
      if (isConflictingDirection(item.situation.direction, secondary.situation.direction)) {
        cautionSignals.push(signal);
      } else {
        supportingSignals.push(signal);
      }
    }

    result.push({
      ...item,
      supportingSignals,
      cautionSignals,
      fusedSignalCount: item.fusedSignalCount + folded.length,
    });
  }

  return result;
}
