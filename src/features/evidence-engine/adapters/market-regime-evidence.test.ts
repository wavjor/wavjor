import { describe, expect, it } from "vitest";
import { fromEnvironmentSignals } from "@/features/evidence-engine/adapters/market-regime-evidence";
import { buildEnvironmentSignal, FIXTURE_NOW } from "@/features/evidence-engine/test-fixtures";

describe("fromEnvironmentSignals", () => {
  it("always assigns NEUTRAL direction — no situation-level thesis to compare against", () => {
    const items = fromEnvironmentSignals(
      [buildEnvironmentSignal({ direction: "up" }), buildEnvironmentSignal({ direction: "down", id: "technology" })],
      FIXTURE_NOW,
    );
    expect(items.every((item) => item.direction === "NEUTRAL")).toBe(true);
  });

  it("assigns family MARKET_REGIME and scope MARKET with no assetSymbol", () => {
    const [item] = fromEnvironmentSignals([buildEnvironmentSignal()], FIXTURE_NOW);
    expect(item.family).toBe("MARKET_REGIME");
    expect(item.scope).toBe("MARKET");
    expect(item.assetSymbol).toBeNull();
  });

  it("produces one item per signal, distinct ids", () => {
    const items = fromEnvironmentSignals(
      [buildEnvironmentSignal({ id: "us-market" }), buildEnvironmentSignal({ id: "technology" })],
      FIXTURE_NOW,
    );
    expect(items).toHaveLength(2);
    expect(items[0].id).not.toBe(items[1].id);
  });

  it("gives a Strong-labeled signal higher strength than a Neutral one", () => {
    const [strong] = fromEnvironmentSignals([buildEnvironmentSignal({ strengthLabel: "Strong" })], FIXTURE_NOW);
    const [neutral] = fromEnvironmentSignals(
      [buildEnvironmentSignal({ direction: "neutral", strengthLabel: "Neutral" })],
      FIXTURE_NOW,
    );
    expect(strong.strength.score).toBeGreaterThan(neutral.strength.score);
  });

  it("always LIVE provenance, never simulated", () => {
    const [item] = fromEnvironmentSignals([buildEnvironmentSignal()], FIXTURE_NOW);
    expect(item.provenance).toBe("LIVE");
    expect(item.isSimulated).toBe(false);
  });
});
