import type { ActivityEvent } from "@/features/activity/types";
import type { DecisionEventSeverity } from "@/features/decision-tracking/types";

/**
 * Final Design Implementation Pass — pure presentation helpers for the
 * `/activity` chronological timeline: day-grouping and the page's own
 * simple client-side search/severity filters (over an already-fetched page
 * of `ActivityEvent`s — never a new query contract; `features/activity/
 * service.ts`'s `getRecentActivityForUser` remains the only source).
 */

export function dayKeyFor(occurredAtIso: string): string {
  return occurredAtIso.slice(0, 10);
}

export function formatDayLabel(dayKey: string, nowIso: string): string {
  const todayKey = dayKeyFor(nowIso);
  if (dayKey === todayKey) return "Today";

  const yesterday = new Date(`${todayKey}T00:00:00Z`);
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  if (dayKey === yesterday.toISOString().slice(0, 10)) return "Yesterday";

  return new Date(`${dayKey}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export type ActivityDayGroup = { dayKey: string; dayLabel: string; items: ActivityEvent[] };

/** Relies on `items` already being sorted newest-first (the server's own contract) — grouping never re-sorts. */
export function groupActivityByDay(items: ActivityEvent[], nowIso: string): ActivityDayGroup[] {
  const order: string[] = [];
  const byDay = new Map<string, ActivityEvent[]>();
  for (const item of items) {
    const key = dayKeyFor(item.occurredAt);
    const existing = byDay.get(key);
    if (existing) {
      existing.push(item);
    } else {
      byDay.set(key, [item]);
      order.push(key);
    }
  }
  return order.map((dayKey) => ({ dayKey, dayLabel: formatDayLabel(dayKey, nowIso), items: byDay.get(dayKey)! }));
}

export type ActivitySeverityFilter = "ANY" | "MEDIUM_PLUS" | "HIGH_PLUS";

const SEVERITY_RANK: Record<DecisionEventSeverity, number> = { LOW: 0, MEDIUM: 1, HIGH: 2, CRITICAL: 3 };
const SEVERITY_FILTER_MIN_RANK: Record<ActivitySeverityFilter, number> = {
  ANY: 0,
  MEDIUM_PLUS: 1,
  HIGH_PLUS: 2,
};

export function filterActivityEvents(
  items: ActivityEvent[],
  filters: { search: string; severity: ActivitySeverityFilter },
): ActivityEvent[] {
  const search = filters.search.trim().toUpperCase();
  const minRank = SEVERITY_FILTER_MIN_RANK[filters.severity];
  return items.filter((item) => {
    if (search && !item.symbol.toUpperCase().includes(search)) return false;
    if (SEVERITY_RANK[item.severity] < minRank) return false;
    return true;
  });
}
