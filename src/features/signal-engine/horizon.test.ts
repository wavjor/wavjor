import { describe, expect, it } from "vitest";
import { buildEvidenceRefs } from "@/features/signal-engine/evidence";
import { computeDirection } from "@/features/signal-engine/direction";
import { computeReviewGuidance, computeTimeHorizon } from "@/features/signal-engine/horizon";
import {
  buildEngineInput,
  buildEventSituation,
  buildSituation,
  FIXTURE_EVALUATED_AT,
} from "@/features/signal-engine/test-fixtures";
import { assessSignals } from "@/features/signal-engine/assessment";
import type { FusedSituation } from "@/features/intelligence-fusion/types";

function refsFor(situations: FusedSituation[]) {
  return buildEvidenceRefs("AAPL", situations, FIXTURE_EVALUATED_AT);
}

describe("time horizon classification", () => {
  it.each([
    ["5D", "VERY_SHORT"],
    ["20D", "SHORT"],
    ["60D", "MEDIUM"],
    ["120D", "LONG"],
  ] as const)("window %s maps to %s deterministically", (window, expected) => {
    const refs = refsFor([buildSituation({ window })]);
    expect(computeTimeHorizon(refs, "POSITIVE").timeHorizon).toBe(expected);
  });

  it("event-anchored dominant evidence maps to SHORT, macro-anchored to MEDIUM", () => {
    expect(computeTimeHorizon(refsFor([buildEventSituation()]), "POSITIVE").timeHorizon).toBe(
      "SHORT",
    );
    expect(
      computeTimeHorizon(
        refsFor([buildSituation({ situationType: "MACRO_SHIFT", window: null })]),
        "POSITIVE",
      ).timeHorizon,
    ).toBe("MEDIUM");
  });

  it("insufficient evidence or no horizon basis yields UNKNOWN, never a guess", () => {
    expect(computeTimeHorizon([], "INSUFFICIENT_EVIDENCE").timeHorizon).toBe("UNKNOWN");
    const noBasis = refsFor([buildSituation({ situationType: "UNKNOWN", window: null })]);
    expect(computeTimeHorizon(noBasis, "POSITIVE").timeHorizon).toBe("UNKNOWN");
  });
});

describe("review guidance", () => {
  it("is deterministic: horizon default days added to evaluatedAt exactly", () => {
    const refs = refsFor([buildSituation()]);
    const first = computeReviewGuidance("VERY_SHORT", refs, "POSITIVE", FIXTURE_EVALUATED_AT);
    const second = computeReviewGuidance("VERY_SHORT", refs, "POSITIVE", FIXTURE_EVALUATED_AT);
    expect(first).toEqual(second);
    expect(first.basis).toBe("HORIZON_DEFAULT");
    expect(first.reviewAfterDays).toBe(2);
    expect(first.reviewAt).toBe("2026-08-11T12:00:00.000Z");
    expect(first.reasons).toContain("review:review-earlier-if-invalidation-triggered");
  });

  it("uses an exact date ONLY when a verified live event's future date backs it", () => {
    const futureEvent = buildEventSituation({ effectiveAt: "2026-08-12T00:00:00.000Z" });
    const refs = refsFor([buildSituation(), futureEvent]);
    const guidance = computeReviewGuidance("SHORT", refs, "POSITIVE", FIXTURE_EVALUATED_AT);
    expect(guidance.basis).toBe("VERIFIED_EVENT_DATE");
    expect(guidance.reviewAt).toBe("2026-08-12T00:00:00.000Z");
    expect(guidance.catalystRefId).toBe(futureEvent.id);
    expect(guidance.reviewAfterDays).toBe(3);
  });

  it("a simulated event's future date can never anchor an exact review date", () => {
    const mockFutureEvent = buildEventSituation({
      effectiveAt: "2026-08-12T00:00:00.000Z",
      isSimulated: true,
      provenance: "MOCK",
    });
    const refs = refsFor([buildSituation(), mockFutureEvent]);
    const guidance = computeReviewGuidance("SHORT", refs, "POSITIVE", FIXTURE_EVALUATED_AT);
    expect(guidance.basis).toBe("HORIZON_DEFAULT");
    expect(guidance.catalystRefId).toBeNull();
  });

  it("a past event date falls back to the horizon default", () => {
    const pastEvent = buildEventSituation({ effectiveAt: "2026-08-01T00:00:00.000Z" });
    const refs = refsFor([pastEvent]);
    const guidance = computeReviewGuidance("SHORT", refs, "POSITIVE", FIXTURE_EVALUATED_AT);
    expect(guidance.basis).toBe("HORIZON_DEFAULT");
    expect(guidance.reviewAfterDays).toBe(7);
  });

  it("insufficient evidence gets no review guidance at all", () => {
    const guidance = computeReviewGuidance(
      "UNKNOWN",
      [],
      "INSUFFICIENT_EVIDENCE",
      FIXTURE_EVALUATED_AT,
    );
    expect(guidance.basis).toBe("NONE");
    expect(guidance.reviewAt).toBeNull();
    expect(guidance.reviewAfterDays).toBeNull();
  });
});

describe("end-to-end horizon determinism", () => {
  it("full assessment carries the deterministic horizon and review", () => {
    const [signal] = assessSignals(buildEngineInput({ situations: [buildSituation()] }));
    expect(signal.timeHorizon).toBe("VERY_SHORT");
    expect(signal.review.basis).toBe("HORIZON_DEFAULT");
    // Sanity: direction pipeline agrees with the standalone computation.
    const refs = refsFor([buildSituation()]);
    expect(computeDirection(refs).direction).toBe(signal.direction);
  });
});
