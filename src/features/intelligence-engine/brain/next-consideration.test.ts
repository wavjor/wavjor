import { describe, expect, it } from "vitest";
import { selectNextConsideration } from "@/features/intelligence-engine/brain/next-consideration";
import { buildResearchRequest } from "@/features/intelligence-engine/brain/research-hook";
import {
  buildCompoundFinding,
  buildConflictFinding,
} from "@/features/intelligence-engine/brain/shared";
import {
  buildSignal,
  storiesFromSignals,
} from "@/features/intelligence-engine/brain/test-fixtures";
import type { RankedFinding, ResearchRequest } from "@/features/intelligence-engine/brain/types";

describe("selectNextConsideration", () => {
  it("returns null when there is nothing to consider at all (empty ranked input)", () => {
    expect(selectNextConsideration({ ranked: [], researchRequestsById: new Map() })).toBeNull();
  });

  it("returns null when every entry is suppressed", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const [story] = storiesFromSignals([a]);
    const entry: RankedFinding = {
      id: story.id,
      kind: "story",
      finding: story,
      importance: 50,
      suppressed: true,
    };
    expect(
      selectNextConsideration({ ranked: [entry], researchRequestsById: new Map() }),
    ).toBeNull();
  });

  it("returns an explicit NO_ACTION_NEEDED candidate when nothing qualifies — not a silent absence", () => {
    const a = buildSignal({ evaluator: "concentration", confidence: 95 });
    const [story] = storiesFromSignals([a]);
    const entry: RankedFinding = {
      id: story.id,
      kind: "story",
      finding: story,
      importance: 50,
      suppressed: false,
    };
    const research = buildResearchRequest(entry);
    const candidate = selectNextConsideration({
      ranked: [entry],
      researchRequestsById: new Map<string, ResearchRequest>([[entry.id, research]]),
    });
    expect(candidate?.category).toBe("NO_ACTION_NEEDED");
    expect(candidate?.forbiddenActions).toEqual(["BUY", "SELL", "STRONG_BUY", "STRONG_SELL"]);
    expect(candidate?.sourceFindingIds).toEqual([]);
  });

  it("builds an INVESTIGATE candidate from a conflict finding", () => {
    const a = buildSignal({
      evaluator: "performance-driver",
      direction: "positive",
      confidence: 90,
    });
    const b = buildSignal({
      evaluator: "single-position-risk",
      direction: "negative",
      confidence: 90,
    });
    const conflict = buildConflictFinding({
      conflictKind: "performance-vs-risk",
      a,
      b,
      entity: a.entity,
      headline: "h",
      summary: "s",
    });
    const entry: RankedFinding = {
      id: conflict.id,
      kind: "conflict",
      finding: conflict,
      importance: 90,
      suppressed: false,
    };
    const candidate = selectNextConsideration({ ranked: [entry], researchRequestsById: new Map() });
    expect(candidate?.category).toBe("INVESTIGATE");
    expect(candidate?.sourceFindingIds).toEqual([conflict.id]);
    expect(candidate?.forbiddenActions).toEqual(["BUY", "SELL", "STRONG_BUY", "STRONG_SELL"]);
  });

  it("builds a REVIEW_EXPOSURE candidate for same-category/compounding-risk compounds, but not shared-entity ones", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const b = buildSignal({ evaluator: "single-position-risk" });

    const reviewable = buildCompoundFinding({
      relationshipKind: "same-category",
      constituents: [a, b],
      entity: a.entity,
      headline: "h",
      summary: "s",
    });
    const reviewableEntry: RankedFinding = {
      id: reviewable.id,
      kind: "compound",
      finding: reviewable,
      importance: 80,
      suppressed: false,
    };
    const candidate = selectNextConsideration({
      ranked: [reviewableEntry],
      researchRequestsById: new Map(),
    });
    expect(candidate?.category).toBe("REVIEW_EXPOSURE");

    const sharedEntity = buildCompoundFinding({
      relationshipKind: "shared-entity",
      constituents: [a, b],
      entity: a.entity,
      headline: "h2",
      summary: "s2",
    });
    const sharedEntityEntry: RankedFinding = {
      id: sharedEntity.id,
      kind: "compound",
      finding: sharedEntity,
      importance: 80,
      suppressed: false,
    };
    const noCandidate = selectNextConsideration({
      ranked: [sharedEntityEntry],
      researchRequestsById: new Map(),
    });
    expect(noCandidate?.category).toBe("NO_ACTION_NEEDED");
  });

  it("builds a WAIT_FOR_EVIDENCE candidate when a real research request is required", () => {
    const a = buildSignal({ evaluator: "concentration", confidence: 65 });
    const [story] = storiesFromSignals([a]);
    const entry: RankedFinding = {
      id: story.id,
      kind: "story",
      finding: story,
      importance: 90,
      suppressed: false,
    };
    const research = buildResearchRequest(entry);
    expect(research.researchRequired).toBe(true);
    const candidate = selectNextConsideration({
      ranked: [entry],
      researchRequestsById: new Map<string, ResearchRequest>([[entry.id, research]]),
    });
    expect(candidate?.category).toBe("WAIT_FOR_EVIDENCE");
    expect(candidate?.rationale).toContain(research.missingEvidenceTypes[0]);
  });

  it("selects the single highest-scoring candidate when multiple qualify", () => {
    const a = buildSignal({
      evaluator: "performance-driver",
      direction: "positive",
      confidence: 95,
      personalImpact: 95,
    });
    const b = buildSignal({
      evaluator: "single-position-risk",
      direction: "negative",
      confidence: 95,
      personalImpact: 95,
    });
    const strongConflict = buildConflictFinding({
      conflictKind: "performance-vs-risk",
      a,
      b,
      entity: a.entity,
      headline: "strong",
      summary: "s",
    });
    const strongEntry: RankedFinding = {
      id: strongConflict.id,
      kind: "conflict",
      finding: strongConflict,
      importance: 95,
      suppressed: false,
    };

    const weakConflict = buildConflictFinding({
      conflictKind: "performance-vs-risk",
      a: buildSignal({
        evaluator: "performance-driver",
        direction: "positive",
        confidence: 61,
        personalImpact: 20,
      }),
      b: buildSignal({
        evaluator: "single-position-risk",
        direction: "negative",
        confidence: 61,
        personalImpact: 20,
      }),
      entity: a.entity,
      headline: "weak",
      summary: "s",
    });
    const weakEntry: RankedFinding = {
      id: weakConflict.id,
      kind: "conflict",
      finding: weakConflict,
      importance: 40,
      suppressed: false,
    };

    const candidate = selectNextConsideration({
      ranked: [weakEntry, strongEntry],
      researchRequestsById: new Map(),
    });
    expect(candidate?.headline).toContain("strong");
  });
});
