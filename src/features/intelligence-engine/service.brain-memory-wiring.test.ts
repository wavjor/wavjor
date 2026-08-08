import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Phase 3D — proves the ONE thing this phase adds to `buildWavjorIntelligenceContext`:
 * a Memory-derived `UserModel` (resolved by the caller, e.g.
 * `intelligence-engine/actions.ts`'s `resolveUserModel`) reaches `runBrain()`'s
 * Relevance Adjustment step, and nothing else. Every upstream stage (Fact
 * Builder, evaluators, Story Engine) is mocked to a fixed, controlled output
 * so this file isolates the wiring itself, not re-testing already-covered
 * evaluator/story logic — same module-boundary-mocking convention
 * `reasoning-engine/service.test.ts` already established for a comparable
 * orchestration function.
 */
vi.mock("@/features/intelligence-engine/fact-builder", () => ({
  buildIntelligenceFacts: vi.fn(async () => ({ facts: "fixed" })),
}));
vi.mock("@/features/intelligence-engine/evaluators", () => ({
  runAllEvaluators: vi.fn(() => []),
}));
vi.mock("@/features/intelligence-engine/story-engine", () => ({
  buildStories: vi.fn(() => []),
}));
vi.mock("@/features/intelligence-engine/brain/brain", () => ({
  runBrain: vi.fn(() => ({
    compoundFindings: [],
    conflictFindings: [],
    ranked: [],
    evidenceGraph: { nodes: [], edges: [] },
    reasoningRequests: [],
    researchRequests: [],
    decisions: [],
    hypothesesByFinding: {},
    nextConsideration: null,
    relevanceAdjustments: [],
  })),
}));

import { buildIntelligenceFacts } from "@/features/intelligence-engine/fact-builder";
import { runAllEvaluators } from "@/features/intelligence-engine/evaluators";
import { buildStories } from "@/features/intelligence-engine/story-engine";
import { runBrain } from "@/features/intelligence-engine/brain/brain";
import { buildWavjorIntelligenceContext } from "@/features/intelligence-engine/service";
import type { UserModel } from "@/features/intelligence-engine/brain/types";
import type { IntelligenceFactsInput } from "@/features/intelligence-engine/fact-builder";

const MINIMAL_INPUT: IntelligenceFactsInput = {
  holdings: [],
  cashBalance: 0,
  watchlistSymbols: [],
};

const USER_MODEL: UserModel = {
  investmentHorizon: null,
  riskSensitivity: null,
  preferredTopics: ["semiconductors"],
  ignoredTopics: [],
  notificationSensitivity: null,
  researchDepthPreference: null,
  shortTermMovementImportance: null,
  concentrationImportance: null,
  statedPreferences: {},
  inferredPreferences: {},
  preferenceConfidence: 100,
  lastUpdatedAt: "2026-01-01T00:00:00.000Z",
};

beforeEach(() => {
  vi.mocked(runBrain).mockClear();
  vi.mocked(buildIntelligenceFacts).mockClear();
  vi.mocked(runAllEvaluators).mockClear();
  vi.mocked(buildStories).mockClear();
});

describe("buildWavjorIntelligenceContext — Phase 3D Memory-derived userModel wiring", () => {
  it("threads options.userModel into runBrain() unchanged", async () => {
    await buildWavjorIntelligenceContext(MINIMAL_INPUT, { userModel: USER_MODEL });
    expect(runBrain).toHaveBeenCalledWith(expect.objectContaining({ userModel: USER_MODEL }));
  });

  it("omitting options preserves today's default — runBrain() receives userModel: null, the documented identity input", async () => {
    await buildWavjorIntelligenceContext(MINIMAL_INPUT);
    expect(runBrain).toHaveBeenCalledWith(expect.objectContaining({ userModel: null }));
  });

  it("an explicit userModel: null behaves identically to omitting options — absence of Memory never changes the call", async () => {
    await buildWavjorIntelligenceContext(MINIMAL_INPUT, { userModel: null });
    expect(runBrain).toHaveBeenCalledWith(expect.objectContaining({ userModel: null }));
  });

  it("userModel never reaches the Fact Builder, evaluators, or Story Engine — Memory can only ever influence Brain relevance, never a factual signal", async () => {
    await buildWavjorIntelligenceContext(MINIMAL_INPUT, { userModel: USER_MODEL });

    expect(buildIntelligenceFacts).toHaveBeenCalledWith(MINIMAL_INPUT);
    expect(runAllEvaluators).toHaveBeenCalledWith({ facts: "fixed" });
    expect(buildStories).toHaveBeenCalledWith([]);
  });

  it("a Brain failure still degrades to brain: null regardless of userModel — Memory wiring adds no new failure mode", async () => {
    vi.mocked(runBrain).mockImplementationOnce(() => {
      throw new Error("boom");
    });
    const context = await buildWavjorIntelligenceContext(MINIMAL_INPUT, { userModel: USER_MODEL });
    expect(context.brain).toBeNull();
  });
});
