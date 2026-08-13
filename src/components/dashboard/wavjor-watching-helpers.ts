import type { AlertRule } from "@/lib/mock-alerts-data";
import type {
  BackgroundIntelligenceItem,
  BackgroundIntelligenceSourceEngine,
} from "@/features/background-intelligence/types";
import type { RadarIntelligencePresentation } from "@/features/background-intelligence/radar-intelligence-presentation";

/**
 * Presentation-only dedup — a race condition in `runPersonalAlertCheckForSession()`
 * (`features/alerts/trigger-engine.ts`: concurrent invocations can each see
 * "no existing row for this `alertName`" before either has committed its
 * insert, producing more than one row for the same real condition) can
 * leave genuine duplicate `alert_rules` for the same underlying
 * `alertName` in production. This never touches the database or the write
 * path — it only decides which ONE of the duplicates `WavjorWatching`
 * shows, keeping the most recently created. A row with no `alertName`
 * (every user-created price alert) is never collapsed with another — it's
 * always its own distinct row. Pulled into its own plain module (rather
 * than living inline in `wavjor-watching.tsx`) so it's directly unit
 * testable without a component-rendering stack, per this codebase's
 * testing convention (Vitest, `environment: "node"`, no JSX transform for
 * `.test.ts` files).
 */
export function dedupeByAlertName(rules: AlertRule[]): AlertRule[] {
  const byKey = new Map<string, AlertRule>();
  for (const rule of rules) {
    const key = rule.alertName ?? rule.id;
    const existing = byKey.get(key);
    if (!existing || (rule.createdAt ?? "") > (existing.createdAt ?? "")) {
      byKey.set(key, rule);
    }
  }
  return Array.from(byKey.values());
}

/**
 * A second, independent dedup pass for the "Wavjor Is Watching" Dashboard
 * presentation — real, structured price rules (`symbol`/`alertType`/
 * `targetValue` all present) that share the EXACT same three values are
 * collapsed to the most recently created one. `dedupeByAlertName` above
 * deliberately never touches these (every user-created price alert has
 * `alertName: null`, "always its own distinct row" by that function's own
 * design) — this closes the separate, real gap where a user (or a UI bug)
 * produced more than one row for the literal same condition (e.g. three
 * "BTC price above $100,000" rows).
 *
 * Compares `targetValue` EXACTLY, never rounded/bucketed/clamped — two
 * genuinely different thresholds (including tiny, odd-looking real values
 * like `0.01`/`0.001`) are always distinct rows; only a byte-identical
 * value collapses. Preserves the original relative order of every
 * surviving rule (structured or not) — never reorders unstructured rows to
 * the end.
 */
export function dedupeByStructuredThreshold(rules: AlertRule[]): AlertRule[] {
  const bestForKey = new Map<string, AlertRule>();
  for (const rule of rules) {
    if (rule.symbol === null || rule.alertType === null || rule.targetValue === null) continue;
    const key = `${rule.symbol}:${rule.alertType}:${rule.targetValue}`;
    const existing = bestForKey.get(key);
    if (!existing || (rule.createdAt ?? "") > (existing.createdAt ?? "")) {
      bestForKey.set(key, rule);
    }
  }
  const winningIds = new Set(Array.from(bestForKey.values(), (rule) => rule.id));
  return rules.filter((rule) => {
    if (rule.symbol === null || rule.alertType === null || rule.targetValue === null) return true;
    return winningIds.has(rule.id);
  });
}

/** Both real dedup passes, composed — the one function `wavjor-watching.tsx` calls. Order between the two passes doesn't affect correctness (they key off disjoint row shapes: `dedupeByAlertName` matters for `alertName`-bearing AI rows, `dedupeByStructuredThreshold` for `symbol`/`alertType`/`targetValue`-bearing price rows). */
export function dedupeMonitoringRules(rules: AlertRule[]): AlertRule[] {
  return dedupeByStructuredThreshold(dedupeByAlertName(rules));
}

// ---------------------------------------------------------------------------
// Monitoring row model — the ONE shape "Wavjor Is Watching" renders,
// merging real alert-rule and real WATCHING-tier Background Intelligence
// data. Never exposes a raw `AlertRule.id`/`BackgroundIntelligenceItem.id`
// as display text (both are folded into a namespaced `id` used only for
// the React key / cross-source dedup, never rendered).
// ---------------------------------------------------------------------------

export type MonitoringSource = "alert-rule" | "background-intelligence";

export type MonitoringRow = {
  /** React `key` + cross-source identity only — never rendered as visible text. */
  id: string;
  /** The real monitored subject — `AlertRule.targetLabel`, or the real symbol (else "Portfolio") for a background item. */
  entity: string;
  /** "What is being watched" — `AlertRule.metricLabel` (already a real, specific, human-readable threshold string) for an alert rule; a generic, honest, non-fabricated description for a background item (see `SOURCE_ENGINE_LABEL` below — the item contract has no distinct "topic" field to draw a more specific one from). */
  label: string;
  /** "Active" / "Watching" / "Triggered today" only — deliberately never "Critical"/"Urgent"/"Warning": a monitoring row communicates that Wavjor is watching, not that something is currently wrong. */
  statusLabel: string;
  source: MonitoringSource;
  href: string | null;
};

/** A background item's real `sourceEngine` is the only topical signal `BackgroundIntelligenceItem` actually carries — this maps it to an honest, generic "what kind of thing is being watched" phrase rather than fabricating a specific topic (e.g. "concentration"/"volatility") the data doesn't structurally expose. */
const SOURCE_ENGINE_LABEL: Record<BackgroundIntelligenceSourceEngine, string> = {
  signal: "Outlook monitoring",
  radar: "Market activity monitoring",
};

function monitoringRowFromAlertRule(rule: AlertRule): MonitoringRow {
  return {
    id: `alert:${rule.id}`,
    entity: rule.targetLabel,
    label: rule.metricLabel,
    statusLabel: rule.triggeredToday ? "Triggered today" : "Active",
    source: "alert-rule",
    href: null,
  };
}

/**
 * Radar Intelligence Presentation V2 Phase 24 — when a real Radar
 * presentation is available for this item, describe the ACTUAL conditions
 * Wavjor is watching for (`watchNext`, already derived deterministically
 * from the situation's own supporting evidence — see
 * `radar-intelligence-presentation.ts`) instead of the generic
 * `SOURCE_ENGINE_LABEL` fallback. `presentation` is `undefined` for a
 * `signal`-origin item (no Radar lineage) or any item this Dashboard load
 * didn't build a presentation for — both fall back to the same honest,
 * non-fabricated generic phrase as before.
 */
function monitoringRowFromBackgroundItem(
  item: BackgroundIntelligenceItem,
  presentation: RadarIntelligencePresentation | undefined,
): MonitoringRow {
  const watchNextLabel =
    presentation && presentation.watchNext.length > 0
      ? `Watching whether ${presentation.watchNext.join(" and ")} continue to confirm the setup.`
      : null;
  return {
    id: `background:${item.id}`,
    entity: item.symbol ?? "Portfolio",
    label: watchNextLabel ?? SOURCE_ENGINE_LABEL[item.sourceEngine],
    statusLabel: "Watching",
    source: "background-intelligence",
    href: item.href,
  };
}

/** Compact presentation cap — "5-7 rows" target, matches the sum of this component's previous two independent caps (4 alert + 3 background = 7), now applied once to the combined, deduplicated list instead. */
export const MAX_DISPLAYED_MONITORING_ROWS = 6;

export type BuildMonitoringRowsInput = {
  /** Real `alert_rules`, unfiltered — this function applies the `enabled` filter itself. */
  alertRules: AlertRule[];
  /** Real WATCHING-tier `BackgroundIntelligenceItem[]` — already fail-closed/capped by `background-intelligence/service.ts`. */
  backgroundWatchingItems: BackgroundIntelligenceItem[];
  /** Radar Intelligence Presentation V2 — keyed by `BackgroundIntelligenceItem.id`, same map every other Dashboard Radar surface reads. Defaults to `{}` for callers/tests that predate this field. */
  presentations?: Record<string, RadarIntelligencePresentation>;
};

export type MonitoringRowsResult = {
  /** Capped at `MAX_DISPLAYED_MONITORING_ROWS` — what the Dashboard actually renders. */
  rows: MonitoringRow[];
  /** The REAL total distinct monitored count — deduplicated (both dedup passes above, plus cross-source entity collapse), but NEVER capped. Always `>= rows.length`; the two are deliberately different numbers so a "View all monitoring" affordance can be truthful about how many more exist. */
  totalMonitoredCount: number;
};

/**
 * Alert rules are listed first (existing precedent — "Preserve that
 * concept"), background rows after. When a background item's real `symbol`
 * matches an already-included alert row's `entity`, the background row is
 * dropped — same monitored entity, and the alert rule's concrete threshold
 * (`metricLabel`) is a clearer, more specific user-facing description than
 * the background item's generic one, so it wins rather than both showing.
 * This never touches the underlying `AlertRule`/`BackgroundIntelligenceItem`
 * data — purely a presentation-time merge.
 */
export function buildMonitoringRows(input: BuildMonitoringRowsInput): MonitoringRowsResult {
  const enabledRules = input.alertRules.filter((rule) => rule.enabled);
  const dedupedRules = dedupeMonitoringRules(enabledRules);
  const alertRows = dedupedRules.map(monitoringRowFromAlertRule);

  const presentations = input.presentations ?? {};
  const alertEntities = new Set(alertRows.map((row) => row.entity));
  const backgroundRows = input.backgroundWatchingItems
    .filter((item) => !(item.symbol !== null && alertEntities.has(item.symbol)))
    .map((item) => monitoringRowFromBackgroundItem(item, presentations[item.id]));

  const allRows = [...alertRows, ...backgroundRows];

  return {
    rows: allRows.slice(0, MAX_DISPLAYED_MONITORING_ROWS),
    totalMonitoredCount: allRows.length,
  };
}
