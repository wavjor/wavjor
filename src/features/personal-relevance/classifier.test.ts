import { describe, expect, it } from "vitest";
import { assessPersonalRelevance } from "@/features/personal-relevance/classifier";
import {
  buildPersonalRelevanceHolding,
  buildPersonalRelevanceInput,
  buildPersonalRelevanceProfile,
} from "@/features/personal-relevance/test-fixtures";

describe("personal-relevance/classifier — assessPersonalRelevance", () => {
  it("1. a held symbol is DIRECTLY_AFFECTS_YOU, carrying its real portfolio weight", () => {
    const result = assessPersonalRelevance(
      buildPersonalRelevanceInput({
        holdings: [buildPersonalRelevanceHolding({ symbol: "AAPL", weightPercent: 12.5 })],
      }),
    );
    expect(result.relevanceClass).toBe("DIRECTLY_AFFECTS_YOU");
    expect(result.isHeld).toBe(true);
    expect(result.portfolioWeightPercent).toBe(12.5);
    expect(result.reasonCodes).toContain("relevance:held-position");
  });

  it("2. a watchlisted (not held) symbol is RELEVANT_TO_YOU", () => {
    const result = assessPersonalRelevance(
      buildPersonalRelevanceInput({ holdings: [], watchlistSymbols: ["AAPL"] }),
    );
    expect(result.relevanceClass).toBe("RELEVANT_TO_YOU");
    expect(result.isHeld).toBe(false);
    expect(result.isWatchlisted).toBe(true);
    expect(result.portfolioWeightPercent).toBe(0);
  });

  it("3. Scenario A — an unowned, unwatchlisted, qualifying candidate (e.g. NVDA never held) is a discoverable BROADER_OPPORTUNITY, never hidden", () => {
    const result = assessPersonalRelevance(
      buildPersonalRelevanceInput({
        primarySymbol: "NVDA",
        affectedAssets: ["NVDA"],
        holdings: [],
        watchlistSymbols: [],
        isQualifyingOpportunity: true,
      }),
    );
    expect(result.relevanceClass).toBe("BROADER_OPPORTUNITY");
  });

  it("4. a non-qualifying, unowned situation is MARKET_WIDE, not a fabricated opportunity", () => {
    const result = assessPersonalRelevance(
      buildPersonalRelevanceInput({
        holdings: [],
        watchlistSymbols: [],
        isQualifyingOpportunity: false,
      }),
    );
    expect(result.relevanceClass).toBe("MARKET_WIDE");
  });

  it("5. a sector/macro situation with no primarySymbol is always MARKET_WIDE, even if flagged as qualifying", () => {
    const result = assessPersonalRelevance(
      buildPersonalRelevanceInput({
        primarySymbol: null,
        affectedAssets: [],
        isQualifyingOpportunity: true,
      }),
    );
    expect(result.relevanceClass).toBe("MARKET_WIDE");
    expect(result.reasonCodes).toContain("relevance:no-primary-asset");
  });

  it("6. held ownership always outranks watchlist membership when both match", () => {
    const result = assessPersonalRelevance(
      buildPersonalRelevanceInput({
        holdings: [buildPersonalRelevanceHolding({ symbol: "AAPL" })],
        watchlistSymbols: ["AAPL"],
      }),
    );
    expect(result.relevanceClass).toBe("DIRECTLY_AFFECTS_YOU");
  });

  it("7. Scenario E — a high-quality opportunity incompatible with a CONSERVATIVE profile stays visible as BROADER_OPPORTUNITY, flagged NOT_ALIGNED_WITH_YOUR_RISK_PROFILE, never hidden", () => {
    const result = assessPersonalRelevance(
      buildPersonalRelevanceInput({
        primarySymbol: "BTC",
        affectedAssets: ["BTC"],
        holdings: [],
        watchlistSymbols: [],
        isQualifyingOpportunity: true,
        magnitudeBand: "HIGH",
        profile: buildPersonalRelevanceProfile({ riskProfile: "CONSERVATIVE" }),
      }),
    );
    expect(result.relevanceClass).toBe("BROADER_OPPORTUNITY");
    expect(result.riskAlignment).toBe("NOT_ALIGNED_WITH_YOUR_RISK_PROFILE");
  });

  it("8. the same crypto opportunity is ALIGNED for an AGGRESSIVE profile — risk tolerance changes alignment, never the opportunity's visibility/class", () => {
    const result = assessPersonalRelevance(
      buildPersonalRelevanceInput({
        primarySymbol: "BTC",
        affectedAssets: ["BTC"],
        holdings: [],
        watchlistSymbols: [],
        isQualifyingOpportunity: true,
        magnitudeBand: "HIGH",
        profile: buildPersonalRelevanceProfile({ riskProfile: "AGGRESSIVE" }),
      }),
    );
    expect(result.relevanceClass).toBe("BROADER_OPPORTUNITY");
    expect(result.riskAlignment).toBe("ALIGNED");
  });

  it("9. a held equity position at MEDIUM tier stays ALIGNED for a CONSERVATIVE profile unless magnitude is also HIGH", () => {
    const result = assessPersonalRelevance(
      buildPersonalRelevanceInput({
        holdings: [buildPersonalRelevanceHolding({ symbol: "AAPL", assetType: "equity" })],
        magnitudeBand: "MEDIUM",
        profile: buildPersonalRelevanceProfile({ riskProfile: "CONSERVATIVE" }),
      }),
    );
    expect(result.riskAlignment).toBe("ALIGNED");
  });

  it("10. risk alignment is UNKNOWN (never guessed ALIGNED) for a MARKET_WIDE situation with no assessable asset", () => {
    const result = assessPersonalRelevance(
      buildPersonalRelevanceInput({ primarySymbol: null, affectedAssets: [] }),
    );
    expect(result.riskAlignment).toBe("UNKNOWN");
  });

  it("11. risk alignment is UNKNOWN for a symbol with no known asset type and no crypto-heuristic match", () => {
    const result = assessPersonalRelevance(
      buildPersonalRelevanceInput({
        primarySymbol: "ZZZQ",
        affectedAssets: ["ZZZQ"],
        holdings: [],
      }),
    );
    expect(result.riskAlignment).toBe("UNKNOWN");
    expect(result.reasonCodes).toContain("risk:tier-unknown");
  });

  it("12. horizon alignment is UNKNOWN when the situation carries no thesis horizon", () => {
    const result = assessPersonalRelevance(buildPersonalRelevanceInput({ situationHorizon: null }));
    expect(result.horizonAlignment).toBe("UNKNOWN");
  });

  it("13. a SHORT_TERM preference is compatible with a SWING situation (the closest honestly-supported horizon), not equated with intraday", () => {
    const result = assessPersonalRelevance(
      buildPersonalRelevanceInput({
        situationHorizon: "SWING",
        profile: buildPersonalRelevanceProfile({ investmentHorizon: "SHORT_TERM" }),
      }),
    );
    expect(result.horizonAlignment).toBe("ALIGNED");
  });

  it("14. a SHORT_TERM preference is MISMATCHED against a LONG_TERM situation", () => {
    const result = assessPersonalRelevance(
      buildPersonalRelevanceInput({
        situationHorizon: "LONG_TERM",
        profile: buildPersonalRelevanceProfile({ investmentHorizon: "SHORT_TERM" }),
      }),
    );
    expect(result.horizonAlignment).toBe("MISMATCHED");
  });

  it("15. determinism — identical input produces an identical assessment", () => {
    const input = buildPersonalRelevanceInput({
      holdings: [buildPersonalRelevanceHolding()],
    });
    expect(assessPersonalRelevance(input)).toEqual(assessPersonalRelevance(input));
  });
});
