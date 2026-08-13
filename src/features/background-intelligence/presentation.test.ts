import { describe, expect, it } from "vitest";
import {
  applyLastVisitWatermark,
  classifyRadarAttention,
  classifySignalAttention,
  dedupeCrossEngineBySymbol,
  radarNovelty,
  radarToBackgroundItem,
  resolveWhileYouWereAwayDisplayState,
  signalNovelty,
  signalToBackgroundItem,
} from "@/features/background-intelligence/presentation";
import {
  BI_FIXTURE_TIME,
  buildRadarSituationRecordFixture,
  buildSignalRecordFixture,
} from "@/features/background-intelligence/test-fixtures";

describe("radarToBackgroundItem — Radar Intelligence Presentation V2 title fix", () => {
  it("21. title is no longer the generic 'SYMBOL: positive development' wording", () => {
    const item = radarToBackgroundItem(
      buildRadarSituationRecordFixture({ primarySymbol: "AAPL", direction: "POSITIVE" }),
    );
    expect(item.title).not.toBe("AAPL: positive development");
    expect(item.title).not.toMatch(/^AAPL: (positive|negative|notable) development$/);
    expect(item.title.length).toBeGreaterThan(0);
  });

  it("22. a specific supporting driver produces a specific, evidence-derived title", () => {
    const item = radarToBackgroundItem(
      buildRadarSituationRecordFixture({
        primarySymbol: "NVDA",
        direction: "POSITIVE",
        cause: {
          classification: "LIKELY_DRIVER",
          primaryDriver: null,
          supportingDrivers: [
            {
              driverType: "MOMENTUM",
              isCatalystLike: false,
              evidenceRefId: "e1",
              family: "market",
              direction: "POSITIVE",
              effectiveAt: BI_FIXTURE_TIME,
              observedAt: BI_FIXTURE_TIME,
              provenance: "LIVE",
              isSimulated: false,
              supportScore: 70,
              timing: "EVENT_DURING_MOVE",
              temporalFit: "STRONG",
              reasonCode: "fixture",
              headline: null,
              sourceName: null,
              sourceUrl: null,
              rawMetricValue: null,
              benchmarkSymbol: null,
            },
          ],
          contradictingEvidence: [],
          confidenceScore: 70,
          temporalFit: "STRONG",
          directionFit: "ALIGNED",
          reasonCodes: ["fixture"],
        },
      }),
    );
    expect(item.title).toBe("NVDA momentum is improving.");
  });
});

describe("classifyRadarAttention", () => {
  it("CRITICAL severity + OWNED relevance is CRITICAL", () => {
    const record = buildRadarSituationRecordFixture({
      severity: { score: 90, band: "CRITICAL", components: [] },
      relevance: { tier: "OWNED", personalImpact: 90, reasons: [] },
    });
    expect(classifyRadarAttention(record)).toBe("CRITICAL");
  });

  it("IMPORTANT severity + WATCHLIST relevance is ATTENTION", () => {
    const record = buildRadarSituationRecordFixture({
      severity: { score: 60, band: "IMPORTANT", components: [] },
      relevance: { tier: "WATCHLIST", personalImpact: 50, reasons: [] },
    });
    expect(classifyRadarAttention(record)).toBe("ATTENTION");
  });

  it("real evidence with some relevance but not CRITICAL/IMPORTANT+personal is NOTABLE", () => {
    const record = buildRadarSituationRecordFixture({
      severity: { score: 30, band: "NORMAL", components: [] },
      relevance: { tier: "OPPORTUNITY", personalImpact: 30, reasons: [] },
    });
    expect(classifyRadarAttention(record)).toBe("NOTABLE");
  });

  it("no personal relevance at all is WATCHING", () => {
    const record = buildRadarSituationRecordFixture({
      severity: { score: 30, band: "NORMAL", components: [] },
      relevance: { tier: "GENERAL", personalImpact: 10, reasons: [] },
    });
    expect(classifyRadarAttention(record)).toBe("WATCHING");
  });

  it("RESOLVED lifecycle is always BACKGROUND_ONLY, even at CRITICAL severity", () => {
    const record = buildRadarSituationRecordFixture({
      lifecycle: "RESOLVED",
      severity: { score: 95, band: "CRITICAL", components: [] },
      relevance: { tier: "OWNED", personalImpact: 95, reasons: [] },
    });
    expect(classifyRadarAttention(record)).toBe("BACKGROUND_ONLY");
  });

  it("INVALIDATED lifecycle is always BACKGROUND_ONLY", () => {
    const record = buildRadarSituationRecordFixture({ lifecycle: "INVALIDATED" });
    expect(classifyRadarAttention(record)).toBe("BACKGROUND_ONLY");
  });

  it("simulated evidence can never be CRITICAL/ATTENTION/NOTABLE/WATCHING — fail-closed to BACKGROUND_ONLY", () => {
    const record = buildRadarSituationRecordFixture({
      isSimulated: true,
      provenance: "MOCK",
      severity: { score: 95, band: "CRITICAL", components: [] },
      relevance: { tier: "OWNED", personalImpact: 95, reasons: [] },
    });
    expect(classifyRadarAttention(record)).toBe("BACKGROUND_ONLY");
  });

  it("non-evidentiary provenance (FALLBACK) also fails closed to BACKGROUND_ONLY", () => {
    const record = buildRadarSituationRecordFixture({ provenance: "FALLBACK" });
    expect(classifyRadarAttention(record)).toBe("BACKGROUND_ONLY");
  });
});

describe("classifySignalAttention", () => {
  it("actionable STRONG signal on a concentrated HOLDING is CRITICAL", () => {
    const record = buildSignalRecordFixture({
      strength: { score: 85, band: "STRONG", components: [] },
      relevance: {
        tier: "HOLDING",
        positionWeightPercent: 30,
        portfolioConcentrationFlag: true,
        assetConcentrationFlag: true,
        reasons: [],
      },
      compliance: { actionEligible: true, reasons: [] },
    });
    expect(classifySignalAttention(record)).toBe("CRITICAL");
  });

  it("actionable STRONG signal on a non-concentrated HOLDING is ATTENTION", () => {
    const record = buildSignalRecordFixture({
      strength: { score: 85, band: "STRONG", components: [] },
      relevance: {
        tier: "HOLDING",
        positionWeightPercent: 5,
        portfolioConcentrationFlag: false,
        assetConcentrationFlag: false,
        reasons: [],
      },
      compliance: { actionEligible: true, reasons: [] },
    });
    expect(classifySignalAttention(record)).toBe("ATTENTION");
  });

  it("actionable MODERATE signal on a HOLDING is NOTABLE", () => {
    const record = buildSignalRecordFixture({
      strength: { score: 55, band: "MODERATE", components: [] },
      compliance: { actionEligible: true, reasons: [] },
    });
    expect(classifySignalAttention(record)).toBe("NOTABLE");
  });

  it("no personal relationship (tier NONE) is WATCHING even with strong evidence", () => {
    const record = buildSignalRecordFixture({
      strength: { score: 85, band: "STRONG", components: [] },
      relevance: {
        tier: "NONE",
        positionWeightPercent: null,
        portfolioConcentrationFlag: false,
        assetConcentrationFlag: false,
        reasons: [],
      },
    });
    expect(classifySignalAttention(record)).toBe("WATCHING");
  });

  it("CLOSED lifecycle is always BACKGROUND_ONLY", () => {
    const record = buildSignalRecordFixture({ lifecycle: "CLOSED" });
    expect(classifySignalAttention(record)).toBe("BACKGROUND_ONLY");
  });

  it("INVALIDATED lifecycle is always BACKGROUND_ONLY", () => {
    const record = buildSignalRecordFixture({ lifecycle: "INVALIDATED" });
    expect(classifySignalAttention(record)).toBe("BACKGROUND_ONLY");
  });

  it("simulated evidence fails closed to BACKGROUND_ONLY regardless of strength/relevance", () => {
    const record = buildSignalRecordFixture({ isSimulated: true, provenance: "MOCK" });
    expect(classifySignalAttention(record)).toBe("BACKGROUND_ONLY");
  });

  it("INSUFFICIENT_EVIDENCE direction with no evidentiary provenance fails closed", () => {
    const record = buildSignalRecordFixture({
      direction: "INSUFFICIENT_EVIDENCE",
      provenance: "UNAVAILABLE",
      evidence: [],
    });
    expect(classifySignalAttention(record)).toBe("BACKGROUND_ONLY");
  });
});

describe("novelty derivation", () => {
  it("radar FIRST_DETECTION novelty maps to NEW", () => {
    const record = buildRadarSituationRecordFixture({ novelty: "FIRST_DETECTION" });
    expect(radarNovelty(record)).toBe("NEW");
  });

  it("radar NO_MEANINGFUL_CHANGE on an ACTIVE lifecycle maps to UNCHANGED", () => {
    const record = buildRadarSituationRecordFixture({
      lifecycle: "ACTIVE",
      novelty: "NO_MEANINGFUL_CHANGE",
    });
    expect(radarNovelty(record)).toBe("UNCHANGED");
  });

  it("signal NEW lifecycle maps to NEW", () => {
    const record = buildSignalRecordFixture({ lifecycle: "NEW" });
    expect(signalNovelty(record)).toBe("NEW");
  });

  it("signal STRENGTHENING lifecycle maps to MATERIAL_CHANGE", () => {
    const record = buildSignalRecordFixture({ lifecycle: "STRENGTHENING" });
    expect(signalNovelty(record)).toBe("MATERIAL_CHANGE");
  });

  it("signal ACTIVE lifecycle (no change) maps to UNCHANGED", () => {
    const record = buildSignalRecordFixture({ lifecycle: "ACTIVE" });
    expect(signalNovelty(record)).toBe("UNCHANGED");
  });
});

describe("radarToBackgroundItem / signalToBackgroundItem — mapping", () => {
  it("maps a HOLDING signal with real position weight into a personalized whyItMatters sentence", () => {
    const item = signalToBackgroundItem(
      buildSignalRecordFixture({
        relevance: {
          tier: "HOLDING",
          positionWeightPercent: 12.5,
          portfolioConcentrationFlag: false,
          assetConcentrationFlag: false,
          reasons: [],
        },
      }),
    );
    expect(item.whyItMatters).toContain("AAPL");
    expect(item.whyItMatters).toContain("12.5%");
  });

  it("falls back to a restrained generic reason when there is no personal relationship", () => {
    const item = signalToBackgroundItem(
      buildSignalRecordFixture({
        relevance: {
          tier: "NONE",
          positionWeightPercent: null,
          portfolioConcentrationFlag: false,
          assetConcentrationFlag: false,
          reasons: [],
        },
      }),
    );
    expect(item.whyItMatters).toBe(
      "Wavjor detected a market change that may be worth knowing about.",
    );
  });

  it("a watchlist radar situation gets the exact spec-suggested fallback phrasing", () => {
    const item = radarToBackgroundItem(
      buildRadarSituationRecordFixture({
        relevance: { tier: "WATCHLIST", personalImpact: 40, reasons: [] },
      }),
    );
    expect(item.whyItMatters).toContain("watchlist");
  });

  it("a simulated signal carries a non-null trustCaveat and isSimulated: true", () => {
    const item = signalToBackgroundItem(
      buildSignalRecordFixture({ isSimulated: true, provenance: "MOCK" }),
    );
    expect(item.isSimulated).toBe(true);
    expect(item.trustCaveat).not.toBeNull();
  });

  it("a signal with zero evidence gets an insufficient-evidence trustCaveat", () => {
    const item = signalToBackgroundItem(buildSignalRecordFixture({ evidence: [] }));
    expect(item.trustCaveat).not.toBeNull();
    expect(item.confidenceLabel).toBe("INSUFFICIENT");
  });

  it("a fully evidentiary, non-simulated item has a null trustCaveat", () => {
    const item = signalToBackgroundItem(buildSignalRecordFixture());
    expect(item.trustCaveat).toBeNull();
  });

  it("href is null for a radar situation with no primary symbol, real for one with a symbol", () => {
    const withSymbol = radarToBackgroundItem(buildRadarSituationRecordFixture());
    expect(withSymbol.href).toBe("/assets/AAPL");
    const withoutSymbol = radarToBackgroundItem(
      buildRadarSituationRecordFixture({ primarySymbol: null }),
    );
    expect(withoutSymbol.href).toBeNull();
  });

  it("id is the stable underlying engine id, safe as a React key across re-evaluations", () => {
    const item = signalToBackgroundItem(buildSignalRecordFixture());
    expect(item.id).toBe("sig:asset:AAPL");
  });

  it("Market Intelligence V2 Phase 11 — a radar item with thesis/cause/personal-relevance/decision-guidance surfaces every field verbatim", () => {
    const item = radarToBackgroundItem(
      buildRadarSituationRecordFixture({
        thesis: {
          state: "CONFIRMING",
          sinceAt: BI_FIXTURE_TIME,
          previousState: "EARLY_SETUP",
          reasonCodes: [],
          confirmationScore: 55,
          horizon: "SWING",
          cause: null,
          materialUpdates: [],
        },
        cause: {
          classification: "LIKELY_DRIVER",
          primaryDriver: null,
          supportingDrivers: [],
          contradictingEvidence: [],
          confidenceScore: 70,
          temporalFit: "STRONG",
          directionFit: "ALIGNED",
          reasonCodes: [],
        },
        personalRelevance: {
          relevanceClass: "BROADER_OPPORTUNITY",
          isHeld: false,
          isWatchlisted: false,
          portfolioWeightPercent: 0,
          riskAlignment: "NOT_ALIGNED_WITH_YOUR_RISK_PROFILE",
          horizonAlignment: "ALIGNED",
          reasonCodes: [],
        },
        decisionGuidance: {
          setupQuality: {
            score: 60,
            band: "HIGH_QUALITY",
            hardGateApplied: false,
            reasonCodes: [],
          },
          actionConfidence: { score: 50, band: "MODERATE", reasonCodes: [] },
          action: "INVESTIGATE",
          strongActionEligibility: "BLOCKED_POLICY",
          positionSizing: { status: "POSITION_SIZE_UNAVAILABLE", reasonCodes: [] },
          reasonCodes: [],
        },
      }),
    );
    expect(item.thesisState).toBe("CONFIRMING");
    expect(item.previousThesisState).toBe("EARLY_SETUP");
    expect(item.causeClassification).toBe("LIKELY_DRIVER");
    expect(item.relevanceClass).toBe("BROADER_OPPORTUNITY");
    expect(item.riskAlignment).toBe("NOT_ALIGNED_WITH_YOUR_RISK_PROFILE");
    expect(item.decisionAction).toBe("INVESTIGATE");
    expect(item.setupQualityBand).toBe("HIGH_QUALITY");
  });

  it("Market Intelligence V2 Phase 11 — a radar item whose Phase 4/5/6 layers never ran degrades every new field to null, never fabricated", () => {
    const item = radarToBackgroundItem(buildRadarSituationRecordFixture());
    expect(item.thesisState).toBeNull();
    expect(item.previousThesisState).toBeNull();
    expect(item.causeClassification).toBeNull();
    expect(item.relevanceClass).toBeNull();
    expect(item.riskAlignment).toBeNull();
    expect(item.decisionAction).toBeNull();
    expect(item.setupQualityBand).toBeNull();
  });

  it("Market Intelligence V2 Phase 11 — a signal item never carries thesis/cause/personal-relevance/decision-guidance fields (Radar-only concepts)", () => {
    const item = signalToBackgroundItem(buildSignalRecordFixture());
    expect(item.thesisState).toBeNull();
    expect(item.previousThesisState).toBeNull();
    expect(item.causeClassification).toBeNull();
    expect(item.relevanceClass).toBeNull();
    expect(item.decisionAction).toBeNull();
  });
});

describe("applyLastVisitWatermark", () => {
  it("a null watermark (never visited) marks every item as new", () => {
    const items = [
      signalToBackgroundItem(buildSignalRecordFixture()),
      radarToBackgroundItem(buildRadarSituationRecordFixture()),
    ];
    const result = applyLastVisitWatermark(items, null);
    expect(result.every((item) => item.isNewSinceLastVisit)).toBe(true);
  });

  it("an item observed after the watermark is new; one observed at/before it is not", () => {
    const newer = signalToBackgroundItem(
      buildSignalRecordFixture({ updatedAt: "2026-08-10T13:00:00.000Z" }),
    );
    const older = radarToBackgroundItem(
      buildRadarSituationRecordFixture({ lastObservedAt: "2026-08-10T11:00:00.000Z" }),
    );
    const [newerResult, olderResult] = applyLastVisitWatermark(
      [newer, older],
      "2026-08-10T12:00:00.000Z",
    );
    expect(newerResult.isNewSinceLastVisit).toBe(true);
    expect(olderResult.isNewSinceLastVisit).toBe(false);
  });

  it("never mutates the input array or its items", () => {
    const items = [signalToBackgroundItem(buildSignalRecordFixture())];
    const originalItem = items[0];
    const result = applyLastVisitWatermark(items, null);
    expect(result).not.toBe(items);
    expect(result[0]).not.toBe(originalItem);
    expect(originalItem.isNewSinceLastVisit).toBe(false);
  });
});

describe("resolveWhileYouWereAwayDisplayState", () => {
  it("real findings always win — 'list' regardless of monitoring status, whenever items exist (#1)", () => {
    expect(
      resolveWhileYouWereAwayDisplayState({
        monitoringStatus: { status: "HEALTHY" },
        itemCount: 3,
      }),
    ).toBe("list");
    expect(
      resolveWhileYouWereAwayDisplayState({
        monitoringStatus: { status: "PARTIAL" },
        itemCount: 1,
      }),
    ).toBe("list");
  });

  it("NEVER_RUN with zero items is 'starting' — shown, never silently hidden (#4 never-run → starting state)", () => {
    expect(
      resolveWhileYouWereAwayDisplayState({
        monitoringStatus: { status: "NEVER_RUN" },
        itemCount: 0,
      }),
    ).toBe("starting");
  });

  it("UNAVAILABLE with zero items is 'unavailable' — shown, never silently hidden nor presented as calm (#3/#5)", () => {
    expect(
      resolveWhileYouWereAwayDisplayState({
        monitoringStatus: { status: "UNAVAILABLE" },
        itemCount: 0,
      }),
    ).toBe("unavailable");
  });

  it("HEALTHY with zero items is unqualified 'calm' — the only state allowed a strong reassurance claim (#1)", () => {
    expect(
      resolveWhileYouWereAwayDisplayState({
        monitoringStatus: { status: "HEALTHY" },
        itemCount: 0,
      }),
    ).toBe("calm");
  });

  it("PARTIAL with zero items is 'calm-partial', never plain 'calm' — partial coverage must never claim 'everything looks steady' (#2/#5)", () => {
    expect(
      resolveWhileYouWereAwayDisplayState({
        monitoringStatus: { status: "PARTIAL" },
        itemCount: 0,
      }),
    ).toBe("calm-partial");
  });
});

describe("dedupeCrossEngineBySymbol — Dashboard V2 consolidation", () => {
  it("drops a signal-origin item when a radar-origin item shares its symbol", () => {
    const signalItem = signalToBackgroundItem(buildSignalRecordFixture({ symbol: "AAPL" }));
    const radarItem = radarToBackgroundItem(
      buildRadarSituationRecordFixture({ primarySymbol: "AAPL" }),
    );
    const result = dedupeCrossEngineBySymbol([signalItem, radarItem]);
    expect(result).toEqual([radarItem]);
  });

  it("is order-independent — the radar item wins no matter which one comes first", () => {
    const signalItem = signalToBackgroundItem(buildSignalRecordFixture({ symbol: "AAPL" }));
    const radarItem = radarToBackgroundItem(
      buildRadarSituationRecordFixture({ primarySymbol: "AAPL" }),
    );
    expect(dedupeCrossEngineBySymbol([radarItem, signalItem])).toEqual([radarItem]);
  });

  it("leaves a symbol covered by only one engine untouched", () => {
    const signalOnly = signalToBackgroundItem(buildSignalRecordFixture({ symbol: "MSFT" }));
    const radarOnly = radarToBackgroundItem(
      buildRadarSituationRecordFixture({ primarySymbol: "GOOGL" }),
    );
    const result = dedupeCrossEngineBySymbol([signalOnly, radarOnly]);
    expect(result).toEqual([signalOnly, radarOnly]);
  });

  it("does not collapse two distinct real events for different symbols", () => {
    const aapl = radarToBackgroundItem(buildRadarSituationRecordFixture({ primarySymbol: "AAPL" }));
    const nvda = signalToBackgroundItem(buildSignalRecordFixture({ symbol: "NVDA" }));
    const result = dedupeCrossEngineBySymbol([aapl, nvda]);
    expect(result).toEqual([aapl, nvda]);
  });

  it("leaves a null-symbol signal item untouched even when a radar item exists", () => {
    const nullSymbolSignal = signalToBackgroundItem(buildSignalRecordFixture({ symbol: "AAPL" }));
    nullSymbolSignal.symbol = null;
    const radarItem = radarToBackgroundItem(
      buildRadarSituationRecordFixture({ primarySymbol: "AAPL" }),
    );
    const result = dedupeCrossEngineBySymbol([nullSymbolSignal, radarItem]);
    expect(result).toEqual([nullSymbolSignal, radarItem]);
  });

  it("returns the input unchanged when no radar items are present", () => {
    const items = [
      signalToBackgroundItem(buildSignalRecordFixture({ symbol: "AAPL" })),
      signalToBackgroundItem(buildSignalRecordFixture({ symbol: "NVDA" })),
    ];
    expect(dedupeCrossEngineBySymbol(items)).toEqual(items);
  });
});
