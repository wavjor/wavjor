import { describe, expect, it } from "vitest";
import { assessSignals } from "@/features/signal-engine/assessment";
import {
  computeActionDirection,
  deriveUserRelevance,
} from "@/features/signal-engine/action-direction";
import {
  buildEngineInput,
  buildEvaluatorSignal,
  buildEventSituation,
  buildSituation,
} from "@/features/signal-engine/test-fixtures";

const STRONG_POSITIVE_SITUATIONS = [buildSituation(), buildEventSituation()];

describe("action direction personalization", () => {
  it("same market evidence + low-concentration user → CONSIDER_NEW_POSITION eligible", () => {
    const [signal] = assessSignals(buildEngineInput({ situations: STRONG_POSITIVE_SITUATIONS }));
    expect(signal.direction).toBe("POSITIVE");
    expect(signal.actionDirection).toBe("CONSIDER_NEW_POSITION");
  });

  it("same market evidence + concentrated user → WATCH (risk-aware), not increased exposure", () => {
    const [signal] = assessSignals(
      buildEngineInput({
        situations: STRONG_POSITIVE_SITUATIONS,
        evaluatorSignals: [buildEvaluatorSignal()],
      }),
    );
    expect(signal.direction).toBe("POSITIVE");
    expect(signal.actionDirection).toBe("WATCH");
    expect(signal.actionReasons).toContain("action:portfolio-concentration-caution");
  });

  it("personalization NEVER changes market direction, strength, or evidence", () => {
    const base = buildEngineInput({ situations: STRONG_POSITIVE_SITUATIONS });
    const [unconcentrated] = assessSignals(base);
    const [concentrated] = assessSignals({
      ...base,
      evaluatorSignals: [buildEvaluatorSignal()],
      holdings: [{ symbol: "AAPL", weightPercent: 35 }],
    });

    expect(concentrated.direction).toBe(unconcentrated.direction);
    expect(concentrated.strength).toEqual(unconcentrated.strength);
    expect(concentrated.evidence).toEqual(unconcentrated.evidence);
    expect(concentrated.freshness).toBe(unconcentrated.freshness);
    // Only the personal layer differs.
    expect(concentrated.actionDirection).not.toBe(unconcentrated.actionDirection);
  });

  it("positive + healthy owned position → HOLD", () => {
    const [signal] = assessSignals(
      buildEngineInput({
        situations: STRONG_POSITIVE_SITUATIONS,
        holdings: [{ symbol: "AAPL", weightPercent: 8 }],
      }),
    );
    expect(signal.actionDirection).toBe("HOLD");
    expect(signal.relevance.tier).toBe("HOLDING");
  });

  it("positive + oversized owned position → WATCH instead of adding risk", () => {
    const [signal] = assessSignals(
      buildEngineInput({
        situations: STRONG_POSITIVE_SITUATIONS,
        holdings: [{ symbol: "AAPL", weightPercent: 32 }],
      }),
    );
    expect(signal.actionDirection).toBe("WATCH");
    expect(signal.relevance.assetConcentrationFlag).toBe(true);
  });

  it("negative signal on an owned asset → REEVALUATE_POSITION (moderate) or CONSIDER_REDUCING_RISK (strong)", () => {
    const [strong] = assessSignals(
      buildEngineInput({
        situations: [
          buildSituation({ direction: "NEGATIVE" }),
          buildEventSituation({ direction: "NEGATIVE" }),
        ],
        holdings: [{ symbol: "AAPL", weightPercent: 10 }],
      }),
    );
    expect(strong.direction).toBe("NEGATIVE");
    expect(strong.strength.band).toBe("STRONG");
    expect(strong.actionDirection).toBe("CONSIDER_REDUCING_RISK");

    const [moderate] = assessSignals(
      buildEngineInput({
        situations: [
          buildSituation({
            direction: "NEGATIVE",
            importance: { score: 45, band: "MEDIUM", reasons: [] },
            confidence: { score: 55, reasons: [] },
          }),
        ],
        holdings: [{ symbol: "AAPL", weightPercent: 10 }],
      }),
    );
    expect(moderate.direction).toBe("NEGATIVE");
    expect(moderate.strength.band).not.toBe("STRONG");
    expect(moderate.actionDirection).toBe("REEVALUATE_POSITION");
  });

  it("negative or neutral signal on a non-owned asset → WATCH", () => {
    expect(
      computeActionDirection("NEGATIVE", "STRONG", {
        tier: "NONE",
        positionWeightPercent: null,
        portfolioConcentrationFlag: false,
        assetConcentrationFlag: false,
        reasons: [],
      }).actionDirection,
    ).toBe("WATCH");
    expect(
      computeActionDirection("NEUTRAL", "MODERATE", {
        tier: "WATCHLIST",
        positionWeightPercent: null,
        portfolioConcentrationFlag: false,
        assetConcentrationFlag: false,
        reasons: [],
      }).actionDirection,
    ).toBe("WATCH");
  });

  it("weak positive read on a non-owned asset earns WATCH, never a new-position consideration", () => {
    expect(
      computeActionDirection("POSITIVE", "WEAK", {
        tier: "NONE",
        positionWeightPercent: null,
        portfolioConcentrationFlag: false,
        assetConcentrationFlag: false,
        reasons: [],
      }).actionDirection,
    ).toBe("WATCH");
  });
});

describe("deriveUserRelevance", () => {
  it("flags single-position-risk for the specific symbol only", () => {
    const riskSignal = buildEvaluatorSignal({
      evaluator: "single-position-risk",
      entity: { type: "holding", symbol: "AAPL", label: "AAPL" },
    });
    const aapl = deriveUserRelevance(
      "AAPL",
      [{ symbol: "AAPL", weightPercent: 10 }],
      [],
      [riskSignal],
    );
    expect(aapl.assetConcentrationFlag).toBe(true);

    const msft = deriveUserRelevance(
      "MSFT",
      [{ symbol: "MSFT", weightPercent: 10 }],
      [],
      [riskSignal],
    );
    expect(msft.assetConcentrationFlag).toBe(false);
  });

  it("classifies HOLDING over WATCHLIST over NONE", () => {
    expect(
      deriveUserRelevance("AAPL", [{ symbol: "AAPL", weightPercent: 5 }], ["AAPL"], []).tier,
    ).toBe("HOLDING");
    expect(deriveUserRelevance("AAPL", [], ["aapl"], []).tier).toBe("WATCHLIST");
    expect(deriveUserRelevance("AAPL", [], [], []).tier).toBe("NONE");
  });

  it("ignores suppressed or positive evaluator signals for concentration", () => {
    expect(
      deriveUserRelevance("AAPL", [], [], [buildEvaluatorSignal({ status: "suppressed" })])
        .portfolioConcentrationFlag,
    ).toBe(false);
    expect(
      deriveUserRelevance("AAPL", [], [], [buildEvaluatorSignal({ direction: "positive" })])
        .portfolioConcentrationFlag,
    ).toBe(false);
  });
});
