import { beforeEach, describe, expect, it } from "vitest";
import {
  createInMemoryMemoryRepository,
  type MemoryRepository,
} from "@/features/memory-engine/in-memory-repository";
import {
  buildMemoryRecord,
  buildUserPrivateScope,
  FIXED_TIMESTAMP,
} from "@/features/memory-engine/test-fixtures";
import type { MemoryConflict } from "@/features/memory-engine/types";

describe("createInMemoryMemoryRepository", () => {
  let repo: MemoryRepository;

  beforeEach(() => {
    repo = createInMemoryMemoryRepository();
  });

  it("insert + getById round-trips a record", async () => {
    const record = buildMemoryRecord({ id: "r1" });
    await repo.insert(record);
    expect(await repo.getById("r1")).toEqual(record);
  });

  it("findBySubjectKey only returns records in the same scope", async () => {
    await repo.insert(
      buildMemoryRecord({ id: "r1", scope: buildUserPrivateScope({ userId: "user-1" }) }),
    );
    await repo.insert(
      buildMemoryRecord({ id: "r2", scope: buildUserPrivateScope({ userId: "user-2" }) }),
    );
    const results = await repo.findBySubjectKey(
      buildUserPrivateScope({ userId: "user-1" }),
      "crypto-alert-sensitivity",
    );
    expect(results.map((r) => r.id)).toEqual(["r1"]);
  });

  it("findByScope returns every record in that scope", async () => {
    await repo.insert(
      buildMemoryRecord({ id: "r1", scope: buildUserPrivateScope({ userId: "user-1" }) }),
    );
    await repo.insert(
      buildMemoryRecord({ id: "r2", scope: buildUserPrivateScope({ userId: "user-1" }) }),
    );
    await repo.insert(
      buildMemoryRecord({ id: "r3", scope: buildUserPrivateScope({ userId: "user-2" }) }),
    );
    const results = await repo.findByScope(buildUserPrivateScope({ userId: "user-1" }));
    expect(results.map((r) => r.id).sort()).toEqual(["r1", "r2"]);
  });

  it("updateStatus mutates only the targeted record", async () => {
    await repo.insert(buildMemoryRecord({ id: "r1", status: "ACTIVE" }));
    await repo.updateStatus("r1", "SUPERSEDED");
    expect((await repo.getById("r1"))?.status).toBe("SUPERSEDED");
  });

  it("reinforce updates confidence/lastObservedAt and optionally payload", async () => {
    await repo.insert(
      buildMemoryRecord({
        id: "r1",
        confidence: { score: 50, basis: "single-observation", observationCount: 1 },
      }),
    );
    await repo.reinforce(
      "r1",
      { score: 70, basis: "repeated-observation", observationCount: 2 },
      "2026-02-01T00:00:00.000Z",
    );
    const updated = await repo.getById("r1");
    expect(updated?.confidence.score).toBe(70);
    expect(updated?.lastObservedAt).toBe("2026-02-01T00:00:00.000Z");
  });

  it("insertConflict + findConflictsByScope joins through the linked records' scope", async () => {
    await repo.insert(
      buildMemoryRecord({ id: "r1", scope: buildUserPrivateScope({ userId: "user-1" }) }),
    );
    const conflict: MemoryConflict = {
      id: "c1",
      subjectKey: "crypto-alert-sensitivity",
      recordIds: ["r1", "r2"],
      kind: "inferred-vs-inferred",
      description: "test",
      resolutionRule: "most-recent-wins",
      resolvedAt: null,
    };
    await repo.insertConflict(conflict);
    expect(await repo.findConflictsByScope(buildUserPrivateScope({ userId: "user-1" }))).toEqual([
      conflict,
    ]);
    expect(await repo.findConflictsByScope(buildUserPrivateScope({ userId: "user-2" }))).toEqual(
      [],
    );
  });

  it("clear resets both records and conflicts", async () => {
    await repo.insert(buildMemoryRecord({ id: "r1" }));
    await repo.insertConflict({
      id: "c1",
      subjectKey: "s",
      recordIds: ["r1", "r2"],
      kind: "inferred-vs-inferred",
      description: "test",
      resolutionRule: "most-recent-wins",
      resolvedAt: null,
    });
    await repo.clear();
    expect(await repo.getById("r1")).toBeNull();
    expect(await repo.findConflictsByScope(buildUserPrivateScope())).toEqual([]);
  });

  it("getById returns null for an unknown id", async () => {
    expect(await repo.getById("missing")).toBeNull();
  });

  it("logAccess never throws (test-only repo has nothing to audit)", async () => {
    await expect(
      repo.logAccess({
        action: "READ",
        scope: buildUserPrivateScope(),
        subjectKey: null,
        recordId: null,
        occurredAt: FIXED_TIMESTAMP,
      }),
    ).resolves.toBeUndefined();
  });

  it("uses FIXED_TIMESTAMP-based fixtures consistently (sanity check on the fixture, not the repo)", () => {
    const record = buildMemoryRecord({ id: "r1" });
    expect(record.createdAt).toBe(FIXED_TIMESTAMP);
  });
});
