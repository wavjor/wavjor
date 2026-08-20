import { describe, expect, it } from "vitest";
import { deriveReliability } from "@/features/master-brain/reliability/reliability";

describe("deriveReliability", () => {
  it("is HIGH with no degradation reasons", () => {
    expect(deriveReliability([])).toEqual({ band: "HIGH", degradedBy: [] });
  });

  it("is MODERATE with exactly one non-severe reason", () => {
    expect(deriveReliability(["MISSING_INPUT"]).band).toBe("MODERATE");
  });

  it("is LOW with two non-severe reasons", () => {
    expect(deriveReliability(["MISSING_INPUT", "STALE_INPUT"]).band).toBe("LOW");
  });

  it("is UNRELIABLE with three or more reasons", () => {
    expect(deriveReliability(["MISSING_INPUT", "STALE_INPUT", "CONFLICTING_EVIDENCE"]).band).toBe(
      "UNRELIABLE",
    );
  });

  it("is UNRELIABLE whenever simulated provider data is present, even alone", () => {
    expect(deriveReliability(["SIMULATED_PROVIDER_DATA"]).band).toBe("UNRELIABLE");
  });

  it("is UNRELIABLE whenever quarantined data is present, even alone", () => {
    expect(deriveReliability(["QUARANTINED_DATA"]).band).toBe("UNRELIABLE");
  });

  it("deduplicates repeated reasons before banding", () => {
    const result = deriveReliability(["MISSING_INPUT", "MISSING_INPUT"]);
    expect(result.degradedBy).toEqual(["MISSING_INPUT"]);
    expect(result.band).toBe("MODERATE");
  });
});
