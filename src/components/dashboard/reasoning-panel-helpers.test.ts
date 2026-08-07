import { describe, expect, it } from "vitest";
import {
  buildReasoningExplainInput,
  conclusionLine,
  noPrimaryConclusionMessage,
} from "@/components/dashboard/reasoning-panel-helpers";
import { DETERMINISTIC_VERSION } from "@/features/reasoning-engine/result-builder";
import type { ReasoningResult } from "@/features/reasoning-engine/types";

/**
 * Phase 4C — this codebase's established convention (no jsdom/RTL, no
 * `.test.tsx`) is to keep component logic in plain, exported, testable
 * functions and test those directly rather than rendering the component.
 * `ReasoningPanel` itself (the drawer's Reasoning UI surface) is otherwise
 * untested, matching `research-panel.tsx`'s own precedent — only its pure
 * mapping helpers are covered here.
 */

const NOW = "2026-01-01T00:00:00.000Z";

function buildResult(overrides: Partial<ReasoningResult> = {}): ReasoningResult {
  return {
    reasoningId: "r1",
    requestId: "f1",
    findingId: "f1",
    mode: "STANDARD",
    status: "COMPLETED",
    primaryConclusion: null,
    alternativeConclusions: [],
    rejectedConclusions: [],
    unresolvedQuestions: [],
    scenarios: [],
    evidenceCoverage: 0,
    supportingEvidenceIds: ["evidence-1", "evidence-2"],
    conflictingEvidenceIds: [],
    memorySummary: {
      facts: ["This has appeared before."],
      recurrenceNoted: true,
      priorResearchNoted: false,
      priorDismissalNoted: false,
    },
    materiality: 50,
    timeHorizon: "SHORT_TERM",
    confidence: {
      tier: "MODERATE",
      score: 55,
      factors: {
        primaryConclusionResearchConfidence: null,
        evidenceCoverage: 0,
        contradictionPenalty: 0,
        competingHypothesisPenalty: 0,
        memoryCorroboration: "NONE",
      },
    },
    uncertainty: { level: "LOW", reasons: [], missingEvidence: [] },
    missingEvidence: [],
    nextConsideration: null,
    researchNeeded: null,
    generatedAt: NOW,
    expiresAt: "2026-01-01T06:00:00.000Z",
    cacheFingerprint: "reasoning:internal-only",
    deterministicVersion: DETERMINISTIC_VERSION,
    failureMetadata: null,
    ...overrides,
  };
}

describe("conclusionLine", () => {
  it("states the conclusion's statement with its real causal-language tier, never a stronger one", () => {
    const line = conclusionLine({
      hypothesisId: "h1",
      category: "sector-movement",
      statement: "Broad sector rotation.",
      causalLanguageTier: "MAY_BE_RELATED_TO",
      status: "PLAUSIBLE",
      evidenceIds: ["e1"],
      contradictionIds: [],
    });
    expect(line).toBe("Broad sector rotation. (may be related to the evidence).");
    expect(line).not.toContain("e1");
  });
});

describe("noPrimaryConclusionMessage — honest fallbacks, never a fabricated conclusion", () => {
  it("reports 'multiple explanations' when status is CONFLICTING_EVIDENCE", () => {
    const result = buildResult({ status: "CONFLICTING_EVIDENCE", primaryConclusion: null });
    expect(noPrimaryConclusionMessage(result)).toBe(
      "Current evidence supports multiple explanations.",
    );
  });

  it("reports 'multiple explanations' when there are real alternative conclusions even without that status", () => {
    const result = buildResult({
      primaryConclusion: null,
      alternativeConclusions: [
        {
          hypothesisId: "h1",
          category: "macro-event",
          statement: "A macro move.",
          causalLanguageTier: "MAY_BE_RELATED_TO",
          status: "PLAUSIBLE",
          evidenceIds: [],
          contradictionIds: [],
        },
      ],
    });
    expect(noPrimaryConclusionMessage(result)).toBe(
      "Current evidence supports multiple explanations.",
    );
  });

  it("reports 'insufficient evidence' when there is no primary conclusion and no alternatives", () => {
    const result = buildResult({
      status: "INSUFFICIENT_EVIDENCE",
      primaryConclusion: null,
      alternativeConclusions: [],
    });
    expect(noPrimaryConclusionMessage(result)).toBe(
      "Evidence is insufficient to determine a likely cause.",
    );
  });
});

describe("buildReasoningExplainInput — leaf-layer compression for the AI presenter", () => {
  it("carries the real primary/alternative conclusions, unresolved questions, scenarios, and research-needed reason through unchanged", () => {
    const result = buildResult({
      primaryConclusion: {
        hypothesisId: "h1",
        category: "sector-movement",
        statement: "Broad sector rotation.",
        causalLanguageTier: "CONSISTENT_WITH",
        status: "SUPPORTED",
        evidenceIds: ["e1"],
        contradictionIds: [],
      },
      alternativeConclusions: [
        {
          hypothesisId: "h2",
          category: "earnings-related-event",
          statement: "Earnings move.",
          causalLanguageTier: "MAY_BE_RELATED_TO",
          status: "PLAUSIBLE",
          evidenceIds: [],
          contradictionIds: [],
        },
      ],
      unresolvedQuestions: ["Is this sector-wide?"],
      scenarios: [
        {
          scenarioId: "s1",
          kind: "DOWNSIDE",
          conditions: ["Sector continues to sell off"],
          supportingEvidenceIds: ["e1"],
          contradictingEvidenceIds: [],
          userImpact: "MODERATE",
          timeHorizon: "SHORT_TERM",
          confidence: 40,
          invalidationConditions: ["Sector recovers within a week"],
        },
      ],
      researchNeeded: { reason: "No independent source yet.", missingEvidenceTypes: ["news"] },
    });

    const input = buildReasoningExplainInput("AAPL is down 4% today", result);

    expect(input.headline).toBe("AAPL is down 4% today");
    expect(input.primaryConclusion).toEqual({
      statement: "Broad sector rotation.",
      causalLanguageTier: "CONSISTENT_WITH",
      status: "SUPPORTED",
    });
    expect(input.alternativeConclusions).toEqual([
      { statement: "Earnings move.", causalLanguageTier: "MAY_BE_RELATED_TO", status: "PLAUSIBLE" },
    ]);
    expect(input.unresolvedQuestions).toEqual(["Is this sector-wide?"]);
    expect(input.scenarios).toEqual([
      { kind: "DOWNSIDE", conditions: ["Sector continues to sell off"], userImpact: "MODERATE" },
    ]);
    expect(input.researchNeeded).toEqual({ reason: "No independent source yet." });
  });

  it("reports primaryConclusion/nextConsideration/researchNeeded as null honestly when absent — never fabricated", () => {
    const input = buildReasoningExplainInput("Headline", buildResult());
    expect(input.primaryConclusion).toBeNull();
    expect(input.nextConsideration).toBeNull();
    expect(input.researchNeeded).toBeNull();
  });

  it("never carries a raw evidence id, memory summary/fact, or cache fingerprint — compressed leaf shape only", () => {
    const result = buildResult({
      primaryConclusion: {
        hypothesisId: "h1",
        category: "sector-movement",
        statement: "Broad sector rotation.",
        causalLanguageTier: "CONSISTENT_WITH",
        status: "SUPPORTED",
        evidenceIds: ["evidence-secret-1"],
        contradictionIds: ["contradiction-secret-1"],
      },
    });
    const input = buildReasoningExplainInput("Headline", result);
    const serialized = JSON.stringify(input);

    expect(serialized).not.toContain("evidence-secret-1");
    expect(serialized).not.toContain("contradiction-secret-1");
    expect(serialized).not.toContain("reasoning:internal-only");
    expect(serialized).not.toContain("This has appeared before.");
    expect(Object.keys(input)).toEqual([
      "headline",
      "status",
      "primaryConclusion",
      "alternativeConclusions",
      "unresolvedQuestions",
      "scenarios",
      "confidenceTier",
      "uncertaintyLevel",
      "uncertaintyReasons",
      "timeHorizon",
      "missingEvidenceTypes",
      "nextConsideration",
      "researchNeeded",
    ]);
  });
});
