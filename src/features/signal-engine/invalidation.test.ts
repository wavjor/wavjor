import { describe, expect, it } from "vitest";
import { buildEvidenceRefs } from "@/features/signal-engine/evidence";
import { computeDirection } from "@/features/signal-engine/direction";
import { buildInvalidationConditions } from "@/features/signal-engine/invalidation";
import { EVIDENCE_STALE_AFTER_HOURS } from "@/features/signal-engine/freshness";
import {
  buildEventSituation,
  buildSituation,
  FIXTURE_EVALUATED_AT,
} from "@/features/signal-engine/test-fixtures";
import type { FusedSituation } from "@/features/intelligence-fusion/types";
import type { SignalUserRelevance } from "@/features/signal-engine/types";

const NO_RELEVANCE: SignalUserRelevance = {
  tier: "NONE",
  positionWeightPercent: null,
  portfolioConcentrationFlag: false,
  assetConcentrationFlag: false,
  reasons: [],
};

function conditionsFor(
  situations: FusedSituation[],
  relevance: SignalUserRelevance = NO_RELEVANCE,
) {
  const refs = buildEvidenceRefs("AAPL", situations, FIXTURE_EVALUATED_AT);
  const computation = computeDirection(refs);
  return { computation, conditions: buildInvalidationConditions(computation, refs, relevance) };
}

describe("invalidation conditions", () => {
  it("are deterministic and typed, derived only from actual supporting evidence", () => {
    const { conditions } = conditionsFor([buildSituation(), buildEventSituation()]);
    const again = conditionsFor([buildSituation(), buildEventSituation()]);
    expect(conditions).toEqual(again.conditions);

    const types = conditions.map((condition) => condition.type);
    expect(types).toContain("MOMENTUM_SUPPORT_LOST");
    expect(types).toContain("VERIFIED_NEGATIVE_EVENT"); // positive signal watches for the opposite
    expect(types).toContain("CRITICAL_EVIDENCE_STALE");
    // Sorted by type — deterministic ordering.
    expect(types).toEqual([...types].sort());
  });

  it("MOMENTUM_SUPPORT_LOST carries the windows and refIds that created it", () => {
    const { conditions } = conditionsFor([buildSituation()]);
    const momentum = conditions.find((condition) => condition.type === "MOMENTUM_SUPPORT_LOST");
    expect(momentum?.params.windows).toBe("5D");
    expect(momentum?.evidenceRefIds).toEqual(["fus:asset_move:asset:AAPL:movement:5D"]);
  });

  it("a NEGATIVE signal watches for a VERIFIED_POSITIVE_EVENT instead", () => {
    const { conditions } = conditionsFor([
      buildSituation({ direction: "NEGATIVE" }),
      buildEventSituation({ direction: "NEGATIVE" }),
    ]);
    const types = conditions.map((condition) => condition.type);
    expect(types).toContain("VERIFIED_POSITIVE_EVENT");
    expect(types).not.toContain("VERIFIED_NEGATIVE_EVENT");
  });

  it("sector and macro support add their own monitorable conditions", () => {
    const { conditions } = conditionsFor([
      buildSituation(),
      buildSituation({
        id: "fus:sector_move:sector:technology:movement:20D",
        situationType: "SECTOR_MOVE",
        subjectKey: "sector:technology:movement:20D",
        window: "20D",
        primaryEntity: null,
        affectedAssets: ["AAPL"],
      }),
      buildSituation({
        id: "fus:macro_shift:macro:CPI",
        situationType: "MACRO_SHIFT",
        subjectKey: "macro:CPI",
        window: null,
        primaryEntity: null,
        affectedAssets: ["AAPL"],
      }),
    ]);
    const types = conditions.map((condition) => condition.type);
    expect(types).toContain("SECTOR_SUPPORT_LOST");
    expect(types).toContain("MACRO_REGIME_CHANGED");
  });

  it("an oversized held position adds RISK_THRESHOLD_BREACHED with the weight", () => {
    const { conditions } = conditionsFor([buildSituation()], {
      tier: "HOLDING",
      positionWeightPercent: 28,
      portfolioConcentrationFlag: false,
      assetConcentrationFlag: true,
      reasons: [],
    });
    const risk = conditions.find((condition) => condition.type === "RISK_THRESHOLD_BREACHED");
    expect(risk?.params.positionWeightPercent).toBe(28);
  });

  it("existing evidence tension adds EVIDENCE_CONFLICT_INCREASED", () => {
    const { conditions } = conditionsFor([
      buildSituation(),
      buildSituation({
        id: "fus:asset_move:asset:AAPL:movement:20D",
        subjectKey: "asset:AAPL:movement:20D",
        window: "20D",
        direction: "MIXED",
      }),
    ]);
    const conflict = conditions.find(
      (condition) => condition.type === "EVIDENCE_CONFLICT_INCREASED",
    );
    expect(conflict).toBeDefined();
    expect(conflict?.params.mixedWeight).toBe(12);
  });

  it("CRITICAL_EVIDENCE_STALE always exists for a determined direction, with the exact threshold", () => {
    const { conditions } = conditionsFor([buildSituation()]);
    const stale = conditions.find((condition) => condition.type === "CRITICAL_EVIDENCE_STALE");
    expect(stale?.params.maxAgeHours).toBe(EVIDENCE_STALE_AFTER_HOURS);
  });

  it("an INSUFFICIENT_EVIDENCE signal has no invalidation conditions", () => {
    const { computation, conditions } = conditionsFor([
      buildSituation({
        importance: { score: 10, band: "LOW", reasons: [] },
        confidence: { score: 30, reasons: [] },
      }),
    ]);
    expect(computation.direction).toBe("INSUFFICIENT_EVIDENCE");
    expect(conditions).toEqual([]);
  });
});
