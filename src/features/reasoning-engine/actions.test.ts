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
vi.mock("@/features/reasoning-engine/feedback-repository", () => ({
  createSupabaseReasoningFeedbackRepository: vi.fn(),
}));

import { resolveSession } from "@/lib/session";
import {
  peekReasoningStatusForFinding,
  runReasoningForFinding,
} from "@/features/reasoning-engine/service";
import { createSupabaseReasoningFeedbackRepository } from "@/features/reasoning-engine/feedback-repository";
import * as reasoningObservability from "@/features/reasoning-engine/observability";
import {
  getReasoningFeedbackAction,
  getReasoningStatusForFindingAction,
  setReasoningFeedbackAction,
  startReasoningForFindingAction,
} from "@/features/reasoning-engine/actions";
import type { ReasoningFeedback, ReasoningResult } from "@/features/reasoning-engine/types";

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

function buildFeedback(overrides: Partial<ReasoningFeedback> = {}): ReasoningFeedback {
  return {
    id: "fb-1",
    userId: "user-1",
    reasoningResultId: "reasoning-1",
    feedbackType: "HELPFUL",
    note: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

function mockFeedbackRepo(
  overrides: Partial<{
    setReasoningFeedback: ReturnType<typeof vi.fn>;
    getReasoningFeedback: ReturnType<typeof vi.fn>;
  }> = {},
) {
  const repo = {
    setReasoningFeedback: vi.fn(),
    getReasoningFeedback: vi.fn(),
    ...overrides,
  };
  vi.mocked(createSupabaseReasoningFeedbackRepository).mockReturnValue(repo as never);
  return repo;
}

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

describe("setReasoningFeedbackAction — Phase 4D.2", () => {
  it("returns Not authenticated when there is no session and no preview", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: null,
      isPreview: false,
      supabase: {},
    } as never);
    const result = await setReasoningFeedbackAction("reasoning-1", "HELPFUL");
    expect(result).toEqual({ error: "Not authenticated." });
  });

  it("rejects the dev-preview demo user with an honest error — a dev-preview result has no persisted row to attach feedback to", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: null,
      isPreview: true,
      supabase: {},
    } as never);
    const repo = mockFeedbackRepo();
    const result = await setReasoningFeedbackAction("reasoning-1", "HELPFUL");
    expect(result).toEqual({ error: "Feedback isn't available in preview mode." });
    expect(repo.setReasoningFeedback).not.toHaveBeenCalled();
  });

  it("rejects an invalid feedback type before ever touching the repository", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
      supabase: {},
    } as never);
    const repo = mockFeedbackRepo();
    const result = await setReasoningFeedbackAction("reasoning-1", "LOVE_IT");
    expect(result).toEqual({ error: "Invalid feedback type." });
    expect(repo.setReasoningFeedback).not.toHaveBeenCalled();
  });

  it("creates feedback for the real session user — own feedback create", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
      supabase: {},
    } as never);
    const feedback = buildFeedback();
    const repo = mockFeedbackRepo({ setReasoningFeedback: vi.fn().mockResolvedValue(feedback) });

    const result = await setReasoningFeedbackAction("reasoning-1", "HELPFUL");

    expect(repo.setReasoningFeedback).toHaveBeenCalledWith(
      "user-1",
      "reasoning-1",
      "HELPFUL",
      expect.any(String),
    );
    expect(result).toEqual({ success: true, feedback });
  });

  it("a repeat call for the same result updates instead of erroring — own feedback update", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
      supabase: {},
    } as never);
    const updated = buildFeedback({ feedbackType: "NOT_HELPFUL" });
    const repo = mockFeedbackRepo({ setReasoningFeedback: vi.fn().mockResolvedValue(updated) });

    const result = await setReasoningFeedbackAction("reasoning-1", "NOT_HELPFUL");

    expect(repo.setReasoningFeedback).toHaveBeenCalledWith(
      "user-1",
      "reasoning-1",
      "NOT_HELPFUL",
      expect.any(String),
    );
    expect(result).toEqual({ success: true, feedback: updated });
  });

  it("degrades to an error, never throwing, when the repository rejects — e.g. a cross-user ownership violation caught by RLS", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
      supabase: {},
    } as never);
    mockFeedbackRepo({
      setReasoningFeedback: vi
        .fn()
        .mockRejectedValue(
          new Error("reasoning_feedback upsert failed: row-level security violation"),
        ),
    });

    const result = await setReasoningFeedbackAction("someone-elses-reasoning-result", "HELPFUL");

    expect(result).toEqual({
      error: "reasoning_feedback upsert failed: row-level security violation",
    });
  });

  it("never calls startReasoningForFindingAction/runReasoningForFinding — feedback never reruns Reasoning", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
      supabase: {},
    } as never);
    mockFeedbackRepo({ setReasoningFeedback: vi.fn().mockResolvedValue(buildFeedback()) });

    await setReasoningFeedbackAction("reasoning-1", "HELPFUL");

    expect(runReasoningForFinding).not.toHaveBeenCalled();
  });
});

describe("getReasoningFeedbackAction — Phase 4D.2", () => {
  it("returns Not authenticated when there is no session and no preview", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: null,
      isPreview: false,
      supabase: {},
    } as never);
    const result = await getReasoningFeedbackAction("reasoning-1");
    expect(result).toEqual({ error: "Not authenticated." });
  });

  it("reads the real session user's own feedback, scoped to that exact userId", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
      supabase: {},
    } as never);
    const feedback = buildFeedback();
    const repo = mockFeedbackRepo({ getReasoningFeedback: vi.fn().mockResolvedValue(feedback) });

    const result = await getReasoningFeedbackAction("reasoning-1");

    expect(repo.getReasoningFeedback).toHaveBeenCalledWith("user-1", "reasoning-1");
    expect(result).toEqual({ success: true, feedback });
  });

  it("returns feedback: null (never fabricated) when nothing has been submitted yet", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
      supabase: {},
    } as never);
    mockFeedbackRepo({ getReasoningFeedback: vi.fn().mockResolvedValue(null) });

    const result = await getReasoningFeedbackAction("reasoning-1");
    expect(result).toEqual({ success: true, feedback: null });
  });
});

/**
 * Phase 4D.3 — feedback observability. Spies on the real `recordReasoningEvent`
 * export (`actions.ts` imports it as a plain cross-module call, so an
 * external spy correctly intercepts it — unlike `recordReasoningOutcome`'s
 * internal same-module call in `observability.ts`, see `service.test.ts`).
 */
describe("Phase 4D.3 — feedback observability", () => {
  it("emits REASONING_FEEDBACK_SUBMITTED for a first-time (create) submission", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
      supabase: {},
    } as never);
    mockFeedbackRepo({ setReasoningFeedback: vi.fn().mockResolvedValue(buildFeedback()) });
    const spy = vi.spyOn(reasoningObservability, "recordReasoningEvent");

    await setReasoningFeedbackAction("reasoning-1", "HELPFUL");

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0]![0]).toMatchObject({
      type: "REASONING_FEEDBACK_SUBMITTED",
      userId: "user-1",
      isDevPreview: false,
      reasoningResultId: "reasoning-1",
      feedbackType: "HELPFUL",
    });
    spy.mockRestore();
  });

  it("emits REASONING_FEEDBACK_UPDATED when createdAt/updatedAt differ — a repeat submission changing an existing row", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
      supabase: {},
    } as never);
    const updated = buildFeedback({
      feedbackType: "NOT_HELPFUL",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-02T00:00:00.000Z",
    });
    mockFeedbackRepo({ setReasoningFeedback: vi.fn().mockResolvedValue(updated) });
    const spy = vi.spyOn(reasoningObservability, "recordReasoningEvent");

    await setReasoningFeedbackAction("reasoning-1", "NOT_HELPFUL");

    expect(spy.mock.calls[0]![0]).toMatchObject({
      type: "REASONING_FEEDBACK_UPDATED",
      reasoningResultId: "reasoning-1",
      feedbackType: "NOT_HELPFUL",
    });
    spy.mockRestore();
  });

  it("emits REASONING_FEEDBACK_FAILED when the repository rejects, and never logs the raw error message in the event", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
      supabase: {},
    } as never);
    mockFeedbackRepo({
      setReasoningFeedback: vi.fn().mockRejectedValue(new Error("a possibly-sensitive db detail")),
    });
    const spy = vi.spyOn(reasoningObservability, "recordReasoningEvent");

    await setReasoningFeedbackAction("reasoning-1", "HELPFUL");

    expect(spy).toHaveBeenCalledTimes(1);
    const event = spy.mock.calls[0]![0];
    expect(event).toMatchObject({
      type: "REASONING_FEEDBACK_FAILED",
      reasoningResultId: "reasoning-1",
    });
    expect(JSON.stringify(event)).not.toContain("possibly-sensitive db detail");
    spy.mockRestore();
  });

  it("never logs the feedback note field — the event carries only reasoningResultId/feedbackType, never free text", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
      supabase: {},
    } as never);
    mockFeedbackRepo({
      setReasoningFeedback: vi
        .fn()
        .mockResolvedValue(
          buildFeedback({ note: "a private user note that must never be logged" }),
        ),
    });
    const spy = vi.spyOn(reasoningObservability, "recordReasoningEvent");

    await setReasoningFeedbackAction("reasoning-1", "HELPFUL");

    const event = spy.mock.calls[0]![0] as Record<string, unknown>;
    expect(event).not.toHaveProperty("note");
    expect(JSON.stringify(event)).not.toContain("private user note");
    spy.mockRestore();
  });

  it("does not emit any feedback observability event for an invalid feedback type or an auth failure", async () => {
    vi.mocked(resolveSession).mockResolvedValue({
      user: AUTHENTICATED_USER,
      isPreview: false,
      supabase: {},
    } as never);
    mockFeedbackRepo();
    const spy = vi.spyOn(reasoningObservability, "recordReasoningEvent");

    await setReasoningFeedbackAction("reasoning-1", "LOVE_IT");
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
