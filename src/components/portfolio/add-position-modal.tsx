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
import { AssetCombobox } from "@/components/assets/asset-combobox";
import { formatCurrency } from "@/lib/utils";
import { mockAssets, type AssetCategory } from "@/lib/mock-assets-data";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { buildHolding } from "@/lib/mock-portfolio-data";
import { savePosition } from "@/features/portfolio/actions";

const CATEGORY_TO_ASSET_TYPE: Record<AssetCategory, "equity" | "crypto" | "commodity"> = {
  "us-stock": "equity",
  bist: "equity",
  etf: "equity",
  crypto: "crypto",
  commodity: "commodity",
};

function today() {
  return new Date().toISOString().slice(0, 10);
}

/**
 * One dialog, mounted once globally (in the app shell layout) so it can be
 * opened from anywhere: the portfolio page's "Add position" button, a row's
 * Edit action, the Asset Explorer's quick action, or the Asset Detail
 * page's "Add to portfolio" button. Three modes driven by the store:
 * editing an existing holding (`editingSymbol`, asset picker locked),
 * adding with the asset pre-chosen (`presetSymbol`, picker stays open), or
 * a blank add.
 */
export function AddPositionModal() {
  const isOpen = usePortfolioStore((state) => state.isModalOpen);
  const editingSymbol = usePortfolioStore((state) => state.editingSymbol);
  const presetSymbol = usePortfolioStore((state) => state.presetSymbol);
  const holdings = usePortfolioStore((state) => state.holdings);
  const closeModal = usePortfolioStore((state) => state.closeModal);
  const saveHolding = usePortfolioStore((state) => state.saveHolding);

  const editingHolding = editingSymbol
    ? (holdings.find((holding) => holding.symbol === editingSymbol) ?? null)
    : null;
  const isEditMode = editingHolding !== null;

  const [symbol, setSymbol] = useState("");
  const [shares, setShares] = useState("");
  const [buyPrice, setBuyPrice] = useState("");
  const [date, setDate] = useState(today());

  // Resets/pre-fills the form whenever the dialog opens — intentionally
  // only depends on `isOpen`, not `editingHolding`/`presetSymbol`, so it
  // doesn't refill mid-edit while the user is typing.
  useEffect(() => {
    if (!isOpen) return;
    if (editingHolding) {
      setSymbol(editingHolding.symbol);
      setShares(String(editingHolding.shares));
      setBuyPrice(String(editingHolding.avgPrice));
    } else if (presetSymbol) {
      const asset = mockAssets.find((item) => item.symbol === presetSymbol);
      setSymbol(presetSymbol);
      setShares("");
      setBuyPrice(asset ? String(asset.price) : "");
    } else {
      setSymbol("");
      setShares("");
      setBuyPrice("");
    }
    setDate(today());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const selectedAsset = mockAssets.find((asset) => asset.symbol === symbol);

  function handleAssetChange(value: string) {
    setSymbol(value);
    const asset = mockAssets.find((item) => item.symbol === value);
    if (asset) {
      setBuyPrice(String(asset.price));
    }
  }

  const sharesValue = Number(shares);
  const buyPriceValue = Number(buyPrice);
  const isValid = Boolean(selectedAsset) && sharesValue > 0 && buyPriceValue > 0;
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!selectedAsset || !isValid) return;

    const currentPrice = selectedAsset.price;
    const holding = buildHolding({
      symbol: selectedAsset.symbol,
      name: selectedAsset.name,
      shares: sharesValue,
      avgPrice: buyPriceValue,
      currentPrice,
    });

    startTransition(async () => {
      const result = await savePosition({
        symbol: holding.symbol,
        name: holding.name,
        assetType: CATEGORY_TO_ASSET_TYPE[selectedAsset.category],
        quantity: holding.shares,
        purchasePrice: holding.avgPrice,
        currentPrice: holding.currentPrice,
      });

      if ("error" in result) {
        toast.error(result.error);
        return;
      }

      saveHolding(holding);
      toast.success(isEditMode ? `${holding.symbol} position updated` : `${holding.symbol} position added`, {
        description: `${holding.shares} shares @ ${formatCurrency(holding.avgPrice, { currency: selectedAsset.currency })}`,
      });
      closeModal();
    });
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && closeModal()}>
      <DialogContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>{isEditMode ? "Edit position" : "Add position"}</DialogTitle>
            <DialogDescription>
              {isEditMode
                ? "Update this holding's shares and average buy price."
                : "Add a new holding to your portfolio."}
            </DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="add-position-asset">Asset</Label>
            <AssetCombobox
              id="add-position-asset"
              value={symbol}
              onChange={handleAssetChange}
              disabled={isEditMode}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="add-position-shares">Shares / quantity</Label>
              <Input
                id="add-position-shares"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={shares}
                onChange={(event) => setShares(event.target.value)}
                placeholder="0.00"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="add-position-price">
                Buy price{selectedAsset ? ` (${selectedAsset.currency})` : ""}
              </Label>
              <Input
                id="add-position-price"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={buyPrice}
                onChange={(event) => setBuyPrice(event.target.value)}
                placeholder="0.00"
              />
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="add-position-date">Transaction date</Label>
            <Input
              id="add-position-date"
              type="date"
              value={date}
              max={today()}
              onChange={(event) => setDate(event.target.value)}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={closeModal}>
              Cancel
            </Button>
            <Button type="submit" disabled={!isValid || isPending}>
              {isPending ? "Saving..." : isEditMode ? "Save changes" : "Save position"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
