import { describe, expect, it } from "vitest";
import { applyStability } from "@/features/human-action-engine/stability";
import { buildThesisContext, buildThesisHealth } from "@/features/human-action-engine/test-fixtures";
import type { HumanActionDecisionSnapshot } from "@/features/human-action-engine/types";

function snapshot(action: HumanActionDecisionSnapshot["action"]): HumanActionDecisionSnapshot {
  return {
    assetSymbol: "NVDA",
    action,
    confidence: "HIGH",
    urgency: "LOW",
    thesisHealthScore: 82,
    thesisHealthState: "STRONG",
    observedAt: "2026-08-14T11:00:00.000Z",
    version: 1,
  };
}

describe("applyStability", () => {
  it("passes through the raw action when there is no previous snapshot", () => {
    const result = applyStability("HOLD", false, buildThesisContext(), null);
    expect(result).toEqual({ action: "HOLD", stabilityHeld: false });
  });

  it("passes through when the raw action matches the previous one (no flip to suppress)", () => {
    const result = applyStability("HOLD", false, buildThesisContext(), snapshot("HOLD"));
    expect(result).toEqual({ action: "HOLD", stabilityHeld: false });
  });

  it("holds the previous action when the raw action flips on a MINOR-materiality tick", () => {
    const context = buildThesisContext({ health: buildThesisHealth({ materiality: "MINOR" }) });
    const result = applyStability("CONSIDER_REDUCING", false, context, snapshot("HOLD"));
    expect(result).toEqual({ action: "HOLD", stabilityHeld: true });
  });

  it("prevents HOLD -> REDUCE -> HOLD -> REDUCE flip-flop across repeated MINOR ticks", () => {
    const context = buildThesisContext({ health: buildThesisHealth({ materiality: "MINOR" }) });
    let previous = snapshot("HOLD");
    for (let i = 0; i < 4; i += 1) {
      const flip = i % 2 === 0 ? "CONSIDER_REDUCING" : "HOLD";
      const result = applyStability(flip, false, context, previous);
      expect(result.action).toBe("HOLD");
      previous = { ...previous, action: result.action };
    }
  });

  it("allows the flip through on a MEANINGFUL or MAJOR materiality tick", () => {
    const meaningful = buildThesisContext({ health: buildThesisHealth({ materiality: "MEANINGFUL" }) });
    const result = applyStability("CONSIDER_REDUCING", false, meaningful, snapshot("HOLD"));
    expect(result).toEqual({ action: "CONSIDER_REDUCING", stabilityHeld: false });
  });

  it("a critical override always bypasses stability, even on a MINOR tick", () => {
    const context = buildThesisContext({ health: buildThesisHealth({ materiality: "MINOR" }) });
    const result = applyStability("CONSIDER_SELLING", true, context, snapshot("HOLD"));
    expect(result).toEqual({ action: "CONSIDER_SELLING", stabilityHeld: false });
  });
});
