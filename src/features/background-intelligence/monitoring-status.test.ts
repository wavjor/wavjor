import { describe, expect, it } from "vitest";
import { deriveBackgroundMonitoringStatus } from "@/features/background-intelligence/monitoring-status";
import {
  buildRadarSituationRecordFixture,
  buildSignalRecordFixture,
} from "@/features/background-intelligence/test-fixtures";
import type { SignalEvidenceRef } from "@/features/signal-engine/types";
import type { RadarEvidenceRef } from "@/features/radar-engine/types";

const LIVE_MARKET_EVIDENCE: SignalEvidenceRef = {
  refId: "fus:asset_move:asset:AAPL:movement:5D",
  situationType: "ASSET_MOVE",
  subjectKey: "asset:AAPL:movement:5D",
  direction: "POSITIVE",
  importanceBand: "HIGH",
  confidenceScore: 80,
  window: "5D",
  role: "PRIMARY",
  evidenceFamilies: ["market"],
  conflictCount: 0,
  observedAt: "2026-08-11T12:00:00.000Z",
  effectiveAt: "2026-08-11T12:00:00.000Z",
  isSimulated: false,
  provenance: "LIVE",
  supportStatus: "SUPPORTING",
  reasonCode: "supporting:primary",
};

const LIVE_COMPANY_EVIDENCE: SignalEvidenceRef = {
  ...LIVE_MARKET_EVIDENCE,
  refId: "fus:company_event:asset:AAPL:profile",
  evidenceFamilies: ["company"],
};

const MOCK_NEWS_EVIDENCE: SignalEvidenceRef = {
  ...LIVE_MARKET_EVIDENCE,
  refId: "fus:company_event:asset:AAPL:event:fev:aapl:earnings",
  evidenceFamilies: ["event"],
  isSimulated: true,
  provenance: "MOCK",
  supportStatus: "EXCLUDED_PROVENANCE",
  reasonCode: "excluded:non-evidentiary-provenance",
};

/** A real-attempt, non-simulated, but still non-evidentiary fallback (e.g. a stale/unavailable provider read that isn't literally fabricated data). */
const FALLBACK_NEWS_EVIDENCE: SignalEvidenceRef = {
  ...MOCK_NEWS_EVIDENCE,
  isSimulated: false,
  provenance: "FALLBACK",
};

function radarEvidenceFrom(ref: SignalEvidenceRef): RadarEvidenceRef {
  return {
    refId: ref.refId,
    kind: "fused-situation",
    situationType: ref.situationType,
    subjectKey: ref.subjectKey,
    direction: ref.direction,
    importanceBand: ref.importanceBand,
    confidenceScore: ref.confidenceScore,
    window: ref.window,
    evidenceFamilies: ref.evidenceFamilies,
    observedAt: ref.observedAt,
    effectiveAt: ref.effectiveAt,
    isSimulated: ref.isSimulated,
    provenance: ref.provenance,
    supportStatus:
      ref.supportStatus === "EXCLUDED_PROVENANCE" ? "EXCLUDED_PROVENANCE" : "SUPPORTING",
    reasonCode: ref.reasonCode,
  };
}

describe("deriveBackgroundMonitoringStatus", () => {
  it("every family AVAILABLE (or not applicable) → HEALTHY (#1 healthy coverage + no findings → calm state)", () => {
    const signal = buildSignalRecordFixture({
      evidence: [LIVE_MARKET_EVIDENCE, LIVE_COMPANY_EVIDENCE],
    });
    const result = deriveBackgroundMonitoringStatus({
      signalRecords: [signal],
      radarRecords: [],
      hasReliableFindings: false,
    });

    expect(result.status).toBe("HEALTHY");
    expect(result.coverage.marketData).toBe("AVAILABLE");
    expect(result.coverage.fundamentals).toBe("AVAILABLE");
    expect(result.coverage.newsEvents).toBe("NOT_APPLICABLE");
    expect(result.hasReliableFindings).toBe(false);
  });

  it("news evidence exists but is entirely simulated/mock → newsEvents LIMITED → overall PARTIAL (#2 partial coverage + no findings)", () => {
    const signal = buildSignalRecordFixture({
      evidence: [LIVE_MARKET_EVIDENCE, LIVE_COMPANY_EVIDENCE, MOCK_NEWS_EVIDENCE],
    });
    const result = deriveBackgroundMonitoringStatus({
      signalRecords: [signal],
      radarRecords: [],
      hasReliableFindings: false,
    });

    expect(result.status).toBe("PARTIAL");
    expect(result.coverage.newsEvents).toBe("LIMITED");
    expect(result.coverage.marketData).toBe("AVAILABLE");
  });

  it("real production case: this exact FALLBACK (non-simulated but non-evidentiary) shape also classifies as LIMITED, never AVAILABLE (#6 MOCK/non-live evidence cannot produce healthy coverage)", () => {
    const signal = buildSignalRecordFixture({ evidence: [FALLBACK_NEWS_EVIDENCE] });
    const result = deriveBackgroundMonitoringStatus({
      signalRecords: [signal],
      radarRecords: [],
      hasReliableFindings: false,
    });

    expect(result.coverage.newsEvents).toBe("LIMITED");
    expect(result.status).toBe("PARTIAL");
  });

  it("a family with zero evidence at all is NOT_APPLICABLE, not LIMITED — never fabricates a coverage gap that wasn't attempted", () => {
    const signal = buildSignalRecordFixture({ evidence: [LIVE_MARKET_EVIDENCE] });
    const result = deriveBackgroundMonitoringStatus({
      signalRecords: [signal],
      radarRecords: [],
      hasReliableFindings: false,
    });

    expect(result.coverage.fundamentals).toBe("NOT_APPLICABLE");
    expect(result.coverage.newsEvents).toBe("NOT_APPLICABLE");
  });

  it("radar evidence contributes to coverage the same way signal evidence does", () => {
    const radar = buildRadarSituationRecordFixture({
      evidence: [radarEvidenceFrom(MOCK_NEWS_EVIDENCE)],
    });
    const result = deriveBackgroundMonitoringStatus({
      signalRecords: [],
      radarRecords: [radar],
      hasReliableFindings: false,
    });

    expect(result.coverage.newsEvents).toBe("LIMITED");
    expect(result.status).toBe("PARTIAL");
  });

  it("lastCheckedAt is the latest observedAt across signal.updatedAt and radar.lastObservedAt", () => {
    const signal = buildSignalRecordFixture({ updatedAt: "2026-08-11T10:00:00.000Z" });
    const radar = buildRadarSituationRecordFixture({ lastObservedAt: "2026-08-11T14:00:00.000Z" });
    const result = deriveBackgroundMonitoringStatus({
      signalRecords: [signal],
      radarRecords: [radar],
      hasReliableFindings: false,
    });

    expect(result.lastCheckedAt).toBe("2026-08-11T14:00:00.000Z");
  });

  it("monitoredAssetCount is the distinct symbol count across signal + radar records, radar's null primarySymbol excluded", () => {
    const signals = [
      buildSignalRecordFixture({ signalId: "sig:asset:AAPL", symbol: "AAPL" }),
      buildSignalRecordFixture({ signalId: "sig:asset:MSFT", symbol: "MSFT" }),
    ];
    const radars = [
      buildRadarSituationRecordFixture({ primarySymbol: "AAPL" }), // same as a signal symbol — deduped
      buildRadarSituationRecordFixture({
        radarSituationId: "radar:sector-move",
        primarySymbol: null,
      }), // sector/market situation with no single asset — must not count as a phantom symbol
    ];
    const result = deriveBackgroundMonitoringStatus({
      signalRecords: signals,
      radarRecords: radars,
      hasReliableFindings: false,
    });

    expect(result.monitoredAssetCount).toBe(2);
  });

  it("hasReliableFindings passes through exactly as given (#9 real findings still surface when one non-critical family is limited)", () => {
    const signal = buildSignalRecordFixture({ evidence: [MOCK_NEWS_EVIDENCE] });
    const result = deriveBackgroundMonitoringStatus({
      signalRecords: [signal],
      radarRecords: [],
      hasReliableFindings: true,
    });

    expect(result.hasReliableFindings).toBe(true);
    // Findings existing doesn't change the coverage/status math itself —
    // the UI layer decides hierarchy (findings-first), this contract just
    // reports the honest facts.
    expect(result.status).toBe("PARTIAL");
  });

  it("a record whose own provenance is UNAVAILABLE (no evidence at all) can never yield HEALTHY, even if every per-family coverage reads NOT_APPLICABLE (#8 stale/unavailable monitoring cannot appear healthy)", () => {
    const signal = buildSignalRecordFixture({ evidence: [], provenance: "UNAVAILABLE" });
    const result = deriveBackgroundMonitoringStatus({
      signalRecords: [signal],
      radarRecords: [],
      hasReliableFindings: false,
    });

    expect(result.coverage).toEqual({
      marketData: "NOT_APPLICABLE",
      fundamentals: "NOT_APPLICABLE",
      newsEvents: "NOT_APPLICABLE",
    });
    expect(result.status).toBe("PARTIAL");
  });

  it("every family AVAILABLE and no record is provenance-UNAVAILABLE remains HEALTHY — the guard above only fires when genuinely warranted", () => {
    const signal = buildSignalRecordFixture({
      evidence: [LIVE_MARKET_EVIDENCE, LIVE_COMPANY_EVIDENCE],
      provenance: "LIVE",
    });
    const result = deriveBackgroundMonitoringStatus({
      signalRecords: [signal],
      radarRecords: [],
      hasReliableFindings: false,
    });

    expect(result.status).toBe("HEALTHY");
  });
});
