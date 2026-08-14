import { describe, expect, it } from "vitest";
import { collectEvidence, EVIDENCE_ENGINE_VERSION } from "@/features/evidence-engine/collector";
import {
  buildCauseDriver,
  buildCauseSnapshot,
  buildCompanyFact,
  buildDecisionUserProfile,
  buildEnvironmentSignal,
  buildMacroFact,
  buildPersonalRelevanceAssessment,
  FIXTURE_NOW,
} from "@/features/evidence-engine/test-fixtures";

describe("collectEvidence", () => {
  it("returns an empty, honest bundle when no inputs are supplied — no data does not mean negative evidence", () => {
    const bundle = collectEvidence({ assetSymbol: "NVDA", now: FIXTURE_NOW });
    expect(bundle.items).toHaveLength(0);
    expect(bundle.coverage.independentFamilyCount).toBe(0);
    expect(bundle.coverage.contradictoryFamilies).toHaveLength(0);
  });

  it("combines every supplied source into one bundle", () => {
    const bundle = collectEvidence({
      assetSymbol: "NVDA",
      now: FIXTURE_NOW,
      causeSnapshot: buildCauseSnapshot({ primaryDriver: buildCauseDriver({ driverType: "MOMENTUM" }) }),
      personalRelevance: buildPersonalRelevanceAssessment(),
      decisionProfile: buildDecisionUserProfile(),
      companyFacts: [buildCompanyFact()],
      macroFacts: [buildMacroFact()],
      environmentSignals: [buildEnvironmentSignal()],
    });
    const families = new Set(bundle.items.map((item) => item.family));
    expect(families.has("PRICE_MOMENTUM")).toBe(true);
    expect(families.has("PORTFOLIO_PERSONAL")).toBe(true);
    expect(families.has("FUNDAMENTAL")).toBe(true);
    expect(families.has("MACRO")).toBe(true);
    expect(families.has("MARKET_REGIME")).toBe(true);
  });

  it("dedupes before computing coverage", () => {
    const snapshot = buildCauseSnapshot({ primaryDriver: buildCauseDriver({ driverType: "MOMENTUM" }) });
    const bundle = collectEvidence({ assetSymbol: "NVDA", now: FIXTURE_NOW, causeSnapshot: snapshot });
    const bundleTwice = collectEvidence({
      assetSymbol: "NVDA",
      now: FIXTURE_NOW,
      causeSnapshot: buildCauseSnapshot({
        primaryDriver: buildCauseDriver({ driverType: "MOMENTUM" }),
        supportingDrivers: [buildCauseDriver({ driverType: "MOMENTUM" })], // same evidenceRefId -> same id as primary
      }),
    });
    expect(bundleTwice.items.length).toBe(bundle.items.length);
  });

  it("computes an honest provenanceSummary from real item provenance/isSimulated", () => {
    const bundle = collectEvidence({
      assetSymbol: "NVDA",
      now: FIXTURE_NOW,
      causeSnapshot: buildCauseSnapshot({
        primaryDriver: buildCauseDriver({ driverType: "MOMENTUM", provenance: "LIVE", isSimulated: false }),
      }),
      companyFacts: [buildCompanyFact({ isSimulated: true })],
    });
    expect(bundle.provenanceSummary.totalCount).toBe(bundle.items.length);
    expect(bundle.provenanceSummary.simulatedCount).toBe(1);
    expect(bundle.provenanceSummary.liveCount).toBeGreaterThanOrEqual(1);
  });

  it("stamps a stable version number", () => {
    const bundle = collectEvidence({ assetSymbol: "NVDA", now: FIXTURE_NOW });
    expect(bundle.version).toBe(EVIDENCE_ENGINE_VERSION);
  });

  it("echoes the caller's assetSymbol and asOf verbatim", () => {
    const bundle = collectEvidence({ assetSymbol: "AAPL", now: FIXTURE_NOW });
    expect(bundle.assetSymbol).toBe("AAPL");
    expect(bundle.asOf).toBe(FIXTURE_NOW);
  });

  it("supports a null assetSymbol for market/sector-wide evidence", () => {
    const bundle = collectEvidence({
      assetSymbol: null,
      now: FIXTURE_NOW,
      macroFacts: [buildMacroFact()],
    });
    expect(bundle.assetSymbol).toBeNull();
    expect(bundle.items[0].assetSymbol).toBeNull();
  });
});
