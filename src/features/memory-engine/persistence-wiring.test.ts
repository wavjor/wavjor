import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * Phase 3D — proves the production repository wiring itself, not the
 * already-covered write-policy/read-policy/badge/decay behavior
 * `integration.test.ts` exercises (every one of those tests already injects
 * an explicit `repository`, so none of them touch this file's concern at
 * all). Mocked at the module boundary exactly like
 * `reasoning-engine/service.test.ts` mocks its own `persistence.ts` — these
 * tests exercise `integration.ts`'s own repository-resolution logic against
 * a fully controlled fake, never a real Supabase connection.
 */
vi.mock("@/features/memory-engine/persistence", () => ({
  getProductionMemoryRepository: vi.fn(),
}));

import { getProductionMemoryRepository } from "@/features/memory-engine/persistence";
import {
  getCompressedMemoryForUser,
  getMemoryContextForUser,
  recordAndSnapshotFindingMemory,
  recordExplicitPreference,
  recordNextConsiderationObservation,
  recordResearchCompletion,
} from "@/features/memory-engine/integration";
import { createInMemoryMemoryRepository } from "@/features/memory-engine/in-memory-repository";
import { DEV_PREVIEW_USER } from "@/lib/dev-preview";

const T0 = "2026-01-01T00:00:00.000Z";
const REAL_USER = "real-user-1";

const observation = {
  findingId: "story:symbol:AAPL",
  evaluator: "story",
  direction: "negative" as const,
  priorityBand: "HIGH" as const,
  confidence: 80,
  relatedEntities: [{ type: "holding" as const, symbol: "AAPL", label: "AAPL" }],
};

afterEach(() => {
  vi.mocked(getProductionMemoryRepository).mockReset();
});

describe("Phase 3D — production repository injection", () => {
  it("a real user's write resolves and uses the production repository when no repository is injected", async () => {
    const fake = createInMemoryMemoryRepository();
    vi.mocked(getProductionMemoryRepository).mockResolvedValue(fake);

    await recordExplicitPreference(REAL_USER, "risk-sensitivity", "high", T0);

    expect(getProductionMemoryRepository).toHaveBeenCalledTimes(1);
    const stored = await fake.findByScope({ kind: "user-private", userId: REAL_USER });
    expect(stored.filter((r) => r.type === "EXPLICIT_PREFERENCE")).toHaveLength(1);
  });

  it("the dev-preview demo user never resolves the production repository", async () => {
    await recordExplicitPreference(DEV_PREVIEW_USER.id, "risk-sensitivity", "high", T0);
    expect(getProductionMemoryRepository).not.toHaveBeenCalled();
  });

  it("an explicit repository option always wins over the production repository, for any user", async () => {
    const injected = createInMemoryMemoryRepository();
    await recordExplicitPreference(REAL_USER, "risk-sensitivity", "high", T0, {
      repository: injected,
    });
    expect(getProductionMemoryRepository).not.toHaveBeenCalled();
    const stored = await injected.findByScope({ kind: "user-private", userId: REAL_USER });
    expect(stored).toHaveLength(1);
  });
});

describe("Phase 3D — persistence-resolution failure degrades safely", () => {
  it("recordAndSnapshotFindingMemory degrades to an empty map, never throws", async () => {
    vi.mocked(getProductionMemoryRepository).mockRejectedValue(new Error("connection refused"));
    const snapshots = await recordAndSnapshotFindingMemory(REAL_USER, [observation], T0);
    expect(snapshots.size).toBe(0);
  });

  it("recordResearchCompletion degrades to [], never throws", async () => {
    vi.mocked(getProductionMemoryRepository).mockRejectedValue(new Error("connection refused"));
    const outcomes = await recordResearchCompletion(
      REAL_USER,
      {
        findingId: "f1",
        cacheFingerprint: "fp",
        questionFingerprint: "q",
        status: "COMPLETED",
        confidenceTier: "HIGH",
        relatedEntities: [],
        expiresAt: "2026-06-01T00:00:00.000Z",
      },
      T0,
    );
    expect(outcomes).toEqual([]);
  });

  it("recordNextConsiderationObservation degrades to [], never throws", async () => {
    vi.mocked(getProductionMemoryRepository).mockRejectedValue(new Error("connection refused"));
    const outcomes = await recordNextConsiderationObservation(
      REAL_USER,
      { id: "next-1", headline: "headline" },
      T0,
    );
    expect(outcomes).toEqual([]);
  });

  it("getCompressedMemoryForUser degrades to an empty context, never throws", async () => {
    vi.mocked(getProductionMemoryRepository).mockRejectedValue(new Error("connection refused"));
    const compressed = await getCompressedMemoryForUser(REAL_USER, T0);
    expect(compressed).toEqual({ facts: [], retrievedAt: T0 });
  });

  it("getMemoryContextForUser degrades to an empty, valid MemoryContext, never throws", async () => {
    vi.mocked(getProductionMemoryRepository).mockRejectedValue(new Error("connection refused"));
    const context = await getMemoryContextForUser(REAL_USER, T0, { purpose: "brain-context" });
    expect(context).toEqual({
      scope: { kind: "user-private", userId: REAL_USER },
      entries: [],
      conflicts: [],
      retrievedAt: T0,
    });
  });
});

describe("Phase 3D — getMemoryContextForUser type-bounded read", () => {
  it("only returns entries of the requested types — the exact bound Brain wiring relies on", async () => {
    const repository = createInMemoryMemoryRepository();
    await recordAndSnapshotFindingMemory(REAL_USER, [observation], T0, { repository });
    await recordExplicitPreference(REAL_USER, "risk-sensitivity", "high", T0, { repository });

    const context = await getMemoryContextForUser(
      REAL_USER,
      "2026-01-02T00:00:00.000Z",
      { types: ["EXPLICIT_PREFERENCE", "INFERRED_PREFERENCE"], purpose: "brain-context" },
      { repository },
    );

    expect(context.entries.length).toBeGreaterThan(0);
    expect(context.entries.every((entry) => entry.type === "EXPLICIT_PREFERENCE")).toBe(true);
  });
});

describe("Phase 3D — structural guarantee: production callers cannot silently regress to the in-memory default", () => {
  it("integration.ts's module source resolves a real production repository, not just the bare orchestrator default", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/features/memory-engine/integration.ts"),
      "utf-8",
    );
    expect(source).toContain("getProductionMemoryRepository");
    expect(source).toContain("resolveRepository");
  });
});
