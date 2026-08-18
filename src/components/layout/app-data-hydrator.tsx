"use client";

import { useEffect, useRef } from "react";
import { usePortfolioStore, type PortfolioSummary } from "@/stores/portfolio-store";
import { useWatchlistStore } from "@/stores/watchlist-store";
import { useAlertsStore } from "@/stores/alerts-store";
import { useNotificationsStore } from "@/stores/notifications-store";
import type { PortfolioHolding } from "@/lib/mock-portfolio-data";
import type { AlertRule } from "@/lib/mock-alerts-data";
import type { AppNotification } from "@/lib/mock-notifications-data";

/**
 * Renders nothing — seeds the portfolio/watchlist/alerts/notifications
 * stores with server-fetched data once on mount. Lives in `(app)/layout.tsx`
 * so every page under the shell sees the same real data, not just whichever
 * page happens to fetch it. One combined component instead of separate
 * no-op ones since they always hydrate together, from the same layout fetch.
 */
export function AppDataHydrator({
  holdings,
  cashBalance,
  reservedCash,
  portfolios,
  activePortfolioId,
  watchlistSymbols,
  alertRules,
  notifications,
}: {
  holdings: PortfolioHolding[];
  cashBalance: number;
  /** Portfolio Redesign V1 — `user_settings.portfolio_reserved_cash`, hydrated alongside cashBalance so the store's ledger-derived deployable cash is correct from first render. */
  reservedCash: number;
  portfolios: PortfolioSummary[];
  activePortfolioId: string | null;
  watchlistSymbols: string[];
  alertRules: AlertRule[];
  notifications: AppNotification[];
}) {
  const setHoldings = usePortfolioStore((state) => state.setHoldings);
  const setCashBalance = usePortfolioStore((state) => state.setCashBalance);
  const setReservedCash = usePortfolioStore((state) => state.setReservedCash);
  const setPortfolios = usePortfolioStore((state) => state.setPortfolios);
  const setActivePortfolio = usePortfolioStore((state) => state.setActivePortfolio);
  const setSymbols = useWatchlistStore((state) => state.setSymbols);
  const setRules = useAlertsStore((state) => state.setRules);
  const setNotifications = useNotificationsStore((state) => state.setNotifications);
  const hydrated = useRef(false);

  useEffect(() => {
    if (hydrated.current) return;
    hydrated.current = true;
    setHoldings(holdings);
    setCashBalance(cashBalance);
    setReservedCash(reservedCash);
    setPortfolios(portfolios);
    if (activePortfolioId) setActivePortfolio(activePortfolioId);
    setSymbols(watchlistSymbols);
    setRules(alertRules);
    setNotifications(notifications);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return null;
}
