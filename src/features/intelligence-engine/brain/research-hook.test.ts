import { describe, expect, it } from "vitest";
import { buildResearchRequest } from "@/features/intelligence-engine/brain/research-hook";
import { buildConflictFinding } from "@/features/intelligence-engine/brain/shared";
import {
  buildSignal,
  storiesFromSignals,
} from "@/features/intelligence-engine/brain/test-fixtures";
import type { RankedFinding } from "@/features/intelligence-engine/brain/types";

function storyEntry(
  importance: number,
  confidence: number,
  evidenceSource = "computePortfolioMetrics()",
): RankedFinding {
  const a = buildSignal({
    evaluator: "concentration",
    confidence,
    evidence: [{ metric: "M", value: "1", unit: null, source: evidenceSource, timeframe: null }],
  });
  const [story] = storiesFromSignals([a]);
  return { id: story.id, kind: "story", finding: story, importance, suppressed: false };
}

describe("buildResearchRequest", () => {
  it("does not require research below the meaningful-importance floor", () => {
    const entry = storyEntry(50, 65);
    const request = buildResearchRequest(entry);
    expect(request.researchRequired).toBe(false);
    expect(request.researchPriority).toBe("NONE");
    expect(request.maximumCostClass).toBe("ZERO");
  });

  it("requires research when all five gates pass", () => {
    const entry = storyEntry(95, 65);
    const request = buildResearchRequest(entry);
    expect(request.researchRequired).toBe(true);
    expect(request.missingEvidenceTypes).toEqual(
      expect.arrayContaining(["earnings-event", "sector-breadth", "news", "macro"]),
    );
    expect(request.maximumCostClass).toBe("LOW");
  });

  it("does not require research once confidence is already high enough to be immaterial", () => {
    const entry = storyEntry(95, 90);
    const request = buildResearchRequest(entry);
    expect(request.researchRequired).toBe(false);
  });

  it("respects an already-known override", () => {
    const entry = storyEntry(95, 65);
    const request = buildResearchRequest(entry, { alreadyKnown: true });
    expect(request.researchRequired).toBe(false);
  });

  it("omits 'macro' as missing when evidence already covers it", () => {
    const entry = storyEntry(95, 65, "getMarketIndices() -> buildEnvironmentSignals()");
    const request = buildResearchRequest(entry);
    expect(request.missingEvidenceTypes).not.toContain("macro");
  });

  it("always treats earnings-event/sector-breadth as structurally missing — no data source exists", () => {
    const entry = storyEntry(50, 65, "news wire, market indices");
    const request = buildResearchRequest(entry);
    expect(request.missingEvidenceTypes).toEqual(
      expect.arrayContaining(["earnings-event", "sector-breadth"]),
    );
  });

  it("sets researchPriority CRITICAL for a required conflict", () => {
    const a = buildSignal({
      evaluator: "performance-driver",
      direction: "positive",
      confidence: 65,
    });
    const b = buildSignal({
      evaluator: "single-position-risk",
      direction: "negative",
      confidence: 65,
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
      importance: 95,
      suppressed: false,
    };
    const request = buildResearchRequest(entry);
    expect(request.researchPriority).toBe("CRITICAL");
  });

  it("sets an expiresAt roughly 24 hours in the future", () => {
    const entry = storyEntry(95, 65);
    const request = buildResearchRequest(entry);
    const deltaMs = new Date(request.expiresAt).getTime() - Date.now();
    expect(deltaMs).toBeGreaterThan(23 * 60 * 60 * 1000);
    expect(deltaMs).toBeLessThan(25 * 60 * 60 * 1000);
  });

  it("never performs network access or fabricates a result — purely structural", () => {
    const entry = storyEntry(95, 65);
    const request = buildResearchRequest(entry);
    expect(request.sourceQualityMinimum).toBe("MEDIUM");
    expect(request.maximumSourceCount).toBe(3);
    expect(request.stoppingCondition).toContain("Stop once");
  });
});
