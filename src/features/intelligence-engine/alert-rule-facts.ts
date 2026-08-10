import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";
import type { AlertRuleFact } from "@/features/intelligence-engine/fact-builder";

/**
 * Background User Pipeline Wiring — the sessionless core of "this user's
 * real, currently-enabled `alert_rules` rows as facts."
 * `loadActiveAlertRuleFacts()` (`actions.ts`) is now a thin authenticated
 * wrapper over this function; the background pipeline calls it directly
 * with the target userId and a trusted (service-role) client. Same table,
 * same columns, same mapping — one implementation for both flows, never
 * re-evaluated here (no second alert engine).
 *
 * Unlike the historical wrapper behavior (a failed query silently produced
 * an empty list), a query error THROWS: on the background path "alert
 * rules temporarily unreadable" must classify as a retryable failure, not
 * as "this user has no alert rules."
 */
export async function loadActiveAlertRuleFactsForUser(
  userId: string,
  client: SupabaseClient<Database>,
): Promise<AlertRuleFact[]> {
  const { data, error } = await client
    .from("alert_rules")
    .select("id, category, target_label, symbol, enabled, triggered_today, condition_met")
    .eq("user_id", userId)
    .eq("enabled", true)
    // "background-intelligence" rows are internal notification-dedup
    // bookkeeping (features/alerts/trigger-engine.ts), not a user-authored
    // alert intent — never a fact for the Intelligence Engine to reason
    // over (that would feed the background pipeline's own output back into
    // itself as if it were user input).
    .in("category", ["price", "portfolio-risk"]);
  if (error) throw new Error(`alert_rules query failed: ${error.message}`);

  // Runtime-narrows on top of the query's own `.in()` filter — defense in
  // depth, not just trusting the filter blindly.
  return (data ?? [])
    .filter(
      (row): row is typeof row & { category: "price" | "portfolio-risk" } =>
        row.category === "price" || row.category === "portfolio-risk",
    )
    .map((row) => ({
      id: row.id,
      category: row.category,
      targetLabel: row.target_label,
      symbol: row.symbol,
      enabled: row.enabled,
      triggeredToday: row.triggered_today,
      conditionMet: row.condition_met,
    }));
}
