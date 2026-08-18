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
import { addToPosition } from "@/features/portfolio/actions";
import {
  computeDeployableCash,
  computeWeightedAverageCost,
  normalizeOpenOrAddQuantity,
} from "@/features/portfolio/position-math";

function today() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Money & Transaction Foundation / Portfolio Redesign V1 — adds to an
 * EXISTING holding via the atomic `add_to_position` RPC (real cash effect,
 * gated by deployable cash, recomputes weighted-average cost server-side).
 * The preview block mirrors that same math client-side using
 * `position-math.ts` (pure, no invention — every input is either the
 * store's last real server-confirmed value or what the user just typed)
 * purely so the user can see the effect before submitting; the actual
 * numbers shown after submit always come from the server's own result.
 */
export function AddToPositionModal() {
  const addingToSymbol = usePortfolioStore((state) => state.addingToSymbol);
  const closeAddToPositionModal = usePortfolioStore((state) => state.closeAddToPositionModal);
  const holdings = usePortfolioStore((state) => state.holdings);
  const activePortfolioId = usePortfolioStore((state) => state.activePortfolioId);
  const cashBalance = usePortfolioStore((state) => state.cashBalance);
  const reservedCash = usePortfolioStore((state) => state.reservedCash);
  const saveHolding = usePortfolioStore((state) => state.saveHolding);
  const setCashBalance = usePortfolioStore((state) => state.setCashBalance);

  const holding = addingToSymbol
    ? (holdings.find((item) => item.symbol === addingToSymbol) ?? null)
    : null;

  const [sizeMode, setSizeMode] = useState<"quantity" | "amount">("quantity");
  const [sizeValue, setSizeValue] = useState("");
  const [executionPrice, setExecutionPrice] = useState("");
  const [date, setDate] = useState(today());
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!holding) return;
    setSizeMode("quantity");
    setSizeValue("");
    setExecutionPrice(String(holding.currentPrice));
    setDate(today());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holding?.symbol]);

  const sizeValueNumber = Number(sizeValue);
  const executionPriceNumber = Number(executionPrice);
  const previewQuantity =
    holding && sizeValueNumber > 0 && executionPriceNumber > 0
      ? normalizeOpenOrAddQuantity(sizeMode, sizeValueNumber, executionPriceNumber)
      : 0;
  const grossAmount = previewQuantity * executionPriceNumber;
  const deployableCash = computeDeployableCash(cashBalance, reservedCash);
  const exceedsDeployable = grossAmount > deployableCash;
  const isValid =
    Boolean(holding) && sizeValueNumber > 0 && executionPriceNumber > 0 && !exceedsDeployable;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!holding || !activePortfolioId || !isValid) return;

    startTransition(async () => {
      const result = await addToPosition({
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
      setCashBalance(result.cashBalance);
      toast.success(`Added to ${holding.symbol}`, {
        description: `New average cost: ${formatCurrency(result.purchasePrice, { currency: holding.currency })}`,
      });
      closeAddToPositionModal();
    });
  }

  return (
    <Dialog
      open={Boolean(addingToSymbol)}
      onOpenChange={(open) => !open && closeAddToPositionModal()}
    >
      <DialogContent>
        {holding && (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Add to {holding.symbol}</DialogTitle>
              <DialogDescription>
                Currently {holding.shares} shares at an average cost of{" "}
                {formatCurrency(holding.avgPrice, { currency: holding.currency })}.
              </DialogDescription>
            </DialogHeader>

            <div className="flex items-center gap-1 text-xs">
              {(["quantity", "amount"] as const).map((mode) => (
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
                  {mode === "quantity" ? "Quantity" : "Dollar amount"}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="add-to-position-size">
                  {sizeMode === "quantity" ? "Shares to add" : "Amount"}
                </Label>
                <Input
                  id="add-to-position-size"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={sizeValue}
                  onChange={(event) => setSizeValue(event.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="add-to-position-price">Execution price ({holding.currency})</Label>
                <Input
                  id="add-to-position-price"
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
              <Label htmlFor="add-to-position-date">Date</Label>
              <Input
                id="add-to-position-date"
                type="date"
                value={date}
                max={today()}
                onChange={(event) => setDate(event.target.value)}
              />
            </div>

            {previewQuantity > 0 && (
              <div className="border-border/50 flex flex-col gap-1 rounded-lg border p-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Current position</span>
                  <span className="tabular-nums">{holding.shares} shares</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">After this add</span>
                  <span className="tabular-nums">
                    {(holding.shares + previewQuantity).toFixed(4)} shares
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">New average cost</span>
                  <span className="tabular-nums">
                    {formatCurrency(
                      computeWeightedAverageCost(
                        holding.shares,
                        holding.avgPrice,
                        previewQuantity,
                        executionPriceNumber,
                      ),
                      { currency: holding.currency },
                    )}
                  </span>
                </div>
                <div className="border-border/40 mt-1 flex justify-between border-t pt-1">
                  <span className="text-muted-foreground">Deployable cash after</span>
                  <span className={cn("tabular-nums", exceedsDeployable && "text-loss")}>
                    {formatCurrency(Math.max(deployableCash - grossAmount, 0))}
                  </span>
                </div>
              </div>
            )}

            {exceedsDeployable && (
              <p className="text-loss text-xs">This exceeds your deployable cash.</p>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeAddToPositionModal}>
                Cancel
              </Button>
              <Button type="submit" disabled={!isValid || isPending}>
                {isPending ? "Adding..." : "Add to position"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
