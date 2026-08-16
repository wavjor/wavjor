import { describe, expect, it } from "vitest";
import { applyRadarFusion } from "@/features/opportunities/fusion";
import { buildRadarSituationRecordFixture } from "@/features/thesis-lifecycle/test-fixtures";
import { buildRadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";
import type { RadarSituationRecord } from "@/features/radar-engine/types";
import type { OpportunityItem } from "@/features/opportunities/types";

function record(overrides: Partial<RadarSituationRecord> = {}): RadarSituationRecord {
  return buildRadarSituationRecordFixture(overrides);
}

function item(record: RadarSituationRecord, overrides: Partial<OpportunityItem> = {}): OpportunityItem {
  return {
    situation: record,
    globalRank: null,
    globalScore: null,
    personalRank: null,
    personalScore: null,
    presentation: buildRadarIntelligencePresentation(record),
    tier: "EARLY_SIGNAL",
    fusedSignalCount: 1,
    supportingSignals: [],
    cautionSignals: [],
    ...overrides,
  };
}

describe("applyRadarFusion", () => {
  it("leaves distinct-symbol items untouched, in their original order", () => {
    const items = [
      item(record({ radarSituationId: "r:AAPL", primarySymbol: "AAPL" })),
      item(record({ radarSituationId: "r:MSFT", primarySymbol: "MSFT" })),
    ];
    const result = applyRadarFusion(items);
    expect(result).toHaveLength(2);
    expect(result.map((i) => i.situation.radarSituationId)).toEqual(["r:AAPL", "r:MSFT"]);
    expect(result[0].fusedSignalCount).toBe(1);
  });

  it("folds two same-symbol situations into one canonical opportunity, keeping the higher-priority one as primary", () => {
    const strong = item(
      record({ radarSituationId: "r:AAPL:asset-move", primarySymbol: "AAPL", situationType: "ASSET_MOVE", direction: "POSITIVE" }),
      { personalScore: 90 },
    );
    const weak = item(
      record({ radarSituationId: "r:AAPL:company-event", primarySymbol: "AAPL", situationType: "COMPANY_EVENT", direction: "POSITIVE" }),
      { personalScore: 40 },
    );

    const result = applyRadarFusion([weak, strong]);

    expect(result).toHaveLength(1);
    expect(result[0].situation.radarSituationId).toBe("r:AAPL:asset-move");
    expect(result[0].fusedSignalCount).toBe(2);
    expect(result[0].supportingSignals).toHaveLength(1);
    expect(result[0].supportingSignals[0].radarSituationId).toBe("r:AAPL:company-event");
    expect(result[0].cautionSignals).toHaveLength(0);
  });

  it("never drops evidence -- the folded situation's own facts survive as a supporting/caution signal, never averaged away", () => {
    const strong = item(
      record({ radarSituationId: "r:AAPL:asset-move", primarySymbol: "AAPL", direction: "POSITIVE" }),
      { personalScore: 90 },
    );
    const weak = item(
      record({ radarSituationId: "r:AAPL:company-event", primarySymbol: "AAPL", situationType: "COMPANY_EVENT", direction: "POSITIVE" }),
      { personalScore: 40 },
    );
    const result = applyRadarFusion([strong, weak]);
    const signal = result[0].supportingSignals[0];
    expect(signal.situationType).toBe("COMPANY_EVENT");
    expect(signal.direction).toBe("POSITIVE");
    expect(typeof signal.whatHappened).toBe("string");
    expect(signal.whatHappened.length).toBeGreaterThan(0);
  });

  it("classifies an opposite-direction same-symbol situation as a CAUTION signal, not silently merged as agreement", () => {
    const strong = item(
      record({ radarSituationId: "r:AAPL:up", primarySymbol: "AAPL", direction: "POSITIVE" }),
      { personalScore: 90 },
    );
    const conflicting = item(
      record({ radarSituationId: "r:AAPL:down", primarySymbol: "AAPL", situationType: "COMPANY_EVENT", direction: "NEGATIVE" }),
      { personalScore: 40 },
    );

    const result = applyRadarFusion([strong, conflicting]);

    expect(result[0].supportingSignals).toHaveLength(0);
    expect(result[0].cautionSignals).toHaveLength(1);
    expect(result[0].cautionSignals[0].radarSituationId).toBe("r:AAPL:down");
  });

  it("treats an UNKNOWN/MIXED direction as ambiguous, never asserted as a genuine conflict", () => {
    const strong = item(
      record({ radarSituationId: "r:AAPL:up", primarySymbol: "AAPL", direction: "POSITIVE" }),
      { personalScore: 90 },
    );
    const ambiguous = item(
      record({ radarSituationId: "r:AAPL:unknown", primarySymbol: "AAPL", situationType: "COMPANY_EVENT", direction: "MIXED" }),
      { personalScore: 40 },
    );
    const result = applyRadarFusion([strong, ambiguous]);
    expect(result[0].cautionSignals).toHaveLength(0);
    expect(result[0].supportingSignals).toHaveLength(1);
  });

  it("folds three or more same-symbol situations into one card with the correct total count", () => {
    const items = [
      item(record({ radarSituationId: "r:1", primarySymbol: "TSLA" }), { personalScore: 90 }),
      item(record({ radarSituationId: "r:2", primarySymbol: "TSLA", situationType: "COMPANY_EVENT" }), { personalScore: 70 }),
      item(record({ radarSituationId: "r:3", primarySymbol: "TSLA", situationType: "SECTOR_MOVE" }), { personalScore: 50 }),
    ];
    const result = applyRadarFusion(items);
    expect(result).toHaveLength(1);
    expect(result[0].fusedSignalCount).toBe(3);
    expect(result[0].supportingSignals).toHaveLength(2);
  });

  it("does NOT fuse two same-symbol situations of the SAME situationType -- they represent genuinely different setups/timeframes, not duplicate noise", () => {
    const fiveDay = item(
      record({ radarSituationId: "r:AAPL:5d", primarySymbol: "AAPL", identityKey: "asset_move:asset:AAPL:movement:5D" }),
      { personalScore: 90 },
    );
    const twentyDay = item(
      record({ radarSituationId: "r:AAPL:20d", primarySymbol: "AAPL", identityKey: "asset_move:asset:AAPL:movement:20D" }),
      { personalScore: 60 },
    );
    const result = applyRadarFusion([fiveDay, twentyDay]);
    expect(result).toHaveLength(2);
    expect(result[0].fusedSignalCount).toBe(1);
    expect(result[1].fusedSignalCount).toBe(1);
  });

  it("never fuses symbol-less (sector/market/macro) situations with each other -- each stays its own canonical entity", () => {
    const items = [
      item(record({ radarSituationId: "r:sector-1", primarySymbol: null, situationType: "SECTOR_MOVE" })),
      item(record({ radarSituationId: "r:sector-2", primarySymbol: null, situationType: "MARKET_MOVE" })),
    ];
    const result = applyRadarFusion(items);
    expect(result).toHaveLength(2);
  });

  it("is a pure, order-preserving pass -- distinct symbols interleaved with a fused pair keep their relative positions", () => {
    const items = [
      item(record({ radarSituationId: "r:NVDA", primarySymbol: "NVDA" }), { personalScore: 95 }),
      item(record({ radarSituationId: "r:AAPL:strong", primarySymbol: "AAPL" }), { personalScore: 90 }),
      item(record({ radarSituationId: "r:MSFT", primarySymbol: "MSFT" }), { personalScore: 85 }),
      item(record({ radarSituationId: "r:AAPL:weak", primarySymbol: "AAPL", situationType: "COMPANY_EVENT" }), { personalScore: 40 }),
    ];
    const result = applyRadarFusion(items);
    expect(result.map((i) => i.situation.radarSituationId)).toEqual(["r:NVDA", "r:AAPL:strong", "r:MSFT"]);
    expect(result[1].fusedSignalCount).toBe(2);
  });
});
