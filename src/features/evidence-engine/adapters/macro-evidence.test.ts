import { describe, expect, it } from "vitest";
import { fromMacroFacts } from "@/features/evidence-engine/adapters/macro-evidence";
import { buildMacroFact, FIXTURE_NOW } from "@/features/evidence-engine/test-fixtures";

describe("fromMacroFacts", () => {
  it("always assigns NEUTRAL direction — never a market direction claim", () => {
    const items = fromMacroFacts([buildMacroFact(), buildMacroFact({ factType: "FED_FUNDS_RATE", value: 4.5 })], FIXTURE_NOW);
    expect(items.every((item) => item.direction === "NEUTRAL")).toBe(true);
  });

  it("scopes every item to MACRO with no assetSymbol", () => {
    const [item] = fromMacroFacts([buildMacroFact()], FIXTURE_NOW);
    expect(item.scope).toBe("MACRO");
    expect(item.assetSymbol).toBeNull();
  });

  it("assigns family MACRO", () => {
    const [item] = fromMacroFacts([buildMacroFact()], FIXTURE_NOW);
    expect(item.family).toBe("MACRO");
  });

  it("preserves the fact's real provenance and isSimulated", () => {
    const [item] = fromMacroFacts([buildMacroFact({ provenance: "FALLBACK", isSimulated: true })], FIXTURE_NOW);
    expect(item.provenance).toBe("FALLBACK");
    expect(item.isSimulated).toBe(true);
  });

  it("gives HIGH reliability for a LIVE FRED fact", () => {
    const [item] = fromMacroFacts([buildMacroFact({ provenance: "LIVE" })], FIXTURE_NOW);
    expect(item.reliability).toBe("HIGH");
  });

  it("includes the real value in the summary", () => {
    const [item] = fromMacroFacts([buildMacroFact({ value: 2.9, unit: "PERCENT" })], FIXTURE_NOW);
    expect(item.summary).toContain("2.9");
  });
});
