import "server-only";
import type { DecisionTrackingRepository } from "@/features/decision-tracking/in-memory-repository";
import type { RadarRepository } from "@/features/radar-engine/in-memory-repository";
import { mapDecisionTransitionToActivity, mapRadarHistoryEventToActivity } from "@/features/activity/mappers";
import type { ActivityEvent, ActivityPage, ActivityQueryFilter } from "@/features/activity/types";

/**
 * Activity + Decision History V1 — query services over the two canonical,
 * already-persisted, already-immutable sources (see `types.ts`'s own doc
 * comment). No N+1: `getRecentActivityForUser` reads ONLY `decision_events`
 * (one bulk, already-bounded query — `listRecentEvents`), never fanning out
 * per symbol. `getSymbolActivityDetail` additionally reads `radar_history`,
 * but ONLY for the one symbol/situation asked for — a bounded single-item
 * read, never a portfolio-wide fan-out.
 */

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

function boundLimit(limit: number | undefined): number {
  return Math.min(MAX_LIMIT, Math.max(1, limit ?? DEFAULT_LIMIT));
}

/** Opaque cursor — the last returned item's `eventId`, same discipline as `discovery-feed/query.ts`'s `encodeCursor`. */
function paginate(sortedDesc: ActivityEvent[], cursor: string | null | undefined, limit: number): ActivityPage {
  let startIndex = 0;
  if (cursor) {
    const idx = sortedDesc.findIndex((item) => item.eventId === cursor);
    startIndex = idx === -1 ? 0 : idx + 1;
  }
  const page = sortedDesc.slice(startIndex, startIndex + limit);
  const hasMore = startIndex + limit < sortedDesc.length;
  return {
    items: page,
    nextCursor: hasMore && page.length > 0 ? page[page.length - 1].eventId : null,
  };
}

/**
 * Recent activity across a user's whole portfolio — `decision_events` only
 * (ACTION_CHANGED). For the richer per-symbol taxonomy (thesis/evidence
 * changes with no action change), see `getSymbolActivityDetail`; folding
 * that in here would require an N+1 fan-out across every symbol's Radar
 * history, which this function deliberately never does.
 */
export async function getRecentActivityForUser(
  userId: string,
  filter: ActivityQueryFilter,
  repository: DecisionTrackingRepository,
): Promise<ActivityPage> {
  const events = await repository.listRecentEvents(userId, {
    symbol: filter.symbol,
    sinceIso: filter.sinceIso,
  });
  const activity = events
    .map(mapDecisionTransitionToActivity)
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.eventId.localeCompare(a.eventId));
  return paginate(activity, filter.cursor, boundLimit(filter.limit));
}

/**
 * Full activity for ONE symbol — merges `decision_events` (this symbol
 * only) with `radar_history` for this symbol's current `radarSituationId`
 * (a single bounded per-situation read, resolved once via `listSituations`
 * — this function is meant for a symbol/asset detail view, never a bulk
 * list, so the extra lookup is proportional). Deduplicated by source
 * lineage (`sourceType:sourceEventId`), never naive same-minute collapsing
 * — two genuinely distinct events in the same minute both survive.
 */
export async function getSymbolActivityDetail(
  userId: string,
  symbol: string,
  filter: Omit<ActivityQueryFilter, "symbol">,
  repositories: { decisionTracking: DecisionTrackingRepository; radar: RadarRepository },
): Promise<ActivityPage> {
  const [transitions, situations] = await Promise.all([
    repositories.decisionTracking.listRecentEvents(userId, {
      symbol,
      sinceIso: filter.sinceIso,
    }),
    repositories.radar.listSituations(userId),
  ]);

  const situation = situations.find(
    (record) => record.primarySymbol?.toUpperCase() === symbol.toUpperCase(),
  );

  const radarEvents = situation
    ? await repositories.radar.listHistoryEvents(userId, situation.radarSituationId)
    : [];

  const seen = new Set<string>();
  const activity: ActivityEvent[] = [];
  for (const event of transitions.map(mapDecisionTransitionToActivity)) {
    const lineage = `${event.sourceType}:${event.sourceEventId}`;
    if (seen.has(lineage)) continue;
    seen.add(lineage);
    activity.push(event);
  }
  for (const event of radarEvents.map((raw) =>
    mapRadarHistoryEventToActivity({ event: raw, userId, symbol }),
  )) {
    const lineage = `${event.sourceType}:${event.sourceEventId}`;
    if (seen.has(lineage)) continue;
    seen.add(lineage);
    activity.push(event);
  }

  const sinceIso = filter.sinceIso;
  const filtered = sinceIso ? activity.filter((event) => event.occurredAt >= sinceIso) : activity;
  const sorted = filtered.sort(
    (a, b) => b.occurredAt.localeCompare(a.occurredAt) || b.eventId.localeCompare(a.eventId),
  );
  return paginate(sorted, filter.cursor, boundLimit(filter.limit));
}

/**
 * Threads the canonical DecisionSnapshot's action onto every item in a
 * page — "current vs. historical" (Phase 6.4): history never defines
 * current truth, so this is always a separate read from the same canonical
 * resolver every other surface (Dashboard/Radar/Drawer/Opportunities)
 * already uses, never re-derived from the activity events themselves.
 */
export async function withCurrentActionNow(
  page: ActivityPage,
  userId: string,
  repository: DecisionTrackingRepository,
): Promise<ActivityPage> {
  const symbols = Array.from(new Set(page.items.map((item) => item.symbol)));
  const snapshots = await repository.listLatestSnapshots(userId, symbols);
  return {
    ...page,
    items: page.items.map((item) => ({
      ...item,
      currentActionNow: snapshots.get(item.symbol)?.action ?? item.currentActionNow,
    })),
  };
}
