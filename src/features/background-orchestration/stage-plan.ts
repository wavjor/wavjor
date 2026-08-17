import { isHeavyWorkWarranted } from "@/features/background-orchestration/cheap-watch";
import type {
  ChangeClass,
  OrchestrationJobType,
  OrchestrationStage,
} from "@/features/background-orchestration/types";

/**
 * Stage plan — the deterministic, FINITE execution sequence per job type.
 *
 * SHARED_CHEAP_WATCH:
 *   ACQUIRE_CONTEXT → CHEAP_WATCH → USER_FANOUT
 *   (fanout only when the change is meaningful/urgent — shared truth is
 *   computed here ONCE; affected users get referencing jobs, never their
 *   own refetch of the same market truth).
 *
 * USER_EVALUATION:
 *   ACQUIRE_CONTEXT → CHEAP_WATCH → INTELLIGENCE_FUSION →
 *   SIGNAL_EVALUATION → RADAR_EVALUATION → PERSIST_RESULTS
 *
 * The Signal/Radar ordering is the locked finite sequence: one pass of
 * Intelligence/Fusion → Signal → Radar per run. Radar consumes the Signal
 * output as enrichment; Radar output NEVER re-invokes Signal inside the
 * same run — Radar-driven feedback only ever raises the PRIORITY of a
 * future scheduled evaluation (see `priority.ts`), which bounds the
 * feedback loop across runs instead of recursing within one. This
 * terminates deterministically and cannot spam engine history.
 *
 * Change gating: heavy stages are planned only for MEANINGFUL/URGENT
 * change — EXCEPT a user job spawned by fanout (`sharedChangeSettled`),
 * whose meaningful change was already established by the shared watch;
 * re-gating it on a user-scoped cheap watch would just re-derive the same
 * shared truth per user, which is exactly what the scaling principle
 * forbids.
 */

export const STAGE_ORDER_BY_JOB_TYPE: Record<OrchestrationJobType, OrchestrationStage[]> = {
  SHARED_CHEAP_WATCH: ["ACQUIRE_CONTEXT", "CHEAP_WATCH", "USER_FANOUT"],
  USER_EVALUATION: [
    "ACQUIRE_CONTEXT",
    "CHEAP_WATCH",
    "INTELLIGENCE_FUSION",
    "SIGNAL_EVALUATION",
    "RADAR_EVALUATION",
    "PERSIST_RESULTS",
  ],
  // Single-stage — the runner dispatches GLOBAL_MARKET_SCAN through its own
  // early-return branch (runner.ts), bypassing ACQUIRE_CONTEXT/CHEAP_WATCH/
  // planStages() entirely. Listed here only so orderStageResults() has a
  // canonical position for its one stage result.
  GLOBAL_MARKET_SCAN: ["GLOBAL_MARKET_SCAN"],
  // Same single-stage dispatch-bypass pattern as GLOBAL_MARKET_SCAN.
  OUTCOME_EVALUATION: ["OUTCOME_EVALUATION"],
};

const GATED_STAGES: ReadonlySet<OrchestrationStage> = new Set([
  "USER_FANOUT",
  "INTELLIGENCE_FUSION",
  "SIGNAL_EVALUATION",
  "RADAR_EVALUATION",
  "PERSIST_RESULTS",
]);

export type PlannedStage = {
  stage: OrchestrationStage;
  planned: boolean;
  reasonCode: string;
};

export function planStages(params: {
  jobType: OrchestrationJobType;
  changeClass: ChangeClass;
  /** True for fanout-spawned user jobs whose meaningful change is already established by the shared watch. */
  sharedChangeSettled: boolean;
  /**
   * True for BOOTSTRAP user jobs (Background User Pipeline Wiring): the
   * user's own context changed, so heavy work is warranted regardless of
   * market movement. Cheap watch still runs honestly (it establishes the
   * user-scope baseline snapshot) — bootstrap only bypasses the GATE, it
   * never fabricates a change classification.
   */
  bootstrap?: boolean;
  /**
   * Full Portfolio Protection V1 — true when at least one OWNED holding's
   * last protective decision has gone stale beyond
   * `protection-freshness.ts`'s bound, independent of price movement. Same
   * "bypass the gate, never fabricate a change classification" discipline
   * as `bootstrap`: cheap watch still runs honestly; this only warrants the
   * SAME existing heavy stack a meaningful price move would have.
   */
  protectionStale?: boolean;
  /**
   * Ultimate Pass Part 5 §10-14 — Closed-Market Non-Price Reevaluation:
   * true when a material, novel news event was detected for at least one
   * of this user's tracked symbols since the last cycle, independent of
   * price movement. Same "bypass the gate, never fabricate a change
   * classification" discipline as `bootstrap`/`protectionStale` — cheap
   * watch still runs honestly; this only warrants the SAME existing heavy
   * stack a meaningful price move would have.
   */
  newsRelevant?: boolean;
}): PlannedStage[] {
  const heavyWarranted =
    params.sharedChangeSettled ||
    params.bootstrap === true ||
    params.protectionStale === true ||
    params.newsRelevant === true ||
    isHeavyWorkWarranted(params.changeClass);
  return STAGE_ORDER_BY_JOB_TYPE[params.jobType].map((stage) => {
    if (stage === "CHEAP_WATCH" && params.sharedChangeSettled) {
      return {
        stage,
        planned: false,
        reasonCode: "skip:shared-change-pre-established",
      };
    }
    if (!GATED_STAGES.has(stage)) {
      return { stage, planned: true, reasonCode: "planned:always" };
    }
    if (!heavyWarranted) {
      return { stage, planned: false, reasonCode: `skip:change-class-${params.changeClass}` };
    }
    if (params.sharedChangeSettled || isHeavyWorkWarranted(params.changeClass)) {
      return { stage, planned: true, reasonCode: "planned:meaningful-change" };
    }
    if (params.protectionStale === true) {
      return { stage, planned: true, reasonCode: "planned:protection-freshness-stale" };
    }
    if (params.newsRelevant === true) {
      return { stage, planned: true, reasonCode: "planned:material-news-detected" };
    }
    return { stage, planned: true, reasonCode: "planned:bootstrap-user-context" };
  });
}
