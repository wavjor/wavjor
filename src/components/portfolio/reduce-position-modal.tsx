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
import { buildHolding } from "@/lib/mock-portfolio-data";
import { reducePosition } from "@/features/portfolio/actions";
import {
  computeDeployableCash,
  computeRealizedPnl,
  normalizeReduceQuantity,
} from "@/features/portfolio/position-math";

function today() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Money & Transaction Foundation / Portfolio Redesign V1 — replaces the old
 * `SellPositionModal` (which never touched cash or recorded realized P/L).
 * Calls the atomic `reduce_position` RPC via `reducePosition`, which
 * itself normalizes a full liquidation to a CLOSE transaction server-side —
 * this modal's own UI stays "Reduce" regardless (a dedicated, simpler
 * `ClosePositionModal` is the explicit one-step "sell everything" entry
 * point). Sale proceeds are always credited to cash; average cost of the
 * remaining shares is untouched (average-cost model, no FIFO/LIFO).
 */
export function ReducePositionModal() {
  const reducingSymbol = usePortfolioStore((state) => state.reducingSymbol);
  const closeReduceModal = usePortfolioStore((state) => state.closeReduceModal);
  const holdings = usePortfolioStore((state) => state.holdings);
  const activePortfolioId = usePortfolioStore((state) => state.activePortfolioId);
  const cashBalance = usePortfolioStore((state) => state.cashBalance);
  const reservedCash = usePortfolioStore((state) => state.reservedCash);
  const saveHolding = usePortfolioStore((state) => state.saveHolding);
  const removeHolding = usePortfolioStore((state) => state.removeHolding);
  const setCashBalance = usePortfolioStore((state) => state.setCashBalance);

  const holding = reducingSymbol
    ? (holdings.find((item) => item.symbol === reducingSymbol) ?? null)
    : null;

  const [sizeMode, setSizeMode] = useState<"quantity" | "amount" | "percentage">("percentage");
  const [sizeValue, setSizeValue] = useState("");
  const [executionPrice, setExecutionPrice] = useState("");
  const [date, setDate] = useState(today());
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!holding) return;
    setSizeMode("percentage");
    setSizeValue("");
    setExecutionPrice(String(holding.currentPrice));
    setDate(today());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holding?.symbol]);

  const sizeValueNumber = Number(sizeValue);
  const executionPriceNumber = Number(executionPrice);
  const previewQuantity =
    holding && sizeValueNumber > 0 && executionPriceNumber > 0
      ? normalizeReduceQuantity(sizeMode, sizeValueNumber, holding.shares, executionPriceNumber)
      : 0;
  const remainingQuantity = holding ? Math.max(holding.shares - previewQuantity, 0) : 0;
  const proceeds = previewQuantity * executionPriceNumber;
  const realizedPnl = holding
    ? computeRealizedPnl(executionPriceNumber, holding.avgPrice, previewQuantity)
    : 0;
  const deployableCash = computeDeployableCash(cashBalance, reservedCash);
  const isValid =
    Boolean(holding) && sizeValueNumber > 0 && executionPriceNumber > 0 && previewQuantity > 0;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!holding || !activePortfolioId || !isValid) return;

    startTransition(async () => {
      const result = await reducePosition({
        portfolioId: activePortfolioId,
        symbol: holding.symbol,
        sizeMode,
        sizeValue: sizeValueNumber,
        executionPrice: executionPriceNumber,
        transactionDate: date,
      });

      if ("error" in result) {
        toast.error(result.error);
        return;
      }

      if (!result.holdingId || result.quantity <= 0) {
        removeHolding(holding.symbol);
      } else {
        saveHolding(
          buildHolding({
            symbol: holding.symbol,
            name: holding.name,
            shares: result.quantity,
            avgPrice: result.purchasePrice,
            currentPrice: holding.currentPrice,
            currency: holding.currency,
            assetType: holding.assetType,
          }),
        );
      }
      setCashBalance(result.cashBalance);
      toast.success(`Reduced ${holding.symbol}`, {
        description: `Realized ${result.realizedPnl >= 0 ? "+" : ""}${formatCurrency(result.realizedPnl, { currency: holding.currency })}`,
      });
      closeReduceModal();
    });
  }

  return (
    <Dialog open={Boolean(reducingSymbol)} onOpenChange={(open) => !open && closeReduceModal()}>
      <DialogContent>
        {holding && (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Reduce {holding.symbol}</DialogTitle>
              <DialogDescription>You hold {holding.shares} shares.</DialogDescription>
            </DialogHeader>

            <div className="flex items-center gap-1 text-xs">
              {(["percentage", "quantity", "amount"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setSizeMode(mode)}
                  className={cn(
                    "rounded-md px-2 py-1",
                    sizeMode === mode
                      ? "bg-gold/10 text-gold font-semibold"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {mode === "percentage"
                    ? "Percentage"
                    : mode === "quantity"
                      ? "Quantity"
                      : "Dollar amount"}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="reduce-size">
                  {sizeMode === "percentage"
                    ? "% to reduce"
                    : sizeMode === "quantity"
                      ? "Shares to sell"
                      : "Amount"}
                </Label>
                <Input
                  id="reduce-size"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  max={sizeMode === "percentage" ? 100 : undefined}
                  value={sizeValue}
                  onChange={(event) => setSizeValue(event.target.value)}
                  placeholder="0"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="reduce-price">Execution price ({holding.currency})</Label>
                <Input
                  id="reduce-price"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={executionPrice}
                  onChange={(event) => setExecutionPrice(event.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="reduce-date">Date</Label>
              <Input
                id="reduce-date"
                type="date"
                value={date}
                max={today()}
                onChange={(event) => setDate(event.target.value)}
              />
            </div>

            {previewQuantity > 0 && (
              <div className="border-border/50 flex flex-col gap-1 rounded-lg border p-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Current quantity</span>
                  <span className="tabular-nums">{holding.shares}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Remaining quantity</span>
                  <span className="tabular-nums">{remainingQuantity.toFixed(4)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Sale proceeds</span>
                  <span className="tabular-nums">
                    {formatCurrency(proceeds, { currency: holding.currency })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Realized P&amp;L</span>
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
              <Button type="button" variant="outline" onClick={closeReduceModal}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={!isValid || isPending}>
                {isPending ? "Reducing..." : "Reduce position"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
