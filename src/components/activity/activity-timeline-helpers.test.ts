import { describe, expect, it } from "vitest";
import {
  dayKeyFor,
  filterActivityEvents,
  formatDayLabel,
  groupActivityByDay,
} from "@/components/activity/activity-timeline-helpers";
import type { ActivityEvent } from "@/features/activity/types";
import type { DecisionEventSeverity } from "@/features/decision-tracking/types";

function event(overrides: { occurredAt: string; symbol?: string; severity?: DecisionEventSeverity }): ActivityEvent {
  return {
    eventId: `evt-${overrides.occurredAt}-${overrides.symbol ?? "AAPL"}`,
    userId: "user-1",
    symbol: overrides.symbol ?? "AAPL",
    occurredAt: overrides.occurredAt,
    category: "ACTION_CHANGED",
    severity: overrides.severity ?? "LOW",
    title: "Wait → Consider buying",
    summary: "Something changed.",
    previousAction: "WAIT",
    actionAtEvent: "CONSIDER_BUYING",
    currentActionNow: null,
    decisionBasis: null,
    reasonCodes: [],
    sourceType: "DECISION_EVENT",
    sourceEventId: "src-1",
    isMaterial: true,
    groupKey: "DECISION_EVENT:AAPL",
  };
}

describe("formatDayLabel", () => {
  it("labels the current day as Today", () => {
    expect(formatDayLabel(dayKeyFor("2026-08-16T09:00:00.000Z"), "2026-08-16T12:00:00.000Z")).toBe("Today");
  });

  it("labels the day before as Yesterday", () => {
    expect(formatDayLabel(dayKeyFor("2026-08-15T09:00:00.000Z"), "2026-08-16T12:00:00.000Z")).toBe("Yesterday");
  });

  it("falls back to a plain date for anything older", () => {
    expect(formatDayLabel(dayKeyFor("2026-08-01T09:00:00.000Z"), "2026-08-16T12:00:00.000Z")).toBe(
      "Aug 1, 2026",
    );
  });
});

describe("groupActivityByDay", () => {
  it("groups same-day events together and preserves the server's newest-first order across groups", () => {
    const items = [
      event({ occurredAt: "2026-08-16T09:00:00.000Z", symbol: "AAPL" }),
      event({ occurredAt: "2026-08-16T08:00:00.000Z", symbol: "MSFT" }),
      event({ occurredAt: "2026-08-15T09:00:00.000Z", symbol: "TSLA" }),
    ];
    const groups = groupActivityByDay(items, "2026-08-16T12:00:00.000Z");
    expect(groups).toHaveLength(2);
    expect(groups[0].dayLabel).toBe("Today");
    expect(groups[0].items.map((i) => i.symbol)).toEqual(["AAPL", "MSFT"]);
    expect(groups[1].dayLabel).toBe("Yesterday");
    expect(groups[1].items.map((i) => i.symbol)).toEqual(["TSLA"]);
  });
});

describe("filterActivityEvents", () => {
  const items = [
    event({ occurredAt: "2026-08-16T09:00:00.000Z", symbol: "AAPL", severity: "LOW" }),
    event({ occurredAt: "2026-08-16T08:00:00.000Z", symbol: "MSFT", severity: "HIGH" }),
    event({ occurredAt: "2026-08-16T07:00:00.000Z", symbol: "TSLA", severity: "MEDIUM" }),
  ];

  it("filters by symbol search, case-insensitively", () => {
    expect(filterActivityEvents(items, { search: "msft", severity: "ANY" }).map((i) => i.symbol)).toEqual([
      "MSFT",
    ]);
  });

  it("filters by minimum severity", () => {
    expect(filterActivityEvents(items, { search: "", severity: "MEDIUM_PLUS" }).map((i) => i.symbol)).toEqual([
      "MSFT",
      "TSLA",
    ]);
    expect(filterActivityEvents(items, { search: "", severity: "HIGH_PLUS" }).map((i) => i.symbol)).toEqual([
      "MSFT",
    ]);
  });

  it("combines both filters", () => {
    expect(
      filterActivityEvents(items, { search: "TSLA", severity: "HIGH_PLUS" }),
    ).toHaveLength(0);
  });
});
