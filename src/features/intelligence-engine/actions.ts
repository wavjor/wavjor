"use server";

import { resolveSession } from "@/lib/session";
import { getServerPersonalSummaryInput } from "@/features/personal-intelligence/service";
import { buildWavjorIntelligenceContext } from "@/features/intelligence-engine/service";
import type { AlertRuleFact } from "@/features/intelligence-engine/fact-builder";
import type { WavjorIntelligenceContext } from "@/features/intelligence-engine/types";

/**
 * Real, currently-enabled `alert_rules` rows for the session's own user —
 * same table/columns `runAlertCheckForSession()`/`runPersonalAlertCheckForSession()`
 * (`features/alerts/trigger-engine.ts`) already read, never re-evaluated
 * here (section 30: no second alert engine). Preview mode has no real
 * `alert_rules` rows to read, so it gets an honest empty list rather than a
 * fabricated one.
 */
async function loadActiveAlertRuleFacts(): Promise<AlertRuleFact[]> {
  const { user, isPreview, supabase } = await resolveSession();
  if (!user || isPreview) return [];

  const { data } = await supabase
    .from("alert_rules")
    .select("id, category, target_label, symbol, enabled, triggered_today, condition_met")
    .eq("user_id", user.id)
    .eq("enabled", true);

  return (data ?? []).map((row) => ({
    id: row.id,
    category: row.category,
    targetLabel: row.target_label,
    symbol: row.symbol,
    enabled: row.enabled,
    triggeredToday: row.triggered_today,
    conditionMet: row.condition_met,
  }));
}

/**
 * The Dashboard's single entry point into the Intelligence Engine
 * (supersedes the ad-hoc `getPersonalOpportunitiesAction`/
 * `getForwardConsiderationsAction` client-side merge built in the prior
 * Dashboard pass — those two functions are left in place, unused, not
 * deleted, per this codebase's established convention for superseded
 * components). Derives holdings/cash/watchlist from
 * `getServerPersonalSummaryInput()` — the same database-backed, non-client-
 * trusting helper Ask Wavjor and Portfolio AI Analysis already use — never
 * from client-supplied state.
 */
export async function getWavjorIntelligenceAction(): Promise<
  { error: string } | { success: true; context: WavjorIntelligenceContext }
> {
  const { user, isPreview } = await resolveSession();
  if (!user && !isPreview) {
    return { error: "Not authenticated." };
  }

  try {
    const personalInput = await getServerPersonalSummaryInput();
    if (!personalInput) {
      return { error: "Not authenticated." };
    }
    const activeAlertRules = await loadActiveAlertRuleFacts();
    const context = await buildWavjorIntelligenceContext({ ...personalInput, activeAlertRules });
    return { success: true, context };
  } catch (error) {
    return {
      error:
        error instanceof Error ? error.message : "Wavjor Intelligence is unavailable right now.",
    };
  }
}
