import { describe, expect, it } from "vitest";
import {
  MAX_GLOBAL_BROADER_OPPORTUNITY_CANDIDATES,
  selectDiscoveryCandidatesForUser,
  selectGloballyEligibleDiscoveryCandidates,
} from "@/features/discovery-bridge/eligibility";
import { buildDiscoveryCandidate } from "@/features/discovery-bridge/test-fixtures";

describe("discovery-bridge/eligibility — selectGloballyEligibleDiscoveryCandidates", () => {
  it("1. bounds the globally-eligible set to MAX_GLOBAL_BROADER_OPPORTUNITY_CANDIDATES, strongest movers first", () => {
    const candidates = Array.from(
      { length: MAX_GLOBAL_BROADER_OPPORTUNITY_CANDIDATES + 5 },
      (_, i) =>
        buildDiscoveryCandidate({
          candidateId: `global:us-stock:SYM${i}`,
          symbol: `SYM${i}`,
          cheapPulse: {
            ...buildDiscoveryCandidate().cheapPulse,
            symbol: `SYM${i}`,
            changePercent: 5 + i,
          },
        }),
    );
    const eligible = selectGloballyEligibleDiscoveryCandidates(candidates);
    expect(eligible).toHaveLength(MAX_GLOBAL_BROADER_OPPORTUNITY_CANDIDATES);
    expect(eligible.every((c) => c.cheapPulse.changePercent >= 10)).toBe(true);
  });

  it("2. never includes a simulated candidate, regardless of magnitude", () => {
    const candidates = [
      buildDiscoveryCandidate({
        isSimulated: true,
        cheapPulse: { ...buildDiscoveryCandidate().cheapPulse, changePercent: 50 },
      }),
    ];
    expect(selectGloballyEligibleDiscoveryCandidates(candidates)).toEqual([]);
  });

  it("3. never includes a non-qualifying candidate", () => {
    const candidates = [buildDiscoveryCandidate({ filter: { qualifies: false, reasonCodes: [] } })];
    expect(selectGloballyEligibleDiscoveryCandidates(candidates)).toEqual([]);
  });

  it("4. never includes a candidate with no enrichment", () => {
    const candidates = [buildDiscoveryCandidate({ enrichment: null })];
    expect(selectGloballyEligibleDiscoveryCandidates(candidates)).toEqual([]);
  });
});

describe("discovery-bridge/eligibility — selectDiscoveryCandidatesForUser", () => {
  it("5. Scenario A — an unowned, unwatchlisted, globally-strong candidate is eligible for every user", () => {
    const candidate = buildDiscoveryCandidate({ symbol: "NVDA" });
    const result = selectDiscoveryCandidatesForUser([candidate], [], []);
    expect(result.map((c) => c.symbol)).toEqual(["NVDA"]);
  });

  it("6. a merely-qualifying (not top-N) candidate the user personally holds is still included", () => {
    const strong = Array.from({ length: MAX_GLOBAL_BROADER_OPPORTUNITY_CANDIDATES }, (_, i) =>
      buildDiscoveryCandidate({
        symbol: `SYM${i}`,
        cheapPulse: {
          ...buildDiscoveryCandidate().cheapPulse,
          symbol: `SYM${i}`,
          changePercent: 20,
        },
      }),
    );
    const held = buildDiscoveryCandidate({
      symbol: "BTC",
      cheapPulse: { ...buildDiscoveryCandidate().cheapPulse, symbol: "BTC", changePercent: 4.1 },
    });
    const result = selectDiscoveryCandidatesForUser([...strong, held], ["BTC"], []);
    expect(result.some((c) => c.symbol === "BTC")).toBe(true);
  });

  it("7. a merely-watching (non-qualifying) held symbol is never materialized, even for its own owner", () => {
    const nonQualifying = buildDiscoveryCandidate({
      symbol: "AAPL",
      filter: { qualifies: false, reasonCodes: [] },
    });
    const result = selectDiscoveryCandidatesForUser([nonQualifying], ["AAPL"], []);
    expect(result).toEqual([]);
  });

  it("8. no duplicate entries when a candidate is both globally eligible and personally held", () => {
    const candidate = buildDiscoveryCandidate({ symbol: "NVDA" });
    const result = selectDiscoveryCandidatesForUser([candidate], ["NVDA"], []);
    expect(result).toHaveLength(1);
  });

  it("9. bounded worst case: total eligible count for one user never exceeds the global cap plus their own tracked symbols", () => {
    const globalPool = Array.from({ length: 100 }, (_, i) =>
      buildDiscoveryCandidate({
        symbol: `SYM${i}`,
        cheapPulse: {
          ...buildDiscoveryCandidate().cheapPulse,
          symbol: `SYM${i}`,
          changePercent: 4 + i * 0.1,
        },
      }),
    );
    const holdings = ["HOLD1", "HOLD2"];
    const result = selectDiscoveryCandidatesForUser(globalPool, holdings, []);
    expect(result.length).toBeLessThanOrEqual(
      MAX_GLOBAL_BROADER_OPPORTUNITY_CANDIDATES + holdings.length,
    );
  });
});
