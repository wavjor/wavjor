import { describe, expect, it } from "vitest";
import { fromHistoricalBehavior } from "@/features/evidence-engine/adapters/historical-behavior-evidence";

describe("fromHistoricalBehavior", () => {
  it("always returns an empty array — architectural stub, no backing data source yet", () => {
    expect(fromHistoricalBehavior()).toEqual([]);
  });
});
