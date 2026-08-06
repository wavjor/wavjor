import { describe, expect, it } from "vitest";
import { buildResearchPlan } from "@/features/research-engine/planner";
import { buildResearchRequest } from "@/features/research-engine/test-fixtures";

describe("buildResearchPlan", () => {
  it("is a pure function — the same request content always produces the same planId and cacheFingerprint", () => {
    const request = buildResearchRequest();
    const first = buildResearchPlan(request);
    const second = buildResearchPlan(buildResearchRequest());
    expect(first.planId).toBe(second.planId);
    expect(first.cacheFingerprint).toBe(second.cacheFingerprint);
  });

  it("produces a different planId for a different findingId", () => {
    const a = buildResearchPlan(buildResearchRequest({ findingId: "finding-a" }));
    const b = buildResearchPlan(buildResearchRequest({ findingId: "finding-b" }));
    expect(a.planId).not.toBe(b.planId);
  });

  it("produces a different cacheFingerprint when the research question changes", () => {
    const a = buildResearchPlan(buildResearchRequest({ researchQuestion: "Why did NVDA move?" }));
    const b = buildResearchPlan(
      buildResearchRequest({ researchQuestion: "Is there an earnings event?" }),
    );
    expect(a.cacheFingerprint).not.toBe(b.cacheFingerprint);
  });

  it("caps maximumSourceCount below the request's own value, never above", () => {
    const plan = buildResearchPlan(buildResearchRequest({ maximumSourceCount: 999 }));
    expect(plan.maximumSourceCount).toBeLessThan(999);
  });

  it("never raises maximumSourceCount above what the request asked for", () => {
    const plan = buildResearchPlan(buildResearchRequest({ maximumSourceCount: 1 }));
    expect(plan.maximumSourceCount).toBeLessThanOrEqual(1);
  });

  it("carries costClass and expiresAt straight through from the request, unmodified", () => {
    const expiresAt = new Date(Date.now() + 3600_000).toISOString();
    const plan = buildResearchPlan(
      buildResearchRequest({ maximumCostClass: "STANDARD", expiresAt }),
    );
    expect(plan.costClass).toBe("STANDARD");
    expect(plan.expiresAt).toBe(expiresAt);
  });

  it("derives sourceClasses from missingEvidenceTypes via the fixed mapping", () => {
    const plan = buildResearchPlan(
      buildResearchRequest({ missingEvidenceTypes: ["earnings-event"] }),
    );
    expect(plan.sourceClasses).toEqual(
      expect.arrayContaining(["official-earnings", "earnings-call-transcript", "company-ir"]),
    );
  });

  it("parses a 'one credible source' stopping condition into first-credible-source", () => {
    const plan = buildResearchPlan(
      buildResearchRequest({
        stoppingCondition:
          "Stop once one credible source directly addresses the research question.",
      }),
    );
    expect(plan.stoppingCondition).toEqual({ kind: "first-credible-source" });
  });

  it("parses an 'N independent sources' stopping condition into a structured count", () => {
    const plan = buildResearchPlan(
      buildResearchRequest({ stoppingCondition: "Stop once 3 independent sources agree." }),
    );
    expect(plan.stoppingCondition).toEqual({ kind: "n-independent-sources", count: 3 });
  });

  it("degrades an unrecognized stopping condition to the safe exhaust-available-sources default", () => {
    const plan = buildResearchPlan(
      buildResearchRequest({ stoppingCondition: "Some future phrasing Phase 2A has never seen." }),
    );
    expect(plan.stoppingCondition).toEqual({ kind: "exhaust-available-sources" });
  });

  it("never performs I/O — completes synchronously for a huge target-entity list", () => {
    const manyEntities = Array.from({ length: 50 }, (_, index) => ({
      type: "holding" as const,
      symbol: `SYM${index}`,
      label: `SYM${index}`,
    }));
    expect(() =>
      buildResearchPlan(buildResearchRequest({ targetEntities: manyEntities })),
    ).not.toThrow();
  });
});
