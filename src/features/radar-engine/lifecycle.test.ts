import { describe, expect, it } from "vitest";
import { detectSignalChange, evaluateRadarEngine } from "@/features/radar-engine/lifecycle";
import {
  buildRadarFusedSituation,
  buildRadarInput,
  buildWavjorSignalFixture,
} from "@/features/radar-engine/test-fixtures";
import type { RadarEngineInput, RadarSituationRecord } from "@/features/radar-engine/types";

const T0 = "2026-08-10T12:00:00.000Z";
const T0_PLUS_1H = "2026-08-10T13:00:00.000Z";
const T0_PLUS_96H = "2026-08-14T12:00:00.000Z";
const T0_PLUS_192H = "2026-08-18T12:00:00.000Z";

function run(overrides: Partial<RadarEngineInput>, previous: RadarSituationRecord[] = []) {
  return evaluateRadarEngine(buildRadarInput(overrides), previous);
}

/** MEDIUM importance + low confidence → NORMAL severity for an unowned asset. */
const WEAK_SITUATIONS = [
  buildRadarFusedSituation({
    importance: { score: 45, band: "MEDIUM", reasons: [] },
    confidence: { score: 50, reasons: [] },
  }),
];

describe("radar lifecycle — presence", () => {
  it("first detection creates NEW with a situation-detected history event", () => {
    const { records, historyEvents } = run({});
    expect(records).toHaveLength(1);
    expect(records[0].lifecycle).toBe("NEW");
    expect(records[0].novelty).toBe("FIRST_DETECTION");
    expect(historyEvents).toHaveLength(1);
    expect(historyEvents[0].eventId).toBe("radar:asset-move:AAPL:POSITIVE:h:0");
    expect(historyEvents[0].reasonCodes).toContain("lifecycle:situation-detected");
  });

  it("an unchanged NEW situation stabilizes to ACTIVE exactly once, then repeated scans are silent", () => {
    const first = run({});
    const second = run({ evaluatedAt: T0_PLUS_1H }, first.records);
    expect(second.records[0].lifecycle).toBe("ACTIVE");
    expect(second.historyEvents).toHaveLength(1);
    expect(second.historyEvents[0].reasonCodes).toContain("lifecycle:stabilized");

    const third = run({ evaluatedAt: T0_PLUS_1H }, second.records);
    expect(third.historyEvents).toEqual([]);
    expect(third.records[0].novelty).toBe("NO_MEANINGFUL_CHANGE");
    expect(third.records[0].historyEventCount).toBe(2);
  });

  it("small immaterial deltas produce no lifecycle/history spam", () => {
    const first = run({});
    const second = run({ evaluatedAt: T0_PLUS_1H }, first.records); // stabilize
    const third = run(
      {
        // Tiny confidence nudge — same quality bonus tier, same severity.
        situations: [buildRadarFusedSituation({ confidence: { score: 82, reasons: [] } })],
        evaluatedAt: T0_PLUS_1H,
      },
      second.records,
    );
    expect(third.historyEvents).toEqual([]);
    expect(third.records[0].lifecycle).toBe("ACTIVE");
  });

  it("additional confirming evidence updates the existing situation — never a duplicate", () => {
    const first = run({});
    const second = run(
      {
        situations: [
          buildRadarFusedSituation(),
          buildRadarFusedSituation({
            id: "fus:asset_move:asset:AAPL:movement:20D",
            subjectKey: "asset:AAPL:movement:20D",
            window: "20D",
          }),
        ],
        evaluatedAt: T0_PLUS_1H,
      },
      first.records,
    );
    expect(second.records).toHaveLength(1);
    expect(second.records[0].radarSituationId).toBe("radar:asset-move:AAPL:POSITIVE");
    expect(second.records[0].novelty).toBe("CONFIRMING_EVIDENCE");
    expect(second.historyEvents).toHaveLength(1);
    expect(second.historyEvents[0].evidenceAdded).toContain(
      "fus:asset_move:asset:AAPL:movement:20D",
    );
  });

  it("material strengthening transitions to STRENGTHENING", () => {
    const first = run({ situations: WEAK_SITUATIONS });
    expect(first.records[0].severity.band).toBe("NORMAL");
    const second = run({ evaluatedAt: T0_PLUS_1H }, first.records);
    expect(second.records[0].lifecycle).toBe("STRENGTHENING");
    expect(second.records[0].severity.band).toBe("IMPORTANT");
    expect(second.historyEvents[0].reasonCodes).toContain(
      "lifecycle:severity-increased-materially",
    );
  });

  it("material weakening transitions to WEAKENING", () => {
    const first = run({});
    const second = run({ situations: WEAK_SITUATIONS, evaluatedAt: T0_PLUS_1H }, first.records);
    expect(second.records[0].lifecycle).toBe("WEAKENING");
    expect(second.historyEvents[0].reasonCodes).toContain(
      "lifecycle:severity-decreased-materially",
    );
  });

  it("history event ids are strictly sequential and stable", () => {
    const first = run({ situations: WEAK_SITUATIONS });
    const second = run({ situations: WEAK_SITUATIONS, evaluatedAt: T0_PLUS_1H }, first.records);
    const third = run({ evaluatedAt: T0_PLUS_1H }, second.records); // strengthen
    const ids = [...first.historyEvents, ...second.historyEvents, ...third.historyEvents].map(
      (event) => event.eventId,
    );
    expect(ids).toEqual([
      "radar:asset-move:AAPL:POSITIVE:h:0",
      "radar:asset-move:AAPL:POSITIVE:h:1",
      "radar:asset-move:AAPL:POSITIVE:h:2",
    ]);
  });

  it("previously returned history is never mutated by later evaluations", () => {
    const first = run({});
    const snapshot = JSON.parse(JSON.stringify(first.historyEvents));
    run({ situations: WEAK_SITUATIONS, evaluatedAt: T0_PLUS_1H }, first.records);
    run({ situations: [], evaluatedAt: T0_PLUS_192H }, first.records);
    expect(first.historyEvents).toEqual(snapshot);
  });

  it("same inputs + same previous state produce identical output", () => {
    const first = run({});
    const a = run({ situations: WEAK_SITUATIONS, evaluatedAt: T0_PLUS_1H }, first.records);
    const b = run({ situations: WEAK_SITUATIONS, evaluatedAt: T0_PLUS_1H }, first.records);
    expect(a).toEqual(b);
  });
});

describe("radar lifecycle — absence and trust rules", () => {
  it("upstream omission alone does NOT resolve or invalidate — the situation is preserved untouched", () => {
    const first = run({});
    const omitted = run({ situations: [], evaluatedAt: T0_PLUS_1H }, first.records);
    expect(omitted.records).toEqual([]);
    expect(omitted.historyEvents).toEqual([]);
  });

  it("provider failure/missing data never fabricates resolution — repeated omission stays silent", () => {
    const first = run({});
    const once = run({ situations: [], evaluatedAt: T0_PLUS_1H }, first.records);
    const twice = run({ situations: [], evaluatedAt: T0_PLUS_1H }, first.records);
    expect(once).toEqual(twice);
    expect(once.historyEvents).toEqual([]);
  });

  it("entity omission after previous ACTIVE state does not fabricate resolution", () => {
    const first = run({});
    const second = run({ evaluatedAt: T0_PLUS_1H }, first.records); // NEW → ACTIVE
    const omitted = run(
      { situations: [], evaluatedAt: "2026-08-10T14:00:00.000Z" },
      second.records,
    );
    expect(omitted.records).toEqual([]);
    expect(omitted.historyEvents).toEqual([]);
  });

  it("stored evidence crossing the stale threshold degrades freshness ONCE (update-stale, delivery blocked, lifecycle unchanged)", () => {
    const first = run({});
    const stale = run({ situations: [], evaluatedAt: T0_PLUS_96H }, first.records);
    expect(stale.records).toHaveLength(1);
    expect(stale.records[0].lifecycle).toBe("NEW"); // unchanged
    expect(stale.records[0].freshness).toBe("STALE");
    expect(stale.records[0].routing.notificationCenterEligible).toBe(false);
    expect(stale.records[0].routing.pushEligible).toBe(false);
    expect(stale.historyEvents[0].reasonCodes).toContain("lifecycle:update-stale");

    // Second scan while still stale-and-absent: silent, no duplicate event.
    const again = run({ situations: [], evaluatedAt: "2026-08-14T13:00:00.000Z" }, stale.records);
    expect(again.records).toEqual([]);
    expect(again.historyEvents).toEqual([]);
  });

  it("prolonged evidence expiry resolves deterministically — RESOLVED with a resolution reason, never INVALIDATED", () => {
    const first = run({});
    const resolved = run({ situations: [], evaluatedAt: T0_PLUS_192H }, first.records);
    expect(resolved.records[0].lifecycle).toBe("RESOLVED");
    const event = resolved.historyEvents[0];
    expect(event.newLifecycle).toBe("RESOLVED");
    expect(event.resolutionReason).toBe("evidence-expired-no-reconfirmation");
    expect(event.invalidationReason).toBeNull();
  });

  it("a live opposite-direction counterpart INVALIDATES the previous situation — genuine contradiction", () => {
    const first = run({});
    const second = run(
      {
        situations: [
          buildRadarFusedSituation({
            id: "fus:asset_move:asset:AAPL:movement:5D:neg",
            direction: "NEGATIVE",
          }),
        ],
        evaluatedAt: T0_PLUS_1H,
      },
      first.records,
    );
    const invalidated = second.records.find(
      (record) => record.radarSituationId === "radar:asset-move:AAPL:POSITIVE",
    );
    expect(invalidated?.lifecycle).toBe("INVALIDATED");
    const event = second.historyEvents.find((entry) => entry.newLifecycle === "INVALIDATED");
    expect(event?.invalidationReason).toBe("contradicted-by-opposite-direction-evidence");
    expect(event?.resolutionReason).toBeNull();
    // The opposite-direction development is its own NEW situation.
    const fresh = second.records.find(
      (record) => record.radarSituationId === "radar:asset-move:AAPL:NEGATIVE",
    );
    expect(fresh?.lifecycle).toBe("NEW");
  });

  it("a resolved situation reopens as NEW (same id) when live evidence returns", () => {
    const first = run({});
    const resolved = run({ situations: [], evaluatedAt: T0_PLUS_192H }, first.records);
    const reopenAt = "2026-08-18T13:00:00.000Z";
    const reopened = run(
      {
        situations: [buildRadarFusedSituation({ observedAt: reopenAt })],
        evaluatedAt: reopenAt,
      },
      resolved.records,
    );
    expect(reopened.records).toHaveLength(1);
    expect(reopened.records[0].radarSituationId).toBe("radar:asset-move:AAPL:POSITIVE");
    expect(reopened.records[0].lifecycle).toBe("NEW");
    expect(reopened.records[0].firstDetectedAt).toBe(T0);
    expect(reopened.historyEvents[0].reasonCodes).toContain("lifecycle:situation-reopened");
  });

  it("provider recovery without factual change produces no duplicate novelty", () => {
    const first = run({});
    run({ situations: [], evaluatedAt: T0_PLUS_1H }, first.records); // outage — untouched
    const recovered = run({ evaluatedAt: "2026-08-10T14:00:00.000Z" }, first.records);
    // Same situation, no new identity — only the one-time NEW→ACTIVE stabilization.
    expect(recovered.records).toHaveLength(1);
    expect(recovered.records[0].radarSituationId).toBe("radar:asset-move:AAPL:POSITIVE");
    expect(recovered.records[0].novelty).toBe("NO_MEANINGFUL_CHANGE");
    const settled = run({ evaluatedAt: "2026-08-10T15:00:00.000Z" }, recovered.records);
    expect(settled.historyEvents).toEqual([]);
  });

  it("provider recovery WITH meaningful new evidence updates properly", () => {
    const first = run({ situations: WEAK_SITUATIONS });
    run({ situations: [], evaluatedAt: T0_PLUS_1H }, first.records); // outage
    const recovered = run({ evaluatedAt: "2026-08-10T14:00:00.000Z" }, first.records);
    expect(recovered.records[0].lifecycle).toBe("STRENGTHENING");
  });
});

describe("radar × signal linkage", () => {
  it("a signal link enriches the situation without collapsing Radar into Signal", () => {
    const { records } = run({ wavjorSignals: [buildWavjorSignalFixture()] });
    expect(records[0].signalLink?.signalId).toBe("sig:asset:AAPL");
    // The situation's truth is still Fusion-derived, not Signal-derived.
    expect(records[0].identityKey).toBe("asset-move:AAPL:POSITIVE");
    expect(records[0].evidence.every((ref) => ref.kind === "fused-situation")).toBe(true);
  });

  it("a small Signal score change produces no new situation and no history spam", () => {
    const first = run({ wavjorSignals: [buildWavjorSignalFixture()] });
    const second = run(
      { wavjorSignals: [buildWavjorSignalFixture()], evaluatedAt: T0_PLUS_1H },
      first.records,
    ); // stabilize
    const third = run(
      {
        wavjorSignals: [
          buildWavjorSignalFixture({ strength: { score: 74, band: "STRONG", components: [] } }),
        ],
        evaluatedAt: T0_PLUS_1H,
      },
      second.records,
    );
    expect(third.historyEvents).toEqual([]);
    expect(third.records).toHaveLength(1);
  });

  it("a material Signal lifecycle/strength change is a meaningful update with signal-change evidence", () => {
    const first = run({ wavjorSignals: [buildWavjorSignalFixture()] });
    const second = run(
      { wavjorSignals: [buildWavjorSignalFixture()], evaluatedAt: T0_PLUS_1H },
      first.records,
    ); // stabilize
    const third = run(
      {
        wavjorSignals: [
          buildWavjorSignalFixture({
            lifecycle: "WEAKENING",
            strength: { score: 50, band: "MODERATE", components: [] },
          }),
        ],
        evaluatedAt: T0_PLUS_1H,
      },
      second.records,
    );
    expect(third.historyEvents).toHaveLength(1);
    expect(third.historyEvents[0].signalChange).toContain("signal:lifecycle=ACTIVE->WEAKENING");
    expect(third.historyEvents[0].signalChange).toContain("signal:strengthBand=STRONG->MODERATE");
    expect(third.records[0].novelty).toBe("MATERIAL_CHANGE");
    const signalRef = third.records[0].evidence.find((ref) => ref.kind === "signal-change");
    expect(signalRef).toBeDefined();
    expect(signalRef?.supportStatus).toBe("CONTEXT");
  });

  it("detectSignalChange ignores score wobble within the same band", () => {
    const before = buildWavjorSignalFixture();
    expect(
      detectSignalChange(
        {
          signalId: before.signalId,
          lifecycle: before.lifecycle,
          direction: before.direction,
          strengthBand: before.strength.band,
          strengthScore: 71,
          actionDirection: before.actionDirection,
          updatedAt: before.updatedAt,
          provenance: before.provenance,
          isSimulated: before.isSimulated,
        },
        {
          signalId: before.signalId,
          lifecycle: before.lifecycle,
          direction: before.direction,
          strengthBand: before.strength.band,
          strengthScore: 76,
          actionDirection: before.actionDirection,
          updatedAt: before.updatedAt,
          provenance: before.provenance,
          isSimulated: before.isSimulated,
        },
      ),
    ).toBeNull();
  });
});
