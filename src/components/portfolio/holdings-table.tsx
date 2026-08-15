"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Coins, Layers, Pencil, Trash2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn, formatCurrency, formatPercent } from "@/lib/utils";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { useLivePortfolio } from "@/hooks/use-live-portfolio";
import type { PortfolioHolding } from "@/lib/mock-portfolio-data";

function formatShares(shares: number) {
  return shares % 1 === 0 ? shares.toString() : shares.toFixed(4);
}

/**
 * Row click and the "Details" quick action both lead to `/assets/[symbol]`
 * — every holding symbol also exists in mock-assets-data.ts, so the link is
 * never a dead end. Rows show live-priced holdings (`useLivePortfolio`) so
 * this table's numbers always match the Dashboard's; edit/remove still
 * target the underlying store entry via its `symbol`, not the live copy.
 */
export function HoldingsTable() {
  const router = useRouter();
  const { holdings, metrics, exchangeRates } = useLivePortfolio();
  const openEditModal = usePortfolioStore((state) => state.openEditModal);
  const openSellModal = usePortfolioStore((state) => state.openSellModal);
  const openRemoveConfirm = usePortfolioStore((state) => state.openRemoveConfirm);
  const { totalBalance } = metrics;

  function usdValue(holding: PortfolioHolding) {
    const nativeValue = holding.shares * holding.currentPrice;
    if (holding.currency === "USD") return nativeValue;
    const rate = exchangeRates[holding.currency];
    return rate ? nativeValue / rate : nativeValue;
  }

  return (
    <Card className="bg-card/70 shadow-md backdrop-blur-xl transition-shadow duration-300 hover:shadow-lg">
      <CardHeader>
        <CardTitle>Holdings</CardTitle>
        <CardDescription>Your tracked positions.</CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        {holdings.length === 0 ? (
          <EmptyState
            icon={Layers}
            title="No positions yet"
            description="Use “Add position” above to add your first holding."
          />
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="border-border/30 hover:bg-transparent">
                <TableHead>Asset</TableHead>
                <TableHead className="hidden text-right md:table-cell">Shares</TableHead>
                <TableHead className="hidden text-right md:table-cell">Avg buy price</TableHead>
                <TableHead className="text-right">Current price</TableHead>
                <TableHead className="hidden text-right md:table-cell">Total value</TableHead>
                <TableHead className="text-right">Total P&amp;L</TableHead>
                <TableHead className="hidden text-right md:table-cell">Allocation</TableHead>
                <TableHead className="text-right">Quick action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {holdings.map((holding) => {
                const isPositive = holding.totalReturnPercent >= 0;
                const trendClass = isPositive ? "text-gain" : "text-loss";
                return (
                  <TableRow
                    key={holding.symbol}
                    onClick={() => router.push(`/assets/${holding.symbol}`)}
                    className="border-border/30 hover:bg-muted/30 cursor-pointer"
                  >
                    <TableCell className="max-w-28 sm:max-w-none">
                      <p className="truncate text-sm font-semibold">{holding.symbol}</p>
                      <p className="text-muted-foreground truncate text-xs">{holding.name}</p>
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">
                      {formatShares(holding.shares)}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums md:table-cell">
                      {formatCurrency(holding.avgPrice, { currency: holding.currency })}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {formatCurrency(holding.currentPrice, { currency: holding.currency })}
                    </TableCell>
                    <TableCell className="hidden text-right font-medium tabular-nums md:table-cell">
                      {formatCurrency(holding.totalValue, { currency: holding.currency })}
                    </TableCell>
                    <TableCell className={cn("text-right font-medium tabular-nums", trendClass)}>
                      {formatCurrency(holding.totalReturn, { currency: holding.currency })} (
                      {formatPercent(holding.totalReturnPercent)})
                    </TableCell>
                    <TableCell className="text-muted-foreground hidden text-right tabular-nums md:table-cell">
                      {totalBalance > 0
                        ? ((usdValue(holding) / totalBalance) * 100).toFixed(1)
                        : "0.0"}
                      %
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            openEditModal(holding.symbol);
                          }}
                          aria-label={`Edit ${holding.symbol}`}
                          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            openSellModal(holding.symbol);
                          }}
                          aria-label={`Sell ${holding.symbol}`}
                          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                        >
                          <Coins className="size-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={(event) => {
                            event.stopPropagation();
                            openRemoveConfirm(holding.symbol);
                          }}
                          aria-label={`Remove ${holding.symbol}`}
                          className={cn(
                            buttonVariants({ variant: "ghost", size: "icon-sm" }),
                            "hover:bg-loss/10 hover:text-loss",
                          )}
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                        </button>
                        <Link
                          href={`/assets/${holding.symbol}`}
                          aria-label={`View ${holding.symbol} details`}
                          onClick={(event) => event.stopPropagation()}
                          className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
                        >
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </Link>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
