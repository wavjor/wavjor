import { describe, expect, it } from "vitest";
import { presentSizingGuidance } from "@/features/position-sizing/presentation";

describe("presentSizingGuidance", () => {
  it("returns null for NOT_APPLICABLE_FOR_ACTION (no sizing UI needed at all)", () => {
    expect(presentSizingGuidance({ availability: "NOT_APPLICABLE_FOR_ACTION" })).toBeNull();
  });

  it("explains unavailable capital in plain English, naming the real missing input", () => {
    const presentation = presentSizingGuidance({
      availability: "UNAVAILABLE_CAPITAL_UNKNOWN",
      reasons: ["sizing:capital-status-unknown"],
    });
    expect(presentation?.explanation).toBe(
      "Unavailable because your deployable capital isn't currently set.",
    );
  });

  it("explains a small band citing the real concentration reason", () => {
    const presentation = presentSizingGuidance({
      availability: "AVAILABLE",
      direction: "INCREASE",
      band: "DO_NOT_INCREASE",
      reasons: ["sizing:position-already-high-exposure"],
    });
    expect(presentation?.explanation).toContain("already a large share of your portfolio");
  });

  it("joins multiple reasons into one readable sentence", () => {
    const presentation = presentSizingGuidance({
      availability: "AVAILABLE",
      direction: "INCREASE",
      band: "SMALL",
      reasons: ["sizing:early-or-low-confidence-setup", "sizing:risk-fit-mismatch"],
    });
    expect(presentation?.explanation).toBe(
      "Small because the setup is still early or confidence is low, and this doesn't fit your stated risk profile.",
    );
  });

  it("presents a reduce band distinctly from an increase band", () => {
    const presentation = presentSizingGuidance({
      availability: "AVAILABLE",
      direction: "DECREASE",
      band: "MEANINGFUL_REDUCTION",
      reasons: ["sizing:reduce-urgency-critical"],
    });
    expect(presentation?.label).toBe("Meaningful reduction");
  });
});
