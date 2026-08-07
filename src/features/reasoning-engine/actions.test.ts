import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * `actions.ts` is a thin, session-resolving wrapper around `service.ts` —
 * mocked here at both boundaries (`@/lib/session`'s `resolveSession` and
 * `@/features/reasoning-engine/service`) so these tests verify ONLY this
 * file's own routing/authorization logic: which service function each
 * action calls, and how it handles no-session/no-result outcomes. The
 * deterministic reasoning logic itself is already covered exhaustively
 * elsewhere (Phase 4A/4B unit tests); these tests never re-verify it.
 */
vi.mock("@/lib/session", () => ({
  resolveSession: vi.fn(),
}));
vi.mock("@/features/reasoning-engine/service", () => ({
  peekReasoningStatusForFinding: vi.fn(),
  runReasoningForFinding: vi.fn(),
}));

import { resolveSession } from "@/lib/session";
import {
  peekReasoningStatusForFinding,
  runReasoningForFinding,
} from "@/features/reasoning-engine/service";
import {
  getReasoningStatusForFindingAction,
  startReasoningForFindingAction,
} from "@/features/reasoning-engine/actions";
import type { ReasoningResult } from "@/features/reasoning-engine/types";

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
    supportingEvidenceIds: [],
    conflictingEvidenceIds: [],
    memorySummary: {
      facts: [],
      recurrenceNoted: false,
      priorResearchNoted: false,
      priorDismissalNoted: false,
    },
    materiality: 50,
    timeHorizon: "SHORT_TERM",
    confidence: {
      tier: "INSUFFICIENT",
      score: null,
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
    generatedAt: "2026-01-01T00:00:00.000Z",
    expiresAt: "2026-01-01T06:00:00.000Z",
    cacheFingerprint: "reasoning:test",
    deterministicVersion: "reasoning-engine:4A.2",
    failureMetadata: null,
    ...overrides,
  };
}

const AUTHENTICATED_USER = { id: "user-1" } as never;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("getReasoningStatusForFindingAction — findingId-only input, peek-only", () => {
  it("accepts only a plain findingId string — the function's own arity has no room for a second argument", () => {
    expect(getReasoningStatusForFindingAction.length).toBe(1);
  });

  it("returns Not authenticated when there is no session and no preview", async () => {
    vi.mocked(resolveSession).mockResolvedValue({ user: null, isPreview: false } as never);
    const result = await getReasoningStatusForFindingAction("f1");
    expect(result).toEqual({ error: "Not authenticated." });
  });

  it("never calls runReasoningForFinding — status must only peek, never start reasoning", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
    } as never);
    vi.mocked(peekReasoningStatusForFinding).mockResolvedValue({ status: "not-started" });

    await getReasoningStatusForFindingAction("f1");

    expect(peekReasoningStatusForFinding).toHaveBeenCalledWith("user-1", "f1");
    expect(runReasoningForFinding).not.toHaveBeenCalled();
  });

  it("passes through not-eligible/not-started/available statuses from the service layer", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
    } as never);

    vi.mocked(peekReasoningStatusForFinding).mockResolvedValue({ status: "not-eligible" });
    expect(await getReasoningStatusForFindingAction("f1")).toEqual({
      success: true,
      status: "not-eligible",
    });

    const result = buildResult();
    vi.mocked(peekReasoningStatusForFinding).mockResolvedValue({ status: "available", result });
    expect(await getReasoningStatusForFindingAction("f1")).toEqual({
      success: true,
      status: "available",
      result,
    });
  });

  it("degrades to an error, never throwing, when the service layer itself throws", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
    } as never);
    vi.mocked(peekReasoningStatusForFinding).mockRejectedValue(new Error("boom"));
    await expect(getReasoningStatusForFindingAction("f1")).resolves.toEqual({ error: "boom" });
  });
});

describe("startReasoningForFindingAction — uses the one production service path", () => {
  it("accepts only a plain findingId string", () => {
    expect(startReasoningForFindingAction.length).toBe(1);
  });

  it("returns Not authenticated when there is no session and no preview", async () => {
    vi.mocked(resolveSession).mockResolvedValue({ user: null, isPreview: false } as never);
    const result = await startReasoningForFindingAction("f1");
    expect(result).toEqual({ error: "Not authenticated." });
  });

  it("calls runReasoningForFinding — never peekReasoningStatusForFinding — to actually start reasoning", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
    } as never);
    vi.mocked(runReasoningForFinding).mockResolvedValue(buildResult());

    await startReasoningForFindingAction("f1");

    expect(runReasoningForFinding).toHaveBeenCalledWith("user-1", "f1");
    expect(peekReasoningStatusForFinding).not.toHaveBeenCalled();
  });

  it("returns the real result on success", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
    } as never);
    const result = buildResult();
    vi.mocked(runReasoningForFinding).mockResolvedValue(result);
    expect(await startReasoningForFindingAction("f1")).toEqual({ success: true, result });
  });

  it("returns an honest error when the finding isn't eligible (service returns null)", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
    } as never);
    vi.mocked(runReasoningForFinding).mockResolvedValue(null);
    const result = await startReasoningForFindingAction("f1");
    expect(result).toEqual({ error: "Reasoning isn't available for this finding." });
  });

  it("degrades to an error, never throwing, when the service layer itself throws", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
    } as never);
    vi.mocked(runReasoningForFinding).mockRejectedValue(new Error("boom"));
    await expect(startReasoningForFindingAction("f1")).resolves.toEqual({ error: "boom" });
  });
});

describe("dev-preview support", () => {
  it("resolves the stable dev-preview user id when there is no real session but isPreview is true", async () => {
    vi.mocked(resolveSession).mockResolvedValue({ user: null, isPreview: true } as never);
    vi.mocked(peekReasoningStatusForFinding).mockResolvedValue({ status: "not-started" });
    await getReasoningStatusForFindingAction("f1");
    expect(peekReasoningStatusForFinding).toHaveBeenCalledWith(
      "00000000-0000-0000-0000-000000000000",
      "f1",
    );
  });
});
