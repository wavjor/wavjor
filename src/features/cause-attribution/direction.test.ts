import { describe, expect, it } from "vitest";
import { computeDirectionFit } from "@/features/cause-attribution/direction";

describe("computeDirectionFit", () => {
  it("is ALIGNED when every known driver direction matches the situation's own direction (test #7 input)", () => {
    const result = computeDirectionFit("NEGATIVE", ["NEGATIVE", "NEGATIVE"]);
    expect(result.fit).toBe("ALIGNED");
  });

  it("is CONTRADICTORY when a driver directly opposes the situation's direction (test #7)", () => {
    const result = computeDirectionFit("POSITIVE", ["NEGATIVE"]);
    expect(result.fit).toBe("CONTRADICTORY");
  });

  it("is MIXED when drivers neither uniformly align nor directly oppose (test #8)", () => {
    const result = computeDirectionFit("POSITIVE", ["POSITIVE", "MIXED"]);
    expect(result.fit).toBe("MIXED");
  });

  it("is UNKNOWN when the situation itself has no directional read — never guessed", () => {
    const result = computeDirectionFit("UNKNOWN", ["POSITIVE"]);
    expect(result.fit).toBe("UNKNOWN");
  });

  it("is UNKNOWN when no driver carries a directional read at all", () => {
    const result = computeDirectionFit("POSITIVE", ["UNKNOWN", "UNKNOWN"]);
    expect(result.fit).toBe("UNKNOWN");
  });

  it("UNKNOWN-direction drivers are ignored, not treated as opposing or aligning", () => {
    const result = computeDirectionFit("POSITIVE", ["POSITIVE", "UNKNOWN"]);
    expect(result.fit).toBe("ALIGNED");
  });

  it("is deterministic (test #20)", () => {
    expect(computeDirectionFit("NEGATIVE", ["NEGATIVE", "POSITIVE"])).toEqual(
      computeDirectionFit("NEGATIVE", ["NEGATIVE", "POSITIVE"]),
    );
  });
});
