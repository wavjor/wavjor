import { describe, expect, it } from "vitest";
import { classifyNewsThesisRelation } from "@/features/evidence-engine/news-thesis-relation";
import type { EvidenceItem } from "@/features/evidence-engine/types";
import type { ThesisHealth } from "@/features/evidence-engine/health-types";

function newsItem(overrides: Partial<EvidenceItem> = {}): EvidenceItem {
  return {
    id: "evidence:NEWS_CATALYST:earnings:AAPL:ref1",
    family: "NEWS_CATALYST",
    kind: "earnings",
    scope: "ASSET",
    assetSymbol: "AAPL",
    direction: "SUPPORTIVE",
    strength: { score: 70, band: "STRONG" },
    reliability: "HIGH",
    freshness: "FRESH",
    observedAt: "2026-08-17T10:00:00.000Z",
    source: { type: "NEWS_SECONDARY", name: "FMP news", refId: "ref1", url: "https://example.com/a" },
    provenance: "LIVE",
    isSimulated: false,
    title: "Earnings report",
    summary: "Q3 earnings beat estimates.",
    rawMetric: null,
    normalizedValue: null,
    timeframe: null,
    expiresAt: null,
    metadata: {},
    ...overrides,
  };
}

function health(overrides: Partial<ThesisHealth> = {}): ThesisHealth {
  return {
    score: 60,
    state: "HEALTHY",
    trend: "STABLE",
    agreement: {
      score: 60,
      band: "MIXED",
      supportingFamilies: [],
      contradictingFamilies: [],
      mixedFamilies: [],
      neutralFamilies: [],
      unavailableFamilies: [],
      reasonCodes: [],
    },
    coverage: {
      availableFamilies: [],
      supportiveFamilies: [],
      contradictoryFamilies: [],
      neutralFamilies: [],
      unavailableFamilies: [],
      independentFamilyCount: 0,
      supportiveItemCount: 0,
      contradictoryItemCount: 0,
    },
    contradiction: { severity: "NONE", contradictingFamilies: [], criticalContradictions: [], reasonCodes: [] },
    supportiveFamilies: [],
    contradictingFamilies: [],
    criticalContradictions: [],
    freshnessQuality: 80,
    previousScore: null,
    delta: null,
    materiality: null,
    rapidDeterioration: false,
    reasons: [],
    horizon: "SWING",
    asOf: "2026-08-17T10:00:00.000Z",
    ...overrides,
  };
}

describe("classifyNewsThesisRelation", () => {
  it("throws for a non-NEWS_CATALYST item -- never silently misclassifies a different family", () => {
    expect(() => classifyNewsThesisRelation(newsItem({ family: "FUNDAMENTAL" }), health())).toThrow();
  });

  it("INSUFFICIENT_EVIDENCE when provenance is not evidentiary -- weak evidence must not rewrite the thesis", () => {
    expect(classifyNewsThesisRelation(newsItem({ provenance: "UNAVAILABLE" }), health())).toBe(
      "INSUFFICIENT_EVIDENCE",
    );
  });

  it("INSUFFICIENT_EVIDENCE when the item is simulated, even with LIVE provenance", () => {
    expect(classifyNewsThesisRelation(newsItem({ isSimulated: true }), health())).toBe("INSUFFICIENT_EVIDENCE");
  });

  it("INSUFFICIENT_EVIDENCE when direction could not be established", () => {
    expect(classifyNewsThesisRelation(newsItem({ direction: "UNKNOWN" }), health())).toBe("INSUFFICIENT_EVIDENCE");
  });

  it("NEUTRAL when direction is NEUTRAL", () => {
    expect(classifyNewsThesisRelation(newsItem({ direction: "NEUTRAL" }), health())).toBe("NEUTRAL");
  });

  it("NEUTRAL when direction is real but the item is too weak to count as a real signal", () => {
    expect(
      classifyNewsThesisRelation(
        newsItem({ direction: "SUPPORTIVE", strength: { score: 10, band: "VERY_WEAK" } }),
        health(),
      ),
    ).toBe("NEUTRAL");
  });

  it("THESIS_SUPPORTING for a real, evidentiary, non-weak supportive item", () => {
    expect(classifyNewsThesisRelation(newsItem({ direction: "SUPPORTIVE" }), health())).toBe("THESIS_SUPPORTING");
  });

  it("THESIS_WEAKENING for a real contradictory item that isn't a critical contradiction", () => {
    expect(
      classifyNewsThesisRelation(
        newsItem({ direction: "CONTRADICTORY" }),
        health({ criticalContradictions: [] }),
      ),
    ).toBe("THESIS_WEAKENING");
  });

  it("THESIS_INVALIDATING reuses the SAME critical-contradiction determination computeThesisHealth already made -- never a second severity judgment", () => {
    expect(
      classifyNewsThesisRelation(
        newsItem({ direction: "CONTRADICTORY" }),
        health({ criticalContradictions: ["NEWS_CATALYST"], state: "INVALIDATING" }),
      ),
    ).toBe("THESIS_INVALIDATING");
  });
});
