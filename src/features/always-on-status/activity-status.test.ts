import { describe, expect, it } from "vitest";
import { deriveWavjorActivityStatus } from "@/features/always-on-status/activity-status";

const NOW = "2026-08-14T12:00:00.000Z";

describe("deriveWavjorActivityStatus", () => {
  it("no successful evaluation ever recorded — UNAVAILABLE, never a fabricated timestamp", () => {
    const status = deriveWavjorActivityStatus({ lastCheckedAt: null, now: NOW });
    expect(status.state).toBe("UNAVAILABLE");
    expect(status.lastCheckedAt).toBeNull();
  });

  it("within 2x the expected cadence — ACTIVE", () => {
    const status = deriveWavjorActivityStatus({
      lastCheckedAt: "2026-08-14T11:55:00.000Z", // 5 min ago
      expectedCadenceMinutes: 10,
      now: NOW,
    });
    expect(status.state).toBe("ACTIVE");
  });

  it("exactly at the 2x boundary is still ACTIVE (inclusive)", () => {
    const status = deriveWavjorActivityStatus({
      lastCheckedAt: "2026-08-14T11:40:00.000Z", // exactly 20 min ago
      expectedCadenceMinutes: 10,
      now: NOW,
    });
    expect(status.state).toBe("ACTIVE");
  });

  it("just past 2x the cadence — DELAYED", () => {
    const status = deriveWavjorActivityStatus({
      lastCheckedAt: "2026-08-14T11:39:00.000Z", // 21 min ago
      expectedCadenceMinutes: 10,
      now: NOW,
    });
    expect(status.state).toBe("DELAYED");
  });

  it("exactly at the 4x boundary is still DELAYED (inclusive)", () => {
    const status = deriveWavjorActivityStatus({
      lastCheckedAt: "2026-08-14T11:20:00.000Z", // exactly 40 min ago
      expectedCadenceMinutes: 10,
      now: NOW,
    });
    expect(status.state).toBe("DELAYED");
  });

  it("past 4x the cadence — STALE", () => {
    const status = deriveWavjorActivityStatus({
      lastCheckedAt: "2026-08-14T11:00:00.000Z", // 60 min ago
      expectedCadenceMinutes: 10,
      now: NOW,
    });
    expect(status.state).toBe("STALE");
  });

  it("bands are relative to the configured cadence, not a hardcoded absolute number", () => {
    // Same 25-minute age: DELAYED at 10-min cadence, ACTIVE at 20-min cadence.
    const lastCheckedAt = "2026-08-14T11:35:00.000Z"; // 25 min ago
    expect(
      deriveWavjorActivityStatus({ lastCheckedAt, expectedCadenceMinutes: 10, now: NOW }).state,
    ).toBe("DELAYED");
    expect(
      deriveWavjorActivityStatus({ lastCheckedAt, expectedCadenceMinutes: 20, now: NOW }).state,
    ).toBe("ACTIVE");
  });

  it("an unparseable timestamp degrades to UNAVAILABLE rather than throwing or fabricating a state", () => {
    const status = deriveWavjorActivityStatus({ lastCheckedAt: "not-a-date", now: NOW });
    expect(status.state).toBe("UNAVAILABLE");
  });

  it("surfaces the cadence it was computed against, so the UI never needs a second copy of the number", () => {
    const status = deriveWavjorActivityStatus({
      lastCheckedAt: "2026-08-14T11:55:00.000Z",
      expectedCadenceMinutes: 15,
      now: NOW,
    });
    expect(status.expectedCadenceMinutes).toBe(15);
  });

  it("never reports the state as \"LIVE\"", () => {
    for (const lastCheckedAt of [null, "2026-08-14T11:59:59.000Z", "2026-08-14T10:00:00.000Z"]) {
      const status = deriveWavjorActivityStatus({ lastCheckedAt, now: NOW });
      expect(status.state).not.toBe("LIVE");
      expect(status.label.toUpperCase()).not.toContain("LIVE");
    }
  });
});
