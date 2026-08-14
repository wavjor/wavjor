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
import { buildHolding, type PortfolioAssetType } from "@/lib/mock-portfolio-data";
import { savePosition } from "@/features/portfolio/actions";
import type { AssetSearchResult } from "@/lib/market-data";

const CATEGORY_TO_ASSET_TYPE: Record<AssetCategory, PortfolioAssetType> = {
  "us-stock": "equity",
  bist: "equity",
  etf: "equity",
  crypto: "crypto",
  commodity: "commodity",
};

type ResolvedAsset = {
  name: string;
  currency: "USD" | "TRY";
  assetType: PortfolioAssetType;
};

function today() {
  return new Date().toISOString().slice(0, 10);
}

async function fetchLivePrice(symbol: string): Promise<number | null> {
  try {
    const response = await fetch(`/api/market-data?symbols=${encodeURIComponent(symbol)}`);
    if (!response.ok) return null;
    const data = await response.json();
    return data?.quotes?.[symbol]?.price ?? null;
  } catch {
    return null;
  }
}

/**
 * One dialog, mounted once globally (in the app shell layout) so it can be
 * opened from anywhere: the portfolio page's "Add position" button, a row's
 * Edit action, the Asset Explorer's quick action, or the Asset Detail
 * page's "Add to portfolio" button. Three modes driven by the store:
 * editing an existing holding (`editingSymbol`, asset picker locked),
 * adding with the asset pre-chosen (`presetSymbol`, picker stays open), or
 * a blank add.
 *
 * The asset picker (`AssetCombobox`) searches live via FMP, so a selected
 * symbol may not be in `mockAssets` — `resolvedAsset` tracks whatever
 * currency/asset-type actually applies (from the combobox's
 * `onAssetResolved`, a preset lookup, or the holding being edited) instead
 * of assuming a `mockAssets.find()` will succeed. Buy price prefills from a
 * live quote (`fetchLivePrice`), not a static mock price.
 */
export function AddPositionModal() {
  const isOpen = usePortfolioStore((state) => state.isModalOpen);
  const editingSymbol = usePortfolioStore((state) => state.editingSymbol);
  const presetSymbol = usePortfolioStore((state) => state.presetSymbol);
  const holdings = usePortfolioStore((state) => state.holdings);
  const activePortfolioId = usePortfolioStore((state) => state.activePortfolioId);
  const closeModal = usePortfolioStore((state) => state.closeModal);
  const saveHolding = usePortfolioStore((state) => state.saveHolding);

  const editingHolding = editingSymbol
    ? (holdings.find((holding) => holding.symbol === editingSymbol) ?? null)
    : null;
  const isEditMode = editingHolding !== null;

  const [symbol, setSymbol] = useState("");
  const [resolvedAsset, setResolvedAsset] = useState<ResolvedAsset | null>(null);
  const [shares, setShares] = useState("");
  const [buyPrice, setBuyPrice] = useState("");
  const [costBasisUnknown, setCostBasisUnknown] = useState(false);
  const [date, setDate] = useState(today());
  const [isFetchingPrice, setIsFetchingPrice] = useState(false);
  const [livePrice, setLivePrice] = useState<number | null>(null);

  // Resets/pre-fills the form whenever the dialog opens — intentionally
  // only depends on `isOpen`, not `editingHolding`/`presetSymbol`, so it
  // doesn't refill mid-edit while the user is typing.
  useEffect(() => {
    if (!isOpen) return;
    if (editingHolding) {
      setSymbol(editingHolding.symbol);
      setResolvedAsset({
        name: editingHolding.name,
        currency: editingHolding.currency,
        assetType: editingHolding.assetType,
      });
      setShares(String(editingHolding.shares));
      setBuyPrice(String(editingHolding.avgPrice));
    } else if (presetSymbol) {
      const asset = mockAssets.find((item) => item.symbol === presetSymbol);
      setSymbol(presetSymbol);
      setResolvedAsset(
        asset
          ? {
              name: asset.name,
              currency: asset.currency,
              assetType: CATEGORY_TO_ASSET_TYPE[asset.category],
            }
          : null,
      );
      setShares("");
      setBuyPrice(asset ? String(asset.price) : "");
    } else {
      setSymbol("");
      setResolvedAsset(null);
      setShares("");
      setBuyPrice("");
    }
    setCostBasisUnknown(false);
    setLivePrice(null);
    setDate(today());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  function handleAssetResolved(asset: AssetSearchResult) {
    setResolvedAsset({
      name: asset.name,
      currency: asset.currency,
      assetType: CATEGORY_TO_ASSET_TYPE[asset.category],
    });
    setBuyPrice("");
    setLivePrice(null);
    setIsFetchingPrice(true);
    fetchLivePrice(asset.symbol).then((price) => {
      setIsFetchingPrice(false);
      if (price !== null) {
        setLivePrice(price);
        setBuyPrice(String(price));
      }
    });
  }

  const sharesValue = Number(shares);
  // "I don't know my average cost" (Personal Investment Profile V2 Phase
  // 16): reuse the live quote this modal already fetches on asset select as
  // a neutral cost-basis placeholder — never a second market-data call.
  const buyPriceValue = costBasisUnknown ? (livePrice ?? 0) : Number(buyPrice);
  const isValid = Boolean(resolvedAsset) && sharesValue > 0 && buyPriceValue > 0;
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!resolvedAsset || !isValid) return;
    if (!activePortfolioId) {
      toast.error("No portfolio selected.");
      return;
    }

    const currentPrice = editingHolding?.currentPrice ?? buyPriceValue;

    startTransition(async () => {
      const result = await savePosition({
        portfolioId: activePortfolioId,
        symbol,
        name: resolvedAsset.name,
        assetType: resolvedAsset.assetType,
        quantity: sharesValue,
        purchasePrice: buyPriceValue,
        currentPrice,
        currency: resolvedAsset.currency,
        mode: isEditMode ? "edit" : "buy",
        costBasisEstimated: costBasisUnknown,
      });

      if ("error" in result) {
        toast.error(result.error);
        return;
      }

      // `quantity`/`purchasePrice` reflect what the server actually stored
      // — for a "buy" of a symbol already held, that's the merged
      // weighted-average, not just what was typed into this form.
      const holding = buildHolding({
        symbol,
        name: resolvedAsset.name,
        shares: result.quantity,
        avgPrice: result.purchasePrice,
        currentPrice,
        currency: resolvedAsset.currency,
        assetType: resolvedAsset.assetType,
      });

      saveHolding(holding);
      toast.success(
        isEditMode ? `${holding.symbol} position updated` : `${holding.symbol} position added`,
        {
          description: `${holding.shares} shares @ ${formatCurrency(holding.avgPrice, { currency: holding.currency })}`,
        },
      );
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
              onChange={setSymbol}
              onAssetResolved={handleAssetResolved}
              selectedLabel={resolvedAsset?.name}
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
                Buy price{resolvedAsset ? ` (${resolvedAsset.currency})` : ""}
              </Label>
              <Input
                id="add-position-price"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={costBasisUnknown ? (livePrice ?? "") : buyPrice}
                onChange={(event) => setBuyPrice(event.target.value)}
                disabled={costBasisUnknown}
                placeholder={isFetchingPrice ? "Loading live price..." : "0.00"}
              />
            </div>
          </div>

          {!isEditMode && (
            <label className="flex cursor-pointer items-start gap-2 text-sm">
              <input
                type="checkbox"
                checked={costBasisUnknown}
                onChange={(event) => setCostBasisUnknown(event.target.checked)}
                className="mt-0.5"
              />
              <span>
                <span className="font-medium">I don&apos;t know my average cost</span>
                <span className="text-muted-foreground block text-xs">
                  We&apos;ll use the current price as a placeholder — you can correct it anytime.
                </span>
              </span>
            </label>
          )}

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
