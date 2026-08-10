import type { AlertRule } from "@/lib/mock-alerts-data";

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
