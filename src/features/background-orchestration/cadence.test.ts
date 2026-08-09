import { describe, expect, it } from "vitest";
import {
  CADENCE_CONFIG,
  monitoringCadenceMinutes,
  nextDueAt,
  resolveSessionState,
} from "@/features/background-orchestration/cadence";

const T0 = "2026-08-10T12:00:00.000Z";

describe("cadence policy", () => {
  it("US equities distinguish open vs closed deterministically", () => {
    expect(resolveSessionState("US_EQUITY", true)).toBe("OPEN");
    expect(resolveSessionState("US_EQUITY", false)).toBe("CLOSED");
    expect(monitoringCadenceMinutes("US_EQUITY", "OPEN")).toBe(
      CADENCE_CONFIG.US_EQUITY.openMinutes,
    );
    expect(monitoringCadenceMinutes("US_EQUITY", "CLOSED")).toBe(
      CADENCE_CONFIG.US_EQUITY.closedMinutes,
    );
  });

  it("crypto is 24/7 — session state never closes it", () => {
    expect(resolveSessionState("CRYPTO", false)).toBe("OPEN");
    expect(CADENCE_CONFIG.CRYPTO.openMinutes).toBe(CADENCE_CONFIG.CRYPTO.closedMinutes);
  });

  it("macro cadence is event/release-aware contractually — a known event inside the interval pulls the due time forward", () => {
    const eventAt = "2026-08-10T14:30:00.000Z"; // inside the 12h macro interval
    expect(
      nextDueAt({
        lastEvaluatedAt: T0,
        assetClass: "MACRO",
        marketOpen: false,
        priority: 50,
        knownEventAt: eventAt,
      }),
    ).toBe(eventAt);
    // Without a known event, ordinary cadence applies.
    expect(
      nextDueAt({ lastEvaluatedAt: T0, assetClass: "MACRO", marketOpen: false, priority: 50 }),
    ).toBe("2026-08-11T00:00:00.000Z");
  });

  it("high priority accelerates cadence (halved, floored) — priority changes WHEN, never truth", () => {
    const ordinary = nextDueAt({
      lastEvaluatedAt: T0,
      assetClass: "US_EQUITY",
      marketOpen: true,
      priority: 50,
    });
    const urgent = nextDueAt({
      lastEvaluatedAt: T0,
      assetClass: "US_EQUITY",
      marketOpen: true,
      priority: 90,
    });
    expect(ordinary).toBe("2026-08-10T12:15:00.000Z");
    expect(urgent).toBe("2026-08-10T12:07:00.000Z");
  });

  it("fails closed on unparseable clock", () => {
    expect(
      nextDueAt({
        lastEvaluatedAt: "garbage",
        assetClass: "CRYPTO",
        marketOpen: true,
        priority: 50,
      }),
    ).toBeNull();
  });
});
