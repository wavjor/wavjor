import { describe, expect, it } from "vitest";
import {
  evaluateProtectionFreshness,
  PROTECTION_FRESHNESS_MAX_HOURS,
} from "@/features/background-orchestration/protection-freshness";

const NOW = "2026-08-14T12:00:00.000Z";

function hoursAgo(hours: number): string {
  return new Date(Date.parse(NOW) - hours * 60 * 60 * 1000).toISOString();
}

describe("evaluateProtectionFreshness", () => {
  it("a quiet holding evaluated well within the bound is fresh", () => {
    const result = evaluateProtectionFreshness({
      ownedSnapshots: [{ symbol: "AAPL", observedAt: hoursAgo(2) }],
      ownedSymbols: ["AAPL"],
      evaluatedAt: NOW,
    });
    expect(result.stale).toBe(false);
    expect(result.staleSymbols).toEqual([]);
  });

  it("an owned position last evaluated past the freshness bound is stale", () => {
    const result = evaluateProtectionFreshness({
      ownedSnapshots: [{ symbol: "TSLA", observedAt: hoursAgo(PROTECTION_FRESHNESS_MAX_HOURS + 1) }],
      ownedSymbols: ["TSLA"],
      evaluatedAt: NOW,
    });
    expect(result.stale).toBe(true);
    expect(result.staleSymbols).toEqual(["TSLA"]);
    expect(result.reasons[0]).toContain("TSLA");
  });

  it("exactly at the bound counts as stale (>=, never a false sense of freshness)", () => {
    const result = evaluateProtectionFreshness({
      ownedSnapshots: [{ symbol: "MSFT", observedAt: hoursAgo(PROTECTION_FRESHNESS_MAX_HOURS) }],
      ownedSymbols: ["MSFT"],
      evaluatedAt: NOW,
    });
    expect(result.stale).toBe(true);
  });

  it("an owned holding with no decision lineage at all (NO_DECISION_LINEAGE) is stale, never silently skipped", () => {
    const result = evaluateProtectionFreshness({
      ownedSnapshots: [],
      ownedSymbols: ["NEWCO"],
      evaluatedAt: NOW,
    });
    expect(result.stale).toBe(true);
    expect(result.staleSymbols).toEqual(["NEWCO"]);
  });

  it("a mix of fresh and stale holdings reports only the genuinely stale ones", () => {
    const result = evaluateProtectionFreshness({
      ownedSnapshots: [
        { symbol: "FRESH", observedAt: hoursAgo(1) },
        { symbol: "STALE", observedAt: hoursAgo(200) },
      ],
      ownedSymbols: ["FRESH", "STALE"],
      evaluatedAt: NOW,
    });
    expect(result.staleSymbols).toEqual(["STALE"]);
  });

  it("an unparseable observedAt is treated as stale rather than crashing or silently passing", () => {
    const result = evaluateProtectionFreshness({
      ownedSnapshots: [{ symbol: "BAD", observedAt: "not-a-date" }],
      ownedSymbols: ["BAD"],
      evaluatedAt: NOW,
    });
    expect(result.stale).toBe(true);
  });

  it("no owned symbols at all is never stale (nothing to protect)", () => {
    const result = evaluateProtectionFreshness({
      ownedSnapshots: [],
      ownedSymbols: [],
      evaluatedAt: NOW,
    });
    expect(result.stale).toBe(false);
  });

  it("an unparseable evaluatedAt fails safe to not-stale rather than fabricating a comparison", () => {
    const result = evaluateProtectionFreshness({
      ownedSnapshots: [{ symbol: "AAPL", observedAt: hoursAgo(200) }],
      ownedSymbols: ["AAPL"],
      evaluatedAt: "not-a-date",
    });
    expect(result.stale).toBe(false);
  });

  it("a custom maxAgeHours overrides the default bound", () => {
    const result = evaluateProtectionFreshness({
      ownedSnapshots: [{ symbol: "AAPL", observedAt: hoursAgo(5) }],
      ownedSymbols: ["AAPL"],
      evaluatedAt: NOW,
      maxAgeHours: 4,
    });
    expect(result.stale).toBe(true);
  });

  it("symbol matching is case-insensitive", () => {
    const result = evaluateProtectionFreshness({
      ownedSnapshots: [{ symbol: "aapl", observedAt: hoursAgo(1) }],
      ownedSymbols: ["AAPL"],
      evaluatedAt: NOW,
    });
    expect(result.stale).toBe(false);
  });
});
