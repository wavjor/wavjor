import { describe, expect, it } from "vitest";
import {
  decideRefreshAction,
  REFRESH_PRIORITY_REEVALUATION_THRESHOLD_MINUTES,
} from "@/features/refresh-policy/policy";

const NOW = "2026-08-13T12:00:00.000Z";

describe("refresh-policy/policy — decideRefreshAction", () => {
  it("1. fresh persisted state -> READ_PERSISTED", () => {
    const lastEvaluatedAt = "2026-08-13T11:58:00.000Z"; // 2 minutes old
    expect(decideRefreshAction(lastEvaluatedAt, NOW).action).toBe("READ_PERSISTED");
  });

  it("2. persisted state older than the threshold -> PRIORITY_REEVALUATE", () => {
    const lastEvaluatedAt = "2026-08-13T11:40:00.000Z"; // 20 minutes old
    expect(decideRefreshAction(lastEvaluatedAt, NOW).action).toBe("PRIORITY_REEVALUATE");
  });

  it("3. exactly at the threshold -> PRIORITY_REEVALUATE (inclusive boundary)", () => {
    const lastEvaluatedAt = new Date(
      new Date(NOW).getTime() - REFRESH_PRIORITY_REEVALUATION_THRESHOLD_MINUTES * 60_000,
    ).toISOString();
    expect(decideRefreshAction(lastEvaluatedAt, NOW).action).toBe("PRIORITY_REEVALUATE");
  });

  it("4. a future timestamp fails closed to READ_PERSISTED, never treated as reevaluation-worthy", () => {
    const lastEvaluatedAt = "2026-08-13T12:05:00.000Z";
    const result = decideRefreshAction(lastEvaluatedAt, NOW);
    expect(result.action).toBe("READ_PERSISTED");
    expect(result.reasonCode).toBe("refresh:invalid-or-future-timestamp");
  });

  it("5. a malformed timestamp fails closed to READ_PERSISTED", () => {
    const result = decideRefreshAction("not-a-date", NOW);
    expect(result.action).toBe("READ_PERSISTED");
  });

  it("6. a custom threshold is honored", () => {
    const lastEvaluatedAt = "2026-08-13T11:55:00.000Z"; // 5 minutes old
    expect(decideRefreshAction(lastEvaluatedAt, NOW, 3).action).toBe("PRIORITY_REEVALUATE");
    expect(decideRefreshAction(lastEvaluatedAt, NOW, 10).action).toBe("READ_PERSISTED");
  });

  it("7. determinism — identical input produces an identical decision", () => {
    const lastEvaluatedAt = "2026-08-13T11:40:00.000Z";
    expect(decideRefreshAction(lastEvaluatedAt, NOW)).toEqual(
      decideRefreshAction(lastEvaluatedAt, NOW),
    );
  });
});
