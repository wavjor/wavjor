"use client";

import { useEffect, useMemo, useState } from "react";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { buildHolding, type PortfolioHolding } from "@/lib/mock-portfolio-data";
import { computePortfolioMetrics, type PortfolioMetrics } from "@/lib/portfolio-metrics";
import type { MarketQuote } from "@/lib/market-data";

/**
 * The one place `portfolio-store.ts` holdings (real, DB-hydrated) meet live
 * market data: fetches fresh quotes from `/api/market-data` — a proxy over
 * the `server-only` Market Data Service, since the service itself (real FMP
 * API key inside) can't be imported into client code — then re-derives
 * `totalValue`/`totalReturn`/`totalReturnPercent` (`buildHolding`) and the
 * portfolio-wide numbers (`computePortfolioMetrics`).
 *
 * Renders once with stored (DB) prices immediately (no loading flicker),
 * then swaps in live prices when the fetch resolves; on any fetch failure
 * it just keeps the stored prices rather than erroring.
 *
 * Any component showing "right now" totals/PnL should read from this hook
 * rather than the store directly, so a price refresh shows up everywhere
 * consistently.
 */
export function useLivePortfolio(): {
  holdings: PortfolioHolding[];
  metrics: PortfolioMetrics;
  cashBalance: number;
} {
  const storedHoldings = usePortfolioStore((state) => state.holdings);
  const cashBalance = usePortfolioStore((state) => state.cashBalance);
  const [quotes, setQuotes] = useState<Record<string, MarketQuote>>({});

  const symbolsKey = useMemo(
    () => Array.from(new Set(storedHoldings.map((holding) => holding.symbol))).join(","),
    [storedHoldings],
  );

  useEffect(() => {
    if (!symbolsKey) {
      setQuotes({});
      return;
    }

    let cancelled = false;
    fetch(`/api/market-data?symbols=${encodeURIComponent(symbolsKey)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (!cancelled && data?.quotes) setQuotes(data.quotes);
      })
      .catch(() => {
        // Stored prices remain in effect — see the fallback in `holdings` below.
      });

    return () => {
      cancelled = true;
    };
  }, [symbolsKey]);

  const holdings = useMemo(
    () =>
      storedHoldings.map((holding) =>
        buildHolding({
          symbol: holding.symbol,
          name: holding.name,
          shares: holding.shares,
          avgPrice: holding.avgPrice,
          currentPrice: quotes[holding.symbol]?.price ?? holding.currentPrice,
        }),
      ),
    [storedHoldings, quotes],
  );

  const metrics = useMemo(
    () => computePortfolioMetrics(holdings, cashBalance),
    [holdings, cashBalance],
  );

  return { holdings, metrics, cashBalance };
}
