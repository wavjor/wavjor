"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { removePosition } from "@/features/portfolio/actions";

/**
 * Mounted once in `(app)/layout.tsx`, same store-controlled-open pattern as
 * `SellPositionModal`. Removing a position is more destructive than selling
 * it — it discards the holding's cost-basis/history entirely rather than
 * reducing shares — so unlike a partial sell, this requires an explicit
 * confirm instead of firing on the first click of the trash icon.
 */
export function RemovePositionDialog() {
  const removingSymbol = usePortfolioStore((state) => state.removingSymbol);
  const closeRemoveConfirm = usePortfolioStore((state) => state.closeRemoveConfirm);
  const holdings = usePortfolioStore((state) => state.holdings);
  const removeHolding = usePortfolioStore((state) => state.removeHolding);
  const activePortfolioId = usePortfolioStore((state) => state.activePortfolioId);
  const [isRemoving, setIsRemoving] = useState(false);

  const holding = removingSymbol
    ? (holdings.find((item) => item.symbol === removingSymbol) ?? null)
    : null;

  async function handleConfirm() {
    if (!holding || !activePortfolioId) return;
    setIsRemoving(true);
    const result = await removePosition({
      portfolioId: activePortfolioId,
      symbol: holding.symbol,
    });
    setIsRemoving(false);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    removeHolding(holding.symbol);
    toast.success(`${holding.symbol} position removed`);
    closeRemoveConfirm();
  }

  return (
    <AlertDialog
      open={Boolean(removingSymbol)}
      onOpenChange={(open) => !open && closeRemoveConfirm()}
    >
      <AlertDialogContent>
        {holding && (
          <>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove {holding.symbol}?</AlertDialogTitle>
              <AlertDialogDescription>
                This permanently removes your {holding.symbol} position ({holding.shares} shares)
                from this portfolio, including its cost basis and return history. This can&apos;t be
                undone — to reduce your position instead, use Sell.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={isRemoving}>Cancel</AlertDialogCancel>
              <Button variant="destructive" onClick={handleConfirm} disabled={isRemoving}>
                {isRemoving ? "Removing..." : "Remove position"}
              </Button>
            </AlertDialogFooter>
          </>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
