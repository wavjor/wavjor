import type { HumanAction } from "@/features/human-action-engine/types";
import type { DecisionEventSeverity } from "@/features/decision-tracking/types";
import type {
  RadarCandidateItem,
  RadarOpportunityItem,
  RadarOwnedItem,
} from "@/features/radar-tracking/types";

/**
 * Product Shell / Legacy Cleanup Pass — Radar's own board-ordering policy.
 * Purely a presentation/sort concern over ALREADY-DECIDED fields (a
 * transition's `severity`, a snapshot's `urgency`/`action`) — this never
 * re-scores, re-ranks, or otherwise touches the Human Action Engine/Decision
 * Tracking's own decision of WHAT the action or its severity/urgency is.
 *
 * Sort key, in order:
 *  1. RECENCY — the real timestamp of the most recent change Wavjor has for
 *     this item (a transition's `occurredAt`, or a candidate's last
 *     evaluation). Never a fabricated "now"; an item with no real recency
 *     signal sorts last, not first.
 *  2. IMPORTANCE — the transition's own `severity` when one exists (how
 *     material the CHANGE was), else the current evaluation's `urgency`
 *     (both already-existing 4-tier enums on the same LOW/MEDIUM/HIGH/
 *     CRITICAL scale — reused as-is, never a new importance concept).
 *  3. ACTION SEVERITY — how strong the CURRENT recommended action reads
 *     (sell/stay-away outranks reduce, which outranks buy/add, which
 *     outranks wait/hold) — a display-only tiebreaker over the same
 *     `HumanAction` enum the engine already produced.
 *  4. Symbol, alphabetically — deterministic, stable across reloads.
 */

const SEVERITY_RANK: Record<DecisionEventSeverity, number> = {
  LOW: 0,
  MEDIUM: 1,
  HIGH: 2,
  CRITICAL: 3,
};

/** `HumanActionUrgency` shares the exact same 4-tier vocabulary as `DecisionEventSeverity` — reused verbatim as the importance fallback for an item with no recent transition. */
const URGENCY_RANK: Record<string, number> = SEVERITY_RANK;

const ACTION_SEVERITY_RANK: Record<HumanAction, number> = {
  CONSIDER_SELLING: 5,
  STAY_AWAY: 4,
  CONSIDER_REDUCING: 3,
  CONSIDER_BUYING: 2,
  CONSIDER_ADDING: 2,
  WAIT: 1,
  HOLD: 0,
  NO_ACTION_NEEDED: 0,
};

type RadarSortable = {
  symbol: string;
  /** ISO timestamp, or `null` when this item has no real recency signal yet. */
  recencyIso: string | null;
  /** 0-3, or `null` when neither a transition severity nor a current urgency is available. */
  importanceRank: number | null;
  action: HumanAction | null;
};

function compareRadarSortables(a: RadarSortable, b: RadarSortable): number {
  const aRecency = a.recencyIso ? Date.parse(a.recencyIso) : null;
  const bRecency = b.recencyIso ? Date.parse(b.recencyIso) : null;

  if (aRecency !== bRecency) {
    if (aRecency === null) return 1;
    if (bRecency === null) return -1;
    return bRecency - aRecency; // newest first
  }

  const aImportance = a.importanceRank ?? -1;
  const bImportance = b.importanceRank ?? -1;
  if (aImportance !== bImportance) return bImportance - aImportance;

  const aActionRank = a.action ? (ACTION_SEVERITY_RANK[a.action] ?? -1) : -1;
  const bActionRank = b.action ? (ACTION_SEVERITY_RANK[b.action] ?? -1) : -1;
  if (aActionRank !== bActionRank) return bActionRank - aActionRank;

  return a.symbol.localeCompare(b.symbol);
}

export function sortRadarOwnedItems(items: RadarOwnedItem[]): RadarOwnedItem[] {
  return [...items].sort((a, b) =>
    compareRadarSortables(
      {
        symbol: a.symbol,
        recencyIso: a.lastTransition?.occurredAt ?? null,
        importanceRank: a.lastTransition
          ? SEVERITY_RANK[a.lastTransition.severity]
          : a.presentation
            ? (URGENCY_RANK[a.presentation.urgency] ?? null)
            : null,
        action: a.action,
      },
      {
        symbol: b.symbol,
        recencyIso: b.lastTransition?.occurredAt ?? null,
        importanceRank: b.lastTransition
          ? SEVERITY_RANK[b.lastTransition.severity]
          : b.presentation
            ? (URGENCY_RANK[b.presentation.urgency] ?? null)
            : null,
        action: b.action,
      },
    ),
  );
}

export function sortRadarOpportunityItems(items: RadarOpportunityItem[]): RadarOpportunityItem[] {
  return [...items].sort((a, b) =>
    compareRadarSortables(
      {
        symbol: a.symbol,
        recencyIso: a.transition.occurredAt,
        importanceRank: SEVERITY_RANK[a.severity],
        action: a.recommendedAction,
      },
      {
        symbol: b.symbol,
        recencyIso: b.transition.occurredAt,
        importanceRank: SEVERITY_RANK[b.severity],
        action: b.recommendedAction,
      },
    ),
  );
}

export function sortRadarCandidateItems(items: RadarCandidateItem[]): RadarCandidateItem[] {
  return [...items].sort((a, b) =>
    compareRadarSortables(
      {
        symbol: a.symbol,
        recencyIso: a.lastCheckedAt,
        importanceRank: a.presentation ? (URGENCY_RANK[a.presentation.urgency] ?? null) : null,
        action: a.action,
      },
      {
        symbol: b.symbol,
        recencyIso: b.lastCheckedAt,
        importanceRank: b.presentation ? (URGENCY_RANK[b.presentation.urgency] ?? null) : null,
        action: b.action,
      },
    ),
  );
}
