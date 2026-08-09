import { describe, expect, it } from "vitest";
import { assessRadar } from "@/features/radar-engine/assessment";
import { deriveRadarArea, deriveRadarRelevance } from "@/features/radar-engine/relevance";
import {
  buildRadarEvaluatorSignal,
  buildRadarFusedSituation,
  buildRadarInput,
} from "@/features/radar-engine/test-fixtures";

describe("radar relevance", () => {
  it("owned asset outranks an unrelated generic fact", () => {
    const owned = deriveRadarRelevance({
      primarySymbol: "AAPL",
      affectedAssets: ["AAPL"],
      direction: "NEGATIVE",
      holdings: [{ symbol: "AAPL", weightPercent: 10 }],
      watchlistSymbols: [],
      evaluatorSignals: [],
    });
    const generic = deriveRadarRelevance({
      primarySymbol: "XYZ",
      affectedAssets: ["XYZ"],
      direction: "NEGATIVE",
      holdings: [{ symbol: "AAPL", weightPercent: 10 }],
      watchlistSymbols: [],
      evaluatorSignals: [],
    });
    expect(owned.tier).toBe("OWNED");
    expect(generic.tier).toBe("NONE");
    expect(owned.personalImpact).toBeGreaterThan(generic.personalImpact);
  });

  it("watchlist membership makes an asset relevant", () => {
    const relevance = deriveRadarRelevance({
      primarySymbol: "MSFT",
      affectedAssets: ["MSFT"],
      direction: "NEGATIVE",
      holdings: [],
      watchlistSymbols: ["msft"],
      evaluatorSignals: [],
    });
    expect(relevance.tier).toBe("WATCHLIST");
    expect(deriveRadarArea(relevance.tier)).toBe("PORTFOLIO_IMPACT");
  });

  it("portfolio concentration and high exposure raise personal impact for owned assets", () => {
    const base = deriveRadarRelevance({
      primarySymbol: "AAPL",
      affectedAssets: ["AAPL"],
      direction: "POSITIVE",
      holdings: [{ symbol: "AAPL", weightPercent: 10 }],
      watchlistSymbols: [],
      evaluatorSignals: [],
    });
    const exposed = deriveRadarRelevance({
      primarySymbol: "AAPL",
      affectedAssets: ["AAPL"],
      direction: "POSITIVE",
      holdings: [{ symbol: "AAPL", weightPercent: 25 }],
      watchlistSymbols: [],
      evaluatorSignals: [buildRadarEvaluatorSignal()],
    });
    expect(exposed.personalImpact).toBeGreaterThan(base.personalImpact);
    expect(exposed.reasons).toContain("relevance:portfolio-concentration-active");
  });

  it("a macro/sector situation affecting held assets gets direct relevance", () => {
    const relevance = deriveRadarRelevance({
      primarySymbol: null,
      affectedAssets: ["AAPL", "MSFT"],
      direction: "NEGATIVE",
      holdings: [{ symbol: "AAPL", weightPercent: 15 }],
      watchlistSymbols: [],
      evaluatorSignals: [],
    });
    expect(relevance.tier).toBe("OWNED");
    expect(relevance.reasons).toContain("relevance:affects-held-assets=AAPL");
  });

  it("unowned asset with a positive read is an OPPORTUNITY — worth watching, never a buy", () => {
    const relevance = deriveRadarRelevance({
      primarySymbol: "NVDA",
      affectedAssets: ["NVDA"],
      direction: "POSITIVE",
      holdings: [],
      watchlistSymbols: [],
      evaluatorSignals: [],
    });
    expect(relevance.tier).toBe("OPPORTUNITY");
    expect(deriveRadarArea(relevance.tier)).toBe("OPPORTUNITY");
  });

  it("market-wide context with no personal connection stays GENERAL → WORLD", () => {
    const relevance = deriveRadarRelevance({
      primarySymbol: null,
      affectedAssets: [],
      direction: "NEGATIVE",
      holdings: [{ symbol: "AAPL", weightPercent: 10 }],
      watchlistSymbols: [],
      evaluatorSignals: [],
    });
    expect(relevance.tier).toBe("GENERAL");
    expect(deriveRadarArea(relevance.tier)).toBe("WORLD");
  });

  it("personalization changes relevance and routing but NEVER situation truth or identity", () => {
    const base = buildRadarInput({ situations: [buildRadarFusedSituation()] });
    const [unowned] = assessRadar(base);
    const [owned] = assessRadar({
      ...base,
      holdings: [{ symbol: "AAPL", weightPercent: 25 }],
      evaluatorSignals: [buildRadarEvaluatorSignal()],
    });

    // Truth is identical.
    expect(owned.radarSituationId).toBe(unowned.radarSituationId);
    expect(owned.identityKey).toBe(unowned.identityKey);
    expect(owned.direction).toBe(unowned.direction);
    expect(owned.magnitude).toEqual(unowned.magnitude);
    expect(owned.evidence).toEqual(unowned.evidence);
    expect(owned.freshness).toBe(unowned.freshness);
    expect(owned.provenance).toBe(unowned.provenance);
    // Only the personal layer differs.
    expect(owned.relevance.tier).not.toBe(unowned.relevance.tier);
    expect(owned.area).not.toBe(unowned.area);
  });
});
