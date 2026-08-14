import { describe, expect, it } from "vitest";
import { reconcileWithTechnicalGuidance } from "@/features/human-action-engine/technical-compat";

describe("reconcileWithTechnicalGuidance", () => {
  it("no conflict when the human action is within the technical guidance's compatible set", () => {
    const result = reconcileWithTechnicalGuidance("WAIT", "WAIT_FOR_CONFIRMATION", false);
    expect(result).toEqual({ action: "WAIT", technicalConflict: false });
  });

  it("downgrades CONSIDER_BUYING to WAIT on a strong, non-critical conflict (technical=NO_ACTION)", () => {
    const result = reconcileWithTechnicalGuidance("CONSIDER_BUYING", "NO_ACTION", false);
    expect(result.action).toBe("WAIT");
    expect(result.technicalConflict).toBe(true);
  });

  it("downgrades CONSIDER_ADDING to HOLD on conflict (technical=NO_ACTION)", () => {
    const result = reconcileWithTechnicalGuidance("CONSIDER_ADDING", "NO_ACTION", false);
    expect(result.action).toBe("HOLD");
    expect(result.technicalConflict).toBe(true);
  });

  it("Technical MONITOR + Human HOLD is compatible", () => {
    const result = reconcileWithTechnicalGuidance("HOLD", "MONITOR", false);
    expect(result.technicalConflict).toBe(false);
  });

  it("Technical REVIEW_POSITION + Human CONSIDER_REDUCING is compatible", () => {
    const result = reconcileWithTechnicalGuidance("CONSIDER_REDUCING", "REVIEW_POSITION", false);
    expect(result.technicalConflict).toBe(false);
  });

  it("a critical override on CONSIDER_SELLING is never downgraded, even against technical=NO_ACTION", () => {
    const result = reconcileWithTechnicalGuidance("CONSIDER_SELLING", "NO_ACTION", true);
    expect(result.action).toBe("CONSIDER_SELLING");
    expect(result.technicalConflict).toBe(true); // still flagged for observability, never silently hidden
  });

  it("a conflicting CONSIDER_REDUCING (no defined downgrade target) is flagged but not silently changed", () => {
    const result = reconcileWithTechnicalGuidance("CONSIDER_REDUCING", "NO_ACTION", false);
    expect(result.action).toBe("CONSIDER_REDUCING");
    expect(result.technicalConflict).toBe(true);
  });
});
