import { describe, expect, it } from "vitest";
import {
  CRYPTO_TIER2_SYMBOLS,
  CRYPTO_TIER2_WINDOW_SIZE,
  cryptoRotationCycleIndex,
  selectCryptoRotationWindow,
} from "@/features/market-scanner/crypto-discovery";

describe("CRYPTO_TIER2_SYMBOLS", () => {
  it("every symbol is unique — never double-quoted in the same rotation pool", () => {
    const symbols = CRYPTO_TIER2_SYMBOLS.map((s) => s.symbol);
    expect(new Set(symbols).size).toBe(symbols.length);
  });

  it("never repeats a TIER 1 (always-monitored) symbol — TIER 2 is purely additive coverage", () => {
    const tier1 = new Set(["BTC", "ETH", "SOL", "XRP", "BNB", "ADA", "DOGE", "MATIC", "DOT", "AVAX", "LINK", "LTC"]);
    for (const { symbol } of CRYPTO_TIER2_SYMBOLS) {
      expect(tier1.has(symbol)).toBe(false);
    }
  });
});

describe("selectCryptoRotationWindow", () => {
  const pool = Array.from({ length: 10 }, (_, i) => `S${i}`);

  it("returns exactly windowSize items when the pool is larger", () => {
    const window = selectCryptoRotationWindow(pool, 0, 4);
    expect(window).toHaveLength(4);
  });

  it("the SAME cycleIndex always selects the SAME window (deterministic, no hidden state)", () => {
    const a = selectCryptoRotationWindow(pool, 3, 4);
    const b = selectCryptoRotationWindow(pool, 3, 4);
    expect(a).toEqual(b);
  });

  it("advancing the cycle index advances the window", () => {
    const first = selectCryptoRotationWindow(pool, 0, 4);
    const second = selectCryptoRotationWindow(pool, 1, 4);
    expect(first).not.toEqual(second);
  });

  it("wraps around the end of the pool rather than truncating short", () => {
    // pool length 10, windowSize 3 -> cycle 3 starts at (3*3) % 10 = 9, needs indices 9,0,1
    const window = selectCryptoRotationWindow(pool, 3, 3);
    expect(window).toEqual(["S9", "S0", "S1"]);
  });

  it("every symbol gets a turn within ceil(pool.length / windowSize) consecutive cycles", () => {
    const windowSize = 4;
    const cyclesNeeded = Math.ceil(pool.length / windowSize);
    const seen = new Set<string>();
    for (let cycle = 0; cycle < cyclesNeeded; cycle++) {
      for (const symbol of selectCryptoRotationWindow(pool, cycle, windowSize)) seen.add(symbol);
    }
    expect(seen.size).toBe(pool.length);
  });

  it("returns the whole pool when windowSize >= pool.length, never an error", () => {
    expect(selectCryptoRotationWindow(pool, 0, 100)).toEqual(pool);
  });

  it("returns an empty array for an empty pool or non-positive window size", () => {
    expect(selectCryptoRotationWindow([], 0, 4)).toEqual([]);
    expect(selectCryptoRotationWindow(pool, 0, 0)).toEqual([]);
  });

  it("handles a negative cycle index safely (never throws, never returns a negative-index artifact)", () => {
    expect(() => selectCryptoRotationWindow(pool, -5, 4)).not.toThrow();
    const window = selectCryptoRotationWindow(pool, -5, 4);
    expect(window).toHaveLength(4);
    for (const symbol of window) expect(pool).toContain(symbol);
  });
});

describe("cryptoRotationCycleIndex", () => {
  it("the same timestamp always produces the same cycle index", () => {
    const at = "2026-08-16T12:00:00.000Z";
    expect(cryptoRotationCycleIndex(at)).toBe(cryptoRotationCycleIndex(at));
  });

  it("a later timestamp produces a later-or-equal cycle index, never earlier", () => {
    const early = cryptoRotationCycleIndex("2026-08-16T12:00:00.000Z");
    const later = cryptoRotationCycleIndex("2026-08-16T13:00:00.000Z");
    expect(later).toBeGreaterThanOrEqual(early);
  });
});

describe("CRYPTO_TIER2_WINDOW_SIZE", () => {
  it("stays a bounded fraction of the full pool — provider cost per cycle can never balloon to the whole pool", () => {
    expect(CRYPTO_TIER2_WINDOW_SIZE).toBeLessThan(CRYPTO_TIER2_SYMBOLS.length);
  });
});
