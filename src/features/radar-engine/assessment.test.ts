import { describe, expect, it } from "vitest";
import { assessRadar } from "@/features/radar-engine/assessment";
import {
  buildRadarEventSituation,
  buildRadarFusedSituation,
  buildRadarInput,
} from "@/features/radar-engine/test-fixtures";
import type { RadarEngineInput } from "@/features/radar-engine/types";

/** 96h before the fixture clock — beyond `EVIDENCE_STALE_AFTER_HOURS`. */
const STALE_OBSERVED_AT = "2026-08-06T12:00:00.000Z";

describe("radar assessment", () => {
  it("produces one situation per canonical identity, deterministically ordered", () => {
    const assessments = assessRadar(
      buildRadarInput({
        situations: [buildRadarFusedSituation(), buildRadarEventSituation()],
      }),
    );
    expect(assessments.map((a) => a.radarSituationId)).toEqual([
      "radar:asset-move:AAPL:POSITIVE",
      "radar:event:asset:AAPL:event:e1",
    ]);
  });

  it("shuffled evidence order produces identical output", () => {
    const a = buildRadarFusedSituation();
    const b = buildRadarEventSituation();
    const forward = assessRadar(buildRadarInput({ situations: [a, b] }));
    const reversed = assessRadar(buildRadarInput({ situations: [b, a] }));
    expect(forward).toEqual(reversed);
  });

  it("repeated identical assessment is byte-identical (stable ids, stable ordering)", () => {
    const input = buildRadarInput({
      situations: [buildRadarFusedSituation(), buildRadarEventSituation()],
      holdings: [{ symbol: "AAPL", weightPercent: 10 }],
    });
    expect(assessRadar(input)).toEqual(assessRadar(input));
  });

  it("mock/simulated-only evidence fails closed: NORMAL band, MOCK provenance, no delivery eligibility", () => {
    const [situation] = assessRadar(
      buildRadarInput({
        situations: [buildRadarFusedSituation({ isSimulated: true, provenance: "MOCK" })],
      }),
    );
    expect(situation.isSimulated).toBe(true);
    expect(situation.provenance).toBe("MOCK");
    expect(situation.magnitude.band).toBe("NONE");
    expect(situation.severity.band).toBe("NORMAL");
    expect(situation.routing.notificationCenterEligible).toBe(false);
    expect(situation.routing.pushEligible).toBe(false);
    expect(situation.evidence[0].supportStatus).toBe("EXCLUDED_PROVENANCE");
  });

  it("mixed live + mock evidence keeps per-item provenance and stays trusted only through the live core", () => {
    const [situation] = assessRadar(
      buildRadarInput({
        situations: [
          buildRadarFusedSituation(),
          buildRadarFusedSituation({
            id: "fus:asset_move:asset:AAPL:movement:20D",
            subjectKey: "asset:AAPL:movement:20D",
            window: "20D",
            isSimulated: true,
            provenance: "MOCK",
          }),
        ],
      }),
    );
    expect(situation.provenance).toBe("LIVE");
    expect(situation.isSimulated).toBe(false);
    const mockRef = situation.evidence.find((ref) => ref.provenance === "MOCK");
    expect(mockRef?.supportStatus).toBe("EXCLUDED_PROVENANCE");
    expect(mockRef?.isSimulated).toBe(true);
  });

  it("stale evidence is handled fail-closed: excluded from support, STALE state exposed", () => {
    const [situation] = assessRadar(
      buildRadarInput({
        situations: [buildRadarFusedSituation({ observedAt: STALE_OBSERVED_AT })],
      }),
    );
    expect(situation.freshness).toBe("STALE");
    expect(situation.evidence[0].supportStatus).toBe("EXCLUDED_STALE");
    expect(situation.magnitude.band).toBe("NONE");
    expect(situation.routing.pushEligible).toBe(false);
  });

  it("missing/unparseable timestamps yield safe freshness, never upgraded", () => {
    const [situation] = assessRadar(
      buildRadarInput({
        situations: [buildRadarFusedSituation({ observedAt: "not-a-timestamp" })],
      }),
    );
    // Live evidence whose currency cannot be proven is STALE, not FRESH.
    expect(situation.freshness).toBe("STALE");
    expect(situation.evidence[0].supportStatus).toBe("EXCLUDED_STALE");
    expect(situation.evidence[0].reasonCode).toBe("excluded:unparseable-observed-at");
  });

  it("opportunity situations carry no BUY/SELL semantics anywhere", () => {
    const [situation] = assessRadar(buildRadarInput({}));
    expect(situation.relevance.tier).toBe("OPPORTUNITY");
    expect(situation.area).toBe("OPPORTUNITY");
    expect(JSON.stringify(situation)).not.toMatch(/"(STRONG_)?(BUY|SELL)"/);
  });

  it("structurally unsupported input fails closed to an empty result", () => {
    expect(assessRadar(null as unknown as RadarEngineInput)).toEqual([]);
    expect(assessRadar({} as RadarEngineInput)).toEqual([]);
  });

  it("performs no network call (no LLM, no Research, no provider)", () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (() => {
      throw new Error("Radar Engine must never perform network I/O");
    }) as typeof fetch;
    try {
      const assessments = assessRadar(
        buildRadarInput({
          situations: [buildRadarFusedSituation(), buildRadarEventSituation()],
        }),
      );
      expect(assessments).toHaveLength(2);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
