import { describe, expect, it } from "vitest";
import {
  canonicalIdentityKey,
  groupSituationsByIdentity,
  opposedIdentityKey,
  radarSituationIdFor,
} from "@/features/radar-engine/identity";
import {
  buildRadarEventSituation,
  buildRadarFusedSituation,
} from "@/features/radar-engine/test-fixtures";

describe("canonical situation identity", () => {
  it("gives the same real situation the same id across rescans", () => {
    const key1 = canonicalIdentityKey(buildRadarFusedSituation());
    const key2 = canonicalIdentityKey(buildRadarFusedSituation());
    expect(key1).toBe(key2);
    expect(radarSituationIdFor(key1)).toBe("radar:asset-move:AAPL:POSITIVE");
  });

  it("is window-invariant for movement situations — a 5D→20D anchor shift never forks identity", () => {
    const shortWindow = buildRadarFusedSituation();
    const longWindow = buildRadarFusedSituation({
      id: "fus:asset_move:asset:AAPL:movement:20D",
      subjectKey: "asset:AAPL:movement:20D",
      window: "20D",
    });
    expect(canonicalIdentityKey(shortWindow)).toBe(canonicalIdentityKey(longWindow));
  });

  it("keeps unrelated situations on the same ticker separate (event vs movement)", () => {
    const move = buildRadarFusedSituation();
    const event = buildRadarEventSituation();
    expect(canonicalIdentityKey(move)).not.toBe(canonicalIdentityKey(event));
  });

  it("keeps two genuinely different events on one ticker separate", () => {
    const earnings = buildRadarEventSituation();
    const lawsuit = buildRadarEventSituation({
      id: "fus:company_event:asset:AAPL:event:e2",
      subjectKey: "asset:AAPL:event:e2",
    });
    expect(canonicalIdentityKey(earnings)).not.toBe(canonicalIdentityKey(lawsuit));
  });

  it("direction is part of movement identity — weakness and strength are different situations", () => {
    const positive = buildRadarFusedSituation();
    const negative = buildRadarFusedSituation({ direction: "NEGATIVE" });
    expect(canonicalIdentityKey(positive)).not.toBe(canonicalIdentityKey(negative));
  });

  it("a shared sector situation affecting multiple tickers is ONE deterministic identity", () => {
    const sector = buildRadarFusedSituation({
      id: "fus:sector_move:sector:technology:movement:20D",
      situationType: "SECTOR_MOVE",
      subjectKey: "sector:technology:movement:20D",
      window: "20D",
      primaryEntity: null,
      affectedAssets: ["AAPL", "MSFT"],
    });
    expect(canonicalIdentityKey(sector)).toBe("sector-move:sector:technology:movement:POSITIVE");
  });

  it("macro identity keeps the print date — a new print is a new development", () => {
    const macro = buildRadarFusedSituation({
      situationType: "MACRO_SHIFT",
      subjectKey: "macro:CPI_YOY:2026-07-01",
      window: null,
      primaryEntity: null,
    });
    expect(canonicalIdentityKey(macro)).toBe("macro:macro:CPI_YOY:2026-07-01");
  });

  it("opposedIdentityKey mirrors direction for moves and is null for non-directional identities", () => {
    expect(opposedIdentityKey("asset-move:AAPL:POSITIVE")).toBe("asset-move:AAPL:NEGATIVE");
    expect(opposedIdentityKey("sector-move:sector:technology:movement:NEGATIVE")).toBe(
      "sector-move:sector:technology:movement:POSITIVE",
    );
    expect(opposedIdentityKey("asset-move:AAPL:MIXED")).toBeNull();
    expect(opposedIdentityKey("event:asset:AAPL:event:e1")).toBeNull();
    expect(opposedIdentityKey("macro:macro:CPI_YOY:2026-07-01")).toBeNull();
  });

  it("groups deterministically regardless of input order", () => {
    const a = buildRadarFusedSituation();
    const b = buildRadarEventSituation();
    const c = buildRadarFusedSituation({
      id: "fus:asset_move:asset:AAPL:movement:20D",
      subjectKey: "asset:AAPL:movement:20D",
      window: "20D",
    });
    const forward = groupSituationsByIdentity([a, b, c]);
    const shuffled = groupSituationsByIdentity([c, a, b]);
    expect(Array.from(forward.keys())).toEqual(Array.from(shuffled.keys()));
    expect(forward.get("asset-move:AAPL:POSITIVE")?.map((s) => s.id)).toEqual(
      shuffled.get("asset-move:AAPL:POSITIVE")?.map((s) => s.id),
    );
  });
});
