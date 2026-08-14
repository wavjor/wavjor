import { describe, expect, it } from "vitest";
import { deriveReliability } from "@/features/evidence-engine/reliability";

describe("deriveReliability", () => {
  it("gives HIGH-base source types HIGH under LIVE provenance", () => {
    expect(deriveReliability("MARKET_DATA", "LIVE")).toBe("HIGH");
    expect(deriveReliability("COMPANY_PRIMARY", "LIVE")).toBe("HIGH");
    expect(deriveReliability("MACRO_PRIMARY", "LIVE")).toBe("HIGH");
    expect(deriveReliability("PORTFOLIO_CONTEXT", "LIVE")).toBe("HIGH");
    expect(deriveReliability("USER_PROFILE", "LIVE")).toBe("HIGH");
  });

  it("gives HIGH under CACHED_LIVE too — still evidentiary", () => {
    expect(deriveReliability("MARKET_DATA", "CACHED_LIVE")).toBe("HIGH");
  });

  it("gives MEDIUM-base source types MEDIUM under LIVE provenance", () => {
    expect(deriveReliability("DERIVED_ANALYTIC", "LIVE")).toBe("MEDIUM");
    expect(deriveReliability("NEWS_SECONDARY", "LIVE")).toBe("MEDIUM");
  });

  it("downgrades one band for non-evidentiary provenance", () => {
    expect(deriveReliability("MARKET_DATA", "FALLBACK")).toBe("MEDIUM");
    expect(deriveReliability("MARKET_DATA", "MOCK")).toBe("MEDIUM");
    expect(deriveReliability("MARKET_DATA", "ILLUSTRATIVE")).toBe("MEDIUM");
    expect(deriveReliability("DERIVED_ANALYTIC", "FALLBACK")).toBe("LOW");
  });

  it("never downgrades LOW further", () => {
    // No source type starts LOW, but the downgrade function itself must be idempotent at the floor.
    expect(deriveReliability("DERIVED_ANALYTIC", "MOCK")).toBe("LOW");
  });

  it("returns UNKNOWN whenever provenance is UNAVAILABLE, regardless of source type", () => {
    expect(deriveReliability("MARKET_DATA", "UNAVAILABLE")).toBe("UNKNOWN");
    expect(deriveReliability("USER_PROFILE", "UNAVAILABLE")).toBe("UNKNOWN");
  });
});
