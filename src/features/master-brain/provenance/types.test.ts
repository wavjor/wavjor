import { describe, expect, it } from "vitest";
import { isRootStage } from "@/features/master-brain/provenance/types";
import type { ProvenanceChain, ProvenanceStage } from "@/features/master-brain/provenance/types";

function buildStage(overrides: Partial<ProvenanceStage> = {}): ProvenanceStage {
  return {
    kind: "PROVIDER_OBSERVATION",
    stateId: "obs:1",
    derivedFrom: [],
    producedAt: "2026-08-19T10:00:00.000Z",
    ...overrides,
  };
}

describe("isRootStage", () => {
  it("is true for a PROVIDER_OBSERVATION with no upstream refs", () => {
    expect(isRootStage(buildStage())).toBe(true);
  });

  it("is false for a stage with an upstream reference, even if kind is PROVIDER_OBSERVATION", () => {
    expect(isRootStage(buildStage({ derivedFrom: ["obs:0"] }))).toBe(false);
  });

  it("is false for a non-observation stage", () => {
    expect(isRootStage(buildStage({ kind: "DERIVED_FEATURE" }))).toBe(false);
  });
});

describe("ProvenanceChain — structured, machine-readable, never prose", () => {
  it("traces a full chain from raw observation to Final Human Action", () => {
    const chain: ProvenanceChain = {
      finalStateId: "human-action-decision:user-1:AAPL:v3",
      stages: [
        buildStage({ kind: "PROVIDER_OBSERVATION", stateId: "obs:fmp:AAPL:2026-08-19" }),
        buildStage({
          kind: "DERIVED_FEATURE",
          stateId: "feature:momentum:AAPL",
          derivedFrom: ["obs:fmp:AAPL:2026-08-19"],
        }),
        buildStage({
          kind: "SETUP_STATE",
          stateId: "signal:sig:asset:AAPL",
          derivedFrom: ["feature:momentum:AAPL"],
        }),
        buildStage({
          kind: "FINAL_HUMAN_ACTION",
          stateId: "human-action-decision:user-1:AAPL:v3",
          derivedFrom: ["signal:sig:asset:AAPL"],
        }),
      ],
    };

    // Every non-root stage references an upstream stage that genuinely
    // exists in the chain — no dangling/fabricated reference.
    const stateIds = new Set(chain.stages.map((stage) => stage.stateId));
    for (const stage of chain.stages) {
      if (isRootStage(stage)) continue;
      for (const ref of stage.derivedFrom) {
        expect(stateIds.has(ref)).toBe(true);
      }
    }

    expect(chain.stages.at(-1)!.stateId).toBe(chain.finalStateId);
  });
});
