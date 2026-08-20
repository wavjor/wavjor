import { describe, expect, it } from "vitest";
import {
  findActiveRecommendationAction,
  isActionCompatibleWithTransactionKind,
  resolveExecutionAttribution,
} from "@/features/decision-tracking/execution-attribution";
import type { DecisionTransition } from "@/features/decision-tracking/types";

function buildTransition(overrides: Partial<DecisionTransition> = {}): DecisionTransition {
  return {
    userId: "user-1",
    symbol: "ETH",
    eventId: "user-1:ETH:t:1",
    from: "HOLD",
    to: "CONSIDER_SELLING",
    changed: true,
    material: true,
    severity: "MEDIUM",
    reasonCodes: ["THESIS_HEALTH_DETERIORATED"],
    explanation: "Thesis deteriorated.",
    occurredAt: "2026-08-19T10:00:00.000Z",
    previousObservedAt: null,
    thesisHealthDelta: null,
    pnlContext: null,
    criticalOverride: false,
    recovery: false,
    ownershipChanged: false,
    positionContextChanged: false,
    profilePolicyChanged: false,
    ...overrides,
  };
}

describe("isActionCompatibleWithTransactionKind", () => {
  it.each([
    ["CONSIDER_SELLING", "REDUCE", true],
    ["CONSIDER_SELLING", "CLOSE", true],
    ["CONSIDER_SELLING", "BUY", false],
    ["CONSIDER_REDUCING", "REDUCE", true],
    ["CONSIDER_REDUCING", "CLOSE", false],
    ["CONSIDER_BUYING", "BUY", true],
    ["CONSIDER_ADDING", "ADD", true],
    ["WAIT", "BUY", false],
    ["HOLD", "REDUCE", false],
  ] as const)("%s + %s -> %s", (action, kind, expected) => {
    expect(isActionCompatibleWithTransactionKind(action, kind)).toBe(expected);
  });
});

describe("findActiveRecommendationAction", () => {
  it("finds the recommendation active on the transaction's calendar day (same-day, earlier time)", () => {
    const transition = buildTransition({ occurredAt: "2026-08-19T10:00:00.000Z" });
    const result = findActiveRecommendationAction({
      transactionAt: "2026-08-19",
      transitionsAscending: [transition],
    });
    expect(result).toEqual({ action: "CONSIDER_SELLING", occurredAt: transition.occurredAt });
  });

  it("picks the most recent transition on-or-before the transaction date", () => {
    const older = buildTransition({
      occurredAt: "2026-08-01T00:00:00.000Z",
      to: "CONSIDER_REDUCING",
    });
    const newer = buildTransition({
      occurredAt: "2026-08-15T00:00:00.000Z",
      to: "CONSIDER_SELLING",
    });
    const result = findActiveRecommendationAction({
      transactionAt: "2026-08-19",
      transitionsAscending: [older, newer],
    });
    expect(result?.action).toBe("CONSIDER_SELLING");
  });

  it("ignores a transition that occurred AFTER the transaction date", () => {
    const future = buildTransition({ occurredAt: "2026-08-25T00:00:00.000Z" });
    const result = findActiveRecommendationAction({
      transactionAt: "2026-08-19",
      transitionsAscending: [future],
    });
    expect(result).toBeNull();
  });

  it("returns null for a stale recommendation beyond the staleness window", () => {
    const veryOld = buildTransition({ occurredAt: "2026-01-01T00:00:00.000Z" });
    const result = findActiveRecommendationAction({
      transactionAt: "2026-08-19",
      transitionsAscending: [veryOld],
    });
    expect(result).toBeNull();
  });

  it("returns null with no transition history", () => {
    const result = findActiveRecommendationAction({
      transactionAt: "2026-08-19",
      transitionsAscending: [],
    });
    expect(result).toBeNull();
  });
});

describe("resolveExecutionAttribution", () => {
  it("links CONSIDER_SELLING -> REDUCE", () => {
    const transition = buildTransition({
      to: "CONSIDER_SELLING",
      occurredAt: "2026-08-19T10:00:00.000Z",
    });
    expect(
      resolveExecutionAttribution({
        transactionKind: "REDUCE",
        transactionAt: "2026-08-19",
        transitionsAscending: [transition],
      }),
    ).toBe("CONSIDER_SELLING");
  });

  it("links CONSIDER_SELLING -> CLOSE", () => {
    const transition = buildTransition({
      to: "CONSIDER_SELLING",
      occurredAt: "2026-08-19T10:00:00.000Z",
    });
    expect(
      resolveExecutionAttribution({
        transactionKind: "CLOSE",
        transactionAt: "2026-08-19",
        transitionsAscending: [transition],
      }),
    ).toBe("CONSIDER_SELLING");
  });

  it("links CONSIDER_REDUCING -> REDUCE", () => {
    const transition = buildTransition({
      to: "CONSIDER_REDUCING",
      occurredAt: "2026-08-19T10:00:00.000Z",
    });
    expect(
      resolveExecutionAttribution({
        transactionKind: "REDUCE",
        transactionAt: "2026-08-19",
        transitionsAscending: [transition],
      }),
    ).toBe("CONSIDER_REDUCING");
  });

  it("links CONSIDER_BUYING -> BUY", () => {
    const transition = buildTransition({
      symbol: "NVDA",
      to: "CONSIDER_BUYING",
      occurredAt: "2026-08-19T10:00:00.000Z",
    });
    expect(
      resolveExecutionAttribution({
        transactionKind: "BUY",
        transactionAt: "2026-08-19",
        transitionsAscending: [transition],
      }),
    ).toBe("CONSIDER_BUYING");
  });

  it("links CONSIDER_ADDING -> ADD", () => {
    const transition = buildTransition({
      to: "CONSIDER_ADDING",
      occurredAt: "2026-08-19T10:00:00.000Z",
    });
    expect(
      resolveExecutionAttribution({
        transactionKind: "ADD",
        transactionAt: "2026-08-19",
        transitionsAscending: [transition],
      }),
    ).toBe("CONSIDER_ADDING");
  });

  it("does NOT link an incompatible action (WAIT -> BUY)", () => {
    const transition = buildTransition({ to: "WAIT", occurredAt: "2026-08-19T10:00:00.000Z" });
    expect(
      resolveExecutionAttribution({
        transactionKind: "BUY",
        transactionAt: "2026-08-19",
        transitionsAscending: [transition],
      }),
    ).toBeNull();
  });

  it("does NOT link an incompatible action (HOLD -> CLOSE)", () => {
    const transition = buildTransition({ to: "HOLD", occurredAt: "2026-08-19T10:00:00.000Z" });
    expect(
      resolveExecutionAttribution({
        transactionKind: "CLOSE",
        transactionAt: "2026-08-19",
        transitionsAscending: [transition],
      }),
    ).toBeNull();
  });

  it("does NOT link a stale, long-superseded recommendation", () => {
    const stale = buildTransition({
      to: "CONSIDER_SELLING",
      occurredAt: "2026-01-01T00:00:00.000Z",
    });
    expect(
      resolveExecutionAttribution({
        transactionKind: "REDUCE",
        transactionAt: "2026-08-19",
        transitionsAscending: [stale],
      }),
    ).toBeNull();
  });

  it("uses the most recent recommendation, not an older superseded one, when both exist", () => {
    // Symbol went CONSIDER_REDUCING -> HOLD -> CONSIDER_SELLING before the trade.
    const reducing = buildTransition({
      to: "CONSIDER_REDUCING",
      occurredAt: "2026-08-01T00:00:00.000Z",
    });
    const holding = buildTransition({ to: "HOLD", occurredAt: "2026-08-10T00:00:00.000Z" });
    const selling = buildTransition({
      to: "CONSIDER_SELLING",
      occurredAt: "2026-08-18T00:00:00.000Z",
    });

    expect(
      resolveExecutionAttribution({
        transactionKind: "REDUCE",
        transactionAt: "2026-08-19",
        transitionsAscending: [reducing, holding, selling],
      }),
    ).toBe("CONSIDER_SELLING");
  });
});
