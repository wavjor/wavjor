import { describe, expect, it } from "vitest";
import { evaluateSignalEngine } from "@/features/signal-engine/lifecycle";
import {
  buildEngineInput,
  buildEventSituation,
  buildSituation,
} from "@/features/signal-engine/test-fixtures";
import type { SignalEngineInput, SignalRecord } from "@/features/signal-engine/types";

const STALE_OBSERVED_AT = "2026-08-05T12:00:00.000Z";

function run(overrides: Partial<SignalEngineInput>, previous: SignalRecord[] = []) {
  return evaluateSignalEngine(buildEngineInput(overrides), previous);
}

/** MEDIUM-importance single situation → MODERATE band. */
const MODERATE_SITUATIONS = [
  buildSituation({ importance: { score: 50, band: "MEDIUM", reasons: [] } }),
];
/** HIGH-importance move + corroborating event → STRONG band. */
const STRONG_SITUATIONS = [buildSituation(), buildEventSituation()];

describe("lifecycle transitions", () => {
  it("first evaluation creates NEW with a signal-created history event", () => {
    const { records, historyEvents } = run({});
    expect(records).toHaveLength(1);
    expect(records[0].lifecycle).toBe("NEW");
    expect(records[0].signalId).toBe("sig:asset:AAPL");
    expect(historyEvents).toHaveLength(1);
    expect(historyEvents[0].eventId).toBe("sig:asset:AAPL:h:0");
    expect(historyEvents[0].previousLifecycle).toBeNull();
    expect(historyEvents[0].newLifecycle).toBe("NEW");
    expect(historyEvents[0].reasonCodes).toContain("lifecycle:signal-created");
  });

  it("an unchanged NEW signal stabilizes to ACTIVE exactly once", () => {
    const first = run({});
    const second = run({}, first.records);
    expect(second.records[0].lifecycle).toBe("ACTIVE");
    expect(second.historyEvents).toHaveLength(1);
    expect(second.historyEvents[0].reasonCodes).toContain("lifecycle:stabilized");
    expect(second.historyEvents[0].eventId).toBe("sig:asset:AAPL:h:1");
  });

  it("a small evidence delta produces NO new history event and NO duplicate signal", () => {
    const first = run({});
    const second = run({}, first.records);
    // Tiny confidence nudge: +1 strength point, same band/action/horizon.
    const third = run(
      { situations: [buildSituation({ confidence: { score: 82, reasons: [] } })] },
      second.records,
    );
    expect(third.records).toHaveLength(1);
    expect(third.records[0].signalId).toBe("sig:asset:AAPL");
    expect(third.records[0].lifecycle).toBe("ACTIVE");
    expect(third.historyEvents).toEqual([]);
    expect(third.records[0].historyEventCount).toBe(2);
  });

  it("a material strength increase transitions to STRENGTHENING, with the evidence delta recorded", () => {
    const first = run({ situations: MODERATE_SITUATIONS });
    expect(first.records[0].strength.band).toBe("MODERATE");

    const second = run({ situations: STRONG_SITUATIONS }, first.records);
    expect(second.records[0].lifecycle).toBe("STRENGTHENING");
    expect(second.records[0].strength.band).toBe("STRONG");
    expect(second.historyEvents).toHaveLength(1);
    const event = second.historyEvents[0];
    expect(event.reasonCodes).toContain("lifecycle:strength-increased-materially");
    expect(event.previousStrengthBand).toBe("MODERATE");
    expect(event.newStrengthBand).toBe("STRONG");
    // The delta explains WHY: the corroborating event situation arrived.
    expect(event.evidenceAdded).toContain("fus:company_event:asset:AAPL:event:e1");
    expect(event.evidenceRemoved).toEqual([]);
  });

  it("a material deterioration transitions to WEAKENING", () => {
    const first = run({ situations: STRONG_SITUATIONS });
    const second = run({ situations: MODERATE_SITUATIONS }, first.records);
    expect(second.records[0].lifecycle).toBe("WEAKENING");
    expect(second.historyEvents[0].reasonCodes).toContain(
      "lifecycle:strength-decreased-materially",
    );
    expect(second.historyEvents[0].evidenceRemoved).toContain(
      "fus:company_event:asset:AAPL:event:e1",
    );
  });

  it("a direction reversal INVALIDATES, attributing a verified opposite event when present", () => {
    const first = run({});
    const second = run(
      {
        situations: [
          buildSituation({ direction: "NEGATIVE" }),
          buildEventSituation({ direction: "NEGATIVE" }),
        ],
      },
      first.records,
    );
    expect(second.records[0].lifecycle).toBe("INVALIDATED");
    const event = second.historyEvents[0];
    expect(event.reasonCodes).toContain("lifecycle:direction-reversed");
    expect(event.previousDirection).toBe("POSITIVE");
    expect(event.newDirection).toBe("NEGATIVE");
    expect(event.triggeredInvalidationType).toBe("VERIFIED_NEGATIVE_EVENT");
  });

  it("stale critical evidence INVALIDATES with CRITICAL_EVIDENCE_STALE triggered", () => {
    const first = run({});
    const second = run(
      { situations: [buildSituation({ observedAt: STALE_OBSERVED_AT })] },
      first.records,
    );
    expect(second.records[0].lifecycle).toBe("INVALIDATED");
    expect(second.historyEvents[0].triggeredInvalidationType).toBe("CRITICAL_EVIDENCE_STALE");
  });

  it("evidence fading to insufficient CLOSES the signal with closure information", () => {
    const first = run({});
    const second = run(
      { situations: [buildSituation({ isSimulated: true, provenance: "MOCK" })] },
      first.records,
    );
    expect(second.records[0].lifecycle).toBe("CLOSED");
    expect(second.historyEvents[0].closure).toEqual({ reasonCode: "insufficient-evidence" });
  });

  it("an active signal whose entity vanished from the input is CLOSED, fail-closed", () => {
    const first = run({});
    const second = run({ situations: [] }, first.records);
    expect(second.records).toHaveLength(1);
    expect(second.records[0].lifecycle).toBe("CLOSED");
    expect(second.records[0].actionDirection).toBe("INSUFFICIENT_EVIDENCE");
    expect(second.historyEvents[0].closure).toEqual({
      reasonCode: "entity-not-evaluated-this-run",
    });
  });

  it("a CLOSED signal reopens as NEW (same signalId — never a duplicate) when evidence returns", () => {
    const first = run({});
    const closed = run({ situations: [] }, first.records);
    const reopened = run({}, closed.records);
    expect(reopened.records).toHaveLength(1);
    expect(reopened.records[0].signalId).toBe("sig:asset:AAPL");
    expect(reopened.records[0].lifecycle).toBe("NEW");
    expect(reopened.historyEvents[0].reasonCodes).toContain("lifecycle:signal-reopened");
    // createdAt survives the whole arc — one signal identity, evolving.
    expect(reopened.records[0].createdAt).toBe(first.records[0].createdAt);
  });

  it("a dormant CLOSED signal with still-insufficient evidence stays untouched, no event", () => {
    const first = run({});
    const closed = run({ situations: [] }, first.records);
    const stillClosed = run({ situations: [] }, closed.records);
    expect(stillClosed.records).toEqual([]);
    expect(stillClosed.historyEvents).toEqual([]);
  });

  it("an action-direction change is written to immutable history with before/after", () => {
    const first = run({ situations: STRONG_SITUATIONS });
    const second = run({ situations: STRONG_SITUATIONS }, first.records); // stabilize
    const third = run(
      {
        situations: STRONG_SITUATIONS,
        holdings: [{ symbol: "AAPL", weightPercent: 8 }],
      },
      second.records,
    );
    expect(third.records[0].lifecycle).toBe("ACTIVE");
    expect(third.historyEvents).toHaveLength(1);
    const event = third.historyEvents[0];
    expect(event.reasonCodes).toContain("lifecycle:action-direction-changed");
    expect(event.previousActionDirection).toBe("CONSIDER_NEW_POSITION");
    expect(event.newActionDirection).toBe("HOLD");
  });

  it("a time-horizon change is written to history with before/after", () => {
    const first = run({});
    const second = run({}, first.records); // stabilize at VERY_SHORT (5D)
    const third = run(
      {
        situations: [
          buildSituation({
            id: "fus:asset_move:asset:AAPL:movement:20D",
            subjectKey: "asset:AAPL:movement:20D",
            window: "20D",
          }),
        ],
      },
      second.records,
    );
    const event = third.historyEvents[0];
    expect(event.reasonCodes).toContain("lifecycle:time-horizon-changed");
    expect(event.previousTimeHorizon).toBe("VERY_SHORT");
    expect(event.newTimeHorizon).toBe("SHORT");
  });

  it("history event ids are strictly sequential and never reused across the signal's life", () => {
    const first = run({});
    const second = run({ situations: STRONG_SITUATIONS }, first.records);
    const third = run({ situations: [] }, second.records);
    const ids = [...first.historyEvents, ...second.historyEvents, ...third.historyEvents].map(
      (event) => event.eventId,
    );
    expect(ids).toEqual(["sig:asset:AAPL:h:0", "sig:asset:AAPL:h:1", "sig:asset:AAPL:h:2"]);
  });

  it("previously returned history events are never mutated by later evaluations", () => {
    const first = run({});
    const snapshot = JSON.parse(JSON.stringify(first.historyEvents));
    run({ situations: STRONG_SITUATIONS }, first.records);
    run({ situations: [] }, first.records);
    expect(first.historyEvents).toEqual(snapshot);
  });

  it("same inputs + same previous state produce identical output", () => {
    const first = run({});
    const a = run({ situations: STRONG_SITUATIONS }, first.records);
    const b = run({ situations: STRONG_SITUATIONS }, first.records);
    expect(a).toEqual(b);
  });
});
