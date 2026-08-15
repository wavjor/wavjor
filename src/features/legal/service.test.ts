import { describe, expect, it } from "vitest";
import { needsReconsent } from "@/features/legal/service";

describe("needsReconsent", () => {
  it("false when no version has ever been published", () => {
    expect(needsReconsent({ documentType: "terms", currentVersion: null, acceptedVersion: null, acceptedAt: null })).toBe(false);
  });

  it("true when a version exists but the user never accepted anything", () => {
    expect(
      needsReconsent({ documentType: "terms", currentVersion: "v1", acceptedVersion: null, acceptedAt: null }),
    ).toBe(true);
  });

  it("false when the accepted version matches the current version", () => {
    expect(
      needsReconsent({
        documentType: "terms",
        currentVersion: "v1",
        acceptedVersion: "v1",
        acceptedAt: "2026-08-15T00:00:00.000Z",
      }),
    ).toBe(false);
  });

  it("true when the current version has moved past what the user accepted", () => {
    expect(
      needsReconsent({
        documentType: "terms",
        currentVersion: "v2",
        acceptedVersion: "v1",
        acceptedAt: "2026-08-15T00:00:00.000Z",
      }),
    ).toBe(true);
  });
});
