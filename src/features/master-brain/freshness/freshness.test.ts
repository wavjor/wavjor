import { describe, expect, it } from "vitest";
import { computeCanonicalFreshness } from "@/features/master-brain/freshness/freshness";

describe("computeCanonicalFreshness", () => {
  it("is UNKNOWN with no observation", () => {
    const result = computeCanonicalFreshness({
      evaluatedAt: "2026-08-19T12:00:00.000Z",
      latestObservationAt: null,
      expectedCadenceMinutes: 15,
      dataAvailability: "UNAVAILABLE",
    });
    expect(result.state).toBe("UNKNOWN");
    expect(result.dataAvailability).toBe("UNAVAILABLE");
    expect(result.ageMinutes).toBeNull();
  });

  it("is FRESH well within cadence", () => {
    const result = computeCanonicalFreshness({
      evaluatedAt: "2026-08-19T12:05:00.000Z",
      latestObservationAt: "2026-08-19T12:00:00.000Z",
      expectedCadenceMinutes: 60,
      dataAvailability: "AVAILABLE",
    });
    expect(result.state).toBe("FRESH");
    expect(result.ageMinutes).toBe(5);
  });

  it("is AGING past half the cadence but under it", () => {
    const result = computeCanonicalFreshness({
      evaluatedAt: "2026-08-19T12:40:00.000Z",
      latestObservationAt: "2026-08-19T12:00:00.000Z",
      expectedCadenceMinutes: 60,
      dataAvailability: "AVAILABLE",
    });
    expect(result.state).toBe("AGING");
  });

  it("is STALE at/beyond the cadence", () => {
    const result = computeCanonicalFreshness({
      evaluatedAt: "2026-08-19T13:05:00.000Z",
      latestObservationAt: "2026-08-19T12:00:00.000Z",
      expectedCadenceMinutes: 60,
      dataAvailability: "AVAILABLE",
    });
    expect(result.state).toBe("STALE");
  });

  it("is deterministic — same input always produces the same output", () => {
    const input = {
      evaluatedAt: "2026-08-19T13:05:00.000Z",
      latestObservationAt: "2026-08-19T12:00:00.000Z",
      expectedCadenceMinutes: 60,
      dataAvailability: "AVAILABLE" as const,
    };
    expect(computeCanonicalFreshness(input)).toEqual(computeCanonicalFreshness(input));
  });

  it("never goes negative or explodes on a future-dated observation", () => {
    const result = computeCanonicalFreshness({
      evaluatedAt: "2026-08-19T12:00:00.000Z",
      latestObservationAt: "2026-08-19T13:00:00.000Z",
      expectedCadenceMinutes: 60,
      dataAvailability: "AVAILABLE",
    });
    expect(result.ageMinutes).toBe(0);
  });
});
