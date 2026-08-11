"use client";

import { useEffect, useMemo, useState } from "react";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { buildHolding, type PortfolioHolding } from "@/lib/mock-portfolio-data";
import {
  computePortfolioDailyChange,
  computePortfolioMetrics,
  type PortfolioDailyChange,
  type PortfolioMetrics,
} from "@/lib/portfolio-metrics";
import type { MarketQuote } from "@/lib/market-data";

/** Matches the server's simulated fallback baseline (market-data.ts) — used here only if the client hasn't received a real/simulated quote yet (first render, or a failed fetch). */
const FALLBACK_USDTRY = 34.5;

/**
 * The one place `portfolio-store.ts` holdings (real, DB-hydrated) meet live
 * market data: fetches fresh quotes from `/api/market-data` — a proxy over
 * the `server-only` Market Data Service, since the service itself (real FMP
 * API key inside) can't be imported into client code — then re-derives
 * `totalValue`/`totalReturn`/`totalReturnPercent` (`buildHolding`) and the
 * portfolio-wide numbers (`computePortfolioMetrics`). Also fetches USDTRY
 * whenever a TRY-denominated holding (e.g. a BIST position) is present, so
 * `computePortfolioMetrics` can convert it to USD before summing into
 * portfolio-wide totals — the holding's own displayed price/P&L stays in
 * its native currency (see `holdings-table.tsx`), only the aggregate
 * numbers get converted.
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
  /** Units of that currency per 1 USD (e.g. `{ TRY: 34.5 }`) — exposed so callers needing a per-holding USD value (e.g. an allocation-% column) can convert consistently with what fed `metrics`, instead of re-deriving their own rate. */
  exchangeRates: Record<string, number>;
  /** A true intraday move (see `portfolio-metrics.ts`'s `computePortfolioDailyChange`) — distinct from `metrics.totalPnlPercent` (P/L since purchase). Computed from this hook's own already-fetched `quotes`, never a second market-data fetch. */
  dailyChange: PortfolioDailyChange;
} {
  const storedHoldings = usePortfolioStore((state) => state.holdings);
  const cashBalance = usePortfolioStore((state) => state.cashBalance);
  const [quotes, setQuotes] = useState<Record<string, MarketQuote>>({});

  const needsUsdTry = storedHoldings.some((holding) => holding.currency === "TRY");
  const symbolsKey = useMemo(() => {
    const symbols = new Set(storedHoldings.map((holding) => holding.symbol));
    if (needsUsdTry) symbols.add("USDTRY");
    return Array.from(symbols).join(",");
  }, [storedHoldings, needsUsdTry]);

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
          currency: holding.currency,
          assetType: holding.assetType,
        }),
      ),
    [storedHoldings, quotes],
  );

  const exchangeRates = useMemo(() => ({ TRY: quotes.USDTRY?.price ?? FALLBACK_USDTRY }), [quotes]);

  const metrics = useMemo(
    () => computePortfolioMetrics(holdings, cashBalance, exchangeRates),
    [holdings, cashBalance, exchangeRates],
  );

  const dailyChange = useMemo(
    () => computePortfolioDailyChange(holdings, quotes, metrics.totalBalance, exchangeRates),
    [holdings, quotes, metrics.totalBalance, exchangeRates],
  );

  return { holdings, metrics, cashBalance, exchangeRates, dailyChange };
}
