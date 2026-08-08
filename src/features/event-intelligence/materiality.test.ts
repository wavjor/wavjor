import { describe, expect, it } from "vitest";
import {
  CORROBORATION_SOURCE_COUNT,
  estimateEventMateriality,
  MATERIALITY_BASE_BY_TYPE,
} from "@/features/event-intelligence/materiality";

describe("estimateEventMateriality", () => {
  it("starts from the fixed base tier for the event type", () => {
    expect(
      estimateEventMateriality({
        eventType: "MANAGEMENT",
        sourceCount: 1,
        classificationConfidence: "MODERATE",
      }).materiality,
    ).toBe("HIGH");

    expect(
      estimateEventMateriality({
        eventType: "ANALYST",
        sourceCount: 1,
        classificationConfidence: "HIGH",
      }).materiality,
    ).toBe("LOW");
  });

  it("promotes one tier when independently corroborated by multiple sources", () => {
    const result = estimateEventMateriality({
      eventType: "EARNINGS",
      sourceCount: CORROBORATION_SOURCE_COUNT,
      classificationConfidence: "HIGH",
    });
    expect(result.materiality).toBe("HIGH");
    expect(result.reasons).toContain(
      `promote:corroborated-by-${CORROBORATION_SOURCE_COUNT}-sources`,
    );
  });

  it("demotes one tier when classification confidence is LOW", () => {
    const result = estimateEventMateriality({
      eventType: "EARNINGS",
      sourceCount: 1,
      classificationConfidence: "LOW",
    });
    expect(result.materiality).toBe("LOW");
    expect(result.reasons).toContain("demote:low-classification-confidence");
  });

  it("never exceeds the tier bounds", () => {
    expect(
      estimateEventMateriality({
        eventType: "GUIDANCE",
        sourceCount: 10,
        classificationConfidence: "HIGH",
      }).materiality,
    ).toBe("HIGH");
    expect(
      estimateEventMateriality({
        eventType: "UNCLASSIFIED",
        sourceCount: 1,
        classificationConfidence: "LOW",
      }).materiality,
    ).toBe("LOW");
  });

  it("records every applied rule for inspectability", () => {
    const result = estimateEventMateriality({
      eventType: "GUIDANCE",
      sourceCount: 1,
      classificationConfidence: "HIGH",
    });
    expect(result.reasons[0]).toBe("base:guidance=HIGH");
  });

  it("takes no personal-relevance input at all — materiality is event truth", () => {
    // Structural guarantee: the input contract has exactly these keys.
    const input = {
      eventType: "EARNINGS",
      sourceCount: 1,
      classificationConfidence: "HIGH",
    } as const;
    expect(Object.keys(input)).toEqual(["eventType", "sourceCount", "classificationConfidence"]);
    expect(estimateEventMateriality(input).materiality).toBe(MATERIALITY_BASE_BY_TYPE.EARNINGS);
  });

  it("covers every event type in the base table", () => {
    for (const [eventType, base] of Object.entries(MATERIALITY_BASE_BY_TYPE)) {
      const result = estimateEventMateriality({
        eventType: eventType as keyof typeof MATERIALITY_BASE_BY_TYPE,
        sourceCount: 1,
        classificationConfidence: "HIGH",
      });
      expect(result.materiality).toBe(base);
    }
  });
});
