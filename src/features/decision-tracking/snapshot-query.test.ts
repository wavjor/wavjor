import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/decision-tracking/persistence", () => ({ getDecisionTrackingRepository: vi.fn() }));

import { getDecisionTrackingRepository } from "@/features/decision-tracking/persistence";
import { getLatestDecisionSnapshotsForUser } from "@/features/decision-tracking/snapshot-query";
import { buildDecisionSnapshotFixture } from "@/features/decision-tracking/test-fixtures";

const mockedGetRepository = vi.mocked(getDecisionTrackingRepository);

describe("getLatestDecisionSnapshotsForUser — Production Decision Consistency Fix Phase 25", () => {
  it("returns one batched map keyed by symbol, not a per-symbol query", async () => {
    const snapshots = [
      buildDecisionSnapshotFixture({ symbol: "AAPL", action: "CONSIDER_SELLING" }),
      buildDecisionSnapshotFixture({ symbol: "TSLA", action: "HOLD" }),
    ];
    const listSnapshotsForUser = vi.fn().mockResolvedValue(snapshots);
    mockedGetRepository.mockResolvedValue({ listSnapshotsForUser } as never);

    const result = await getLatestDecisionSnapshotsForUser("user-1");

    expect(listSnapshotsForUser).toHaveBeenCalledTimes(1);
    expect(listSnapshotsForUser).toHaveBeenCalledWith("user-1");
    expect(result.get("AAPL")?.action).toBe("CONSIDER_SELLING");
    expect(result.get("TSLA")?.action).toBe("HOLD");
    expect(result.size).toBe(2);
  });

  it("a repository failure degrades to an empty map, never throws", async () => {
    mockedGetRepository.mockRejectedValue(new Error("connection reset"));
    const result = await getLatestDecisionSnapshotsForUser("user-1");
    expect(result.size).toBe(0);
  });

  it("no snapshots for the user returns an empty map, not an error", async () => {
    const listSnapshotsForUser = vi.fn().mockResolvedValue([]);
    mockedGetRepository.mockResolvedValue({ listSnapshotsForUser } as never);
    const result = await getLatestDecisionSnapshotsForUser("user-1");
    expect(result.size).toBe(0);
  });
});
