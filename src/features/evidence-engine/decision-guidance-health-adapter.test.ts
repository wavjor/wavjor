import { describe, expect, it } from "vitest";
import {
  toActionConfidenceCautionHint,
  toSetupQualityHealthHint,
} from "@/features/evidence-engine/decision-guidance-health-adapter";
import { computeThesisHealth } from "@/features/evidence-engine/thesis-health";
import { buildEvidenceBundle, buildEvidenceItem } from "@/features/evidence-engine/test-fixtures";
import type { ThesisHealth } from "@/features/evidence-engine/health-types";

function healthWithState(state: ThesisHealth["state"], trend: ThesisHealth["trend"] = "STABLE"): ThesisHealth {
  const items = [buildEvidenceItem({ family: "PRICE_MOMENTUM", direction: "SUPPORTIVE" })];
  const base = computeThesisHealth(buildEvidenceBundle(items), "SWING", null);
  return { ...base, state, trend };
}

describe("toSetupQualityHealthHint — compatibility proof only, unconsumed", () => {
  it("gives a small positive hint for a strong/very-strong health state", () => {
    expect(toSetupQualityHealthHint(healthWithState("VERY_STRONG")).healthBonusHint).toBeGreaterThan(0);
    expect(toSetupQualityHealthHint(healthWithState("STRONG")).healthBonusHint).toBeGreaterThan(0);
  });

  it("gives a small negative hint for an invalidating health state", () => {
    expect(toSetupQualityHealthHint(healthWithState("INVALIDATING")).healthBonusHint).toBeLessThan(0);
  });

  it("gives a zero hint for a neutral healthy/fragile state", () => {
    expect(toSetupQualityHealthHint(healthWithState("HEALTHY")).healthBonusHint).toBe(0);
  });

  it("keeps the hint bounded (never large enough to dominate Setup Quality's own 0-100 score)", () => {
    expect(Math.abs(toSetupQualityHealthHint(healthWithState("VERY_STRONG")).healthBonusHint)).toBeLessThanOrEqual(10);
    expect(Math.abs(toSetupQualityHealthHint(healthWithState("INVALIDATING")).healthBonusHint)).toBeLessThanOrEqual(10);
  });
});

describe("toActionConfidenceCautionHint — compatibility proof only, unconsumed", () => {
  it("returns CAUTION for INVALIDATING or RAPIDLY_DETERIORATING", () => {
    expect(toActionConfidenceCautionHint(healthWithState("INVALIDATING"))).toBe("CAUTION");
    expect(toActionConfidenceCautionHint(healthWithState("HEALTHY", "RAPIDLY_DETERIORATING"))).toBe("CAUTION");
  });

  it("returns WATCH for a plain DETERIORATING trend", () => {
    expect(toActionConfidenceCautionHint(healthWithState("HEALTHY", "DETERIORATING"))).toBe("WATCH");
  });

  it("returns NONE for a stable or improving strong thesis", () => {
    expect(toActionConfidenceCautionHint(healthWithState("STRONG", "STABLE"))).toBe("NONE");
    expect(toActionConfidenceCautionHint(healthWithState("STRONG", "IMPROVING"))).toBe("NONE");
  });
});
