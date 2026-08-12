import { describe, expect, it } from "vitest";
import { computeEventTiming, STALE_EVENT_AFTER_DAYS } from "@/features/cause-attribution/temporal";

const NOW = "2026-08-09T12:00:00.000Z";

function daysBefore(iso: string, days: number): string {
  return new Date(new Date(iso).getTime() - days * 86_400_000).toISOString();
}
function daysAfter(iso: string, days: number): string {
  return new Date(new Date(iso).getTime() + days * 86_400_000).toISOString();
}

describe("computeEventTiming", () => {
  it("classifies an event well before a 5D window as EVENT_BEFORE_MOVE / STRONG (test #1 input)", () => {
    const result = computeEventTiming({
      eventEffectiveAt: daysBefore(NOW, 15),
      situationObservedAt: NOW,
      windowTradingDays: 5,
    });
    expect(result.timing).toBe("EVENT_BEFORE_MOVE");
    expect(result.temporalFit).toBe("STRONG");
  });

  it("classifies an event within a 5D window as EVENT_DURING_MOVE / MODERATE, never STRONG — daily granularity can't establish intraday precedence (test #2 input)", () => {
    const result = computeEventTiming({
      eventEffectiveAt: daysBefore(NOW, 2),
      situationObservedAt: NOW,
      windowTradingDays: 5,
    });
    expect(result.timing).toBe("EVENT_DURING_MOVE");
    expect(result.temporalFit).toBe("MODERATE");
  });

  it("classifies an event effective AFTER the observation instant as EVENT_AFTER_MOVE / WEAK — never STRONG, never upgraded (test #5)", () => {
    const result = computeEventTiming({
      eventEffectiveAt: daysAfter(NOW, 1),
      situationObservedAt: NOW,
      windowTradingDays: 5,
    });
    expect(result.timing).toBe("EVENT_AFTER_MOVE");
    expect(result.temporalFit).toBe("WEAK");
  });

  it("classifies an event older than STALE_EVENT_AFTER_DAYS as WEAK regardless of window (test #6)", () => {
    const result = computeEventTiming({
      eventEffectiveAt: daysBefore(NOW, STALE_EVENT_AFTER_DAYS + 5),
      situationObservedAt: NOW,
      windowTradingDays: 5,
    });
    expect(result.temporalFit).toBe("WEAK");
    expect(result.reasonCode).toBe("temporal:event-stale");
  });

  it("caps at MODERATE when no window exists to compare against, even for an old event (Phase 3D: never STRONG without a window)", () => {
    const result = computeEventTiming({
      eventEffectiveAt: daysBefore(NOW, 20),
      situationObservedAt: NOW,
      windowTradingDays: null,
    });
    expect(result.temporalFit).toBe("MODERATE");
  });

  it("fails closed to TIMING_UNKNOWN/UNKNOWN when the event timestamp is missing (test #10)", () => {
    const result = computeEventTiming({
      eventEffectiveAt: null,
      situationObservedAt: NOW,
      windowTradingDays: 5,
    });
    expect(result.timing).toBe("TIMING_UNKNOWN");
    expect(result.temporalFit).toBe("UNKNOWN");
  });

  it("fails closed to TIMING_UNKNOWN/UNKNOWN when the situation's own observedAt is unparseable", () => {
    const result = computeEventTiming({
      eventEffectiveAt: daysBefore(NOW, 10),
      situationObservedAt: "not-a-real-date",
      windowTradingDays: 5,
    });
    expect(result.timing).toBe("TIMING_UNKNOWN");
    expect(result.temporalFit).toBe("UNKNOWN");
  });

  it("is deterministic — the same inputs always produce the same result (test #20)", () => {
    const params = {
      eventEffectiveAt: daysBefore(NOW, 15),
      situationObservedAt: NOW,
      windowTradingDays: 5 as const,
    };
    expect(computeEventTiming(params)).toEqual(computeEventTiming(params));
  });
});
