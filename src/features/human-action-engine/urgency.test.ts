import { describe, expect, it } from "vitest";
import { computeUrgency } from "@/features/human-action-engine/urgency";
import { buildThesisContext, buildThesisHealth } from "@/features/human-action-engine/test-fixtures";

describe("computeUrgency", () => {
  it("a critical override is always CRITICAL urgency, regardless of action", () => {
    expect(computeUrgency("CONSIDER_SELLING", buildThesisContext(), true)).toBe("CRITICAL");
    expect(computeUrgency("HOLD", buildThesisContext(), true)).toBe("CRITICAL");
  });

  it("CONSIDER_SELLING without rapid deterioration is HIGH, not CRITICAL", () => {
    const context = buildThesisContext({ health: buildThesisHealth({ state: "WEAK", rapidDeterioration: false }) });
    expect(computeUrgency("CONSIDER_SELLING", context, false)).toBe("HIGH");
  });

  it("CONSIDER_SELLING with rapid deterioration (no override flag) is CRITICAL", () => {
    const context = buildThesisContext({ health: buildThesisHealth({ state: "WEAK", rapidDeterioration: true }) });
    expect(computeUrgency("CONSIDER_SELLING", context, false)).toBe("CRITICAL");
  });

  it("CONSIDER_REDUCING is MEDIUM by default, HIGH when rapidly deteriorating", () => {
    const stable = buildThesisContext({ health: buildThesisHealth({ trend: "DETERIORATING" }) });
    const rapid = buildThesisContext({ health: buildThesisHealth({ trend: "RAPIDLY_DETERIORATING" }) });
    expect(computeUrgency("CONSIDER_REDUCING", stable, false)).toBe("MEDIUM");
    expect(computeUrgency("CONSIDER_REDUCING", rapid, false)).toBe("HIGH");
  });

  it("urgency is not purely a function of the action label — same action, different urgency", () => {
    const low = computeUrgency("CONSIDER_SELLING", buildThesisContext({ health: buildThesisHealth({ rapidDeterioration: false }) }), false);
    const high = computeUrgency("CONSIDER_SELLING", buildThesisContext(), true);
    expect(low).not.toBe(high);
  });

  it("CONSIDER_BUYING/CONSIDER_ADDING are LOW urgency", () => {
    expect(computeUrgency("CONSIDER_BUYING", buildThesisContext(), false)).toBe("LOW");
    expect(computeUrgency("CONSIDER_ADDING", buildThesisContext(), false)).toBe("LOW");
  });

  it("HOLD/WAIT/NO_ACTION_NEEDED are LOW urgency absent an override", () => {
    expect(computeUrgency("HOLD", buildThesisContext(), false)).toBe("LOW");
    expect(computeUrgency("WAIT", buildThesisContext(), false)).toBe("LOW");
    expect(computeUrgency("NO_ACTION_NEEDED", buildThesisContext(), false)).toBe("LOW");
  });
});
