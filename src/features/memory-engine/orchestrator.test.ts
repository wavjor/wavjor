import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { recordMemoryEvents, retrieveMemoryContext } from "@/features/memory-engine/orchestrator";
import {
  createInMemoryMemoryRepository,
  type MemoryRepository,
} from "@/features/memory-engine/in-memory-repository";
import {
  buildMemoryWriteCandidate,
  buildPriorFindingPayload,
  buildRetrievalQuery,
  buildUserPrivateScope,
  createSequentialIdGenerator,
  FIXED_TIMESTAMP,
} from "@/features/memory-engine/test-fixtures";

describe("recordMemoryEvents — full write lifecycle", () => {
  let repository: MemoryRepository;

  beforeEach(() => {
    repository = createInMemoryMemoryRepository();
  });

  it("CREATE then REINFORCE the same candidate never produces two rows", async () => {
    const candidate = buildMemoryWriteCandidate();
    const options = { repository, now: FIXED_TIMESTAMP, generateId: createSequentialIdGenerator() };

    const [first] = await recordMemoryEvents([candidate], options);
    expect(first.decision.action).toBe("CREATE");
    expect(first.applied).toBe(true);

    const [second] = await recordMemoryEvents([candidate], options);
    expect(second.decision.action).toBe("REINFORCE");
    expect(second.applied).toBe(true);

    const stored = await repository.findByScope(candidate.scope);
    expect(stored).toHaveLength(1);
    expect(stored[0].confidence.observationCount).toBe(2);
  });

  it("a materially changed claim for the same subject SUPERSEDEs, preserving the old row as SUPERSEDED", async () => {
    const options = { repository, now: FIXED_TIMESTAMP, generateId: createSequentialIdGenerator() };
    const first = buildMemoryWriteCandidate({
      type: "PRIOR_FINDING",
      payload: buildPriorFindingPayload({ direction: "negative" }),
    });
    const [createOutcome] = await recordMemoryEvents([first], options);
    expect(createOutcome.decision.action).toBe("CREATE");
    const originalId =
      createOutcome.decision.action === "CREATE" ? createOutcome.decision.record.id : null;

    const second = buildMemoryWriteCandidate({
      type: "PRIOR_FINDING",
      payload: buildPriorFindingPayload({ direction: "positive" }),
    });
    const [outcome] = await recordMemoryEvents([second], options);
    expect(outcome.decision.action).toBe("SUPERSEDE");

    const stored = await repository.findByScope(first.scope);
    expect(stored.find((r) => r.id === originalId)?.status).toBe("SUPERSEDED");
    expect(stored.filter((r) => r.status === "ACTIVE")).toHaveLength(1);
  });

  it("a rejected write persists nothing and reports applied:true with no side effect", async () => {
    const lowConfidenceCandidate = buildMemoryWriteCandidate({
      confidence: { score: 5, basis: "single-observation", observationCount: 1 },
    });
    const [outcome] = await recordMemoryEvents([lowConfidenceCandidate], {
      repository,
      now: FIXED_TIMESTAMP,
      generateId: createSequentialIdGenerator(),
    });
    expect(outcome.decision.action).toBe("REJECT");
    expect(await repository.findByScope(lowConfidenceCandidate.scope)).toEqual([]);
  });

  it("processes multiple candidates independently in one call", async () => {
    const a = buildMemoryWriteCandidate({ subjectKey: "subject-a" });
    const b = buildMemoryWriteCandidate({ subjectKey: "subject-b" });
    const outcomes = await recordMemoryEvents([a, b], {
      repository,
      now: FIXED_TIMESTAMP,
      generateId: createSequentialIdGenerator(),
    });
    expect(outcomes).toHaveLength(2);
    expect(outcomes.every((outcome) => outcome.decision.action === "CREATE")).toBe(true);
    expect(await repository.findByScope(a.scope)).toHaveLength(2);
  });

  it("two candidates sharing a subject key in the same batch CREATE then REINFORCE, never racing (sequential, not parallel, processing)", async () => {
    const a = buildMemoryWriteCandidate({ subjectKey: "shared-subject" });
    const b = buildMemoryWriteCandidate({ subjectKey: "shared-subject" });
    const outcomes = await recordMemoryEvents([a, b], {
      repository,
      now: FIXED_TIMESTAMP,
      generateId: createSequentialIdGenerator(),
    });
    expect(outcomes[0].decision.action).toBe("CREATE");
    expect(outcomes[1].decision.action).toBe("REINFORCE");
    expect(await repository.findByScope(a.scope)).toHaveLength(1);
  });
});

describe("retrieveMemoryContext — full read lifecycle", () => {
  let repository: MemoryRepository;

  beforeEach(() => {
    repository = createInMemoryMemoryRepository();
  });

  it("a written record is retrievable in the same scope", async () => {
    const candidate = buildMemoryWriteCandidate();
    await recordMemoryEvents([candidate], {
      repository,
      now: FIXED_TIMESTAMP,
      generateId: createSequentialIdGenerator(),
    });

    const result = await retrieveMemoryContext(
      buildRetrievalQuery({ scope: candidate.scope, maxResults: 10 }),
      {
        repository,
        now: FIXED_TIMESTAMP,
      },
    );
    expect(result.records).toHaveLength(1);
    expect(result.records[0].subjectKey).toBe(candidate.subjectKey);
  });

  it("nothing written means an empty, valid result", async () => {
    const result = await retrieveMemoryContext(buildRetrievalQuery(), {
      repository,
      now: FIXED_TIMESTAMP,
    });
    expect(result.records).toEqual([]);
  });

  it("a different user's scope never sees what was written for another user", async () => {
    const candidate = buildMemoryWriteCandidate({
      scope: buildUserPrivateScope({ userId: "user-1" }),
    });
    await recordMemoryEvents([candidate], {
      repository,
      now: FIXED_TIMESTAMP,
      generateId: createSequentialIdGenerator(),
    });

    const result = await retrieveMemoryContext(
      buildRetrievalQuery({ scope: buildUserPrivateScope({ userId: "user-2" }), maxResults: 10 }),
      { repository, now: FIXED_TIMESTAMP },
    );
    expect(result.records).toEqual([]);
  });
});

describe("orchestrator — repository failure degrades safely", () => {
  function brokenRepository(): MemoryRepository {
    return {
      findBySubjectKey() {
        throw new Error("boom");
      },
      findByScope() {
        throw new Error("boom");
      },
      findConflictsByScope() {
        throw new Error("boom");
      },
      insert() {
        throw new Error("boom");
      },
      updateStatus() {
        throw new Error("boom");
      },
      reinforce() {
        throw new Error("boom");
      },
      insertConflict() {
        throw new Error("boom");
      },
      async getById() {
        return null;
      },
      logAccess() {
        throw new Error("boom");
      },
      async clear() {},
    };
  }

  it("recordMemoryEvents never throws, reports applied:false with an error instead", async () => {
    const candidate = buildMemoryWriteCandidate();
    const outcomes = await recordMemoryEvents([candidate], {
      repository: brokenRepository(),
      now: FIXED_TIMESTAMP,
      generateId: createSequentialIdGenerator(),
    });
    expect(outcomes).toHaveLength(1);
    expect(outcomes[0].applied).toBe(false);
    expect(outcomes[0].error).toBeTruthy();
  });

  it("retrieveMemoryContext never throws, degrades to an empty result instead", async () => {
    const result = await retrieveMemoryContext(buildRetrievalQuery(), {
      repository: brokenRepository(),
      now: FIXED_TIMESTAMP,
    });
    expect(result.records).toEqual([]);
    expect(result.truncated).toBe(false);
    expect(result.conflicts).toEqual([]);
  });

  it("one candidate's repository failure does not affect another candidate's outcome", async () => {
    let calls = 0;
    const partiallyBrokenRepo: MemoryRepository = {
      ...createInMemoryMemoryRepository(),
      async findBySubjectKey() {
        calls += 1;
        if (calls === 1) throw new Error("boom");
        return [];
      },
    };
    const a = buildMemoryWriteCandidate({ subjectKey: "subject-a" });
    const b = buildMemoryWriteCandidate({ subjectKey: "subject-b" });
    const outcomes = await recordMemoryEvents([a, b], {
      repository: partiallyBrokenRepo,
      now: FIXED_TIMESTAMP,
      generateId: createSequentialIdGenerator(),
    });
    expect(outcomes[0].applied).toBe(false);
    expect(outcomes[1].applied).toBe(true);
  });

  it("a logAccess failure never breaks the write it was auditing — the write still reports applied:true", async () => {
    const loggingBrokenRepo: MemoryRepository = {
      ...createInMemoryMemoryRepository(),
      async logAccess() {
        throw new Error("audit log unavailable");
      },
    };
    const candidate = buildMemoryWriteCandidate();
    const outcomes = await recordMemoryEvents([candidate], {
      repository: loggingBrokenRepo,
      now: FIXED_TIMESTAMP,
      generateId: createSequentialIdGenerator(),
    });
    expect(outcomes[0].decision.action).toBe("CREATE");
    expect(outcomes[0].applied).toBe(true);
    expect(outcomes[0].error).toBeNull();
    expect(await loggingBrokenRepo.findByScope(candidate.scope)).toHaveLength(1);
  });

  it("a logAccess failure never breaks a read — the result is still returned normally", async () => {
    const loggingBrokenRepo: MemoryRepository = {
      ...createInMemoryMemoryRepository(),
      async logAccess() {
        throw new Error("audit log unavailable");
      },
    };
    const candidate = buildMemoryWriteCandidate();
    await recordMemoryEvents([candidate], {
      repository: loggingBrokenRepo,
      now: FIXED_TIMESTAMP,
      generateId: createSequentialIdGenerator(),
    });

    const result = await retrieveMemoryContext(
      buildRetrievalQuery({ scope: candidate.scope, maxResults: 10 }),
      {
        repository: loggingBrokenRepo,
        now: FIXED_TIMESTAMP,
      },
    );
    expect(result.records).toHaveLength(1);
  });
});

describe("orchestrator — boundary guarantees", () => {
  it("never imports AI, network, or Supabase modules (structural guarantee, not just convention)", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/features/memory-engine/orchestrator.ts"),
      "utf-8",
    );
    // Inspect only actual import statements — prose in doc comments is
    // free to mention "Supabase"/"AI" when explaining the boundary itself.
    const importLines = source
      .split("\n")
      .filter((line) => line.trim().startsWith("import"))
      .join("\n");
    expect(importLines).not.toMatch(/openai|supabase|node-fetch|axios/i);
  });

  it("the repository interface is the only thing orchestrator.ts depends on for storage (backward-compatible swap point)", () => {
    const source = readFileSync(
      path.join(process.cwd(), "src/features/memory-engine/orchestrator.ts"),
      "utf-8",
    );
    expect(source).toContain("MemoryRepository");
    expect(source).toContain("createInMemoryMemoryRepository");
  });
});
