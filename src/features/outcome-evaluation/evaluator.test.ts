import { describe, expect, it } from "vitest";
import { evaluateOutcome } from "@/features/outcome-evaluation/evaluator";
import {
  buildCloses,
  buildOutcomeEvaluationInput,
} from "@/features/outcome-evaluation/test-fixtures";

describe("outcome-evaluation/evaluator — evaluateOutcome", () => {
  it("1. a fully-resolved SWING window with a real +10% move is RESOLVED and CORRECT", () => {
    const result = evaluateOutcome(
      buildOutcomeEvaluationInput({
        expectedDirection: "POSITIVE",
        closes: buildCloses([100, 101, 102, 103, 104, 105, 106, 107, 108, 109, 110]),
      }),
    );
    expect(result.status).toBe("RESOLVED");
    expect(result.realizedReturnPercent).toBeCloseTo(10);
    expect(result.directionOutcome).toBe("CORRECT");
  });

  it("2. an insufficient number of real trading days is PENDING, never a fabricated final result", () => {
    const result = evaluateOutcome(
      buildOutcomeEvaluationInput({
        closes: buildCloses([100, 101, 102]), // only 2 trading days elapsed, SWING needs 10
      }),
    );
    expect(result.status).toBe("PENDING");
    expect(result.mfePercent).toBeNull();
    expect(result.maePercent).toBeNull();
  });

  it("3. a wrong-direction resolved move is INCORRECT", () => {
    const result = evaluateOutcome(
      buildOutcomeEvaluationInput({
        expectedDirection: "POSITIVE",
        closes: buildCloses([100, 99, 98, 97, 96, 95, 94, 93, 92, 91, 90]),
      }),
    );
    expect(result.status).toBe("RESOLVED");
    expect(result.directionOutcome).toBe("INCORRECT");
  });

  it("4. a move under the flat threshold is FLAT, not CORRECT/INCORRECT", () => {
    const result = evaluateOutcome(
      buildOutcomeEvaluationInput({
        expectedDirection: "POSITIVE",
        closes: buildCloses([
          100, 100.1, 100.2, 100.1, 100.2, 100.3, 100.2, 100.3, 100.4, 100.3, 100.4,
        ]),
      }),
    );
    expect(result.status).toBe("RESOLVED");
    expect(result.directionOutcome).toBe("FLAT");
  });

  it("5. an UNKNOWN expected direction always resolves to an UNKNOWN direction outcome", () => {
    const result = evaluateOutcome(buildOutcomeEvaluationInput({ expectedDirection: "UNKNOWN" }));
    expect(result.directionOutcome).toBe("UNKNOWN");
  });

  it("6. an UNKNOWN horizon is INSUFFICIENT_DATA — never guesses a window", () => {
    const result = evaluateOutcome(buildOutcomeEvaluationInput({ horizon: "UNKNOWN" }));
    expect(result.status).toBe("INSUFFICIENT_DATA");
    expect(result.windowTradingDays).toBeNull();
  });

  it("7. no real close on/after the anchor date is INSUFFICIENT_DATA, never fabricated", () => {
    const result = evaluateOutcome(
      buildOutcomeEvaluationInput({
        anchorAt: "2026-09-01", // after every close in the fixture series
        closes: buildCloses([100, 101, 102]),
      }),
    );
    expect(result.status).toBe("INSUFFICIENT_DATA");
    expect(result.anchorPrice).toBeNull();
  });

  it("8. MFE/MAE are only populated once RESOLVED, and reflect the real intra-window extremes", () => {
    const result = evaluateOutcome(
      buildOutcomeEvaluationInput({
        closes: buildCloses([100, 108, 95, 103, 104, 105, 106, 107, 108, 109, 110]),
      }),
    );
    expect(result.status).toBe("RESOLVED");
    expect(result.mfePercent).toBeCloseTo(10); // (110-100)/100
    expect(result.maePercent).toBeCloseTo(-5); // (95-100)/100
  });

  it("9. invalidation timing is measured in real trading days from the anchor", () => {
    const result = evaluateOutcome(
      buildOutcomeEvaluationInput({
        invalidatedAt: "2026-08-04", // 3 real trading days after the 2026-08-01 anchor
      }),
    );
    expect(result.invalidationTimingTradingDays).toBe(3);
  });

  it("10. never invalidated -> invalidationTimingTradingDays is null", () => {
    const result = evaluateOutcome(buildOutcomeEvaluationInput({ invalidatedAt: null }));
    expect(result.invalidationTimingTradingDays).toBeNull();
  });

  it("11. determinism — identical input produces an identical evaluation", () => {
    const input = buildOutcomeEvaluationInput();
    expect(evaluateOutcome(input)).toEqual(evaluateOutcome(input));
  });
});
