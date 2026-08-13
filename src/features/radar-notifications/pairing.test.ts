import { describe, expect, it } from "vitest";
import { pairRadarTransitions } from "@/features/radar-notifications/pairing";
import {
  buildRadarSituationRecordFixture,
  buildThesisSnapshot,
} from "@/features/thesis-lifecycle/test-fixtures";

describe("radar-notifications/pairing — pairRadarTransitions", () => {
  it("1. an existing situation pairs with its REAL previous snapshot", () => {
    const previous = buildRadarSituationRecordFixture({
      radarSituationId: "radar:1",
      thesis: buildThesisSnapshot({ state: "EARLY_SETUP" }),
    });
    const current = buildRadarSituationRecordFixture({
      radarSituationId: "radar:1",
      thesis: buildThesisSnapshot({ state: "CONFIRMING" }),
    });
    const pairs = pairRadarTransitions([previous], [current]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].previous).toBe(previous);
    expect(pairs[0].current).toBe(current);
  });

  it("2. a genuinely new situation (absent from the previous snapshot) pairs with previous: null", () => {
    const current = buildRadarSituationRecordFixture({ radarSituationId: "radar:new" });
    const pairs = pairRadarTransitions([], [current]);
    expect(pairs).toEqual([{ previous: null, current }]);
  });

  it("3. an unrelated previous situation (different id) never gets paired with a different current situation", () => {
    const unrelatedPrevious = buildRadarSituationRecordFixture({ radarSituationId: "radar:other" });
    const current = buildRadarSituationRecordFixture({ radarSituationId: "radar:1" });
    const pairs = pairRadarTransitions([unrelatedPrevious], [current]);
    expect(pairs[0].previous).toBeNull();
  });

  it("4. multiple current situations each pair independently, by their own id", () => {
    const previousA = buildRadarSituationRecordFixture({ radarSituationId: "radar:a" });
    const previousB = buildRadarSituationRecordFixture({ radarSituationId: "radar:b" });
    const currentA = buildRadarSituationRecordFixture({ radarSituationId: "radar:a" });
    const currentB = buildRadarSituationRecordFixture({ radarSituationId: "radar:b" });
    const currentC = buildRadarSituationRecordFixture({ radarSituationId: "radar:c" });
    const pairs = pairRadarTransitions([previousA, previousB], [currentA, currentB, currentC]);
    expect(pairs).toEqual([
      { previous: previousA, current: currentA },
      { previous: previousB, current: currentB },
      { previous: null, current: currentC },
    ]);
  });

  it("5. empty previous + empty current is a safe empty result", () => {
    expect(pairRadarTransitions([], [])).toEqual([]);
  });

  it("6. a previous situation with no counterpart in current is simply dropped (not paired at all) — pairing is driven by current, never previous", () => {
    const previous = buildRadarSituationRecordFixture({ radarSituationId: "radar:resolved-away" });
    const pairs = pairRadarTransitions([previous], []);
    expect(pairs).toEqual([]);
  });
});
