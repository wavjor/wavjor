import { describe, expect, it } from "vitest";
import {
  planStages,
  STAGE_ORDER_BY_JOB_TYPE,
} from "@/features/background-orchestration/stage-plan";

describe("stage plan", () => {
  it("no-change cheap watch skips every heavy stage", () => {
    const plan = planStages({
      jobType: "USER_EVALUATION",
      changeClass: "NO_CHANGE",
      sharedChangeSettled: false,
    });
    const heavy = plan.filter((entry) =>
      ["INTELLIGENCE_FUSION", "SIGNAL_EVALUATION", "RADAR_EVALUATION", "PERSIST_RESULTS"].includes(
        entry.stage,
      ),
    );
    expect(heavy.every((entry) => !entry.planned)).toBe(true);
    expect(heavy[0].reasonCode).toBe("skip:change-class-NO_CHANGE");
  });

  it("meaningful change enables the heavy stages", () => {
    const plan = planStages({
      jobType: "USER_EVALUATION",
      changeClass: "MEANINGFUL_CHANGE",
      sharedChangeSettled: false,
    });
    expect(plan.every((entry) => entry.planned)).toBe(true);
  });

  it("baseline and unavailable never trigger heavy stages", () => {
    for (const changeClass of ["BASELINE", "DATA_UNAVAILABLE", "MINOR_CHANGE"] as const) {
      const plan = planStages({
        jobType: "SHARED_CHEAP_WATCH",
        changeClass,
        sharedChangeSettled: false,
      });
      expect(plan.find((entry) => entry.stage === "USER_FANOUT")?.planned).toBe(false);
    }
  });

  it("the Signal/Radar ordering is finite and fixed: Intelligence/Fusion → Signal → Radar → persist, once", () => {
    const order = STAGE_ORDER_BY_JOB_TYPE.USER_EVALUATION;
    expect(order.indexOf("INTELLIGENCE_FUSION")).toBeLessThan(order.indexOf("SIGNAL_EVALUATION"));
    expect(order.indexOf("SIGNAL_EVALUATION")).toBeLessThan(order.indexOf("RADAR_EVALUATION"));
    expect(order.indexOf("RADAR_EVALUATION")).toBeLessThan(order.indexOf("PERSIST_RESULTS"));
    // Each stage appears exactly once — no recursion is even representable.
    expect(new Set(order).size).toBe(order.length);
  });

  it("a fanout-spawned user job skips re-gating (shared change pre-established) but runs heavy stages", () => {
    const plan = planStages({
      jobType: "USER_EVALUATION",
      changeClass: "NO_CHANGE", // user-scope wobble is irrelevant — the shared change already proved itself
      sharedChangeSettled: true,
    });
    expect(plan.find((entry) => entry.stage === "CHEAP_WATCH")?.planned).toBe(false);
    expect(plan.find((entry) => entry.stage === "CHEAP_WATCH")?.reasonCode).toBe(
      "skip:shared-change-pre-established",
    );
    expect(plan.find((entry) => entry.stage === "SIGNAL_EVALUATION")?.planned).toBe(true);
  });

  // Full Portfolio Protection V1
  it("a stale owned position warrants heavy stages even with no price change", () => {
    const plan = planStages({
      jobType: "USER_EVALUATION",
      changeClass: "NO_CHANGE",
      sharedChangeSettled: false,
      protectionStale: true,
    });
    expect(plan.every((entry) => entry.planned)).toBe(true);
    expect(plan.find((entry) => entry.stage === "SIGNAL_EVALUATION")?.reasonCode).toBe(
      "planned:protection-freshness-stale",
    );
  });

  it("protectionStale absent/false changes nothing (backward compatible default)", () => {
    const plan = planStages({
      jobType: "USER_EVALUATION",
      changeClass: "NO_CHANGE",
      sharedChangeSettled: false,
    });
    expect(plan.every((entry) => !entry.planned || !GATED_STAGE_NAMES.has(entry.stage))).toBe(true);
  });

  it("protectionStale never overrides a genuinely meaningful change's own reason code", () => {
    const plan = planStages({
      jobType: "USER_EVALUATION",
      changeClass: "MEANINGFUL_CHANGE",
      sharedChangeSettled: false,
      protectionStale: true,
    });
    expect(plan.find((entry) => entry.stage === "SIGNAL_EVALUATION")?.reasonCode).toBe(
      "planned:meaningful-change",
    );
  });
});

const GATED_STAGE_NAMES = new Set([
  "USER_FANOUT",
  "INTELLIGENCE_FUSION",
  "SIGNAL_EVALUATION",
  "RADAR_EVALUATION",
  "PERSIST_RESULTS",
]);
