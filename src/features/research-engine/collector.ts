import { evaluateCollectionBudget } from "@/features/research-engine/cost-controller";
import { isEvidentiaryProvenance } from "@/features/research-engine/types";
import type { ResearchPlan } from "@/features/research-engine/types";
import type { SignalEntity } from "@/features/intelligence-engine/types";
import type {
  ConnectorFailure,
  RawEvidenceCandidate,
  SourceConnector,
} from "@/features/research-engine/sources/types";
import type { SourceRegistry } from "@/features/research-engine/sources/registry";

const DEFAULT_CONNECTOR_TIMEOUT_MS = 5000;
const DEFAULT_MAX_CONCURRENCY = 3;

export type CollectionOutcome = {
  candidates: RawEvidenceCandidate[];
  connectorFailures: ConnectorFailure[];
  /** How many (entity, connector) tasks were actually attempted — may be less than every possible match if the stopping condition or a cost gate ended collection early. */
  tasksAttempted: number;
  /** How many eligible tasks existed in total before any early stop — lets a caller distinguish "we stopped early on purpose" from "there was nothing more to try." */
  tasksMatched: number;
};

export type CollectionOptions = {
  timeoutMs?: number;
  maxConcurrency?: number;
  /** External cancellation — checked between tasks, same spirit as a user closing the research drawer or the request lifecycle being cancelled. */
  signal?: AbortSignal;
};

type Task = { connector: SourceConnector; entity: SignalEntity };

/** Deterministic task ordering: entities in the plan's own order, connectors in registry (registration) order — never re-sorted by any runtime heuristic. */
function matchTasks(plan: ResearchPlan, registry: SourceRegistry): Task[] {
  const tasks: Task[] = [];
  for (const entity of plan.targetEntities) {
    const eligible = registry.resolve({
      sourceClasses: plan.sourceClasses,
      entity,
      costCeiling: plan.costClass,
    });
    for (const connector of eligible) tasks.push({ connector, entity });
  }
  return tasks;
}

/** Races `promise` against a timeout, aborting `controller` when the timeout wins. The promise itself may keep running in the background if the wrapped call doesn't actually honor the abort signal (see `ConnectorBudget.signal`'s own doc comment) — this still bounds how long the Collector waits on it, which is what matters for the research pass's own deadline. */
function withTimeout<T>(promise: Promise<T>, ms: number, controller: AbortController): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`Connector timed out after ${ms}ms.`));
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

function stoppingConditionSatisfied(
  plan: ResearchPlan,
  candidates: RawEvidenceCandidate[],
): boolean {
  const evidentiaryCount = candidates.filter((candidate) =>
    isEvidentiaryProvenance(candidate.provenanceStatus),
  ).length;
  if (plan.stoppingCondition.kind === "first-credible-source") {
    return evidentiaryCount >= 1;
  }
  if (plan.stoppingCondition.kind === "n-independent-sources") {
    return evidentiaryCount >= plan.stoppingCondition.count;
  }
  return false; // "exhaust-available-sources" never stops early
}

/**
 * The Evidence Collector (Phase 2B) — resolves eligible connectors through
 * the Source Registry, executes them with bounded parallelism, a
 * per-connector timeout, and cost/stopping-condition-aware early exit.
 * Tolerates partial connector failures (one failing connector never blocks
 * the others, and never throws out of this function) and returns raw
 * candidates plus structured failure metadata — it never decides what any
 * of it means, that's the Normalizer/Dedup/Verification/Result Builder's
 * job further down the pipeline.
 */
export async function collectEvidenceFromConnectors(
  plan: ResearchPlan,
  registry: SourceRegistry,
  options: CollectionOptions = {},
): Promise<CollectionOutcome> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_CONNECTOR_TIMEOUT_MS;
  const maxConcurrency = options.maxConcurrency ?? DEFAULT_MAX_CONCURRENCY;
  const tasks = matchTasks(plan, registry);

  const candidates: RawEvidenceCandidate[] = [];
  const connectorFailures: ConnectorFailure[] = [];
  let nextIndex = 0;
  let tasksAttempted = 0;

  function shouldStop(): boolean {
    if (options.signal?.aborted) return true;
    if (!evaluateCollectionBudget(candidates.length, plan).allowed) return true;
    return stoppingConditionSatisfied(plan, candidates);
  }

  async function worker(): Promise<void> {
    while (nextIndex < tasks.length) {
      if (shouldStop()) return;
      const index = nextIndex;
      nextIndex += 1;
      tasksAttempted += 1;
      const task = tasks[index];

      const controller = new AbortController();
      try {
        const result = await withTimeout(
          task.connector.fetch(
            { plan, entity: task.entity },
            { costCeiling: plan.costClass, timeoutMs, signal: controller.signal },
          ),
          timeoutMs,
          controller,
        );
        candidates.push(...result.candidates);
        if (result.failure) connectorFailures.push(result.failure);
      } catch (error) {
        connectorFailures.push({
          sourceId: task.connector.descriptor.sourceId,
          reason: error instanceof Error ? error.message : "Connector failed.",
        });
      }
    }
  }

  const workerCount = Math.min(maxConcurrency, tasks.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return { candidates, connectorFailures, tasksAttempted, tasksMatched: tasks.length };
}
