import { describe, expect, it } from "vitest";
import { assertNoPersonalFields } from "@/features/master-brain/global/global-guard";

describe("assertNoPersonalFields", () => {
  it("passes through a genuinely global-shaped input unchanged", () => {
    const input = { symbol: "AAPL", direction: "POSITIVE", evidence: [{ evidenceId: "e1" }] };
    expect(assertNoPersonalFields(input)).toBe(input);
  });

  it("throws when a top-level personal field is present", () => {
    expect(() => assertNoPersonalFields({ symbol: "AAPL", userId: "u1" })).toThrow(/userId/);
  });

  it("throws when a personal field is nested inside an object", () => {
    expect(() => assertNoPersonalFields({ symbol: "AAPL", context: { holdings: [] } })).toThrow(
      /holdings/,
    );
  });

  it("throws when a personal field is nested inside an array of objects", () => {
    expect(() =>
      assertNoPersonalFields({ items: [{ symbol: "AAPL" }, { cashBalance: 100 }] }),
    ).toThrow(/cashBalance/);
  });

  it.each(["user_id", "portfolioWeightPercent", "riskProfile", "watchlistSymbols"])(
    "flags %s",
    (field) => {
      expect(() => assertNoPersonalFields({ [field]: "x" })).toThrow();
    },
  );
});
