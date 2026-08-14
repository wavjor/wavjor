import "server-only";
import type { DecisionTrackingRepository } from "@/features/decision-tracking/in-memory-repository";
import { getDecisionTrackingRepository } from "@/features/decision-tracking/persistence";
import { buildDecisionSnapshot, toHumanActionSnapshot, toThesisHealthComparisonInput } from "@/features/decision-tracking/snapshot-builder";
import { compareDecisionSnapshots } from "@/features/decision-tracking/transition";
import type { DecisionSnapshot, DecisionTransition } from "@/features/decision-tracking/types";
import { buildHumanActionDecisionFromRadarSituation } from "@/features/human-action-engine/from-radar-situation";
import type { HumanActionWiringContext } from "@/features/human-action-engine/context-loader";
import type { RadarSituationRecord } from "@/features/radar-engine/types";

/**
 * Position Protection & Decision Tracking V1 — the orchestrating entry
 * point. Mirrors `radar-engine/service.ts`'s own discipline exactly: load
 * previous state -> evaluate (pure) -> persist ONLY when the previous state
 * genuinely loaded -> report `persisted`/`warnings` honestly, never throw
 * across this boundary.
 *
 * SCOPE (Phase 35/36): called once per `USER_EVALUATION` run, AFTER Radar
 * has already evaluated+persisted this tick's `RadarSituationRecord[]` —
 * `records` here is exactly `RadarEngineRunResult.situations`, i.e. ONLY
 * the records Radar itself judged worth touching this run (unchanged
 * records are already omitted upstream). A symbol with zero Radar
 * situations this run is a symbol Radar itself found nothing new about —
 * this module intentionally does not create a parallel per-holding
 * evaluation trigger with its own cadence/dedup logic; the next time Radar
 * has something for that symbol, decision tracking re-evaluates it then.
 * This is a scoping decision, documented in the final report, not a bug.
 *
 * ELIGIBILITY: a record is evaluated only when it has a `primarySymbol`
 * (Human Action is per-asset, never per-sector/macro situation) AND is
 * either an OWNED position (`personalRelevance.isHeld`) or already carries
 * a `decisionGuidance` assessment (the unowned WAIT/CONSIDER_BUYING/
 * STAY_AWAY surface). When multiple records share one `primarySymbol` in
 * the same run (rare — Radar's own identity/dedup usually prevents this),
 * the first one encountered wins; this module never merges two situations'
 * evidence.
 *
 * NO N+1 (Phase 53): previous snapshots are loaded in ONE batched call
 * (`listLatestSnapshots`) for every eligible symbol this run touches, and
 * every resulting snapshot/event is persisted without any additional read.
 */

export type DecisionTrackingRunResult = {
  evaluatedSymbols: string[];
  snapshots: DecisionSnapshot[];
  materialTransitions: DecisionTransition[];
  /** Smart Alerts V3 (11.1) — the pre-evaluation snapshot for every symbol this run touched, keyed by symbol. Additive: lets a caller (Smart Alerts) detect a non-transition-worthy but still meaningful change (e.g. thesis deteriorating with no action flip) without a second read of already-loaded state. Absent entries mean this symbol had no prior snapshot (first evaluation). */
  previousSnapshots: Map<string, DecisionSnapshot>;
  persisted: boolean;
  warnings: string[];
};

function isEligible(record: RadarSituationRecord): boolean {
  if (!record.primarySymbol) return false;
  return Boolean(record.personalRelevance?.isHeld) || Boolean(record.decisionGuidance);
}

function eligibleRecordsBySymbol(records: RadarSituationRecord[]): Map<string, RadarSituationRecord> {
  const bySymbol = new Map<string, RadarSituationRecord>();
  for (const record of records) {
    if (!isEligible(record)) continue;
    const symbol = record.primarySymbol!;
    if (!bySymbol.has(symbol)) bySymbol.set(symbol, record);
  }
  return bySymbol;
}

export async function runDecisionTracking(params: {
  userId: string;
  now: string;
  records: RadarSituationRecord[];
  humanActionContext: HumanActionWiringContext;
  /** Injectable for tests; defaults to the Supabase-backed repository. */
  repository?: DecisionTrackingRepository;
}): Promise<DecisionTrackingRunResult> {
  const { userId, now, records, humanActionContext } = params;
  const warnings: string[] = [];
  const bySymbol = eligibleRecordsBySymbol(records);
  const symbols = Array.from(bySymbol.keys());

  if (symbols.length === 0) {
    return { evaluatedSymbols: [], snapshots: [], materialTransitions: [], previousSnapshots: new Map(), persisted: true, warnings };
  }

  let repository: DecisionTrackingRepository | null = params.repository ?? null;
  let previousSnapshots: Map<string, DecisionSnapshot> = new Map();
  let previousStateLoaded = false;
  try {
    repository = repository ?? (await getDecisionTrackingRepository());
    previousSnapshots = await repository.listLatestSnapshots(userId, symbols);
    previousStateLoaded = true;
  } catch (error) {
    console.error(
      "[decision-tracking/service] loading previous decision-tracking state failed — evaluating statelessly, nothing will be persisted",
      error,
    );
    warnings.push("previous-state-unavailable");
  }

  const snapshots: DecisionSnapshot[] = [];
  const materialTransitions: DecisionTransition[] = [];

  for (const [symbol, record] of bySymbol) {
    const previous = previousSnapshots.get(symbol) ?? null;
    const position = humanActionContext.positionsBySymbol.get(symbol) ?? null;

    const decision = buildHumanActionDecisionFromRadarSituation({
      record,
      now,
      personal: {
        decisionProfile: humanActionContext.decisionProfile,
        hasDeployableCapital: humanActionContext.hasDeployableCapital,
        deployableCapitalContext: humanActionContext.deployableCapitalContext,
        assetExcluded: false,
      },
      position,
      previous: previous ? toHumanActionSnapshot(previous) : null,
      previousThesisHealth: toThesisHealthComparisonInput(previous),
    });

    const snapshot = buildDecisionSnapshot({
      userId,
      decision,
      previous,
      profile: humanActionContext.decisionProfile,
      observedAt: now,
    });

    const transition = compareDecisionSnapshots({ previous, current: snapshot, decision });

    snapshots.push(snapshot);
    if (transition.material) materialTransitions.push(transition);
  }

  // Persist ONLY when the previous state genuinely loaded — same fail-closed
  // discipline as `radar-engine/service.ts`: writing snapshots computed
  // against an unknown "previous" (because the read failed) would silently
  // corrupt version/out-of-order continuity.
  let persisted = false;
  if (previousStateLoaded && repository) {
    try {
      for (const snapshot of snapshots) {
        await repository.saveSnapshot(userId, snapshot);
      }
      for (const transition of materialTransitions) {
        await repository.appendEvent(userId, transition);
      }
      persisted = true;
    } catch (error) {
      console.error(
        "[decision-tracking/service] persisting decision-tracking evaluation failed — returning in-memory result only",
        error,
      );
      warnings.push("persistence-failed");
    }
  }

  return { evaluatedSymbols: symbols, snapshots, materialTransitions, previousSnapshots, persisted, warnings };
}
