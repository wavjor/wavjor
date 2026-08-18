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
import { openPosition } from "@/features/portfolio/actions";
import { normalizeOpenOrAddQuantity } from "@/features/portfolio/position-math";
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
 * Money & Transaction Foundation / Portfolio Redesign V1 — "Open Position"
 * only (a brand-new symbol this portfolio doesn't already hold). Adding to
 * an EXISTING holding is a distinct flow now (`AddToPositionModal`,
 * `addingToSymbol`) with its own atomic `add_to_position` RPC and its own
 * preview — this modal no longer branches into an "edit" mode either
 * (`CorrectPositionModal`/`editingSymbol` owns that). Calls `openPosition`
 * (real, cash-affecting, atomic — decrements `portfolios.cash_balance` and
 * rejects if this exceeds deployable cash), never the old no-cash-effect
 * `savePosition`.
 *
 * Mounted once globally (`(app)/layout.tsx`) — `openAddModalForAsset` in
 * the store is "smart" and only ever opens THIS modal for a symbol that
 * isn't already held (existing holdings route to Add-to-Position instead),
 * so this component can assume `resolvedAsset` really is new.
 */
export function AddPositionModal() {
  const isOpen = usePortfolioStore((state) => state.isModalOpen);
  const presetSymbol = usePortfolioStore((state) => state.presetSymbol);
  const activePortfolioId = usePortfolioStore((state) => state.activePortfolioId);
  const closeModal = usePortfolioStore((state) => state.closeModal);
  const saveHolding = usePortfolioStore((state) => state.saveHolding);
  const setCashBalance = usePortfolioStore((state) => state.setCashBalance);

  const [symbol, setSymbol] = useState("");
  const [resolvedAsset, setResolvedAsset] = useState<ResolvedAsset | null>(null);
  const [sizeMode, setSizeMode] = useState<"quantity" | "amount">("quantity");
  const [sizeValue, setSizeValue] = useState("");
  const [executionPrice, setExecutionPrice] = useState("");
  const [date, setDate] = useState(today());
  const [isFetchingPrice, setIsFetchingPrice] = useState(false);
  const [livePrice, setLivePrice] = useState<number | null>(null);

  // Resets/pre-fills the form whenever the dialog opens.
  useEffect(() => {
    if (!isOpen) return;
    if (presetSymbol) {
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
      setExecutionPrice(asset ? String(asset.price) : "");
    } else {
      setSymbol("");
      setResolvedAsset(null);
      setExecutionPrice("");
    }
    setSizeMode("quantity");
    setSizeValue("");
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
    setExecutionPrice("");
    setLivePrice(null);
    setIsFetchingPrice(true);
    fetchLivePrice(asset.symbol).then((price) => {
      setIsFetchingPrice(false);
      if (price !== null) {
        setLivePrice(price);
        setExecutionPrice(String(price));
      }
    });
  }

  const sizeValueNumber = Number(sizeValue);
  const executionPriceNumber = Number(executionPrice);
  const previewQuantity =
    sizeValueNumber > 0 && executionPriceNumber > 0
      ? normalizeOpenOrAddQuantity(sizeMode, sizeValueNumber, executionPriceNumber)
      : 0;
  const isValid = Boolean(resolvedAsset) && sizeValueNumber > 0 && executionPriceNumber > 0;
  const [isPending, startTransition] = useTransition();

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!resolvedAsset || !isValid) return;
    if (!activePortfolioId) {
      toast.error("No portfolio selected.");
      return;
    }

    startTransition(async () => {
      const result = await openPosition({
        portfolioId: activePortfolioId,
        symbol,
        name: resolvedAsset.name,
        assetType: resolvedAsset.assetType,
        currency: resolvedAsset.currency,
        sizeMode,
        sizeValue: sizeValueNumber,
        executionPrice: executionPriceNumber,
        openedAt: date,
      });

      if ("error" in result) {
        toast.error(result.error);
        return;
      }

      const holding = buildHolding({
        symbol,
        name: resolvedAsset.name,
        shares: result.quantity,
        avgPrice: result.purchasePrice,
        currentPrice: livePrice ?? executionPriceNumber,
        currency: resolvedAsset.currency,
        assetType: resolvedAsset.assetType,
      });

      saveHolding(holding);
      setCashBalance(result.cashBalance);
      toast.success(`${holding.symbol} position opened`, {
        description: `${holding.shares} shares @ ${formatCurrency(holding.avgPrice, { currency: holding.currency })}`,
      });
      closeModal();
    });
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && closeModal()}>
      <DialogContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle>Open position</DialogTitle>
            <DialogDescription>Add a new holding to your portfolio.</DialogDescription>
          </DialogHeader>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="add-position-asset">Asset</Label>
            <AssetCombobox
              id="add-position-asset"
              value={symbol}
              onChange={setSymbol}
              onAssetResolved={handleAssetResolved}
              selectedLabel={resolvedAsset?.name}
            />
          </div>

          <div className="flex items-center gap-1 text-xs">
            <button
              type="button"
              onClick={() => setSizeMode("quantity")}
              className={
                sizeMode === "quantity"
                  ? "bg-gold/10 text-gold rounded-md px-2 py-1 font-semibold"
                  : "text-muted-foreground hover:text-foreground rounded-md px-2 py-1"
              }
            >
              Quantity
            </button>
            <button
              type="button"
              onClick={() => setSizeMode("amount")}
              className={
                sizeMode === "amount"
                  ? "bg-gold/10 text-gold rounded-md px-2 py-1 font-semibold"
                  : "text-muted-foreground hover:text-foreground rounded-md px-2 py-1"
              }
            >
              Dollar amount
            </button>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="add-position-size">
                {sizeMode === "quantity" ? "Shares / quantity" : "Amount"}
              </Label>
              <Input
                id="add-position-size"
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
              <Label htmlFor="add-position-price">
                Execution price{resolvedAsset ? ` (${resolvedAsset.currency})` : ""}
              </Label>
              <Input
                id="add-position-price"
                type="number"
                inputMode="decimal"
                step="any"
                min="0"
                value={executionPrice}
                onChange={(event) => setExecutionPrice(event.target.value)}
                placeholder={isFetchingPrice ? "Loading live price..." : "0.00"}
              />
            </div>
          </div>

          {sizeMode === "amount" && previewQuantity > 0 && (
            <p className="text-muted-foreground -mt-2 text-xs">
              ≈ {previewQuantity.toFixed(4)} shares at this price
            </p>
          )}

          <div className="flex flex-col gap-1.5">
            <Label htmlFor="add-position-date">Position opened date</Label>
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
              {isPending ? "Saving..." : "Open position"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
