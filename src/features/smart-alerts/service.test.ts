import { describe, expect, it } from "vitest";
import { runSmartAlerts } from "@/features/smart-alerts/service";
import { createInMemorySmartAlertRepository } from "@/features/smart-alerts/in-memory-repository";
import { buildSnapshotFixture, buildTransitionFixture, FIXTURE_USER_ID } from "@/features/smart-alerts/test-fixtures";

const NOW = "2026-08-14T12:00:00.000Z";

describe("runSmartAlerts — basic evaluation + persistence", () => {
  it("classifies and persists exactly one alert for one material transition", async () => {
    const repository = createInMemorySmartAlertRepository();
    const transition = buildTransitionFixture();
    const snapshot = buildSnapshotFixture();
    const result = await runSmartAlerts({
      userId: FIXTURE_USER_ID,
      now: NOW,
      transitions: [transition],
      snapshotsBySymbol: new Map([["TSLA", snapshot]]),
      decisionReady: true,
      repository,
    });
    expect(result.persisted).toBe(true);
    expect(result.smartAlertCreated).toBe(1);
    expect(result.bySeverity.HIGH).toBe(1);
  });

  it("empty transitions produce an immediate, zero-cost result", async () => {
    const repository = createInMemorySmartAlertRepository();
    const result = await runSmartAlerts({
      userId: FIXTURE_USER_ID,
      now: NOW,
      transitions: [],
      snapshotsBySymbol: new Map(),
      decisionReady: true,
      repository,
    });
    expect(result.smartAlertEvaluated).toBe(0);
    expect(result.persisted).toBe(true);
  });
});

describe("runSmartAlerts — idempotency (Phase 27/28)", () => {
  it("retrying the exact same evaluation never creates a duplicate alert", async () => {
    const repository = createInMemorySmartAlertRepository();
    const transition = buildTransitionFixture();
    const snapshot = buildSnapshotFixture();
    const params = {
      userId: FIXTURE_USER_ID,
      now: NOW,
      transitions: [transition],
      snapshotsBySymbol: new Map([["TSLA", snapshot]]),
      decisionReady: true,
      repository,
    };
    const first = await runSmartAlerts(params);
    const second = await runSmartAlerts(params);
    expect(first.smartAlertCreated).toBe(1);
    expect(second.smartAlertCreated).toBe(0); // same sourceEventId — upsert-ignore no-op
  });
});

describe("runSmartAlerts — cross-user isolation (Phase 39/40)", () => {
  it("two users' identical-symbol alerts never collide", async () => {
    const repository = createInMemorySmartAlertRepository();
    const transitionA = buildTransitionFixture({ userId: "user-a" });
    const transitionB = buildTransitionFixture({ userId: "user-b" });
    const snapshot = buildSnapshotFixture();

    await runSmartAlerts({
      userId: "user-a",
      now: NOW,
      transitions: [transitionA],
      snapshotsBySymbol: new Map([["TSLA", snapshot]]),
      decisionReady: true,
      repository,
    });
    const resultB = await runSmartAlerts({
      userId: "user-b",
      now: NOW,
      transitions: [transitionB],
      snapshotsBySymbol: new Map([["TSLA", snapshot]]),
      decisionReady: true,
      repository,
    });
    expect(resultB.smartAlertCreated).toBe(1); // user-b's own write is NOT blocked by user-a's identical-shaped alert
  });
});

describe("runSmartAlerts — fail-closed on repository read failure", () => {
  it("reports persisted:false and never writes when the cooldown-state read throws", async () => {
    const repository = createInMemorySmartAlertRepository();
    const brokenRepository = {
      ...repository,
      listRecentAlertTimestampsBySymbol: async () => {
        throw new Error("connection refused");
      },
    };
    const result = await runSmartAlerts({
      userId: FIXTURE_USER_ID,
      now: NOW,
      transitions: [buildTransitionFixture()],
      snapshotsBySymbol: new Map([["TSLA", buildSnapshotFixture()]]),
      decisionReady: true,
      repository: brokenRepository,
    });
    expect(result.persisted).toBe(false);
    expect(result.warnings).toContain("cooldown-state-unavailable");
  });
});

describe("runSmartAlerts — ACTIVITY_ONLY alerts are classified but not persisted (Phase 18/41)", () => {
  it("an unowned, non-strong MEDIUM opportunity is counted but never written to the shared notifications table", async () => {
    const repository = createInMemorySmartAlertRepository();
    const transition = buildTransitionFixture({ symbol: "NVDA", from: "CONSIDER_BUYING", to: "WAIT" }); // OPPORTUNITY_WEAKENED, MEDIUM
    const snapshot = buildSnapshotFixture({ symbol: "NVDA", owned: false, humanActionConfidenceScore: 40 });
    const result = await runSmartAlerts({
      userId: FIXTURE_USER_ID,
      now: NOW,
      transitions: [transition],
      snapshotsBySymbol: new Map([["NVDA", snapshot]]),
      decisionReady: true,
      repository,
    });
    expect(result.bySeverity.MEDIUM).toBe(1);
    expect(result.smartAlertCreated).toBe(0); // classified, never written
    const timestamps = await repository.listRecentAlertTimestampsBySymbol(FIXTURE_USER_ID, "2026-01-01T00:00:00.000Z");
    expect(timestamps.has("NVDA")).toBe(false);
  });
});

describe("runSmartAlerts — no snapshot for a transition's symbol", () => {
  it("skips that transition safely rather than throwing", async () => {
    const repository = createInMemorySmartAlertRepository();
    const result = await runSmartAlerts({
      userId: FIXTURE_USER_ID,
      now: NOW,
      transitions: [buildTransitionFixture({ symbol: "MISSING" })],
      snapshotsBySymbol: new Map([["TSLA", buildSnapshotFixture()]]), // no "MISSING" entry
      decisionReady: true,
      repository,
    });
    expect(result.smartAlertEvaluated).toBe(0);
  });
});
