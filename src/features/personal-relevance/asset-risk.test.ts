import { describe, expect, it } from "vitest";
import { assetRiskTierForSymbol } from "@/features/personal-relevance/asset-risk";

describe("personal-relevance/asset-risk — assetRiskTierForSymbol", () => {
  it("a known asset type always takes precedence over the symbol heuristic", () => {
    expect(assetRiskTierForSymbol("BTC", "cash")).toBe("LOW");
  });

  it("crypto asset type is HIGH", () => {
    expect(assetRiskTierForSymbol("SOME-TOKEN", "crypto")).toBe("HIGH");
  });

  it("equity/commodity asset types are MEDIUM", () => {
    expect(assetRiskTierForSymbol("AAPL", "equity")).toBe("MEDIUM");
    expect(assetRiskTierForSymbol("GOLD", "commodity")).toBe("MEDIUM");
  });

  it("a known crypto ticker with no typed holding falls back to HIGH via the symbol heuristic", () => {
    expect(assetRiskTierForSymbol("eth", null)).toBe("HIGH");
  });

  it("an unrecognized symbol with no known asset type is genuinely unknown, never guessed", () => {
    expect(assetRiskTierForSymbol("ZZZQ", null)).toBeNull();
    expect(assetRiskTierForSymbol("ZZZQ", undefined)).toBeNull();
  });
});
