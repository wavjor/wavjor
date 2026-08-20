import type { HumanAction } from "@/features/human-action-engine/types";
import type { HumanActionPresentation } from "@/features/human-action-engine/presentation";
import type {
  DecisionEventSeverity,
  DecisionTransitionPresentation,
} from "@/features/decision-tracking/types";

/**
 * Radar Tracking Foundation V1 (Phase 3) — read-model contracts for the
 * three Radar tiers Phase 4's UI will render. Every field here is composed
 * from ALREADY-COMPUTED output (Human Action Engine presentations, Decision
 * Tracking snapshots/transitions, Phase 2's own holdings-row math) — nothing
 * in this feature re-scores, re-evaluates, or re-runs the Decision Engine.
 * See `composer.ts`'s own doc comment for the exact reuse chain.
 */

export type RadarPositionSummary = {
  value: number;
  weightPercent: number;
  pnlValue: number;
  pnlPercent: number;
};

/** "Portföyündekiler" — an owned position. Deep + priority tracking, derived from real portfolio_holdings; no separate tracking record needed for these. */
export type RadarOwnedItem = {
  symbol: string;
  name: string;
  action: HumanAction | null;
  /** `null` when Wavjor hasn't evaluated this symbol yet — never a fabricated decision. */
  presentation: HumanActionPresentation | null;
  position: RadarPositionSummary;
  isConcentrated: boolean;
  /** Most recent MATERIAL decision-tracking transition for this symbol, if any within the lookback window `loadDashboardDecisionDataForUser` already uses. */
  lastTransition: DecisionTransitionPresentation | null;
  /** Radar Detail Blueprint Parity — `DecisionSnapshot.observedAt`, the last time Wavjor evaluated this symbol at all (not only the last MATERIAL change `lastTransition` carries). `null` only when there's no snapshot yet (`presentation` is also null in that case). */
  lastEvaluatedAt: string | null;
};

/** A material plan change for a CANDIDATE/unowned symbol — reuses features/decision-tracking's existing DecisionTransition, never a second "opportunity" scoring concept. */
export type RadarOpportunityItem = {
  symbol: string;
  transition: DecisionTransitionPresentation;
  reason: string;
  severity: DecisionEventSeverity;
  /** Deterministic, derived only from `severity` (see `WHY_IMPORTANT_LABEL` in composer.ts) — never an invented sentence. */
  whyImportantLabel: string;
  /** The action this transition landed on (mirrors `transition.toAction`). */
  recommendedAction: HumanAction;
  /**
   * Always `null` in V1: the Human Action Engine deliberately does not
   * produce position sizing / dollar allocation recommendations (see
   * CASH_DEPLOYABLE_CAPITAL_V1_REPORT.md's `POSITION_SIZING_IMPLEMENTED: NO`)
   * — "missing data stays missing" rather than a fabricated dollar figure.
   */
  recommendedAmount: null;
  /**
   * Radar Detail Blueprint Parity — the SAME `HumanActionPresentation` an
   * OWNED/CANDIDATE detail view renders, joined from the current
   * `DecisionSnapshot` for this symbol (a material transition always has a
   * corresponding current snapshot). `null` only in the never-actually-
   * reachable case where the snapshot has since been removed between the
   * transition and this read — never a recomputation, never a fabricated
   * presentation.
   */
  presentation: HumanActionPresentation | null;
};

/** "Değerlendirebileceklerin" — an explicitly-tracked unowned candidate (features/watchlist's watchlist_items, reused verbatim — see this feature's service.ts doc comment for why no separate table/column was added). */
export type RadarCandidateItem = {
  symbol: string;
  action: HumanAction | null;
  presentation: HumanActionPresentation | null;
  /** `DecisionSnapshot.observedAt` — when Wavjor last checked this symbol. `null` if never evaluated. */
  lastCheckedAt: string | null;
};

export type RadarTrackingData = {
  owned: RadarOwnedItem[];
  opportunities: RadarOpportunityItem[];
  candidates: RadarCandidateItem[];
};

/**
 * Radar Experience V1 (Phase 4) — which of the four detail states a
 * searched symbol resolves to. Exactly one of `OWNED`/`CANDIDATE`/
 * `OPPORTUNITY` ever applies for a tracked symbol (Phase 3's lists are
 * already mutually exclusive by construction); a symbol in none of them
 * falls through to `UNTRACKED_EVALUATED` (a real, persisted Decision
 * Tracking snapshot exists even though nothing tracks it) or
 * `UNTRACKED_UNEVALUATED` (honestly nothing to show yet) — never a
 * fabricated evaluation, and never an auto-add to candidates on view.
 */
export type RadarDetailState =
  | { kind: "OWNED"; item: RadarOwnedItem }
  | { kind: "CANDIDATE"; item: RadarCandidateItem }
  | { kind: "OPPORTUNITY"; item: RadarOpportunityItem }
  | { kind: "UNTRACKED_EVALUATED"; symbol: string; presentation: HumanActionPresentation }
  | { kind: "UNTRACKED_UNEVALUATED"; symbol: string };
