import { describe, expect, it } from "vitest";
import { buildEvidencePresentation } from "@/features/evidence-engine/presentation";
import { collectEvidence } from "@/features/evidence-engine/collector";
import {
  buildCauseContradiction,
  buildCauseDriver,
  buildCauseSnapshot,
  buildPersonalRelevanceAssessment,
  FIXTURE_NOW,
} from "@/features/evidence-engine/test-fixtures";

describe("buildEvidencePresentation", () => {
  it("buckets a strong, fresh, supportive item into strongEvidence", () => {
    const bundle = collectEvidence({
      assetSymbol: "NVDA",
      now: FIXTURE_NOW,
      causeSnapshot: buildCauseSnapshot({
        primaryDriver: buildCauseDriver({ driverType: "MOMENTUM", supportScore: 85, observedAt: FIXTURE_NOW }),
      }),
    });
    const presentation = buildEvidencePresentation(bundle);
    expect(presentation.strongEvidence.length).toBeGreaterThan(0);
    expect(presentation.strongEvidence[0].family).toBe("PRICE_MOMENTUM");
  });

  it("buckets a weak supportive item into supporting, not strongEvidence", () => {
    const bundle = collectEvidence({
      assetSymbol: "NVDA",
      now: FIXTURE_NOW,
      causeSnapshot: buildCauseSnapshot({
        primaryDriver: buildCauseDriver({ driverType: "MOMENTUM", supportScore: 30, observedAt: FIXTURE_NOW }),
      }),
    });
    const presentation = buildEvidencePresentation(bundle);
    expect(presentation.strongEvidence).toHaveLength(0);
    expect(presentation.supporting.length).toBeGreaterThan(0);
  });

  it("buckets every contradictory item into contradicting, regardless of strength", () => {
    const bundle = collectEvidence({
      assetSymbol: "NVDA",
      now: FIXTURE_NOW,
      causeSnapshot: buildCauseSnapshot({
        primaryDriver: buildCauseDriver({ driverType: "MOMENTUM" }),
        contradictingEvidence: [buildCauseContradiction({ driverType: "VOLUME" })],
      }),
    });
    const presentation = buildEvidencePresentation(bundle);
    expect(presentation.contradicting).toHaveLength(1);
    expect(presentation.contradicting[0].family).toBe("VOLUME_LIQUIDITY");
  });

  it("lists every unavailable family under missing, as an honest gap not a negative", () => {
    const bundle = collectEvidence({ assetSymbol: "NVDA", now: FIXTURE_NOW });
    const presentation = buildEvidencePresentation(bundle);
    expect(presentation.missing.length).toBeGreaterThan(0);
    expect(presentation.missing.every((line) => line.text.startsWith("No "))).toBe(true);
  });

  it("demotes a stale strong-supportive item out of strongEvidence into supporting", () => {
    const staleObservedAt = "2026-08-01T00:00:00.000Z"; // well past PRICE_MOMENTUM's stale window relative to FIXTURE_NOW
    const bundle = collectEvidence({
      assetSymbol: "NVDA",
      now: FIXTURE_NOW,
      causeSnapshot: buildCauseSnapshot({
        primaryDriver: buildCauseDriver({ driverType: "MOMENTUM", supportScore: 90, observedAt: staleObservedAt }),
      }),
    });
    const presentation = buildEvidencePresentation(bundle);
    expect(presentation.strongEvidence).toHaveLength(0);
    expect(presentation.supporting.length).toBeGreaterThan(0);
  });

  it("includes a NEUTRAL personal ownership item under supporting, never contradicting", () => {
    const bundle = collectEvidence({
      assetSymbol: "NVDA",
      now: FIXTURE_NOW,
      personalRelevance: buildPersonalRelevanceAssessment(),
    });
    const presentation = buildEvidencePresentation(bundle);
    expect(presentation.supporting.some((line) => line.family === "PORTFOLIO_PERSONAL")).toBe(true);
    expect(presentation.contradicting.some((line) => line.family === "PORTFOLIO_PERSONAL")).toBe(false);
  });

  it("produces plain-language text, never a raw enum value", () => {
    const bundle = collectEvidence({
      assetSymbol: "NVDA",
      now: FIXTURE_NOW,
      causeSnapshot: buildCauseSnapshot({ primaryDriver: buildCauseDriver({ driverType: "MOMENTUM" }) }),
    });
    const presentation = buildEvidencePresentation(bundle);
    const allText = [...presentation.strongEvidence, ...presentation.supporting].map((line) => line.text);
    expect(allText.some((text) => text.includes("_"))).toBe(false);
  });
});
