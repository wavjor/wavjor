import { describe, expect, it } from "vitest";
import {
  computePriority,
  summarizeActiveState,
} from "@/features/background-orchestration/priority";
import { evaluateRadarEngine } from "@/features/radar-engine/lifecycle";
import { evaluateSignalEngine } from "@/features/signal-engine/lifecycle";
import { buildRadarEventSituation, buildRadarInput } from "@/features/radar-engine/test-fixtures";
import { buildEngineInput, buildSituation } from "@/features/signal-engine/test-fixtures";

const NOW = "2026-08-10T12:00:00.000Z";

describe("orchestration priority", () => {
  it("an active CRITICAL Radar situation increases reevaluation priority", () => {
    // A fresh owned company event assesses as CRITICAL in the radar engine.
    const { records } = evaluateRadarEngine(
      buildRadarInput({
        situations: [buildRadarEventSituation({ observedAt: NOW })],
        holdings: [{ symbol: "AAPL", weightPercent: 10 }],
        evaluatedAt: NOW,
      }),
      [],
    );
    expect(records[0].severity.band).toBe("CRITICAL");

    const summary = summarizeActiveState(records, [], NOW);
    expect(summary.criticalRadarCount).toBe(1);

    const boosted = computePriority("MINOR_CHANGE", summary);
    const base = computePriority("MINOR_CHANGE", null);
    expect(boosted.priority).toBeGreaterThan(base.priority);
    expect(boosted.reasons).toContain("priority:critical-radar-active");
  });

  it("signal evidence nearing the staleness threshold increases priority", () => {
    // Signal created from evidence observed 65h before the summary time —
    // inside the [60h, 72h) nearing-stale window.
    const observedAt = "2026-08-07T19:00:00.000Z";
    const evaluatedAt = "2026-08-10T12:00:00.000Z";
    const { records } = evaluateSignalEngine(
      buildEngineInput({
        situations: [buildSituation({ observedAt, effectiveAt: observedAt })],
        evaluatedAt: observedAt,
      }),
      [],
    );
    const summary = summarizeActiveState([], records, evaluatedAt);
    expect(summary.signalsNearingStale).toBe(1);
    // Fixture review guidance (2 days) is also due by now.
    expect(summary.signalsDueForReview).toBe(1);

    const boosted = computePriority("NO_CHANGE", summary);
    expect(boosted.reasons).toContain("priority:signal-evidence-nearing-stale");
    expect(boosted.reasons).toContain("priority:signal-review-due");
  });

  it("priority is bounded and deterministic per change class", () => {
    expect(computePriority("URGENT_CHANGE", null).priority).toBe(90);
    expect(computePriority("MEANINGFUL_CHANGE", null).priority).toBe(60);
    expect(computePriority("NO_CHANGE", null).priority).toBe(10);
    const maxed = computePriority("URGENT_CHANGE", {
      criticalRadarCount: 5,
      changingRadarCount: 5,
      signalsDueForReview: 5,
      signalsNearingStale: 5,
    });
    expect(maxed.priority).toBe(100);
  });
});
