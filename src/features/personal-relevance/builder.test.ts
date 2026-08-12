import { describe, expect, it } from "vitest";
import { applyPersonalRelevance } from "@/features/personal-relevance/builder";
import {
  buildPersonalRelevanceHolding,
  buildPersonalRelevanceProfile,
} from "@/features/personal-relevance/test-fixtures";
import {
  buildRadarSituationRecordFixture,
  buildThesisSnapshot,
} from "@/features/thesis-lifecycle/test-fixtures";

/**
 * Market Intelligence V2 Phase 5 — `applyPersonalRelevance()` integration
 * tests. Exercises the ONE additive pass `radar-engine/service.ts` runs
 * over already-decided `RadarSituationRecord`s, same layering discipline as
 * `thesis-lifecycle/builder.test.ts`.
 */

describe("personal-relevance/builder — applyPersonalRelevance", () => {
  it("attaches a personalRelevance assessment to every record", () => {
    const record = buildRadarSituationRecordFixture({ primarySymbol: "AAPL" });
    const [result] = applyPersonalRelevance(
      [record],
      [buildPersonalRelevanceHolding({ symbol: "AAPL" })],
      [],
      buildPersonalRelevanceProfile(),
    );
    expect(result.personalRelevance?.relevanceClass).toBe("DIRECTLY_AFFECTS_YOU");
  });

  it("reads this run's own thesis.horizon for horizon alignment (called AFTER Thesis Lifecycle)", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "AAPL",
      thesis: buildThesisSnapshot({ horizon: "LONG_TERM" }),
    });
    const [result] = applyPersonalRelevance(
      [record],
      [],
      [],
      buildPersonalRelevanceProfile({ investmentHorizon: "SHORT_TERM" }),
    );
    expect(result.personalRelevance?.horizonAlignment).toBe("MISMATCHED");
  });

  it("a real (non-simulated), live-supported, non-zero-magnitude, unowned situation qualifies as a discoverable BROADER_OPPORTUNITY", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "NVDA",
      affectedAssets: ["NVDA"],
      isSimulated: false,
      magnitude: { band: "HIGH", reasons: ["fixture"] },
      evidenceQuality: { liveSupportingCount: 2, familyCount: 2, maxConfidenceScore: 80 },
    });
    const [result] = applyPersonalRelevance([record], [], [], buildPersonalRelevanceProfile());
    expect(result.personalRelevance?.relevanceClass).toBe("BROADER_OPPORTUNITY");
  });

  it("a simulated-only situation never qualifies as a discoverable opportunity", () => {
    const record = buildRadarSituationRecordFixture({
      primarySymbol: "NVDA",
      affectedAssets: ["NVDA"],
      isSimulated: true,
    });
    const [result] = applyPersonalRelevance([record], [], [], buildPersonalRelevanceProfile());
    expect(result.personalRelevance?.relevanceClass).toBe("MARKET_WIDE");
  });

  it("does not mutate the input records in place", () => {
    const record = buildRadarSituationRecordFixture();
    const recordBefore = { ...record };
    applyPersonalRelevance([record], [], [], buildPersonalRelevanceProfile());
    expect(record).toEqual(recordBefore);
  });

  it("leaves every other field on the record byte-identical — personalization changes relevance, never truth", () => {
    const record = buildRadarSituationRecordFixture({ primarySymbol: "AAPL" });
    const [result] = applyPersonalRelevance(
      [record],
      [buildPersonalRelevanceHolding({ symbol: "AAPL" })],
      [],
      buildPersonalRelevanceProfile(),
    );
    const { personalRelevance: _omit, ...resultWithoutRelevance } = result;
    expect(resultWithoutRelevance).toEqual(record);
  });
});
