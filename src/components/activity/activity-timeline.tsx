"use client";

import { useMemo, useState, useTransition } from "react";
import { Search } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ActivityRow } from "@/components/activity/activity-row";
import {
  filterActivityEvents,
  groupActivityByDay,
  type ActivitySeverityFilter,
} from "@/components/activity/activity-timeline-helpers";
import { getRecentActivityAction } from "@/features/activity/actions";
import type { ActivityEvent } from "@/features/activity/types";

const SEVERITY_FILTER_LABEL: Record<ActivitySeverityFilter, string> = {
  ANY: "Any severity",
  MEDIUM_PLUS: "Medium & above",
  HIGH_PLUS: "High & above",
};

/**
 * Final Design Implementation Pass — the `/activity` chronological timeline.
 * Absorbs what used to be Dashboard's "While You Were Away" module (removed
 * from Dashboard per the design spec) — history now lives here, in one
 * place, instead of two overlapping surfaces. Search/severity are simple
 * client-side filters over the loaded page (same pattern as Opportunities'
 * quick filters); "Load more" is a real server round-trip through the same
 * `getRecentActivityAction` the initial page load used, threading its
 * cursor — never a second, parallel history source.
 */
export function ActivityTimeline({
  initialItems,
  initialNextCursor,
  nowIso,
}: {
  initialItems: ActivityEvent[];
  initialNextCursor: string | null;
  nowIso: string;
}) {
  const [items, setItems] = useState(initialItems);
  const [nextCursor, setNextCursor] = useState(initialNextCursor);
  const [search, setSearch] = useState("");
  const [severity, setSeverity] = useState<ActivitySeverityFilter>("ANY");
  const [isPending, startTransition] = useTransition();
  const [loadError, setLoadError] = useState(false);

  const filtered = useMemo(
    () => filterActivityEvents(items, { search, severity }),
    [items, search, severity],
  );
  const groups = useMemo(() => groupActivityByDay(filtered, nowIso), [filtered, nowIso]);

  function handleLoadMore() {
    if (!nextCursor) return;
    setLoadError(false);
    startTransition(async () => {
      const page = await getRecentActivityAction({ cursor: nextCursor });
      if ("error" in page) {
        setLoadError(true);
        return;
      }
      setItems((prev) => [...prev, ...page.items]);
      setNextCursor(page.nextCursor);
    });
  }

  if (items.length === 0) {
    return (
      <div className="border-border/40 flex flex-col items-center gap-2 rounded-2xl border border-dashed py-16 text-center">
        <p className="text-foreground/80 text-sm">No activity yet.</p>
        <p className="text-muted-foreground max-w-md text-sm leading-relaxed">
          Once Wavjor changes a decision, or a setup you&apos;re tracking meaningfully shifts, it
          will show up here.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[160px] flex-1 sm:max-w-[220px]">
          <Search
            className="text-muted-foreground/60 pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search symbol"
            aria-label="Search activity by symbol"
            className="border-border/60 bg-card placeholder:text-muted-foreground/50 focus-visible:ring-primary/40 h-8 w-full rounded-lg border pr-2 pl-8 text-sm outline-none focus-visible:ring-2"
          />
        </div>

        <Select
          value={severity}
          onValueChange={(value) => setSeverity(value as ActivitySeverityFilter)}
        >
          <SelectTrigger
            aria-label="Filter by severity"
            className="h-8 w-auto min-w-[144px] text-xs"
          >
            <SelectValue>
              {(value: ActivitySeverityFilter) => SEVERITY_FILTER_LABEL[value]}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(SEVERITY_FILTER_LABEL) as ActivitySeverityFilter[]).map((value) => (
              <SelectItem key={value} value={value}>
                {SEVERITY_FILTER_LABEL[value]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <p className="text-muted-foreground py-8 text-center text-sm">
          No activity matches these filters.
        </p>
      ) : (
        <div className="flex flex-col gap-6">
          {groups.map((group) => (
            <div key={group.dayKey} className="flex flex-col gap-2">
              <h2 className="text-muted-foreground/80 text-[13px] font-bold tracking-[0.1em] uppercase">
                {group.dayLabel}
              </h2>
              <div className="flex flex-col">
                {group.items.map((event) => (
                  <ActivityRow key={event.eventId} event={event} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {nextCursor && (
        <button
          type="button"
          onClick={handleLoadMore}
          disabled={isPending}
          className="border-border/50 hover:border-primary/30 hover:text-foreground text-muted-foreground self-center rounded-full border px-5 py-2 text-sm font-semibold transition-colors disabled:opacity-60"
        >
          {isPending ? "Loading…" : "Load more"}
        </button>
      )}
      {loadError && (
        <p className="text-loss self-center text-xs">
          Couldn&apos;t load more activity — try again.
        </p>
      )}
    </div>
  );
}
