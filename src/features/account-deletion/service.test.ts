import { describe, expect, it } from "vitest";
import {
  GRACE_PERIOD_DAYS,
  computeDeletionEffectiveAt,
  isConfirmationEmailValid,
  isEligibleForCleanup,
} from "@/features/account-deletion/service";

describe("computeDeletionEffectiveAt", () => {
  it("adds exactly the grace period, no more no less", () => {
    const requestedAt = "2026-08-15T12:00:00.000Z";
    const effectiveAt = computeDeletionEffectiveAt(requestedAt);
    const deltaDays = (Date.parse(effectiveAt) - Date.parse(requestedAt)) / (1000 * 60 * 60 * 24);
    expect(deltaDays).toBeCloseTo(GRACE_PERIOD_DAYS, 10);
    expect(GRACE_PERIOD_DAYS).toBe(30);
  });
});

describe("isConfirmationEmailValid", () => {
  it("accepts an exact match", () => {
    expect(isConfirmationEmailValid("user@wavjor.test", "user@wavjor.test")).toBe(true);
  });
  it("is case-insensitive and trims whitespace", () => {
    expect(isConfirmationEmailValid("  USER@Wavjor.TEST  ", "user@wavjor.test")).toBe(true);
  });
  it("rejects a different email", () => {
    expect(isConfirmationEmailValid("someone-else@wavjor.test", "user@wavjor.test")).toBe(false);
  });
  it("rejects an empty confirmation", () => {
    expect(isConfirmationEmailValid("", "user@wavjor.test")).toBe(false);
  });
});

describe("isEligibleForCleanup", () => {
  it("is not eligible before the effective date", () => {
    expect(isEligibleForCleanup("2026-09-14T12:00:00.000Z", "2026-09-01T00:00:00.000Z")).toBe(false);
  });
  it("is eligible exactly at the effective instant", () => {
    expect(isEligibleForCleanup("2026-09-14T12:00:00.000Z", "2026-09-14T12:00:00.000Z")).toBe(true);
  });
  it("is eligible after the effective date", () => {
    expect(isEligibleForCleanup("2026-09-14T12:00:00.000Z", "2026-10-01T00:00:00.000Z")).toBe(true);
  });
});
