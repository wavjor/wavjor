import { describe, expect, it } from "vitest";
import {
  MIN_SAMPLE_SIZE_FOR_RESULT,
  assignVariant,
  computeConfigHash,
  computeExperimentResult,
  isMutable,
} from "@/features/experiments/service";
import type { ExperimentObservation, ExperimentVariant } from "@/features/experiments/types";

describe("computeConfigHash", () => {
  it("is deterministic for the same config", () => {
    const config = { threshold: 0.7, mode: "strict" };
    expect(computeConfigHash(config)).toBe(computeConfigHash(config));
  });

  it("is insensitive to key order (same logical config)", () => {
    expect(computeConfigHash({ a: 1, b: 2 })).toBe(computeConfigHash({ b: 2, a: 1 }));
  });

  it("differs for a genuinely different config", () => {
    expect(computeConfigHash({ threshold: 0.7 })).not.toBe(computeConfigHash({ threshold: 0.8 }));
  });
});

describe("assignVariant — deterministic, never reassigns", () => {
  const variants = [{ id: "variant-a" }, { id: "variant-b" }, { id: "variant-c" }];

  it("the SAME (experimentId, subjectKey) always maps to the SAME variant", () => {
    const first = assignVariant({ experimentId: "exp-1", subjectKey: "user-42", variants });
    for (let i = 0; i < 20; i += 1) {
      expect(assignVariant({ experimentId: "exp-1", subjectKey: "user-42", variants })).toBe(first);
    }
  });

  it("is independent of the order variants are passed in", () => {
    const forward = assignVariant({ experimentId: "exp-1", subjectKey: "user-42", variants });
    const reversed = assignVariant({ experimentId: "exp-1", subjectKey: "user-42", variants: [...variants].reverse() });
    expect(forward).toBe(reversed);
  });

  it("distributes across all variants for a real spread of subjects (not always the same bucket)", () => {
    const assigned = new Set<string>();
    for (let i = 0; i < 200; i += 1) {
      assigned.add(assignVariant({ experimentId: "exp-1", subjectKey: `user-${i}`, variants }));
    }
    expect(assigned.size).toBe(3);
  });

  it("throws rather than silently assigning to a nonexistent variant when the list is empty", () => {
    expect(() => assignVariant({ experimentId: "exp-1", subjectKey: "user-1", variants: [] })).toThrow();
  });
});

describe("computeExperimentResult", () => {
  const control: ExperimentVariant = {
    id: "v-control",
    experimentId: "exp-1",
    kind: "CONTROL",
    label: "Control",
    description: null,
    configSnapshot: {},
    configHash: "abc",
    createdAt: "2026-08-01T00:00:00.000Z",
  };
  const candidate: ExperimentVariant = { ...control, id: "v-candidate", kind: "CANDIDATE", label: "Candidate" };

  function observation(variantId: string, outcome: "CORRECT" | "INCORRECT" | "FLAT" | null): ExperimentObservation {
    return {
      id: `obs-${Math.random()}`,
      experimentId: "exp-1",
      variantId,
      subjectKey: `subj-${Math.random()}`,
      decisionRef: {},
      outcomeRef: outcome ? { directionOutcome: outcome } : null,
      observedAt: "2026-08-15T00:00:00.000Z",
    };
  }

  it("computes win/loss/neutral counts and a hit rate per variant", () => {
    const observations = [
      observation("v-control", "CORRECT"),
      observation("v-control", "CORRECT"),
      observation("v-control", "INCORRECT"),
      observation("v-control", "FLAT"),
      observation("v-control", null), // unresolved — never counted as a loss
    ];
    const result = computeExperimentResult({
      experimentId: "exp-1",
      variants: [control],
      observations,
      now: "2026-08-15T12:00:00.000Z",
    });
    const controlResult = result.variants[0];
    expect(controlResult.sampleCount).toBe(5);
    expect(controlResult.resolvedCount).toBe(4);
    expect(controlResult.unresolvedCount).toBe(1);
    expect(controlResult.winCount).toBe(2);
    expect(controlResult.lossCount).toBe(1);
    expect(controlResult.neutralCount).toBe(1);
    expect(controlResult.hitRatePercent).toBeCloseTo((2 / 3) * 100);
  });

  it("flags belowMinimumSampleSize honestly and includes every variant even with zero observations", () => {
    const result = computeExperimentResult({
      experimentId: "exp-1",
      variants: [control, candidate],
      observations: [observation("v-control", "CORRECT")],
      now: "2026-08-15T12:00:00.000Z",
    });
    expect(result.variants).toHaveLength(2);
    const candidateResult = result.variants.find((v) => v.variantId === "v-candidate")!;
    expect(candidateResult.sampleCount).toBe(0);
    expect(candidateResult.hitRatePercent).toBeNull();
    expect(candidateResult.belowMinimumSampleSize).toBe(true);
  });

  it("only stops flagging belowMinimumSampleSize once resolvedCount reaches the real minimum", () => {
    const observations = Array.from({ length: MIN_SAMPLE_SIZE_FOR_RESULT }, () => observation("v-control", "CORRECT"));
    const result = computeExperimentResult({
      experimentId: "exp-1",
      variants: [control],
      observations,
      now: "2026-08-15T12:00:00.000Z",
    });
    expect(result.variants[0].belowMinimumSampleSize).toBe(false);
  });

  it("never fabricates a win/loss from an unresolved observation", () => {
    const result = computeExperimentResult({
      experimentId: "exp-1",
      variants: [control],
      observations: [observation("v-control", null), observation("v-control", null)],
      now: "2026-08-15T12:00:00.000Z",
    });
    expect(result.variants[0].winCount).toBe(0);
    expect(result.variants[0].lossCount).toBe(0);
    expect(result.variants[0].hitRatePercent).toBeNull();
  });
});

describe("isMutable", () => {
  it("only DRAFT is mutable", () => {
    expect(isMutable("DRAFT")).toBe(true);
    for (const status of ["READY", "RUNNING", "PAUSED", "COMPLETE", "CANCELLED"]) {
      expect(isMutable(status)).toBe(false);
    }
  });
});
