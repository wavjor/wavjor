import { describe, expect, it } from "vitest";
import { isReplaySafe } from "@/features/master-brain/time/types";

describe("isReplaySafe", () => {
  it("is false when effectiveAt is null — never fabricated", () => {
    expect(
      isReplaySafe({
        effectiveAt: null,
        ingestedAt: "2026-08-19T10:00:00.000Z",
        evaluatedAt: "2026-08-19T11:00:00.000Z",
      }),
    ).toBe(false);
  });

  it("is true when effectiveAt is at or before evaluatedAt", () => {
    expect(
      isReplaySafe({
        effectiveAt: "2026-08-19T09:00:00.000Z",
        ingestedAt: "2026-08-19T10:00:00.000Z",
        evaluatedAt: "2026-08-19T11:00:00.000Z",
      }),
    ).toBe(true);
  });

  it("is false when effectiveAt is after evaluatedAt (never trusted even if a source claims it)", () => {
    expect(
      isReplaySafe({
        effectiveAt: "2026-08-19T12:00:00.000Z",
        ingestedAt: "2026-08-19T10:00:00.000Z",
        evaluatedAt: "2026-08-19T11:00:00.000Z",
      }),
    ).toBe(false);
  });
});
