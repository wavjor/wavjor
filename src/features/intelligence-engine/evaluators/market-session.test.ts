import { describe, expect, it } from "vitest";
import { evaluateMarketSession } from "@/features/intelligence-engine/evaluators/market-session";
import { buildMinimalFacts } from "@/features/intelligence-engine/test-fixtures";

describe("evaluateMarketSession", () => {
  it("reflects the real session state (OPEN/CLOSED)", () => {
    const [open] = evaluateMarketSession(buildMinimalFacts({ marketSessionOpen: true }));
    const [closed] = evaluateMarketSession(buildMinimalFacts({ marketSessionOpen: false }));
    expect(open.headline).toContain("open");
    expect(closed.headline).toContain("closed");
  });

  it("section 21: stays low-priority context, never a high-priority story", () => {
    const [signal] = evaluateMarketSession(buildMinimalFacts({ marketSessionOpen: true }));
    expect(signal.priorityBand).not.toBe("HIGH");
  });
});
