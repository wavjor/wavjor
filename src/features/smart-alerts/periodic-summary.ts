import type { SmartAlert, SmartAlertCategory } from "@/features/smart-alerts/types";

/**
 * Smart Alerts V3 (11.7) — FOUNDATION only: a deterministic composition of
 * a window's worth of non-critical alerts into one structured summary, for
 * a future calm periodic recap. Deliberately does NOT wire a new delivery
 * mechanism/cron/notification here — "foundation" per the phase's own
 * instruction — this is a pure, testable building block a later phase can
 * schedule and render. Building it standalone (rather than skipping it
 * entirely) means the shape is real and tested now, not invented later
 * under time pressure.
 *
 * Deliberately excludes CRITICAL/HIGH severity alerts — those already
 * interrupt the user directly (`NOTIFICATION`/`URGENT_NOTIFICATION`
 * delivery); a summary exists specifically for what did NOT interrupt them
 * (Phase 11's own "no notification spam" instruction extends naturally
 * here: a summary of things that already spammed would just be spam
 * twice).
 */

export type PeriodicSummaryCategoryCount = {
  category: SmartAlertCategory;
  count: number;
  symbols: string[];
};

export type PeriodicSummary = {
  userId: string;
  windowStart: string;
  windowEnd: string;
  totalCount: number;
  byCategory: PeriodicSummaryCategoryCount[];
  /** Deduplicated, sorted — every symbol that had at least one summarized alert this window. */
  symbolsInvolved: string[];
  /** `true` when there is genuinely nothing to summarize — the caller's own responsibility to skip sending anything (never a summary composed of zero content). */
  isEmpty: boolean;
};

export function buildPeriodicSummary(params: {
  userId: string;
  windowStart: string;
  windowEnd: string;
  alerts: SmartAlert[];
}): PeriodicSummary {
  // Only ever summarizes what a user did NOT already get interrupted for —
  // CRITICAL/HIGH already reached them directly.
  const summarizable = params.alerts.filter(
    (alert) => alert.severity !== "CRITICAL" && alert.severity !== "HIGH",
  );

  const bySymbolAndCategory = new Map<SmartAlertCategory, Set<string>>();
  for (const alert of summarizable) {
    const set = bySymbolAndCategory.get(alert.category) ?? new Set<string>();
    if (alert.symbol) set.add(alert.symbol);
    bySymbolAndCategory.set(alert.category, set);
  }

  const byCategory: PeriodicSummaryCategoryCount[] = Array.from(bySymbolAndCategory.entries())
    .map(([category, symbols]) => ({
      category,
      count: summarizable.filter((a) => a.category === category).length,
      symbols: Array.from(symbols).sort(),
    }))
    .sort((a, b) => b.count - a.count || a.category.localeCompare(b.category));

  const symbolsInvolved = Array.from(
    new Set(summarizable.map((a) => a.symbol).filter((s): s is string => Boolean(s))),
  ).sort();

  return {
    userId: params.userId,
    windowStart: params.windowStart,
    windowEnd: params.windowEnd,
    totalCount: summarizable.length,
    byCategory,
    symbolsInvolved,
    isEmpty: summarizable.length === 0,
  };
}
