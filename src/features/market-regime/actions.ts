"use server";

import { revalidatePath } from "next/cache";
import { requirePanelAdmin } from "@/lib/admin/guard";
import { getHistoricalPricesForIndex } from "@/lib/market-data";
import { DEFAULT_REGIME_INDEX_SYMBOL, classifyMarketRegime } from "@/features/market-regime/service";
import { listRegimeSnapshots, saveRegimeSnapshot } from "@/features/market-regime/repository";
import type { MarketRegimeSnapshot } from "@/features/market-regime/types";

export async function getRegimeSnapshotsAdmin(): Promise<MarketRegimeSnapshot[]> {
  await requirePanelAdmin();
  return listRegimeSnapshots();
}

/**
 * Market Regime Lab V1 — the ONE, deliberately manual trigger that writes a
 * `market_regime_snapshots` row. Never auto-scheduled (no new pg_cron job,
 * no wiring into the live background-orchestration runner) — same
 * "build the correct mechanism, don't silently start new unattended
 * production automation" discipline this pass also applies to account-
 * deletion cleanup. Uses the real `getHistoricalPricesForIndex()` fetch
 * already built for Phase 5B's benchmark-relative-return work — no new
 * provider, no new endpoint.
 */
export async function computeAndStoreCurrentRegimeSnapshot(): Promise<
  { error: string } | { success: true; snapshot: MarketRegimeSnapshot }
> {
  const admin = await requirePanelAdmin();
  if (admin.adminRole !== "super_admin") {
    return { error: "Only super admins can compute a new regime snapshot." };
  }

  const closes = await getHistoricalPricesForIndex(DEFAULT_REGIME_INDEX_SYMBOL);
  if (closes.length === 0) {
    return { error: "No index price data available right now — cannot honestly classify a regime." };
  }

  const now = new Date().toISOString();
  const classification = classifyMarketRegime({ closes, now, indexSymbol: DEFAULT_REGIME_INDEX_SYMBOL });

  await saveRegimeSnapshot({
    computedAt: now,
    indexSymbol: classification.indexSymbol,
    windowTradingDays: classification.windowTradingDays,
    trend: classification.trend,
    volatility: classification.volatility,
  });

  revalidatePath("/admin");
  return {
    success: true,
    snapshot: {
      id: "", // the just-inserted row's real id isn't needed by the caller; re-fetch listRegimeSnapshots() for the persisted view
      computedAt: now,
      indexSymbol: classification.indexSymbol,
      windowTradingDays: classification.windowTradingDays,
      trend: classification.trend,
      volatility: classification.volatility,
    },
  };
}
