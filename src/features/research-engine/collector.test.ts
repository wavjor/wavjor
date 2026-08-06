import { describe, expect, it } from "vitest";
import { collectEvidenceFromConnectors } from "@/features/research-engine/collector";
import { SourceRegistry } from "@/features/research-engine/sources/registry";
import {
  buildFakeConnector,
  buildRawEvidenceCandidate,
  buildResearchRequest,
} from "@/features/research-engine/test-fixtures";
import { buildResearchPlan } from "@/features/research-engine/planner";
import type { SignalEntity } from "@/features/intelligence-engine/types";
import type { ConnectorResult, SourceConnector } from "@/features/research-engine/sources/types";

function entity(symbol: string): SignalEntity {
  return { type: "holding", symbol, label: symbol };
}

describe("collectEvidenceFromConnectors", () => {
  it("returns no candidates and no failures when nothing is registered", async () => {
    const plan = buildResearchPlan(buildResearchRequest());
    const registry = new SourceRegistry();
    const outcome = await collectEvidenceFromConnectors(plan, registry);
    expect(outcome.candidates).toEqual([]);
    expect(outcome.tasksMatched).toBe(0);
  });

  it("respects bounded parallelism — never more than maxConcurrency connector calls in flight at once", async () => {
    let concurrent = 0;
    let maxObservedConcurrent = 0;
    const connector: SourceConnector = {
      descriptor: buildFakeConnector().descriptor,
      supports: () => true,
      async fetch(): Promise<ConnectorResult> {
        concurrent += 1;
        maxObservedConcurrent = Math.max(maxObservedConcurrent, concurrent);
        await new Promise((resolve) => setTimeout(resolve, 15));
        concurrent -= 1;
        return { sourceId: "concurrency-test", candidates: [], failure: null, durationMs: 0 };
      },
    };
    const registry = new SourceRegistry();
    registry.register(connector);
    const plan = buildResearchPlan(
      buildResearchRequest({
        targetEntities: [entity("A"), entity("B"), entity("C"), entity("D")],
        stoppingCondition: "exhaust all available sources",
        maximumSourceCount: 10,
      }),
    );
    await collectEvidenceFromConnectors(plan, registry, { maxConcurrency: 2 });
    expect(maxObservedConcurrent).toBeLessThanOrEqual(2);
    expect(maxObservedConcurrent).toBeGreaterThan(1); // actually ran concurrently, not serially
  });

  it("enforces a per-connector timeout and records it as a failure rather than hanging", async () => {
    const slowConnector = buildFakeConnector({ descriptor: { sourceId: "slow" }, delayMs: 200 });
    const registry = new SourceRegistry();
    registry.register(slowConnector);
    const plan = buildResearchPlan(buildResearchRequest());

    const started = Date.now();
    const outcome = await collectEvidenceFromConnectors(plan, registry, { timeoutMs: 20 });
    const elapsed = Date.now() - started;

    expect(elapsed).toBeLessThan(150);
    expect(outcome.candidates).toEqual([]);
    expect(outcome.connectorFailures).toHaveLength(1);
    expect(outcome.connectorFailures[0].reason).toMatch(/timed out/i);
  });

  it("tolerates a partial connector failure — one throws, one succeeds", async () => {
    const failing = buildFakeConnector({
      descriptor: { sourceId: "failing" },
      throwError: new Error("Connector exploded."),
    });
    const succeeding = buildFakeConnector({
      descriptor: { sourceId: "succeeding" },
      candidates: [buildRawEvidenceCandidate({ sourceId: "succeeding" })],
    });
    const registry = new SourceRegistry();
    registry.register(failing);
    registry.register(succeeding);
    const plan = buildResearchPlan(buildResearchRequest());

    const outcome = await collectEvidenceFromConnectors(plan, registry);
    expect(outcome.candidates).toHaveLength(1);
    expect(outcome.connectorFailures.some((f) => f.sourceId === "failing")).toBe(true);
  });

  it("never throws for an ordinary connector failure — resolves with a recorded failure instead", async () => {
    const registry = new SourceRegistry();
    registry.register(buildFakeConnector({ throwError: new Error("boom") }));
    const plan = buildResearchPlan(buildResearchRequest());
    await expect(collectEvidenceFromConnectors(plan, registry)).resolves.toBeDefined();
  });

  it("stops early once the plan's maximumSourceCount is reached", async () => {
    const registry = new SourceRegistry();
    registry.register(
      buildFakeConnector({
        candidates: [buildRawEvidenceCandidate()],
      }),
    );
    const plan = buildResearchPlan(
      buildResearchRequest({
        targetEntities: [entity("A"), entity("B"), entity("C"), entity("D"), entity("E")],
        maximumSourceCount: 2,
        stoppingCondition: "exhaust all available sources",
      }),
    );
    const outcome = await collectEvidenceFromConnectors(plan, registry, { maxConcurrency: 1 });
    expect(outcome.tasksAttempted).toBeLessThan(outcome.tasksMatched);
  });

  it("stops after the first evidentiary candidate when the stopping condition is first-credible-source", async () => {
    const registry = new SourceRegistry();
    registry.register(
      buildFakeConnector({ candidates: [buildRawEvidenceCandidate({ provenanceStatus: "LIVE" })] }),
    );
    const plan = buildResearchPlan(
      buildResearchRequest({
        targetEntities: [entity("A"), entity("B"), entity("C")],
        stoppingCondition:
          "Stop once one credible source directly addresses the research question.",
      }),
    );
    expect(plan.stoppingCondition).toEqual({ kind: "first-credible-source" });
    const outcome = await collectEvidenceFromConnectors(plan, registry, { maxConcurrency: 1 });
    expect(outcome.tasksAttempted).toBe(1);
  });

  it("does NOT stop early on a non-evidentiary candidate under first-credible-source", async () => {
    const registry = new SourceRegistry();
    registry.register(
      buildFakeConnector({ candidates: [buildRawEvidenceCandidate({ provenanceStatus: "MOCK" })] }),
    );
    const plan = buildResearchPlan(
      buildResearchRequest({
        targetEntities: [entity("A"), entity("B")],
        stoppingCondition:
          "Stop once one credible source directly addresses the research question.",
        maximumSourceCount: 10,
      }),
    );
    const outcome = await collectEvidenceFromConnectors(plan, registry, { maxConcurrency: 1 });
    expect(outcome.tasksAttempted).toBe(2);
  });

  it("respects external cancellation via an already-aborted signal", async () => {
    const registry = new SourceRegistry();
    registry.register(buildFakeConnector({ candidates: [buildRawEvidenceCandidate()] }));
    const plan = buildResearchPlan(
      buildResearchRequest({ targetEntities: [entity("A"), entity("B")] }),
    );
    const controller = new AbortController();
    controller.abort();
    const outcome = await collectEvidenceFromConnectors(plan, registry, {
      signal: controller.signal,
    });
    expect(outcome.tasksAttempted).toBe(0);
  });

  it("never exceeds the plan's own maximumCostClass — a connector priced above the ceiling is never queried", async () => {
    const registry = new SourceRegistry();
    registry.register(
      buildFakeConnector({
        descriptor: { costClass: "HIGH" },
        candidates: [buildRawEvidenceCandidate()],
      }),
    );
    const plan = buildResearchPlan(buildResearchRequest({ maximumCostClass: "LOW" }));
    const outcome = await collectEvidenceFromConnectors(plan, registry);
    expect(outcome.candidates).toEqual([]);
    expect(outcome.tasksMatched).toBe(0);
  });
});
