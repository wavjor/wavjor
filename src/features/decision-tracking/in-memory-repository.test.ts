import { describe, expect, it } from "vitest";
import { createInMemoryDecisionTrackingRepository } from "@/features/decision-tracking/in-memory-repository";
import { compareDecisionSnapshots } from "@/features/decision-tracking/transition";
import { buildDecision, buildDecisionSnapshotFixture, FIXTURE_USER_ID, OTHER_USER_ID } from "@/features/decision-tracking/test-fixtures";

describe("createInMemoryDecisionTrackingRepository — out-of-order safety (Phase 38)", () => {
  it("saveSnapshot ignores an incoming version that is not strictly newer than the stored one", async () => {
    const repo = createInMemoryDecisionTrackingRepository();
    const v2 = buildDecisionSnapshotFixture({ action: "CONSIDER_REDUCING", version: 2 });
    const v1Stale = buildDecisionSnapshotFixture({ action: "HOLD", version: 1 });

    await repo.saveSnapshot(FIXTURE_USER_ID, v2);
    await repo.saveSnapshot(FIXTURE_USER_ID, v1Stale); // arrives late, out of order

    const latest = await repo.getLatestSnapshot(FIXTURE_USER_ID, v2.symbol);
    expect(latest?.version).toBe(2);
    expect(latest?.action).toBe("CONSIDER_REDUCING");
  });

  it("saveSnapshot accepts a strictly newer version", async () => {
    const repo = createInMemoryDecisionTrackingRepository();
    const v1 = buildDecisionSnapshotFixture({ action: "HOLD", version: 1 });
    const v2 = buildDecisionSnapshotFixture({ action: "CONSIDER_REDUCING", version: 2 });

    await repo.saveSnapshot(FIXTURE_USER_ID, v1);
    await repo.saveSnapshot(FIXTURE_USER_ID, v2);

    const latest = await repo.getLatestSnapshot(FIXTURE_USER_ID, v1.symbol);
    expect(latest?.version).toBe(2);
  });
});

describe("createInMemoryDecisionTrackingRepository — idempotency (Phase 39)", () => {
  it("appendEvent is a silent no-op on a retried identical eventId", async () => {
    const repo = createInMemoryDecisionTrackingRepository();
    const previous = buildDecisionSnapshotFixture({ action: "HOLD", version: 1 });
    const current = buildDecisionSnapshotFixture({ action: "CONSIDER_REDUCING", version: 2 });
    const transition = compareDecisionSnapshots({ previous, current, decision: buildDecision({}) });

    await repo.appendEvent(FIXTURE_USER_ID, transition);
    await repo.appendEvent(FIXTURE_USER_ID, transition); // retried evaluation
    await repo.appendEvent(FIXTURE_USER_ID, transition); // retried again

    const events = await repo.listRecentEvents(FIXTURE_USER_ID, {});
    expect(events).toHaveLength(1);
  });
});

describe("createInMemoryDecisionTrackingRepository — cross-user isolation (Phase 31)", () => {
  it("keeps the same symbol's snapshot/events fully separate per user", async () => {
    const repo = createInMemoryDecisionTrackingRepository();
    const userASnapshot = buildDecisionSnapshotFixture({ action: "HOLD", version: 1 });
    const userBSnapshot = buildDecisionSnapshotFixture({ action: "CONSIDER_SELLING", version: 1 });

    await repo.saveSnapshot(FIXTURE_USER_ID, userASnapshot);
    await repo.saveSnapshot(OTHER_USER_ID, userBSnapshot);

    const aLatest = await repo.getLatestSnapshot(FIXTURE_USER_ID, userASnapshot.symbol);
    const bLatest = await repo.getLatestSnapshot(OTHER_USER_ID, userBSnapshot.symbol);
    expect(aLatest?.action).toBe("HOLD");
    expect(bLatest?.action).toBe("CONSIDER_SELLING");

    const aEvents = await repo.listRecentEvents(FIXTURE_USER_ID, {});
    const bEvents = await repo.listRecentEvents(OTHER_USER_ID, {});
    expect(aEvents.every((e) => e.userId === FIXTURE_USER_ID)).toBe(true);
    expect(bEvents.every((e) => e.userId === OTHER_USER_ID)).toBe(true);
  });
});

describe("createInMemoryDecisionTrackingRepository — batched reads (Phase 53)", () => {
  it("listLatestSnapshots returns only symbols that actually have a stored snapshot", async () => {
    const repo = createInMemoryDecisionTrackingRepository();
    const aapl = buildDecisionSnapshotFixture({ symbol: "AAPL", version: 1 });
    await repo.saveSnapshot(FIXTURE_USER_ID, aapl);

    const result = await repo.listLatestSnapshots(FIXTURE_USER_ID, ["AAPL", "NVDA"]);
    expect(result.size).toBe(1);
    expect(result.get("AAPL")?.symbol).toBe("AAPL");
    expect(result.has("NVDA")).toBe(false);
  });
});

describe("createInMemoryDecisionTrackingRepository — severity/symbol/since filtering", () => {
  it("listRecentEvents filters by minSeverity", async () => {
    const repo = createInMemoryDecisionTrackingRepository();
    const previous = buildDecisionSnapshotFixture({ action: "STAY_AWAY", version: 1 });
    const mediumCurrent = buildDecisionSnapshotFixture({ action: "WAIT", version: 2 });
    const mediumTransition = compareDecisionSnapshots({ previous, current: mediumCurrent, decision: buildDecision({ isHeld: false }) });
    await repo.appendEvent(FIXTURE_USER_ID, mediumTransition);

    const highResults = await repo.listRecentEvents(FIXTURE_USER_ID, { minSeverity: "HIGH" });
    expect(highResults).toHaveLength(0);

    const mediumResults = await repo.listRecentEvents(FIXTURE_USER_ID, { minSeverity: "MEDIUM" });
    expect(mediumResults).toHaveLength(1);
  });
});
