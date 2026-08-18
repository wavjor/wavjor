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
import { usePortfolioStore } from "@/stores/portfolio-store";
import { buildHolding } from "@/lib/mock-portfolio-data";
import { correctPosition } from "@/features/portfolio/actions";

function today() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * Money & Transaction Foundation / Portfolio Redesign V1 — explicit DATA
 * CORRECTION (quantity/average price/opened date), not a trade: cash is
 * never affected, no realized P/L, and the server records it in
 * `position_corrections` — never `portfolio_transactions` — so it can never
 * leak into transaction History. Framed explicitly as a correction in the
 * copy below, not as a normal edit form, per this phase's own instruction.
 */
export function CorrectPositionModal() {
  const editingSymbol = usePortfolioStore((state) => state.editingSymbol);
  const closeEditModal = usePortfolioStore((state) => state.closeEditModal);
  const holdings = usePortfolioStore((state) => state.holdings);
  const activePortfolioId = usePortfolioStore((state) => state.activePortfolioId);
  const saveHolding = usePortfolioStore((state) => state.saveHolding);

  const holding = editingSymbol
    ? (holdings.find((item) => item.symbol === editingSymbol) ?? null)
    : null;

  const [quantity, setQuantity] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [openedAt, setOpenedAt] = useState(today());
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!holding) return;
    setQuantity(String(holding.shares));
    setPurchasePrice(String(holding.avgPrice));
    setOpenedAt(today());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holding?.symbol]);

  const quantityNumber = Number(quantity);
  const purchasePriceNumber = Number(purchasePrice);
  const isValid = Boolean(holding) && quantityNumber >= 0 && purchasePriceNumber >= 0;

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!holding || !activePortfolioId || !isValid) return;

    startTransition(async () => {
      const result = await correctPosition({
        portfolioId: activePortfolioId,
        symbol: holding.symbol,
        quantity: quantityNumber,
        purchasePrice: purchasePriceNumber,
        openedAt,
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
      toast.success(`${holding.symbol} corrected`, {
        description: "Cash was not affected — this is a data correction, not a transaction.",
      });
      closeEditModal();
    });
  }

  return (
    <Dialog open={Boolean(editingSymbol)} onOpenChange={(open) => !open && closeEditModal()}>
      <DialogContent>
        {holding && (
          <form onSubmit={handleSubmit} className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Correct {holding.symbol}</DialogTitle>
              <DialogDescription>
                Fixes a data-entry mistake in this position&apos;s quantity, average cost, or open
                date. This is a correction, not a buy or sell — your cash balance is not affected
                and this won&apos;t appear in your transaction history.
              </DialogDescription>
            </DialogHeader>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="correct-quantity">Quantity</Label>
                <Input
                  id="correct-quantity"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={quantity}
                  onChange={(event) => setQuantity(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="correct-price">Average purchase price ({holding.currency})</Label>
                <Input
                  id="correct-price"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  value={purchasePrice}
                  onChange={(event) => setPurchasePrice(event.target.value)}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="correct-opened-at">Position opened date</Label>
              <Input
                id="correct-opened-at"
                type="date"
                value={openedAt}
                max={today()}
                onChange={(event) => setOpenedAt(event.target.value)}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeEditModal}>
                Cancel
              </Button>
              <Button type="submit" disabled={!isValid || isPending}>
                {isPending ? "Saving..." : "Save correction"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
