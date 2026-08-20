import { describe, expect, it } from "vitest";
import { buildMarketState } from "@/features/master-brain/market-intelligence/engine";
import { evaluateMarketStateMaterialChange } from "@/features/master-brain/market-intelligence/market-state-material-change";
import {
  HEALTHY_BROAD_UPTREND_FIXTURE,
  RISK_OFF_FIXTURE,
  STRESS_FIXTURE,
} from "@/features/master-brain/market-intelligence/test-fixtures";

describe("evaluateMarketStateMaterialChange — §4.15", () => {
  it("the very first evaluation is never treated as a material transition (creation, not a change)", () => {
    const first = buildMarketState(HEALTHY_BROAD_UPTREND_FIXTURE);
    const evaluation = evaluateMarketStateMaterialChange(null, first);
    expect(evaluation.changed).toBe(false);
    expect(evaluation.material).toBe(false);
    expect(evaluation.reasonCodes).toEqual(["initial-state"]);
  });

  it("a timestamp-only re-evaluation of the identical data is non-material", () => {
    const a = buildMarketState(HEALTHY_BROAD_UPTREND_FIXTURE);
    const b = buildMarketState({
      ...HEALTHY_BROAD_UPTREND_FIXTURE,
      now: "2026-08-01T00:00:00.000Z",
    });
    const evaluation = evaluateMarketStateMaterialChange(a, b);
    expect(evaluation.changed).toBe(false);
    expect(evaluation.material).toBe(false);
  });

  it("risk appetite regime change is material", () => {
    const calm = buildMarketState(HEALTHY_BROAD_UPTREND_FIXTURE);
    const riskOff = buildMarketState({ ...RISK_OFF_FIXTURE, previous: calm });
    const evaluation = evaluateMarketStateMaterialChange(calm, riskOff);
    expect(evaluation.material).toBe(true);
    expect(evaluation.reasonCodes).toContain("market:risk-appetite-changed");
  });

  it("volatility entering STRESS is material even when other dimensions barely move", () => {
    const calm = buildMarketState(HEALTHY_BROAD_UPTREND_FIXTURE);
    const stressed = buildMarketState({ ...STRESS_FIXTURE, previous: calm });
    const evaluation = evaluateMarketStateMaterialChange(calm, stressed);
    expect(evaluation.material).toBe(true);
    expect(evaluation.reasonCodes).toContain("market:volatility-stress-transition");
  });

  it("a genuinely unchanged re-evaluation (same inputs, same previous) is not material", () => {
    const a = buildMarketState(HEALTHY_BROAD_UPTREND_FIXTURE);
    const b = buildMarketState(HEALTHY_BROAD_UPTREND_FIXTURE);
    const evaluation = evaluateMarketStateMaterialChange(a, b);
    expect(evaluation.changed).toBe(false);
  });
});
