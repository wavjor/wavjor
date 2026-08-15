import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { MarketRegimeSnapshot } from "@/features/market-regime/types";

const MAX_BOUNDED_ROWS = 500;

export async function saveRegimeSnapshot(params: {
  computedAt: string;
  indexSymbol: string;
  windowTradingDays: number;
  trend: MarketRegimeSnapshot["trend"];
  volatility: MarketRegimeSnapshot["volatility"];
}): Promise<void> {
  const adminClient = createAdminClient();
  const { error } = await adminClient.from("market_regime_snapshots").insert({
    computed_at: params.computedAt,
    index_symbol: params.indexSymbol,
    window_trading_days: params.windowTradingDays,
    trend: params.trend,
    volatility: params.volatility,
  });
  if (error) throw new Error(`market_regime_snapshots saveRegimeSnapshot failed: ${error.message}`);
}

export async function listRegimeSnapshots(): Promise<MarketRegimeSnapshot[]> {
  const adminClient = createAdminClient();
  const { data, error } = await adminClient
    .from("market_regime_snapshots")
    .select("*")
    .order("computed_at", { ascending: false })
    .limit(MAX_BOUNDED_ROWS);
  if (error) throw new Error(`market_regime_snapshots listRegimeSnapshots failed: ${error.message}`);
  return (data ?? []).map((row) => ({
    id: row.id,
    computedAt: row.computed_at,
    indexSymbol: row.index_symbol,
    windowTradingDays: row.window_trading_days,
    trend: row.trend,
    volatility: row.volatility,
  }));
}
