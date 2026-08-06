import { describe, expect, it } from "vitest";
import { buildReasoningRequest } from "@/features/intelligence-engine/brain/reasoning-hook";
import {
  buildCompoundFinding,
  buildConflictFinding,
} from "@/features/intelligence-engine/brain/shared";
import {
  buildSignal,
  storiesFromSignals,
} from "@/features/intelligence-engine/brain/test-fixtures";
import type { RankedFinding } from "@/features/intelligence-engine/brain/types";

describe("buildReasoningRequest", () => {
  it("never requires reasoning for a plain story", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const [story] = storiesFromSignals([a]);
    const entry: RankedFinding = {
      id: story.id,
      kind: "story",
      finding: story,
      importance: 50,
      suppressed: false,
    };
    const request = buildReasoningRequest(entry);
    expect(request.reasoningDepth).toBe("NONE");
    expect(request.reasoningRequired).toBe(false);
    expect(request.tokenBudgetClass).toBe("ZERO");
  });

  it("requests LIGHT reasoning for a compound finding", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const b = buildSignal({ evaluator: "single-position-risk" });
    const compound = buildCompoundFinding({
      relationshipKind: "same-category",
      constituents: [a, b],
      entity: a.entity,
      headline: "h",
      summary: "s",
    });
    const entry: RankedFinding = {
      id: compound.id,
      kind: "compound",
      finding: compound,
      importance: 50,
      suppressed: false,
    };
    const request = buildReasoningRequest(entry);
    expect(request.reasoningDepth).toBe("LIGHT");
    expect(request.reasoningRequired).toBe(true);
    expect(request.tokenBudgetClass).toBe("LOW");
  });

  it("requests DEEP reasoning for a low-confidence, high-importance conflict", () => {
    const a = buildSignal({
      evaluator: "performance-driver",
      direction: "positive",
      confidence: 60,
    });
    const b = buildSignal({
      evaluator: "single-position-risk",
      direction: "negative",
      confidence: 55,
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
    const request = buildReasoningRequest(entry);
    expect(request.reasoningDepth).toBe("DEEP");
    expect(request.unresolvedQuestions.length).toBeGreaterThan(0);
    expect(request.confidenceFloor).toBe(70);
    expect(request.tokenBudgetClass).toBe("HIGH");
  });

  it("requests STANDARD reasoning for a higher-confidence conflict, even at high importance", () => {
    const a = buildSignal({
      evaluator: "performance-driver",
      direction: "positive",
      confidence: 95,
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
    const request = buildReasoningRequest(entry);
    expect(request.reasoningDepth).toBe("STANDARD");
    expect(request.confidenceFloor).toBe(60);
  });

  it("produces evidenceIds matching the finding's own evidence count", () => {
    const a = buildSignal({ evaluator: "concentration" });
    const [story] = storiesFromSignals([a]);
    const entry: RankedFinding = {
      id: story.id,
      kind: "story",
      finding: story,
      importance: 50,
      suppressed: false,
    };
    const request = buildReasoningRequest(entry);
    expect(request.evidenceIds).toHaveLength(story.evidence.length);
  });
});
