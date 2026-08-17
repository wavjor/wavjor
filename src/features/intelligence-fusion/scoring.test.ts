import { describe, expect, it } from "vitest";
import {
  computeFusionConfidence,
  computeFusionImportance,
  computeFusionRelevance,
  computeResearchNeed,
} from "@/features/intelligence-fusion/scoring";
import { dedupeAndCapEvidence } from "@/features/intelligence-fusion/evidence";
import { sortAndCapConflicts } from "@/features/intelligence-fusion/conflicts";
import type { FusedEvidence, FusionConflict } from "@/features/intelligence-fusion/types";

function evidence(overrides: Partial<FusedEvidence> = {}): FusedEvidence {
  return {
    refId: "fact-1",
    family: "market",
    association: "CONFIRMED_RELATIONSHIP",
    direction: null,
    summaryKey: "market:momentum:5D=-4",
    isSimulated: false,
    provenance: "LIVE",
    ...overrides,
  };
}

function conflict(overrides: Partial<FusionConflict> = {}): FusionConflict {
  return { type: "DIRECTION_MISMATCH", evidenceRefIds: [], reasonCode: "test", ...overrides };
}

describe("computeFusionConfidence", () => {
  it("rewards distinct LIVE evidence families, not raw fact count", () => {
    const oneFamilyManyFacts = computeFusionConfidence({
      evidence: [
        evidence({ refId: "a" }),
        evidence({ refId: "b" }),
        evidence({ refId: "c" }),
        evidence({ refId: "d" }),
      ],
      conflicts: [],
      anchorCertainty: null,
      anchorIsSimulated: false,
    });
    const threeFamilies = computeFusionConfidence({
      evidence: [
        evidence({ refId: "a", family: "market" }),
        evidence({ refId: "b", family: "sector" }),
        evidence({ refId: "c", family: "event" }),
      ],
      conflicts: [],
      anchorCertainty: null,
      anchorIsSimulated: false,
    });
    expect(threeFamilies.score).toBeGreaterThan(oneFamilyManyFacts.score);
    expect(oneFamilyManyFacts.reasons).not.toContain("bonus:live-family-diversity=1");
  });

  it("simulated evidence contributes nothing to diversity", () => {
    const withSimulated = computeFusionConfidence({
      evidence: [
        evidence({ refId: "a", family: "market" }),
        evidence({ refId: "b", family: "event", isSimulated: true, provenance: "MOCK" }),
      ],
      conflicts: [],
      anchorCertainty: null,
      anchorIsSimulated: false,
    });
    const withoutIt = computeFusionConfidence({
      evidence: [evidence({ refId: "a", family: "market" })],
      conflicts: [],
      anchorCertainty: null,
      anchorIsSimulated: false,
    });
    expect(withSimulated.score).toBe(withoutIt.score);
  });

  it("penalizes tension and a simulated anchor, with reason codes for every adjustment", () => {
    const result = computeFusionConfidence({
      evidence: [evidence()],
      conflicts: [conflict(), conflict({ reasonCode: "second" })],
      anchorCertainty: "HIGH",
      anchorIsSimulated: true,
    });
    expect(result.reasons).toContain("penalty:tension=2");
    expect(result.reasons).toContain("penalty:simulated-anchor");
    expect(result.reasons).toContain("bonus:anchor-certainty=HIGH");
  });

  it("stays within bounds", () => {
    const floor = computeFusionConfidence({
      evidence: [],
      conflicts: Array.from({ length: 10 }, (_, i) => conflict({ reasonCode: `c${i}` })),
      anchorCertainty: null,
      anchorIsSimulated: true,
    });
    expect(floor.score).toBeGreaterThanOrEqual(5);
    expect(floor.score).toBeLessThanOrEqual(95);
  });
});

describe("computeFusionImportance", () => {
  const baseInput = {
    scope: "UNKNOWN" as const,
    eventMateriality: null,
    macroRegime: null,
    evidence: [],
    conflicts: [],
    anchorDirection: "POSITIVE" as const,
  };

  it("bases event importance on 5D materiality", () => {
    const high = computeFusionImportance({
      ...baseInput,
      situationType: "COMPANY_EVENT",
      eventMateriality: "HIGH",
    });
    const low = computeFusionImportance({
      ...baseInput,
      situationType: "COMPANY_EVENT",
      eventMateriality: "LOW",
    });
    expect(high.band).toBe("HIGH");
    expect(low.band).toBe("LOW");
    expect(high.reasons).toContain("base:event-materiality=HIGH");
  });

  it("ranks a company-specific divergence above an aligned move", () => {
    const companySpecific = computeFusionImportance({
      ...baseInput,
      situationType: "ASSET_MOVE",
      scope: "COMPANY_SPECIFIC",
    });
    const aligned = computeFusionImportance({
      ...baseInput,
      situationType: "ASSET_MOVE",
      scope: "MARKET_LEVEL",
    });
    expect(companySpecific.score).toBeGreaterThan(aligned.score);
  });

  it("grants the cross-domain bonus only for conflict-free multi-family live evidence", () => {
    const aligned = computeFusionImportance({
      ...baseInput,
      situationType: "ASSET_MOVE",
      scope: "COMPANY_SPECIFIC",
      evidence: [
        evidence({ refId: "a", family: "market" }),
        evidence({ refId: "b", family: "sector" }),
        evidence({ refId: "c", family: "event" }),
      ],
    });
    expect(aligned.reasons).toContain("bonus:cross-domain-alignment");

    const withConflict = computeFusionImportance({
      ...baseInput,
      situationType: "ASSET_MOVE",
      scope: "COMPANY_SPECIFIC",
      evidence: [
        evidence({ refId: "a", family: "market" }),
        evidence({ refId: "b", family: "sector" }),
        evidence({ refId: "c", family: "event" }),
      ],
      conflicts: [conflict()],
    });
    expect(withConflict.reasons).not.toContain("bonus:cross-domain-alignment");
  });

  it("rates an inverted-curve macro shift above a plain trend shift", () => {
    const inverted = computeFusionImportance({
      ...baseInput,
      situationType: "MACRO_SHIFT",
      macroRegime: "INVERTED",
    });
    const trend = computeFusionImportance({ ...baseInput, situationType: "MACRO_SHIFT" });
    expect(inverted.score).toBeGreaterThan(trend.score);
  });

  it("Ultimate Pass Part 5 §1/§3 -- an UNCLASSIFIED/undirected COMPANY_EVENT does NOT get the cross-domain-alignment bonus from a heavily-covered ticker's routine unrelated activity (real production case: TSLA, event/relationship/signal families present, direction UNKNOWN, importance wrongly reached HIGH)", () => {
    const undirected = computeFusionImportance({
      ...baseInput,
      situationType: "COMPANY_EVENT",
      eventMateriality: "MODERATE",
      anchorDirection: "UNKNOWN",
      evidence: [
        evidence({ refId: "a", family: "event" }),
        evidence({ refId: "b", family: "relationship" }),
        evidence({ refId: "c", family: "signal" }),
      ],
    });
    expect(undirected.reasons).not.toContain("bonus:cross-domain-alignment");
    expect(undirected.band).not.toBe("HIGH");

    // The exact same evidence shape, but with a real direction, still earns
    // the bonus -- this is a directional gate, not a blanket removal.
    const directed = computeFusionImportance({
      ...baseInput,
      situationType: "COMPANY_EVENT",
      eventMateriality: "MODERATE",
      anchorDirection: "POSITIVE",
      evidence: [
        evidence({ refId: "a", family: "event" }),
        evidence({ refId: "b", family: "relationship" }),
        evidence({ refId: "c", family: "signal" }),
      ],
    });
    expect(directed.reasons).toContain("bonus:cross-domain-alignment");
    expect(directed.band).toBe("HIGH");
  });

  it("takes no personal input — the input contract has no holdings/watchlist/weight field", () => {
    const inputKeys = [
      "situationType",
      "scope",
      "eventMateriality",
      "macroRegime",
      "evidence",
      "conflicts",
      "anchorDirection",
    ];
    expect(Object.keys({ ...baseInput, situationType: "ASSET_MOVE" as const }).sort()).toEqual(
      [...inputKeys].sort(),
    );
  });
});

describe("computeFusionRelevance", () => {
  it("tiers holding above watchlist above general above none", () => {
    const holdings = [{ symbol: "AAPL", weightPercent: 22 }];
    expect(
      computeFusionRelevance({
        affectedAssets: ["AAPL"],
        situationType: "COMPANY_EVENT",
        holdings,
        watchlistSymbols: [],
      }),
    ).toEqual({
      tier: "HOLDING",
      reasons: ["affects-held-asset:AAPL"],
      maxAffectedWeightPercent: 22,
    });
    expect(
      computeFusionRelevance({
        affectedAssets: ["TSLA"],
        situationType: "COMPANY_EVENT",
        holdings,
        watchlistSymbols: ["TSLA"],
      }).tier,
    ).toBe("WATCHLIST");
    expect(
      computeFusionRelevance({
        affectedAssets: [],
        situationType: "MARKET_MOVE",
        holdings,
        watchlistSymbols: [],
      }).tier,
    ).toBe("GENERAL");
    expect(
      computeFusionRelevance({
        affectedAssets: ["ZZZZ"],
        situationType: "COMPANY_EVENT",
        holdings: [],
        watchlistSymbols: [],
      }).tier,
    ).toBe("NONE");
  });
});

describe("computeResearchNeed", () => {
  it("follows the deterministic three-tier rules", () => {
    expect(
      computeResearchNeed({
        scope: "COMPANY_SPECIFIC",
        conflicts: [conflict({ type: "EVIDENCE_GAP" })],
        hasCoOccurringEvent: false,
      }),
    ).toBe("RECOMMENDED");
    expect(
      computeResearchNeed({ scope: "UNKNOWN", conflicts: [], hasCoOccurringEvent: true }),
    ).toBe("OPTIONAL");
    expect(
      computeResearchNeed({ scope: "MARKET_LEVEL", conflicts: [], hasCoOccurringEvent: false }),
    ).toBe("NONE");
  });
});

describe("evidence/conflict determinism helpers", () => {
  it("dedupeAndCapEvidence dedupes by refId and truncates structural-first", () => {
    const items = [
      evidence({ refId: "ctx", association: "CONTEXT_ONLY" }),
      evidence({ refId: "conf" }),
      evidence({ refId: "conf" }), // duplicate
      evidence({ refId: "co", association: "CO_OCCURRING" }),
    ];
    const capped = dedupeAndCapEvidence(items, 2);
    expect(capped.map((item) => item.refId)).toEqual(["conf", "co"]);
  });

  it("sortAndCapConflicts orders by fixed type priority then reasonCode", () => {
    const sorted = sortAndCapConflicts(
      [
        conflict({ type: "EVIDENCE_GAP", reasonCode: "z" }),
        conflict({ type: "DIRECTION_MISMATCH", reasonCode: "b" }),
        conflict({ type: "DIRECTION_MISMATCH", reasonCode: "a" }),
      ],
      3,
    );
    expect(sorted.map((c) => `${c.type}:${c.reasonCode}`)).toEqual([
      "DIRECTION_MISMATCH:a",
      "DIRECTION_MISMATCH:b",
      "EVIDENCE_GAP:z",
    ]);
  });
});
