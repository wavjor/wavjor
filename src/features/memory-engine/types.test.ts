import { describe, expect, it } from "vitest";
import { scopeEquals, scopeKey } from "@/features/memory-engine/types";
import {
  buildAssetScope,
  buildMarketWideScope,
  buildPortfolioScope,
  buildSystemGlobalScope,
  buildUserPrivateScope,
} from "@/features/memory-engine/test-fixtures";

describe("scopeKey", () => {
  it("produces a stable key for each scope kind", () => {
    expect(scopeKey(buildUserPrivateScope({ userId: "u1" }))).toBe("user-private:u1");
    expect(scopeKey(buildPortfolioScope({ userId: "u1", portfolioId: "p1" }))).toBe(
      "portfolio-specific:u1:p1",
    );
    expect(scopeKey(buildAssetScope("AAPL"))).toBe("asset-specific:AAPL");
    expect(scopeKey(buildMarketWideScope())).toBe("market-wide");
    expect(scopeKey(buildSystemGlobalScope())).toBe("system-global");
  });

  it("differs between two different users", () => {
    expect(scopeKey(buildUserPrivateScope({ userId: "u1" }))).not.toBe(
      scopeKey(buildUserPrivateScope({ userId: "u2" })),
    );
  });

  it("differs between two portfolios of the same user", () => {
    expect(scopeKey(buildPortfolioScope({ userId: "u1", portfolioId: "p1" }))).not.toBe(
      scopeKey(buildPortfolioScope({ userId: "u1", portfolioId: "p2" })),
    );
  });
});

describe("scopeEquals", () => {
  it("is true for structurally identical scopes", () => {
    expect(
      scopeEquals(buildUserPrivateScope({ userId: "u1" }), buildUserPrivateScope({ userId: "u1" })),
    ).toBe(true);
  });

  it("is false across users", () => {
    expect(
      scopeEquals(buildUserPrivateScope({ userId: "u1" }), buildUserPrivateScope({ userId: "u2" })),
    ).toBe(false);
  });

  it("is false across different scope kinds even with overlapping fields", () => {
    expect(scopeEquals(buildUserPrivateScope({ userId: "u1" }), buildAssetScope("u1"))).toBe(false);
  });
});
