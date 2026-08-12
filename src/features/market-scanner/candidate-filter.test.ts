import { describe, expect, it } from "vitest";
import {
  evaluateCandidateFilter,
  filterCandidates,
  MAX_FILTERED_CANDIDATES,
} from "@/features/market-scanner/candidate-filter";
import { buildCheapPulseSnapshot } from "@/features/market-scanner/test-fixtures";

describe("market-scanner/candidate-filter — evaluateCandidateFilter", () => {
  it("1. a real, strong move qualifies", () => {
    const result = evaluateCandidateFilter(buildCheapPulseSnapshot({ changePercent: 6 }));
    expect(result.qualifies).toBe(true);
  });

  it("2. a real move below the threshold does not qualify", () => {
    const result = evaluateCandidateFilter(buildCheapPulseSnapshot({ changePercent: 1.5 }));
    expect(result.qualifies).toBe(false);
    expect(result.reasonCodes).toContain("filter:movement-below-threshold");
  });

  it("3. a simulated pulse never qualifies, even with a large change%", () => {
    const result = evaluateCandidateFilter(
      buildCheapPulseSnapshot({ changePercent: 20, isSimulated: true }),
    );
    expect(result.qualifies).toBe(false);
    expect(result.reasonCodes).toContain("filter:simulated-pulse-excluded");
  });

  it("4. a strong negative move also qualifies (magnitude, not direction)", () => {
    const result = evaluateCandidateFilter(buildCheapPulseSnapshot({ changePercent: -7 }));
    expect(result.qualifies).toBe(true);
  });
});

describe("market-scanner/candidate-filter — filterCandidates", () => {
  it("5. unknown-symbol discovery — a real strong mover never held/watchlisted still qualifies", () => {
    const [result] = filterCandidates([
      buildCheapPulseSnapshot({ symbol: "NVDA", changePercent: 9 }),
    ]);
    expect(result.filter.qualifies).toBe(true);
  });

  it("6. provider failure (no pulse at all) is handled upstream — an empty batch filters to empty, never throws", () => {
    expect(filterCandidates([])).toEqual([]);
  });

  it("7. simulated items are fail-closed: hidden/degraded, never surfaced as qualifying", () => {
    const results = filterCandidates([
      buildCheapPulseSnapshot({ symbol: "AAA", changePercent: 10, isSimulated: true }),
      buildCheapPulseSnapshot({ symbol: "BBB", changePercent: 10, isSimulated: false }),
    ]);
    const aaa = results.find((entry) => entry.pulse.symbol === "AAA");
    const bbb = results.find((entry) => entry.pulse.symbol === "BBB");
    expect(aaa?.filter.qualifies).toBe(false);
    expect(bbb?.filter.qualifies).toBe(true);
  });

  it("8. candidate filtering happens before expensive enrichment — the cap bounds the qualifying set deterministically by magnitude", () => {
    const pulses = Array.from({ length: MAX_FILTERED_CANDIDATES + 5 }, (_, index) =>
      buildCheapPulseSnapshot({ symbol: `SYM${index}`, changePercent: 5 + index }),
    );
    const results = filterCandidates(pulses);
    const qualifying = results.filter((entry) => entry.filter.qualifies);
    expect(qualifying).toHaveLength(MAX_FILTERED_CANDIDATES);
    // The strongest movers (highest index -> highest changePercent) win the cap.
    expect(qualifying.every((entry) => entry.pulse.changePercent >= 10)).toBe(true);
  });

  it("9. a candidate that clears the threshold but loses the cap is explicitly demoted, never left qualifies:true with no enrichment", () => {
    const pulses = Array.from({ length: MAX_FILTERED_CANDIDATES + 1 }, (_, index) =>
      buildCheapPulseSnapshot({ symbol: `SYM${index}`, changePercent: 100 - index }),
    );
    const results = filterCandidates(pulses);
    const overflow = results.find(
      (entry) => entry.pulse.symbol === `SYM${MAX_FILTERED_CANDIDATES}`,
    );
    expect(overflow?.filter.qualifies).toBe(false);
    expect(overflow?.filter.reasonCodes).toContain("filter:cap-exceeded");
  });

  it("10. determinism — identical input produces an identical result", () => {
    const pulses = [buildCheapPulseSnapshot({ changePercent: 5 })];
    expect(filterCandidates(pulses)).toEqual(filterCandidates(pulses));
  });
});
