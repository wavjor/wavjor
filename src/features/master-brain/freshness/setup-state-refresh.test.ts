import { describe, expect, it } from "vitest";
import { decideSetupStateRefresh } from "@/features/master-brain/freshness/setup-state-refresh";

function buildSetup(evaluatedAt: string) {
  return {
    version: {
      schemaVersion: 1,
      engine: "test",
      engineVersion: 1,
      evaluatedAt,
      sourceStateIds: [],
      supersedesStateId: null,
    },
  };
}

describe("decideSetupStateRefresh", () => {
  it("reads persisted when well within the default 15-minute threshold", () => {
    const decision = decideSetupStateRefresh(
      buildSetup("2026-08-19T12:00:00.000Z"),
      "2026-08-19T12:05:00.000Z",
    );
    expect(decision.action).toBe("READ_PERSISTED");
  });

  it("prioritizes reevaluation once the setup's own evaluatedAt is older than the given cadence", () => {
    const decision = decideSetupStateRefresh(
      buildSetup("2026-08-19T12:00:00.000Z"),
      "2026-08-19T12:20:00.000Z",
      15,
    );
    expect(decision.action).toBe("PRIORITY_REEVALUATE");
  });

  it("respects a caller-supplied cadence different from the default", () => {
    const decision = decideSetupStateRefresh(
      buildSetup("2026-08-19T12:00:00.000Z"),
      "2026-08-19T12:20:00.000Z",
      60,
    );
    expect(decision.action).toBe("READ_PERSISTED");
  });
});
