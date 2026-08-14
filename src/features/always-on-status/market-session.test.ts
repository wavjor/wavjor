import { describe, expect, it } from "vitest";
import {
  buildMarketStatusCopy,
  resolveMultiMarketSessionStatus,
} from "@/features/always-on-status/market-session";

/** A confirmed weekday US-market-hours moment (14:00 UTC = 10:00 America/New_York on a Monday in August, DST). */
const MARKET_OPEN_WEEKDAY = new Date("2026-08-10T14:00:00.000Z");
/** A confirmed after-hours moment on the same weekday. */
const MARKET_CLOSED_WEEKDAY = new Date("2026-08-10T23:00:00.000Z");
/** A Saturday. */
const WEEKEND = new Date("2026-08-08T14:00:00.000Z");

describe("resolveMultiMarketSessionStatus", () => {
  it("reports US equities open during weekday market hours", () => {
    const sessions = resolveMultiMarketSessionStatus(MARKET_OPEN_WEEKDAY);
    const us = sessions.find((s) => s.venue === "US_EQUITIES");
    expect(us?.isOpen).toBe(true);
    expect(us?.label).toBe("US markets open");
  });

  it("reports US equities closed outside market hours", () => {
    const sessions = resolveMultiMarketSessionStatus(MARKET_CLOSED_WEEKDAY);
    const us = sessions.find((s) => s.venue === "US_EQUITIES");
    expect(us?.isOpen).toBe(false);
    expect(us?.label).toBe("US markets closed");
  });

  it("reports US equities closed on weekends", () => {
    const sessions = resolveMultiMarketSessionStatus(WEEKEND);
    expect(sessions.find((s) => s.venue === "US_EQUITIES")?.isOpen).toBe(false);
  });

  it("crypto is ALWAYS open — regardless of US equity session or weekday/weekend", () => {
    for (const now of [MARKET_OPEN_WEEKDAY, MARKET_CLOSED_WEEKDAY, WEEKEND]) {
      const sessions = resolveMultiMarketSessionStatus(now);
      const crypto = sessions.find((s) => s.venue === "CRYPTO");
      expect(crypto?.isOpen).toBe(true);
    }
  });

  it("returns both currently-supported venues, never a single collapsed boolean", () => {
    const sessions = resolveMultiMarketSessionStatus(MARKET_CLOSED_WEEKDAY);
    expect(sessions.map((s) => s.venue).sort()).toEqual(["CRYPTO", "US_EQUITIES"]);
  });
});

describe("buildMarketStatusCopy", () => {
  const closedSessions = resolveMultiMarketSessionStatus(MARKET_CLOSED_WEEKDAY);
  const openSessions = resolveMultiMarketSessionStatus(MARKET_OPEN_WEEKDAY);

  it("never emits a bare universal \"Markets closed\" — always names which venue", () => {
    const copy = buildMarketStatusCopy({
      sessions: closedSessions,
      hasTrackedAssets: true,
      cryptoOnly: false,
    });
    expect(copy).not.toBe("Markets closed");
    expect(copy?.toLowerCase()).toContain("us markets closed");
  });

  it("combines both venues for a mixed/unknown-relevance user", () => {
    const copy = buildMarketStatusCopy({
      sessions: closedSessions,
      hasTrackedAssets: true,
      cryptoOnly: false,
    });
    expect(copy).toBe("US markets closed · Crypto trading");
  });

  it("prioritizes crypto for a crypto-only user — never leads with an irrelevant equities line", () => {
    const copy = buildMarketStatusCopy({
      sessions: closedSessions,
      hasTrackedAssets: true,
      cryptoOnly: true,
    });
    expect(copy).toBe("Crypto trading");
  });

  it("a crypto-only user never sees \"Markets closed\" even when US equities are closed", () => {
    const copy = buildMarketStatusCopy({
      sessions: closedSessions,
      hasTrackedAssets: true,
      cryptoOnly: true,
    });
    expect(copy?.toLowerCase()).not.toContain("closed");
  });

  it("omits the line entirely for a user with nothing tracked yet — no grounding to say anything useful", () => {
    const copy = buildMarketStatusCopy({
      sessions: closedSessions,
      hasTrackedAssets: false,
      cryptoOnly: false,
    });
    expect(copy).toBeNull();
  });

  it("reflects an open US session correctly", () => {
    const copy = buildMarketStatusCopy({
      sessions: openSessions,
      hasTrackedAssets: true,
      cryptoOnly: false,
    });
    expect(copy).toBe("US markets open · Crypto trading");
  });
});
