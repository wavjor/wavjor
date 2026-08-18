"use client";

import { type FormEvent, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn, formatCurrency } from "@/lib/utils";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { closePosition } from "@/features/portfolio/actions";
import { computeDeployableCash, computeRealizedPnl } from "@/features/portfolio/position-math";

function today() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Money & Transaction Foundation / Portfolio Redesign V1 — sells 100% of a
 * position in one explicit step (no quantity input at all, unlike Reduce).
 * Calls the atomic `close_position` RPC: credits full sale proceeds to
 * cash, records the final realized P/L, removes the holding.
 */
export function ClosePositionModal() {
  const closingSymbol = usePortfolioStore((state) => state.closingSymbol);
  const closeCloseModal = usePortfolioStore((state) => state.closeCloseModal);
  const holdings = usePortfolioStore((state) => state.holdings);
  const activePortfolioId = usePortfolioStore((state) => state.activePortfolioId);
  const cashBalance = usePortfolioStore((state) => state.cashBalance);
  const reservedCash = usePortfolioStore((state) => state.reservedCash);
  const removeHolding = usePortfolioStore((state) => state.removeHolding);
  const setCashBalance = usePortfolioStore((state) => state.setCashBalance);

  const holding = closingSymbol
    ? (holdings.find((item) => item.symbol === closingSymbol) ?? null)
    : null;

  const [executionPrice, setExecutionPrice] = useState("");
  const [date, setDate] = useState(today());
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!holding) return;
    setExecutionPrice(String(holding.currentPrice));
    setDate(today());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holding?.symbol]);

  const executionPriceNumber = Number(executionPrice);
  const proceeds = holding ? holding.shares * executionPriceNumber : 0;
  const realizedPnl = holding
    ? computeRealizedPnl(executionPriceNumber, holding.avgPrice, holding.shares)
    : 0;
  const deployableCash = computeDeployableCash(cashBalance, reservedCash);
  const isValid = Boolean(holding) && executionPriceNumber > 0;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!holding || !activePortfolioId || !isValid) return;

    startTransition(async () => {
      const result = await closePosition({
        portfolioId: activePortfolioId,
        symbol: holding.symbol,
        executionPrice: executionPriceNumber,
        transactionDate: date,
      });

      if ("error" in result) {
        toast.error(result.error);
        return;
      }

      removeHolding(holding.symbol);
      setCashBalance(result.cashBalance);
      toast.success(`Closed ${holding.symbol}`, {
        description: `Realized ${result.realizedPnl >= 0 ? "+" : ""}${formatCurrency(result.realizedPnl, { currency: holding.currency })}`,
      });
      closeCloseModal();
    });
  }

  return (
    <Dialog open={Boolean(closingSymbol)} onOpenChange={(open) => !open && closeCloseModal()}>
      <DialogContent>
        {holding && (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Close {holding.symbol}</DialogTitle>
              <DialogDescription>
                Sells all {holding.shares} shares. This can&apos;t be undone — the position is
                closed entirely, not just reduced.
              </DialogDescription>
            </DialogHeader>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="close-price">Execution price ({holding.currency})</Label>
                <Input
                  id="close-price"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={executionPrice}
                  onChange={(event) => setExecutionPrice(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="close-date">Date</Label>
                <Input
                  id="close-date"
                  type="date"
                  value={date}
                  max={today()}
                  onChange={(event) => setDate(event.target.value)}
                />
              </div>
            </div>

            {executionPriceNumber > 0 && (
              <div className="border-border/50 flex flex-col gap-1 rounded-lg border p-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Remaining quantity</span>
                  <span className="tabular-nums">0</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Sale proceeds</span>
                  <span className="tabular-nums">
                    {formatCurrency(proceeds, { currency: holding.currency })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Realized total result</span>
                  <span
                    className={cn("tabular-nums", realizedPnl >= 0 ? "text-gain" : "text-loss")}
                  >
                    {realizedPnl >= 0 ? "+" : ""}
                    {formatCurrency(realizedPnl, { currency: holding.currency })}
                  </span>
                </div>
                <div className="border-border/40 mt-1 flex justify-between border-t pt-1">
                  <span className="text-muted-foreground">Deployable cash after</span>
                  <span className="tabular-nums">{formatCurrency(deployableCash + proceeds)}</span>
                </div>
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeCloseModal}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={!isValid || isPending}>
                {isPending ? "Closing..." : "Close position"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
