import { describe, expect, it } from "vitest";
import { deriveThesisHorizon } from "@/features/thesis-lifecycle/horizon";

describe("thesis-lifecycle/horizon — deriveThesisHorizon", () => {
  it("maps a 5D window to SWING", () => {
    expect(deriveThesisHorizon(["type=ASSET_MOVE", "window=5D"])).toBe("SWING");
  });

  it("maps a 20D window to SWING", () => {
    expect(deriveThesisHorizon(["window=20D"])).toBe("SWING");
  });

  it("maps a 60D window to MEDIUM_TERM", () => {
    expect(deriveThesisHorizon(["window=60D"])).toBe("MEDIUM_TERM");
  });

  it("maps a 120D window to LONG_TERM", () => {
    expect(deriveThesisHorizon(["window=120D"])).toBe("LONG_TERM");
  });

  it("returns UNKNOWN when no window token is present (e.g. a COMPANY_EVENT with no absorbed move)", () => {
    expect(deriveThesisHorizon(["type=COMPANY_EVENT", "asset=AAPL"])).toBe("UNKNOWN");
  });

  it("returns UNKNOWN for an unrecognized window value rather than guessing", () => {
    expect(deriveThesisHorizon(["window=999D"])).toBe("UNKNOWN");
  });

  it("returns UNKNOWN for an empty summaryFacts array", () => {
    expect(deriveThesisHorizon([])).toBe("UNKNOWN");
  });

  it("never fabricates SHORT_TERM/INTRADAY — no window value maps to it", () => {
    const allWindows = ["5D", "20D", "60D", "120D"];
    for (const window of allWindows) {
      const horizon = deriveThesisHorizon([`window=${window}`]);
      expect(horizon).not.toBe("SHORT_TERM");
    }
  });
});
