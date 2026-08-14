import { describe, expect, it } from "vitest";
import { buildDecisionTransitionPresentation } from "@/features/decision-tracking/presentation";
import { compareDecisionSnapshots } from "@/features/decision-tracking/transition";
import { buildDecision, buildDecisionSnapshotFixture } from "@/features/decision-tracking/test-fixtures";

describe("buildDecisionTransitionPresentation", () => {
  it("is null for a non-material transition — never renders a false 'changed' card", () => {
    const previous = buildDecisionSnapshotFixture({ action: "HOLD", version: 1 });
    const current = buildDecisionSnapshotFixture({ action: "HOLD", version: 2 });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    expect(buildDecisionTransitionPresentation(transition)).toBeNull();
  });

  it("never renders a raw HumanAction enum — only plain-language labels", () => {
    const previous = buildDecisionSnapshotFixture({ action: "HOLD", version: 1 });
    const current = buildDecisionSnapshotFixture({ action: "CONSIDER_REDUCING", version: 2 });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    const presentation = buildDecisionTransitionPresentation(transition);
    expect(presentation).not.toBeNull();
    expect(presentation!.subheadline).toBe("Hold → Consider reducing");
    expect(presentation!.subheadline).not.toMatch(/[A-Z_]{4,}/);
  });

  it("labels a recovery transition distinctly from a plain change", () => {
    const previous = buildDecisionSnapshotFixture({ action: "CONSIDER_REDUCING", version: 1, thesisHealthState: "FRAGILE" });
    const current = buildDecisionSnapshotFixture({ action: "HOLD", version: 2, thesisHealthState: "HEALTHY", thesisHealthScore: 76 });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });
    const presentation = buildDecisionTransitionPresentation(transition);
    expect(presentation!.headline).toBe("Decision recovered");
  });
});
