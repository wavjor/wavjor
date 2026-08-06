import { describe, expect, it } from "vitest";
import {
  BASELINE_STATE_NOVELTY,
  noveltyFromFreshTransition,
  noveltyFromWatchlistChange,
} from "@/features/intelligence-engine/novelty";
import type { WatchlistChange } from "@/features/personal-intelligence/types";

describe("noveltyFromWatchlistChange", () => {
  it("returns the baseline when there is no change (missing-data case)", () => {
    expect(noveltyFromWatchlistChange(undefined)).toBe(BASELINE_STATE_NOVELTY);
  });

  it("scores a recently-added symbol above the baseline", () => {
    const change: WatchlistChange = {
      symbol: "NVDA",
      addedAt: new Date().toISOString(),
      label: "Added just now",
    };
    expect(noveltyFromWatchlistChange(change)).toBeGreaterThan(BASELINE_STATE_NOVELTY);
  });

  it("falls back to the baseline once outside the recency window", () => {
    const oldDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const change: WatchlistChange = { symbol: "NVDA", addedAt: oldDate, label: "Added 30d ago" };
    expect(noveltyFromWatchlistChange(change)).toBe(BASELINE_STATE_NOVELTY);
  });
});

describe("noveltyFromFreshTransition", () => {
  it("never claims novelty for a non-fresh transition", () => {
    expect(noveltyFromFreshTransition(false)).toBe(BASELINE_STATE_NOVELTY);
  });

  it("scores a genuine fresh transition above the baseline", () => {
    expect(noveltyFromFreshTransition(true)).toBeGreaterThan(BASELINE_STATE_NOVELTY);
  });
});
