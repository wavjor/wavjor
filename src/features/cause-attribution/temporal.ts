import type { CauseTemporalFit, CauseTimingRelationship } from "@/features/cause-attribution/types";

/**
 * Phase 3C/3D — the timing model. This app's only historical price series
 * is daily EOD closes (`lib/market-data.ts`'s `getHistoricalPrices()` —
 * confirmed, no intraday bars anywhere), so this module NEVER claims
 * minute-level precedence; the honest ceiling is "this event's real
 * timestamp falls before / within / after the move's own trailing window."
 */

/**
 * Trading days -> calendar days, accounting for weekends (5 trading days
 * per 7 calendar days). An approximation, not a market-holiday-aware
 * calendar — documented here rather than silently baked into a single call
 * site, and only ever used to draw a generous "does this event plausibly
 * predate the window" line, never to claim precise date-of-week accuracy.
 */
export const TRADING_TO_CALENDAR_DAY_RATIO = 7 / 5;

/**
 * An event older than this is stale enough that it can no longer honestly
 * anchor a fresh cause explanation, regardless of direction/scope fit —
 * reuses the Research Engine's own `verification.ts` staleness cutoff
 * (`MAX_EVIDENCE_AGE_DAYS = 30`) rather than inventing a second threshold
 * for the same underlying question ("is this evidence too old to matter").
 */
export const STALE_EVENT_AFTER_DAYS = 30;

function parseTimeMs(iso: string | null): number | null {
  if (!iso) return null;
  const parsed = new Date(iso).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

export type EventTimingResult = {
  timing: CauseTimingRelationship;
  temporalFit: CauseTemporalFit;
  reasonCode: string;
};

/**
 * Compares one event-family driver's real `effectiveAt` against the
 * situation's own observation instant and (when known) the trailing
 * window the move was measured over. Fails closed to `TIMING_UNKNOWN`/
 * `UNKNOWN` whenever a required timestamp is missing — never guesses.
 *
 * `windowTradingDays === null` means the situation carries no window (e.g.
 * a pure `COMPANY_EVENT` situation with no absorbed move) — timing can then
 * only be placed relative to "now," never to a specific move, so the
 * ceiling is `MODERATE` even when the event clearly precedes the
 * observation (Phase 3D: "timing broadly fits but data granularity
 * prevents precise ordering").
 */
export function computeEventTiming(params: {
  eventEffectiveAt: string | null;
  situationObservedAt: string;
  windowTradingDays: number | null;
}): EventTimingResult {
  const eventTimeMs = parseTimeMs(params.eventEffectiveAt);
  const nowMs = parseTimeMs(params.situationObservedAt);
  if (eventTimeMs === null || nowMs === null) {
    return {
      timing: "TIMING_UNKNOWN",
      temporalFit: "UNKNOWN",
      reasonCode: "temporal:missing-timestamp",
    };
  }

  const ageDays = (nowMs - eventTimeMs) / 86_400_000;

  // A future-dated event relative to this run's own observation clock can
  // never be proof of an earlier move — the exact case Phase 3C/3P forbid
  // upgrading to CONFIRMED_CATALYST.
  if (ageDays < 0) {
    return {
      timing: "EVENT_AFTER_MOVE",
      temporalFit: "WEAK",
      reasonCode: "temporal:event-after-observation",
    };
  }

  if (ageDays > STALE_EVENT_AFTER_DAYS) {
    return { timing: "EVENT_BEFORE_MOVE", temporalFit: "WEAK", reasonCode: "temporal:event-stale" };
  }

  if (params.windowTradingDays === null) {
    return {
      timing: "EVENT_BEFORE_MOVE",
      temporalFit: "MODERATE",
      reasonCode: "temporal:no-window-to-compare",
    };
  }

  const windowCalendarDays = params.windowTradingDays * TRADING_TO_CALENDAR_DAY_RATIO;
  if (ageDays > windowCalendarDays) {
    return {
      timing: "EVENT_BEFORE_MOVE",
      temporalFit: "STRONG",
      reasonCode: "temporal:precedes-move-window",
    };
  }

  // Falls within the move's own trailing window — genuinely coincides, but
  // daily-granularity data can never establish intraday ordering within it.
  return {
    timing: "EVENT_DURING_MOVE",
    temporalFit: "MODERATE",
    reasonCode: "temporal:within-move-window",
  };
}

/**
 * A market/sector/macro-family driver (momentum, volume, relative
 * strength, sector proxy, macro fact) is never a separate "event" that
 * could precede or follow the move — it IS a direct measurement of the
 * move/situation itself, so its timing relationship is trivially
 * concurrent by construction, and its temporal fit is always the honest
 * ceiling (`STRONG`) with no timestamp comparison needed.
 */
export const DIRECT_MEASUREMENT_TIMING: EventTimingResult = {
  timing: "EVENT_DURING_MOVE",
  temporalFit: "STRONG",
  reasonCode: "temporal:direct-measurement",
};
