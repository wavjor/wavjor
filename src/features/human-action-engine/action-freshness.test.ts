import { describe, expect, it } from "vitest";
import { classifyHumanActionFreshness } from "@/features/human-action-engine/action-freshness";

/**
 * Opportunities staleness audit Part D/F — freshness tiers must be
 * asset-class/session-aware (never one global rule) and must land on the
 * same STALE boundary the page-level `OpportunitiesScanStatus.isStale`
 * already uses (`CHEAP_WATCH_MAX_QUOTE_AGE_HOURS`, 4h).
 */

// A Tuesday, well inside the US regular session (14:00 UTC = 10:00 ET).
const OPEN_SESSION_NOW = "2026-08-11T14:00:00.000Z";
// A Saturday — US equities closed, crypto still open.
const CLOSED_SESSION_NOW = "2026-08-15T14:00:00.000Z";

function hoursBefore(iso: string, hours: number): string {
  return new Date(new Date(iso).getTime() - hours * 60 * 60 * 1000).toISOString();
}

describe("classifyHumanActionFreshness", () => {
  it("FRESH for a US equity evaluated within its own open-session cadence", () => {
    const result = classifyHumanActionFreshness({
      observedAt: hoursBefore(OPEN_SESSION_NOW, 0.1),
      now: OPEN_SESSION_NOW,
      symbol: "AAPL",
    });
    expect(result.state).toBe("FRESH");
  });

  it("a US equity evaluated 3h ago during the OPEN session is no longer FRESH (tight intraday cadence)", () => {
    const result = classifyHumanActionFreshness({
      observedAt: hoursBefore(OPEN_SESSION_NOW, 3),
      now: OPEN_SESSION_NOW,
      symbol: "AAPL",
    });
    expect(result.state).not.toBe("FRESH");
  });

  it("the SAME 3h-old age is still FRESH for a US equity during a CLOSED session (wide overnight/weekend cadence)", () => {
    const result = classifyHumanActionFreshness({
      observedAt: hoursBefore(CLOSED_SESSION_NOW, 3),
      now: CLOSED_SESSION_NOW,
      symbol: "AAPL",
    });
    expect(result.state).toBe("FRESH");
  });

  it("crypto's FRESH window stays tight (24/7 cadence) even on a weekend, unlike equities", () => {
    const result = classifyHumanActionFreshness({
      observedAt: hoursBefore(CLOSED_SESSION_NOW, 3),
      now: CLOSED_SESSION_NOW,
      symbol: "BTC",
    });
    expect(result.state).not.toBe("FRESH");
  });

  it("AGING/STALE boundary matches CHEAP_WATCH_MAX_QUOTE_AGE_HOURS (4h) — same bar the page-level isStale badge uses", () => {
    const justUnder = classifyHumanActionFreshness({
      observedAt: hoursBefore(CLOSED_SESSION_NOW, 3.9),
      now: CLOSED_SESSION_NOW,
      symbol: "AAPL",
    });
    const justOver = classifyHumanActionFreshness({
      observedAt: hoursBefore(CLOSED_SESSION_NOW, 4.1),
      now: CLOSED_SESSION_NOW,
      symbol: "AAPL",
    });
    expect(justUnder.state).not.toBe("STALE");
    expect(justOver.state).toBe("STALE");
  });

  it("VERY_STALE past 72h (EVIDENCE_STALE_AFTER_HOURS), the same bar Radar's own situation-level freshness uses", () => {
    const result = classifyHumanActionFreshness({
      observedAt: hoursBefore(OPEN_SESSION_NOW, 73),
      now: OPEN_SESSION_NOW,
      symbol: "AAPL",
    });
    expect(result.state).toBe("VERY_STALE");
  });

  it("fails closed to VERY_STALE on an unparseable timestamp, never treated as fresh", () => {
    const result = classifyHumanActionFreshness({ observedAt: "not-a-date", now: OPEN_SESSION_NOW, symbol: "AAPL" });
    expect(result.state).toBe("VERY_STALE");
    expect(result.ageHours).toBeNull();
  });

  it("22 hours old (the exact reported production scenario) resolves to STALE, not VERY_STALE, for a US equity", () => {
    const result = classifyHumanActionFreshness({
      observedAt: hoursBefore(CLOSED_SESSION_NOW, 22),
      now: CLOSED_SESSION_NOW,
      symbol: "ONDS",
    });
    expect(result.state).toBe("STALE");
  });
});
