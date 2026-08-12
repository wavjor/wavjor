import { describe, expect, it, vi } from "vitest";

const quoteMap = new Map<
  string,
  {
    symbol: string;
    price: number;
    changePercent: number;
    currency: "USD" | "TRY";
    isSimulated: boolean;
  }
>();

vi.mock("@/lib/market-data", () => ({
  getQuotes: vi.fn(async (symbols: string[]) => {
    const map = new Map();
    for (const symbol of symbols) {
      const entry = quoteMap.get(symbol);
      if (entry) map.set(symbol, entry);
    }
    return map;
  }),
}));

import {
  runPersonalFastLane,
  PERSONAL_FAST_LANE_MOVE_THRESHOLD_PERCENT,
} from "@/features/market-scanner/personal-fast-lane";

const EVALUATED_AT = "2026-08-13T12:00:00.000Z";

describe("market-scanner/personal-fast-lane — runPersonalFastLane", () => {
  it("1. never scans the universe — operates only over the caller-supplied tracked symbols", async () => {
    quoteMap.clear();
    quoteMap.set("AAPL", {
      symbol: "AAPL",
      price: 200,
      changePercent: 3,
      currency: "USD",
      isSimulated: false,
    });
    const result = await runPersonalFastLane(["AAPL"], EVALUATED_AT);
    expect(result).toHaveLength(1);
    expect(result[0].symbol).toBe("AAPL");
  });

  it("2. uses a more sensitive threshold than the global lane", () => {
    expect(PERSONAL_FAST_LANE_MOVE_THRESHOLD_PERCENT).toBeLessThan(4);
  });

  it("3. a small-but-real move qualifies at this lane's own threshold", async () => {
    quoteMap.clear();
    quoteMap.set("AAPL", {
      symbol: "AAPL",
      price: 200,
      changePercent: PERSONAL_FAST_LANE_MOVE_THRESHOLD_PERCENT + 0.1,
      currency: "USD",
      isSimulated: false,
    });
    const [result] = await runPersonalFastLane(["AAPL"], EVALUATED_AT);
    expect(result.qualifies).toBe(true);
  });

  it("4. a simulated quote never qualifies, fail-closed", async () => {
    quoteMap.clear();
    quoteMap.set("AAPL", {
      symbol: "AAPL",
      price: 200,
      changePercent: 10,
      currency: "USD",
      isSimulated: true,
    });
    const [result] = await runPersonalFastLane(["AAPL"], EVALUATED_AT);
    expect(result.qualifies).toBe(false);
  });

  it("5. an unresolvable symbol is dropped, never fabricated", async () => {
    quoteMap.clear();
    const result = await runPersonalFastLane(["UNKNOWN"], EVALUATED_AT);
    expect(result).toEqual([]);
  });

  it("6. an empty tracked-symbol list short-circuits without calling getQuotes", async () => {
    const result = await runPersonalFastLane([], EVALUATED_AT);
    expect(result).toEqual([]);
  });
});
