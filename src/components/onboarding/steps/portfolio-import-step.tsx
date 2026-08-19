"use client";

import { type FormEvent, useState, useTransition } from "react";
import { toast } from "sonner";
import { Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { OnboardingStepShell } from "@/components/onboarding/onboarding-step-shell";
import { AssetCombobox } from "@/components/assets/asset-combobox";
import { formatCurrency } from "@/lib/utils";
import { usePortfolioStore } from "@/stores/portfolio-store";
import { buildHolding, type PortfolioAssetType } from "@/lib/mock-portfolio-data";
import { savePosition, removePosition } from "@/features/portfolio/actions";
import type { AssetSearchResult } from "@/lib/market-data";
import type { AssetCategory } from "@/lib/mock-assets-data";

const CATEGORY_TO_ASSET_TYPE: Record<AssetCategory, PortfolioAssetType> = {
  "us-stock": "equity",
  bist: "equity",
  etf: "equity",
  crypto: "crypto",
  commodity: "commodity",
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

function isRealPortfolioId(id: string | null): id is string {
  return typeof id === "string" && id.length > 0 && id !== "preview";
}

type ResolvedAsset = { name: string; currency: "USD" | "TRY"; assetType: PortfolioAssetType };

/**
 * Onboarding Finalization V1 — Step 3 of 5 ("Add your portfolio"). Deliberately
 * calls the pre-existing, cash-neutral `savePosition`/`removePosition`
 * actions (a plain `portfolio_holdings` upsert/delete, Phase 1's legacy
 * no-cash-effect path — untouched since Money & Transaction Foundation V1),
 * never `openPosition`. A position entered here represents the user's
 * CURRENT EXISTING holding, not a trade happening today: it must not debit
 * `portfolios.cash_balance` (already set in Step 2 to the user's real
 * current cash, which already excludes whatever was spent acquiring these
 * positions in the past) and must not fabricate a BUY row in the immutable
 * `portfolio_transactions` ledger. `openedAt` is recorded on the holding
 * itself (`portfolio_holdings.opened_at`, extended this phase to accept it)
 * so History/Radar can still reason about how long a position has been held,
 * without inventing a transaction event that never happened.
 */
export function PortfolioImportStep({
  onBack,
  onSaved,
  onSkip,
}: {
  onBack: () => void;
  onSaved: () => void;
  onSkip: () => void;
}) {
  const activePortfolioId = usePortfolioStore((state) => state.activePortfolioId);
  const holdings = usePortfolioStore((state) => state.holdings);
  const saveHolding = usePortfolioStore((state) => state.saveHolding);
  const removeHolding = usePortfolioStore((state) => state.removeHolding);

  const [symbol, setSymbol] = useState("");
  const [resolvedAsset, setResolvedAsset] = useState<ResolvedAsset | null>(null);
  const [quantity, setQuantity] = useState("");
  const [avgPrice, setAvgPrice] = useState("");
  const [openedAt, setOpenedAt] = useState(today());
  const [editingSymbol, setEditingSymbol] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const isValid = Boolean(resolvedAsset) && Number(quantity) > 0 && Number(avgPrice) > 0;

  function resetForm() {
    setSymbol("");
    setResolvedAsset(null);
    setQuantity("");
    setAvgPrice("");
    setOpenedAt(today());
    setEditingSymbol(null);
  }

  function handleAssetResolved(asset: AssetSearchResult) {
    setResolvedAsset({
      name: asset.name,
      currency: asset.currency,
      assetType: CATEGORY_TO_ASSET_TYPE[asset.category],
    });
  }

  function handleEdit(holding: (typeof holdings)[number]) {
    setEditingSymbol(holding.symbol);
    setSymbol(holding.symbol);
    setResolvedAsset({
      name: holding.name,
      currency: holding.currency,
      assetType: holding.assetType,
    });
    setQuantity(String(holding.shares));
    setAvgPrice(String(holding.avgPrice));
    setOpenedAt(today());
  }

  async function handleRemove(targetSymbol: string) {
    if (isRealPortfolioId(activePortfolioId)) {
      const result = await removePosition({ portfolioId: activePortfolioId, symbol: targetSymbol });
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
    }
    removeHolding(targetSymbol);
    if (editingSymbol === targetSymbol) resetForm();
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!resolvedAsset || !isValid) return;

    startTransition(async () => {
      const quantityNumber = Number(quantity);
      const avgPriceNumber = Number(avgPrice);
      // Only used to keep the client-side valuation preview honest — never
      // shown as, or substituted for, the user's own entered average cost.
      const livePrice = await fetchLivePrice(symbol);

      if (isRealPortfolioId(activePortfolioId)) {
        const result = await savePosition({
          portfolioId: activePortfolioId,
          symbol,
          name: resolvedAsset.name,
          assetType: resolvedAsset.assetType,
          quantity: quantityNumber,
          purchasePrice: avgPriceNumber,
          currentPrice: livePrice ?? avgPriceNumber,
          currency: resolvedAsset.currency,
          mode: editingSymbol ? "edit" : "buy",
          openedAt,
        });
        if ("error" in result) {
          toast.error(result.error);
          return;
        }
      }

      saveHolding(
        buildHolding({
          symbol,
          name: resolvedAsset.name,
          shares: quantityNumber,
          avgPrice: avgPriceNumber,
          currentPrice: livePrice ?? avgPriceNumber,
          currency: resolvedAsset.currency,
          assetType: resolvedAsset.assetType,
        }),
      );
      toast.success(`${symbol} added`);
      resetForm();
    });
  }

  return (
    <OnboardingStepShell
      title="Add your portfolio"
      description="Tell Wavjor what you already own — these are positions you already hold, not new trades."
      footer={
        <>
          <Button type="button" variant="ghost" onClick={onBack} disabled={isPending}>
            Back
          </Button>
          <div className="ml-auto flex gap-2">
            {holdings.length === 0 && (
              <Button type="button" variant="outline" onClick={onSkip} disabled={isPending}>
                I don&apos;t have a position right now
              </Button>
            )}
            <Button type="button" onClick={onSaved} disabled={isPending}>
              Continue
            </Button>
          </div>
        </>
      }
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="onboarding-position-asset">Asset</Label>
          <AssetCombobox
            id="onboarding-position-asset"
            value={symbol}
            onChange={setSymbol}
            onAssetResolved={handleAssetResolved}
            selectedLabel={resolvedAsset?.name}
            disabled={Boolean(editingSymbol)}
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="onboarding-position-quantity">Quantity</Label>
            <Input
              id="onboarding-position-quantity"
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              placeholder="0.00"
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="onboarding-position-price">
              Average buy price{resolvedAsset ? ` (${resolvedAsset.currency})` : ""}
            </Label>
            <Input
              id="onboarding-position-price"
              type="number"
              inputMode="decimal"
              step="any"
              min="0"
              placeholder="0.00"
              value={avgPrice}
              onChange={(event) => setAvgPrice(event.target.value)}
            />
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <Label htmlFor="onboarding-position-date">Opened date</Label>
          <Input
            id="onboarding-position-date"
            type="date"
            value={openedAt}
            max={today()}
            onChange={(event) => setOpenedAt(event.target.value)}
          />
        </div>

        <div className="flex gap-2">
          <Button type="submit" variant="secondary" disabled={!isValid || isPending} className="w-fit">
            {isPending ? "Saving..." : editingSymbol ? "Update position" : "Add position"}
          </Button>
          {editingSymbol && (
            <Button type="button" variant="ghost" onClick={resetForm} disabled={isPending}>
              Cancel edit
            </Button>
          )}
        </div>
      </form>

      {holdings.length > 0 && (
        <div className="border-border flex flex-col gap-2 border-t pt-4">
          <p className="text-sm font-medium">
            {holdings.length} position{holdings.length === 1 ? "" : "s"} added
          </p>
          <div className="divide-border flex flex-col divide-y">
            {holdings.map((holding) => (
              <div key={holding.symbol} className="flex items-center justify-between gap-3 py-2">
                <div className="flex flex-col">
                  <span className="text-sm font-semibold">{holding.symbol}</span>
                  <span className="text-muted-foreground text-xs">
                    {holding.shares} @{" "}
                    {formatCurrency(holding.avgPrice, { currency: holding.currency })}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Edit ${holding.symbol}`}
                    onClick={() => handleEdit(holding)}
                    disabled={isPending}
                  >
                    <Pencil className="size-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Delete ${holding.symbol}`}
                    onClick={() => handleRemove(holding.symbol)}
                    disabled={isPending}
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </OnboardingStepShell>
  );
}
