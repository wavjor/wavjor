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
import { formatCurrency } from "@/lib/utils";
import { buildHolding } from "@/lib/mock-portfolio-data";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { sellHolding } from "@/features/portfolio/actions";

/**
 * Mounted once in `(app)/layout.tsx`, same pattern as `AddPositionModal` —
 * opened via `openSellModal(symbol)` from anywhere holdings are listed
 * (currently `HoldingsTable`). A full-quantity sell removes the holding
 * (`removeHolding`); a partial sell keeps `avgPrice` unchanged and only
 * reduces `shares` — selling some shares doesn't change the average cost
 * basis of the ones still held.
 */
export function SellPositionModal() {
  const sellingSymbol = usePortfolioStore((state) => state.sellingSymbol);
  const closeSellModal = usePortfolioStore((state) => state.closeSellModal);
  const holdings = usePortfolioStore((state) => state.holdings);
  const activePortfolioId = usePortfolioStore((state) => state.activePortfolioId);
  const saveHolding = usePortfolioStore((state) => state.saveHolding);
  const removeHolding = usePortfolioStore((state) => state.removeHolding);

  const holding = sellingSymbol
    ? (holdings.find((item) => item.symbol === sellingSymbol) ?? null)
    : null;
  const [quantity, setQuantity] = useState("");
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (holding) setQuantity(String(holding.shares));
    // Only reset the prefill when the target symbol changes, not on every store update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holding?.symbol]);

  const quantityValue = Number(quantity);
  const isValid =
    Boolean(holding) && quantityValue > 0 && holding !== null && quantityValue <= holding.shares;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!holding || !activePortfolioId || !isValid) return;

    startTransition(async () => {
      const result = await sellHolding({
        portfolioId: activePortfolioId,
        symbol: holding.symbol,
        quantity: quantityValue,
      });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }

      const remaining = holding.shares - quantityValue;
      if (remaining <= 0) {
        removeHolding(holding.symbol);
        toast.success(`Sold all ${holding.symbol}`);
      } else {
        saveHolding(
          buildHolding({
            symbol: holding.symbol,
            name: holding.name,
            shares: remaining,
            avgPrice: holding.avgPrice,
            currentPrice: holding.currentPrice,
            currency: holding.currency,
            assetType: holding.assetType,
          }),
        );
        toast.success(`Sold ${quantityValue} ${holding.symbol}`);
      }
      closeSellModal();
    });
  }

  return (
    <Dialog open={Boolean(sellingSymbol)} onOpenChange={(open) => !open && closeSellModal()}>
      <DialogContent>
        {holding && (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Sell {holding.symbol}</DialogTitle>
              <DialogDescription>
                You hold {holding.shares} shares at{" "}
                {formatCurrency(holding.currentPrice, { currency: holding.currency })} each.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="sell-quantity">Quantity to sell</Label>
              <Input
                id="sell-quantity"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                max={holding.shares}
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
              {quantityValue > holding.shares && (
                <p className="text-destructive text-sm">You only hold {holding.shares} shares.</p>
              )}
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeSellModal}>
                Cancel
              </Button>
              <Button type="submit" variant="destructive" disabled={!isValid || isPending}>
                {isPending ? "Selling..." : "Sell"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
