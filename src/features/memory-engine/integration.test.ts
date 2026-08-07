import { beforeEach, describe, expect, it } from "vitest";
import {
  buildUserMemoryScope,
  getCompressedMemoryForUser,
  recordAndSnapshotFindingMemory,
  recordExplicitPreference,
  recordNextConsiderationObservation,
  recordResearchCompletion,
  type FindingObservationInput,
} from "@/features/memory-engine/integration";
import {
  createInMemoryMemoryRepository,
  type MemoryRepository,
} from "@/features/memory-engine/in-memory-repository";
import { createSequentialIdGenerator } from "@/features/memory-engine/test-fixtures";
import { MAX_SUPPRESSION_LEVEL } from "@/features/memory-engine/suppression";

const T0 = "2026-01-01T00:00:00.000Z";
const T1 = "2026-01-02T00:00:00.000Z";
const T2 = "2026-01-03T00:00:00.000Z";
const T3 = "2026-01-04T00:00:00.000Z";

function findingObservation(
  overrides: Partial<FindingObservationInput> = {},
): FindingObservationInput {
  return {
    findingId: "story:symbol:AAPL",
    evaluator: "story",
    direction: "negative",
    priorityBand: "HIGH",
    confidence: 80,
    relatedEntities: [{ type: "holding", symbol: "AAPL", label: "AAPL" }],
    ...overrides,
  };
}

let repository: MemoryRepository;

beforeEach(() => {
  repository = createInMemoryMemoryRepository();
});

describe("recordAndSnapshotFindingMemory — novelty/badges", () => {
  it("marks a finding never seen before as NEW with no suppression", async () => {
    const snapshots = await recordAndSnapshotFindingMemory("user-1", [findingObservation()], T0, {
      repository,
      generateId: createSequentialIdGenerator(),
    });
    const snapshot = snapshots.get("story:symbol:AAPL")!;
    expect(snapshot.badges).toEqual(["NEW"]);
    expect(snapshot.suppression.level).toBe(0);
    expect(snapshot.suppression.visible).toBe(true);
    expect(snapshot.occurrenceCount).toBe(1);
  });

  it("marks an unchanged repeat observation as RECURRING", async () => {
    const opts = { repository, generateId: createSequentialIdGenerator() };
    await recordAndSnapshotFindingMemory("user-1", [findingObservation()], T0, opts);
    const second = await recordAndSnapshotFindingMemory("user-1", [findingObservation()], T1, opts);
    const snapshot = second.get("story:symbol:AAPL")!;
    expect(snapshot.badges).toEqual(["RECURRING"]);
    expect(snapshot.occurrenceCount).toBe(2);
  });

  it("gradually increases suppression across repeated unchanged occurrences, never reaching full hide", async () => {
    const opts = { repository, generateId: createSequentialIdGenerator() };
    await recordAndSnapshotFindingMemory("user-1", [findingObservation()], T0, opts);
    const second = await recordAndSnapshotFindingMemory("user-1", [findingObservation()], T1, opts);
    const third = await recordAndSnapshotFindingMemory("user-1", [findingObservation()], T2, opts);
    const fourth = await recordAndSnapshotFindingMemory("user-1", [findingObservation()], T3, opts);

    const levels = [second, third, fourth].map(
      (s) => s.get("story:symbol:AAPL")!.suppression.level,
    );
    expect(levels[0]).toBeGreaterThan(0);
    expect(levels[1]).toBeGreaterThan(levels[0]);
    expect(levels[2]).toBeGreaterThan(levels[1]);
    for (const level of levels) {
      expect(level).toBeLessThan(MAX_SUPPRESSION_LEVEL);
      expect(level).toBeLessThan(1);
    }
    // Never fully hidden.
    expect(fourth.get("story:symbol:AAPL")!.suppression.visible).toBe(true);
  });

  it("marks a finding whose priority band changed as CHANGED, and flags direction of change", async () => {
    const opts = { repository, generateId: createSequentialIdGenerator() };
    await recordAndSnapshotFindingMemory(
      "user-1",
      [findingObservation({ priorityBand: "MEDIUM" })],
      T0,
      opts,
    );
    const worsened = await recordAndSnapshotFindingMemory(
      "user-1",
      [findingObservation({ priorityBand: "HIGH" })],
      T1,
      opts,
    );
    const worsenedSnapshot = worsened.get("story:symbol:AAPL")!;
    expect(worsenedSnapshot.badges).toContain("CHANGED");
    expect(worsenedSnapshot.badges).toContain("RECENTLY_CHANGED");
    expect(worsenedSnapshot.badges).toContain("WORSENING");
    expect(worsenedSnapshot.badges).not.toContain("IMPROVED");
    // A material change immediately resets suppression to full prominence.
    expect(worsenedSnapshot.suppression.level).toBe(0);
  });

  it("marks a finding whose priority band dropped as IMPROVED, never WORSENING", async () => {
    const opts = { repository, generateId: createSequentialIdGenerator() };
    await recordAndSnapshotFindingMemory(
      "user-1",
      [findingObservation({ priorityBand: "HIGH" })],
      T0,
      opts,
    );
    const improved = await recordAndSnapshotFindingMemory(
      "user-1",
      [findingObservation({ priorityBand: "LOW" })],
      T1,
      opts,
    );
    const snapshot = improved.get("story:symbol:AAPL")!;
    expect(snapshot.badges).toContain("IMPROVED");
    expect(snapshot.badges).not.toContain("WORSENING");
    expect(snapshot.suppression.level).toBe(0);
  });

  it("resets suppression immediately even after several unchanged occurrences had faded it", async () => {
    const opts = { repository, generateId: createSequentialIdGenerator() };
    await recordAndSnapshotFindingMemory(
      "user-1",
      [findingObservation({ priorityBand: "MEDIUM" })],
      T0,
      opts,
    );
    await recordAndSnapshotFindingMemory(
      "user-1",
      [findingObservation({ priorityBand: "MEDIUM" })],
      T1,
      opts,
    );
    const faded = await recordAndSnapshotFindingMemory(
      "user-1",
      [findingObservation({ priorityBand: "MEDIUM" })],
      T2,
      opts,
    );
    expect(faded.get("story:symbol:AAPL")!.suppression.level).toBeGreaterThan(0);

    const changed = await recordAndSnapshotFindingMemory(
      "user-1",
      [findingObservation({ priorityBand: "HIGH" })],
      T3,
      opts,
    );
    expect(changed.get("story:symbol:AAPL")!.suppression.level).toBe(0);
  });
});

describe("recordAndSnapshotFindingMemory — no duplicated writes", () => {
  it("reinforces instead of duplicating PRIOR_FINDING/RECURRENCE records across repeated calls", async () => {
    const opts = { repository, generateId: createSequentialIdGenerator() };
    await recordAndSnapshotFindingMemory("user-1", [findingObservation()], T0, opts);
    await recordAndSnapshotFindingMemory("user-1", [findingObservation()], T1, opts);
    await recordAndSnapshotFindingMemory("user-1", [findingObservation()], T2, opts);

    const scope = buildUserMemoryScope("user-1");
    const stored = await repository.findByScope(scope);
    // Exactly one PRIOR_FINDING row and one RECURRENCE row — never one per call.
    expect(stored.filter((r) => r.type === "PRIOR_FINDING")).toHaveLength(1);
    expect(stored.filter((r) => r.type === "RECURRENCE")).toHaveLength(1);
  });
});

describe("recordAndSnapshotFindingMemory — no cross-user leakage", () => {
  it("never lets one user's finding history influence another user's badge for the same findingId", async () => {
    const opts = { repository, generateId: createSequentialIdGenerator() };
    await recordAndSnapshotFindingMemory("user-A", [findingObservation()], T0, opts);
    await recordAndSnapshotFindingMemory("user-A", [findingObservation()], T1, opts);

    // user-B has never seen this finding before — must be NEW, not RECURRING.
    const userB = await recordAndSnapshotFindingMemory("user-B", [findingObservation()], T2, opts);
    expect(userB.get("story:symbol:AAPL")!.badges).toEqual(["NEW"]);
  });

  it("scopes stored records so findByScope never returns another user's rows", async () => {
    const opts = { repository, generateId: createSequentialIdGenerator() };
    await recordAndSnapshotFindingMemory("user-A", [findingObservation()], T0, opts);
    await recordAndSnapshotFindingMemory("user-B", [findingObservation()], T0, opts);

    const aRecords = await repository.findByScope(buildUserMemoryScope("user-A"));
    const bRecords = await repository.findByScope(buildUserMemoryScope("user-B"));
    expect(aRecords.length).toBeGreaterThan(0);
    expect(bRecords.length).toBeGreaterThan(0);
    expect(
      aRecords.every((r) => r.scope.kind === "user-private" && r.scope.userId === "user-A"),
    ).toBe(true);
    expect(
      bRecords.every((r) => r.scope.kind === "user-private" && r.scope.userId === "user-B"),
    ).toBe(true);
  });
});

describe("recordResearchCompletion + PREVIOUSLY_RESEARCHED badge", () => {
  it("surfaces PREVIOUSLY_RESEARCHED once research memory exists for a finding", async () => {
    const opts = { repository, generateId: createSequentialIdGenerator() };
    await recordAndSnapshotFindingMemory("user-1", [findingObservation()], T0, opts);

    await recordResearchCompletion(
      "user-1",
      {
        findingId: "story:symbol:AAPL",
        cacheFingerprint: "fp-1",
        questionFingerprint: "q-1",
        status: "COMPLETED",
        confidenceTier: "HIGH",
        relatedEntities: [],
        expiresAt: "2026-06-01T00:00:00.000Z",
      },
      T1,
      opts,
    );

    const next = await recordAndSnapshotFindingMemory("user-1", [findingObservation()], T2, opts);
    expect(next.get("story:symbol:AAPL")!.badges).toContain("PREVIOUSLY_RESEARCHED");
  });

  it("does not duplicate PRIOR_RESEARCH records for the same cache fingerprint", async () => {
    const opts = { repository, generateId: createSequentialIdGenerator() };
    const input = {
      findingId: "story:symbol:AAPL",
      cacheFingerprint: "fp-1",
      questionFingerprint: "q-1",
      status: "COMPLETED",
      confidenceTier: "HIGH" as const,
      relatedEntities: [],
      expiresAt: "2026-06-01T00:00:00.000Z",
    };
    await recordResearchCompletion("user-1", input, T0, opts);
    await recordResearchCompletion("user-1", input, T1, opts);

    const stored = await repository.findByScope(buildUserMemoryScope("user-1"));
    expect(stored.filter((r) => r.type === "PRIOR_RESEARCH")).toHaveLength(1);
  });
});

describe("recordNextConsiderationObservation", () => {
  it("supersedes the prior shown-at marker on repeats, keeping exactly one ACTIVE record", async () => {
    const opts = { repository, generateId: createSequentialIdGenerator() };
    const candidate = { id: "next:concentration:AAPL", headline: "Consider trimming AAPL" };
    await recordNextConsiderationObservation("user-1", candidate, T0, opts);
    await recordNextConsiderationObservation("user-1", candidate, T1, opts);

    const stored = await repository.findByScope(buildUserMemoryScope("user-1"));
    const history = stored.filter((r) => r.type === "NEXT_CONSIDERATION_HISTORY");
    expect(history.filter((r) => r.status === "ACTIVE")).toHaveLength(1);
  });

  it("is a no-op for a null candidate", async () => {
    const opts = { repository, generateId: createSequentialIdGenerator() };
    const outcomes = await recordNextConsiderationObservation("user-1", null, T0, opts);
    expect(outcomes).toEqual([]);
  });
});

describe("recordExplicitPreference", () => {
  it("writes an EXPLICIT_PREFERENCE record and supersedes it on a later explicit change", async () => {
    const opts = { repository, generateId: createSequentialIdGenerator() };
    await recordExplicitPreference("user-1", "risk-sensitivity", "low", T0, opts);
    await recordExplicitPreference("user-1", "risk-sensitivity", "high", T1, opts);

    const stored = await repository.findByScope(buildUserMemoryScope("user-1"));
    const preferenceRecords = stored.filter((r) => r.type === "EXPLICIT_PREFERENCE");
    expect(preferenceRecords).toHaveLength(2);
    const active = preferenceRecords.find((r) => r.status === "ACTIVE");
    const superseded = preferenceRecords.find((r) => r.status === "SUPERSEDED");
    expect(active?.payload).toMatchObject({ value: "high" });
    expect(superseded?.payload).toMatchObject({ value: "low" });
  });
});

describe("getCompressedMemoryForUser", () => {
  it("returns bounded deterministic sentences, never raw record ids/fields", async () => {
    const opts = { repository, generateId: createSequentialIdGenerator() };
    await recordAndSnapshotFindingMemory("user-1", [findingObservation()], T0, opts);
    await recordAndSnapshotFindingMemory("user-1", [findingObservation()], T1, opts);

    const compressed = await getCompressedMemoryForUser("user-1", T2, opts);
    expect(compressed.facts.length).toBeGreaterThan(0);
    for (const fact of compressed.facts) {
      expect(Object.keys(fact).sort()).toEqual(["subjectKey", "text"]);
      expect(fact.text).toEqual(expect.any(String));
    }
  });

  it("never lets one user's compressed context include another user's facts", async () => {
    const opts = { repository, generateId: createSequentialIdGenerator() };
    await recordAndSnapshotFindingMemory("user-A", [findingObservation()], T0, opts);
    await recordAndSnapshotFindingMemory("user-A", [findingObservation()], T1, opts);

    const userBContext = await getCompressedMemoryForUser("user-B", T2, opts);
    expect(userBContext.facts).toEqual([]);
  });

  it("degrades to an empty context instead of throwing when the repository fails", async () => {
    const brokenRepository: MemoryRepository = {
      ...repository,
      findByScope: async () => {
        throw new Error("boom");
      },
    };
    const compressed = await getCompressedMemoryForUser("user-1", T0, {
      repository: brokenRepository,
    });
    expect(compressed).toEqual({ facts: [], retrievedAt: T0 });
  });
});
