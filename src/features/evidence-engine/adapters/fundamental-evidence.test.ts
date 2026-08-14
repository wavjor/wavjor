import { describe, expect, it } from "vitest";
import { fromCompanyFacts } from "@/features/evidence-engine/adapters/fundamental-evidence";
import { buildCompanyFact, FIXTURE_NOW } from "@/features/evidence-engine/test-fixtures";

describe("fromCompanyFacts", () => {
  it("gives REVENUE_GROWTH a SUPPORTIVE direction when positive", () => {
    const [item] = fromCompanyFacts([buildCompanyFact({ factType: "REVENUE_GROWTH", value: 12 })], FIXTURE_NOW);
    expect(item.direction).toBe("SUPPORTIVE");
  });

  it("gives REVENUE_GROWTH a CONTRADICTORY direction when negative", () => {
    const [item] = fromCompanyFacts([buildCompanyFact({ factType: "REVENUE_GROWTH", value: -5 })], FIXTURE_NOW);
    expect(item.direction).toBe("CONTRADICTORY");
  });

  it("gives PROFIT_MARGIN a directional read too", () => {
    const [item] = fromCompanyFacts(
      [buildCompanyFact({ factType: "PROFIT_MARGIN", value: 22, assetSymbol: "NVDA" })],
      FIXTURE_NOW,
    );
    expect(item.direction).toBe("SUPPORTIVE");
  });

  it("gives every other numeric fact type a NEUTRAL, context-only direction", () => {
    const [item] = fromCompanyFacts([buildCompanyFact({ factType: "MARKET_CAP", value: 3_000_000_000_000 })], FIXTURE_NOW);
    expect(item.direction).toBe("NEUTRAL");
  });

  it("gives text-valued fact types (SECTOR/INDUSTRY) a NEUTRAL direction", () => {
    const [item] = fromCompanyFacts(
      [buildCompanyFact({ factType: "SECTOR", value: "Technology" } as never)],
      FIXTURE_NOW,
    );
    expect(item.direction).toBe("NEUTRAL");
    expect(item.summary).toContain("Technology");
  });

  it("marks reliability MEDIUM when the fact is simulated (FALLBACK)", () => {
    const [item] = fromCompanyFacts([buildCompanyFact({ isSimulated: true })], FIXTURE_NOW);
    expect(item.reliability).toBe("MEDIUM");
    expect(item.provenance).toBe("FALLBACK");
  });

  it("marks reliability HIGH when not simulated (LIVE)", () => {
    const [item] = fromCompanyFacts([buildCompanyFact({ isSimulated: false })], FIXTURE_NOW);
    expect(item.reliability).toBe("HIGH");
    expect(item.provenance).toBe("LIVE");
  });

  it("scopes every item to ASSET with the fact's own assetSymbol", () => {
    const [item] = fromCompanyFacts([buildCompanyFact({ assetSymbol: "MSFT" })], FIXTURE_NOW);
    expect(item.scope).toBe("ASSET");
    expect(item.assetSymbol).toBe("MSFT");
  });

  it("keeps family FUNDAMENTAL for every fact type", () => {
    const items = fromCompanyFacts(
      [buildCompanyFact({ factType: "REVENUE_GROWTH" }), buildCompanyFact({ factType: "SECTOR", value: "Tech" } as never)],
      FIXTURE_NOW,
    );
    expect(items.every((item) => item.family === "FUNDAMENTAL")).toBe(true);
  });
});
