import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database.types";

/**
 * Settings/Account/User Data V1 (Phase 14) — data portability. Every table
 * genuinely scoped to a single user, read verbatim (no reshaping/renaming)
 * so the export is a faithful copy of what Wavjor actually stores, not a
 * curated subset. Read-only; never used for anything but building the
 * downloadable export.
 */
export async function buildUserDataExport(userId: string, supabase: SupabaseClient<Database>) {
  const [
    { data: profile },
    { data: userSettings },
    { data: portfolios },
    { data: watchlistItems },
    { data: alertRules },
    { data: notifications },
  ] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
    supabase.from("user_settings").select("*").eq("user_id", userId).maybeSingle(),
    supabase.from("portfolios").select("*").eq("user_id", userId),
    supabase.from("watchlist_items").select("*").eq("user_id", userId),
    supabase.from("alert_rules").select("*").eq("user_id", userId),
    supabase.from("notifications").select("*").eq("user_id", userId),
  ]);

  const portfolioIds = (portfolios ?? []).map((p) => p.id);
  const { data: holdings } =
    portfolioIds.length > 0
      ? await supabase.from("portfolio_holdings").select("*").in("portfolio_id", portfolioIds)
      : { data: [] };

  return {
    exportedAt: new Date().toISOString(),
    profile: profile ?? null,
    settings: userSettings ?? null,
    portfolios: portfolios ?? [],
    portfolioHoldings: holdings ?? [],
    watchlistItems: watchlistItems ?? [],
    alertRules: alertRules ?? [],
    notifications: notifications ?? [],
  };
}
