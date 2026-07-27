"use client";

import { useEffect, useRef } from "react";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { useWatchlistStore } from "@/stores/watchlist-store";
import { useAlertsStore } from "@/stores/alerts-store";
import type { PortfolioHolding } from "@/lib/mock-portfolio-data";
import type { AlertRule } from "@/lib/mock-alerts-data";

/**
 * Renders nothing — seeds the portfolio/watchlist/alerts stores with
 * server-fetched data once on mount. Lives in `(app)/layout.tsx` so every
 * page under the shell sees the same real data, not just whichever page
 * happens to fetch it. One combined component instead of three separate
 * no-op ones since they always hydrate together, from the same layout fetch.
 */
export function AppDataHydrator({
  holdings,
  cashBalance,
  watchlistSymbols,
  alertRules,
}: {
  holdings: PortfolioHolding[];
  cashBalance: number;
  watchlistSymbols: string[];
  alertRules: AlertRule[];
}) {
  const setHoldings = usePortfolioStore((state) => state.setHoldings);
  const setCashBalance = usePortfolioStore((state) => state.setCashBalance);
  const setSymbols = useWatchlistStore((state) => state.setSymbols);
  const setRules = useAlertsStore((state) => state.setRules);
  const hydrated = useRef(false);

  useEffect(() => {
    if (hydrated.current) return;
    hydrated.current = true;
    setHoldings(holdings);
    setCashBalance(cashBalance);
    setSymbols(watchlistSymbols);
    setRules(alertRules);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
