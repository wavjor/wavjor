import { describe, expect, it } from "vitest";
import {
  detectCheapWatchChange,
  isHeavyWorkWarranted,
  MEANINGFUL_MIN_ABS_DELTA_PERCENT,
  NO_CHANGE_MAX_ABS_DELTA_PERCENT,
  URGENT_MIN_ABS_DELTA_PERCENT,
} from "@/features/background-orchestration/cheap-watch";
import { buildEntry, ORCH_FIXTURE_NOW } from "@/features/background-orchestration/test-fixtures";
import type { CheapWatchSnapshot } from "@/features/background-orchestration/types";

const SCOPE = "watch:shared:shared:test";
const LATER = "2026-08-10T12:20:00.000Z";

function snapshotOf(prices: Record<string, number>): CheapWatchSnapshot {
  return {
    scopeKey: SCOPE,
    entries: Object.entries(prices).map(([symbol, price]) => buildEntry({ symbol, price })),
    capturedAt: ORCH_FIXTURE_NOW,
  };
}

function detect(previous: CheapWatchSnapshot | null, prices: Record<string, number | null>) {
  return detectCheapWatchChange({
    scopeKey: SCOPE,
    previous,
    entries: Object.entries(prices)
      .filter(([, price]) => price !== null)
      .map(([symbol, price]) => buildEntry({ symbol, price: price as number, observedAt: LATER })),
    evaluatedAt: LATER,
  });
}

describe("cheap watch change detection", () => {
  it("identical snapshot → NO_CHANGE", () => {
    const outcome = detect(snapshotOf({ AAPL: 200 }), { AAPL: 200 });
    expect(outcome.overallClass).toBe("NO_CHANGE");
    expect(outcome.symbolChanges[0].deltaPercent).toBe(0);
  });

  it("tiny price wobble → MINOR_CHANGE, sub-noise → NO_CHANGE", () => {
    expect(detect(snapshotOf({ AAPL: 200 }), { AAPL: 201 }).overallClass).toBe("MINOR_CHANGE");
    expect(detect(snapshotOf({ AAPL: 200 }), { AAPL: 200.3 }).overallClass).toBe("NO_CHANGE");
  });

  it("meaningful and urgent thresholds classify deterministically", () => {
    expect(detect(snapshotOf({ AAPL: 200 }), { AAPL: 205 }).overallClass).toBe("MEANINGFUL_CHANGE");
    expect(detect(snapshotOf({ AAPL: 200 }), { AAPL: 189 }).overallClass).toBe("URGENT_CHANGE");
  });

  it("unavailable/stale current data → DATA_UNAVAILABLE, never NO_CHANGE", () => {
    // Simulated quote.
    const simulated = detectCheapWatchChange({
      scopeKey: SCOPE,
      previous: snapshotOf({ AAPL: 200 }),
      entries: [buildEntry({ price: 200, observedAt: LATER, isSimulated: true })],
      evaluatedAt: LATER,
    });
    expect(simulated.overallClass).toBe("DATA_UNAVAILABLE");

    // Quote too old to gate anything.
    const stale = detectCheapWatchChange({
      scopeKey: SCOPE,
      previous: snapshotOf({ AAPL: 200 }),
      entries: [buildEntry({ price: 200, observedAt: "2026-08-10T05:00:00.000Z" })],
      evaluatedAt: LATER,
    });
    expect(stale.overallClass).toBe("DATA_UNAVAILABLE");

    // Previously watched symbol missing from current data (provider gap).
    const missing = detect(snapshotOf({ AAPL: 200 }), {});
    expect(missing.overallClass).toBe("DATA_UNAVAILABLE");
    expect(missing.symbolChanges[0].reasons).toContain(
      "cheap-watch:previously-watched-symbol-missing",
    );
  });

  it("missing previous snapshot → BASELINE bootstrap, never a fake meaningful change", () => {
    const outcome = detect(null, { AAPL: 200 });
    expect(outcome.isBaseline).toBe(true);
    expect(outcome.overallClass).toBe("BASELINE");
    expect(isHeavyWorkWarranted(outcome.overallClass)).toBe(false);
  });

  it("only meaningful/urgent warrant heavy work", () => {
    expect(isHeavyWorkWarranted("NO_CHANGE")).toBe(false);
    expect(isHeavyWorkWarranted("MINOR_CHANGE")).toBe(false);
    expect(isHeavyWorkWarranted("BASELINE")).toBe(false);
    expect(isHeavyWorkWarranted("DATA_UNAVAILABLE")).toBe(false);
    expect(isHeavyWorkWarranted("MEANINGFUL_CHANGE")).toBe(true);
    expect(isHeavyWorkWarranted("URGENT_CHANGE")).toBe(true);
  });

  it("unavailability outranks calm but never outranks a genuine change (overall precedence)", () => {
    const outcome = detect(snapshotOf({ AAPL: 200, MSFT: 100 }), { AAPL: 206, MSFT: null });
    expect(outcome.overallClass).toBe("MEANINGFUL_CHANGE"); // AAPL change wins
    const calmPlusMissing = detect(snapshotOf({ AAPL: 200, MSFT: 100 }), {
      AAPL: 200,
      MSFT: null,
    });
    expect(calmPlusMissing.overallClass).toBe("DATA_UNAVAILABLE"); // outage never reads as calm
  });

  it("entry order does not affect the outcome (deterministic)", () => {
    const previous = snapshotOf({ AAPL: 200, MSFT: 100 });
    const a = detectCheapWatchChange({
      scopeKey: SCOPE,
      previous,
      entries: [
        buildEntry({ symbol: "MSFT", price: 103, observedAt: LATER }),
        buildEntry({ symbol: "AAPL", price: 201, observedAt: LATER }),
      ],
      evaluatedAt: LATER,
    });
    const b = detectCheapWatchChange({
      scopeKey: SCOPE,
      previous,
      entries: [
        buildEntry({ symbol: "AAPL", price: 201, observedAt: LATER }),
        buildEntry({ symbol: "MSFT", price: 103, observedAt: LATER }),
      ],
      evaluatedAt: LATER,
    });
    expect(a).toEqual(b);
  });

  it("thresholds are centralized exported constants", () => {
    expect(NO_CHANGE_MAX_ABS_DELTA_PERCENT).toBeLessThan(MEANINGFUL_MIN_ABS_DELTA_PERCENT);
    expect(MEANINGFUL_MIN_ABS_DELTA_PERCENT).toBeLessThan(URGENT_MIN_ABS_DELTA_PERCENT);
  });
});
