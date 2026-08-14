import { describe, expect, it } from "vitest";
import { fromCauseSnapshot } from "@/features/evidence-engine/adapters/cause-driver-evidence";
import {
  buildCauseContradiction,
  buildCauseDriver,
  buildCauseSnapshot,
  FIXTURE_NOW,
} from "@/features/evidence-engine/test-fixtures";

describe("fromCauseSnapshot", () => {
  it("builds one SUPPORTIVE item from the primary driver", () => {
    const snapshot = buildCauseSnapshot({ primaryDriver: buildCauseDriver({ driverType: "MOMENTUM" }) });
    const items = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE", assetSymbol: "NVDA" });
  });

  it("maps every catalyst-like driver type to NEWS_CATALYST", () => {
    for (const driverType of ["EARNINGS", "GUIDANCE", "REGULATORY", "LEGAL", "M_AND_A", "COMPANY_EVENT_OTHER"] as const) {
      const snapshot = buildCauseSnapshot({ primaryDriver: buildCauseDriver({ driverType }) });
      const [item] = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
      expect(item.family).toBe("NEWS_CATALYST");
    }
  });

  it("maps distinct market driver types to distinct independent families", () => {
    const mapping: Record<string, string> = {
      MOMENTUM: "PRICE_MOMENTUM",
      RELATIVE_STRENGTH: "RELATIVE_STRENGTH",
      VOLUME: "VOLUME_LIQUIDITY",
      VOLATILITY: "VOLATILITY",
      SECTOR_MOVE: "SECTOR_PEER",
      MARKET_MOVE: "MARKET_REGIME",
      MACRO: "MACRO",
    };
    for (const [driverType, family] of Object.entries(mapping)) {
      const snapshot = buildCauseSnapshot({
        primaryDriver: buildCauseDriver({ driverType: driverType as never }),
      });
      const [item] = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
      expect(item.family).toBe(family);
    }
  });

  it("emits no item for an UNKNOWN driver type — honest omission, not a guessed family", () => {
    const snapshot = buildCauseSnapshot({ primaryDriver: buildCauseDriver({ driverType: "UNKNOWN" }) });
    expect(fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW)).toHaveLength(0);
  });

  it("marks a driver with direction UNKNOWN as NEUTRAL, never SUPPORTIVE", () => {
    const snapshot = buildCauseSnapshot({ primaryDriver: buildCauseDriver({ direction: "UNKNOWN" }) });
    const [item] = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
    expect(item.direction).toBe("NEUTRAL");
  });

  it("includes every supporting driver alongside the primary driver", () => {
    const snapshot = buildCauseSnapshot({
      primaryDriver: buildCauseDriver({ driverType: "MOMENTUM", evidenceRefId: "ref-1" }),
      supportingDrivers: [
        buildCauseDriver({ driverType: "VOLUME", evidenceRefId: "ref-2" }),
        buildCauseDriver({ driverType: "RELATIVE_STRENGTH", evidenceRefId: "ref-3" }),
      ],
    });
    const items = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
    expect(items).toHaveLength(3);
    expect(items.map((item) => item.family).sort()).toEqual(
      ["PRICE_MOMENTUM", "RELATIVE_STRENGTH", "VOLUME_LIQUIDITY"].sort(),
    );
  });

  it("preserves the driver's own supportScore as strength, never recomputing it", () => {
    const snapshot = buildCauseSnapshot({ primaryDriver: buildCauseDriver({ supportScore: 91 }) });
    const [item] = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
    expect(item.strength.score).toBe(91);
    expect(item.strength.band).toBe("VERY_STRONG");
  });

  it("builds CONTRADICTORY items from contradictingEvidence, always direction CONTRADICTORY", () => {
    const snapshot = buildCauseSnapshot({
      primaryDriver: buildCauseDriver(),
      contradictingEvidence: [buildCauseContradiction({ driverType: "VOLUME" })],
    });
    const items = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
    const contradiction = items.find((item) => item.family === "VOLUME_LIQUIDITY");
    expect(contradiction?.direction).toBe("CONTRADICTORY");
  });

  it("omits a contradiction with an UNKNOWN driver type", () => {
    const snapshot = buildCauseSnapshot({
      primaryDriver: null,
      contradictingEvidence: [buildCauseContradiction({ driverType: "UNKNOWN" })],
    });
    expect(fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW)).toHaveLength(0);
  });

  it("produces deterministic, distinct ids for the same driver type from different evidenceRefIds", () => {
    const snapshot = buildCauseSnapshot({
      primaryDriver: buildCauseDriver({ driverType: "MOMENTUM", evidenceRefId: "ref-a" }),
      supportingDrivers: [buildCauseDriver({ driverType: "MOMENTUM", evidenceRefId: "ref-b" })],
    });
    const items = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
    expect(items[0].id).not.toBe(items[1].id);
  });

  it("handles an empty snapshot (no primary driver, no supporting, no contradictions)", () => {
    const snapshot = buildCauseSnapshot({ primaryDriver: null, supportingDrivers: [], contradictingEvidence: [] });
    expect(fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW)).toHaveLength(0);
  });

  it("preserves real provenance and isSimulated from the driver, never overriding them", () => {
    const snapshot = buildCauseSnapshot({
      primaryDriver: buildCauseDriver({ provenance: "FALLBACK", isSimulated: true }),
    });
    const [item] = fromCauseSnapshot(snapshot, "NVDA", FIXTURE_NOW, FIXTURE_NOW);
    expect(item.provenance).toBe("FALLBACK");
    expect(item.isSimulated).toBe(true);
  });
});
