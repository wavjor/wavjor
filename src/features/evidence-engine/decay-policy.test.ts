import { describe, expect, it } from "vitest";
import { deriveFreshness } from "@/features/evidence-engine/decay-policy";
import { FIXTURE_NOW } from "@/features/evidence-engine/test-fixtures";

function minutesBefore(now: string, minutes: number): string {
  return new Date(new Date(now).getTime() - minutes * 60_000).toISOString();
}

describe("deriveFreshness", () => {
  it("reports FRESH just after observation for a fast-decay family", () => {
    expect(
      deriveFreshness({ family: "PRICE_MOMENTUM", observedAt: minutesBefore(FIXTURE_NOW, 5), now: FIXTURE_NOW }),
    ).toBe("FRESH");
  });

  it("reports AGING once past the fresh window", () => {
    expect(
      deriveFreshness({ family: "PRICE_MOMENTUM", observedAt: minutesBefore(FIXTURE_NOW, 120), now: FIXTURE_NOW }),
    ).toBe("AGING");
  });

  it("reports STALE once past the aging window", () => {
    expect(
      deriveFreshness({
        family: "PRICE_MOMENTUM",
        observedAt: minutesBefore(FIXTURE_NOW, 2 * 24 * 60),
        now: FIXTURE_NOW,
      }),
    ).toBe("STALE");
  });

  it("reports EXPIRED once past the stale window (natural decay end-state)", () => {
    expect(
      deriveFreshness({
        family: "PRICE_MOMENTUM",
        observedAt: minutesBefore(FIXTURE_NOW, 10 * 24 * 60),
        now: FIXTURE_NOW,
      }),
    ).toBe("EXPIRED");
  });

  it("respects a slower decay family's own longer windows", () => {
    // Same age that would be STALE for PRICE_MOMENTUM is still FRESH for MACRO (7-day fresh window).
    expect(
      deriveFreshness({ family: "MACRO", observedAt: minutesBefore(FIXTURE_NOW, 2 * 24 * 60), now: FIXTURE_NOW }),
    ).toBe("FRESH");
  });

  it("reports EXPIRED once a hard expiresAt has passed, regardless of decay windows", () => {
    expect(
      deriveFreshness({
        family: "MACRO",
        observedAt: minutesBefore(FIXTURE_NOW, 5),
        now: FIXTURE_NOW,
        expiresAt: minutesBefore(FIXTURE_NOW, 1),
      }),
    ).toBe("EXPIRED");
  });

  it("reports UNKNOWN for a family with no decay policy (HISTORICAL_BEHAVIOR)", () => {
    expect(
      deriveFreshness({ family: "HISTORICAL_BEHAVIOR", observedAt: FIXTURE_NOW, now: FIXTURE_NOW }),
    ).toBe("UNKNOWN");
  });

  it("reports UNKNOWN for an unparsable observedAt", () => {
    expect(
      deriveFreshness({ family: "PRICE_MOMENTUM", observedAt: "not-a-date", now: FIXTURE_NOW }),
    ).toBe("UNKNOWN");
  });

  it("reports UNKNOWN for a negative age (observedAt in the future)", () => {
    expect(
      deriveFreshness({
        family: "PRICE_MOMENTUM",
        observedAt: new Date(new Date(FIXTURE_NOW).getTime() + 60_000).toISOString(),
        now: FIXTURE_NOW,
      }),
    ).toBe("UNKNOWN");
  });
});
